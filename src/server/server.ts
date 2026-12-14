import { EventEmitter } from 'events';
import { createServer, Server, Socket } from 'net';
import { FileTokenStore, generateToken, MemoryTokenStore, type TokenStore } from './tokens';
import { randomBase32 } from './random';
import { magicV2 } from '../constants';
import {
  InvalidChallengeError,
  InvalidSignatureError,
  ProtocolError,
  UnknownServiceError,
  VotifierError,
} from './error';
import type { Vote, VotifierMessage, VotifierPayload, VotifierResponse } from '../types';
import { createHmac } from 'crypto';

export interface VotifierServerOptions {
  /**
   * Where tokens are looked up: a `TokenStore`, or a plain `{ [serviceName]: token }` object
   * kept in memory. When omitted, tokens are kept in the JSON file at `tokenPath`.
   */
  tokens?: TokenStore | Record<string, string>;

  /** Path of the token file, used when `tokens` is omitted. Defaults to 'tokens.json' */
  tokenPath?: string;

  /** Port to listen vote requests. Defaults to 8192 */
  port?: number;
}

const defaultOptions: VotifierServerOptions = {
  tokenPath: 'tokens.json',
  port: 8192,
};

export interface TokenGeneratedEvent {
  serviceName: string;
  token: string;
}

export interface VotifierServerEvents {
  listen: [];
  vote: [vote: Vote];
  /**
   * A connection was rejected or failed while receiving a vote: a malformed packet, an
   * invalid signature, an unknown service, a token store failure, a socket error, etc.
   * Unlike `error`, nothing happens when no listener is attached.
   */
  voteError: [error: Error];
  /** A token was generated and saved, e.g. the `default` token on the first start. */
  tokenGenerated: [event: TokenGeneratedEvent];
  /** The server itself failed after it started listening. */
  error: [error: Error];
}

function toVote(payload: VotifierPayload): Vote {
  const vote: Vote = {
    serviceName: String(payload.serviceName ?? ''),
    username: String(payload.username ?? ''),
    address: String(payload.address ?? ''),
    timestamp: Number(payload.timestamp),
  };
  if (typeof payload.additionalData === 'string') {
    vote.additionalData = Buffer.from(payload.additionalData, 'base64');
  }
  return vote;
}

function isTokenStore(tokens: TokenStore | Record<string, string>): tokens is TokenStore {
  return typeof tokens.get === 'function';
}

export class VotifierServer extends EventEmitter<VotifierServerEvents> {
  public readonly server: Server = createServer();

  public readonly options: VotifierServerOptions;

  public readonly protocolVersion: number = 2;

  public readonly tokenStore: TokenStore;

  constructor(options?: VotifierServerOptions) {
    super();
    this.options = { ...defaultOptions, ...options };
    const { tokens } = this.options;
    if (tokens === undefined) {
      this.tokenStore = new FileTokenStore(this.options.tokenPath);
    } else if (isTokenStore(tokens)) {
      this.tokenStore = tokens;
    } else {
      this.tokenStore = new MemoryTokenStore(tokens);
    }

    this.server.on('connection', this.handleConnection.bind(this));
  }

  private handleConnection(socket: Socket): void {
    const challenge = randomBase32();
    const greeting = `VOTIFIER ${this.protocolVersion} ${challenge}\n`;
    socket.write(greeting);

    let closed = false;
    const finish = (response: VotifierResponse) => {
      closed = true;
      socket.removeAllListeners('data');
      socket.removeAllListeners('error');
      socket.on('error', () => {}); // discard late ECONNRESET etc.
      socket.end(JSON.stringify(response) + '\r\n');
      setTimeout(() => socket.destroy(), 5000).unref();
    };

    const handleError = (error: Error) => {
      if (closed) return;
      if (error instanceof VotifierError) {
        error.remoteAddress ??= socket.remoteAddress;
      }
      // Only Votifier errors are described to the sender; others (e.g. from a token store)
      // may carry internal details.
      const errorResponse: VotifierResponse =
        error instanceof VotifierError
          ? { status: 'error', error: error.message, cause: error.name }
          : { status: 'error', error: 'Internal server error', cause: 'InternalError' };
      finish(errorResponse);
      this.emit('voteError', error);
    };

    const handleData = async (data: Buffer) => {
      let payload: VotifierPayload;
      try {
        payload = await this.decode(data, challenge);
      } catch (error: any) {
        return handleError(error instanceof Error ? error : new Error(String(error)));
      }

      // The connection timed out or was closed while looking up the token: the sender never
      // gets the 'ok' response and may retry, so do not report the vote.
      if (closed || socket.destroyed) return;

      const response: VotifierResponse = { status: 'ok' };
      finish(response);

      this.emit('vote', toVote(payload));
    };

    socket.setTimeout(5000, () => socket.destroy());
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length >= 2 && buffer.readUInt16BE(0) !== magicV2) {
        return handleError(
          new ProtocolError('This server only accepts well-formed Votifier v2 packets.'),
        );
      }
      if (buffer.length < 4) return;
      const messageLength = buffer.readUInt16BE(2);
      if (buffer.length < 4 + messageLength) return;
      socket.removeAllListeners('data');
      void handleData(buffer.subarray(0, 4 + messageLength));
    });
    socket.on('error', handleError);
  }

  private async decode(data: Buffer, challenge: string): Promise<VotifierPayload> {
    const magic = data.readUInt16BE(0);
    if (magic !== magicV2) {
      throw new ProtocolError('This server only accepts well-formed Votifier v2 packets.');
    }

    const messageLength = data.readUInt16BE(2);
    const serializedMessage = data.subarray(4, 4 + messageLength).toString();

    let message: VotifierMessage;
    let payload: VotifierPayload;
    try {
      message = JSON.parse(serializedMessage);
      payload = JSON.parse(message.payload);
    } catch {
      throw new ProtocolError('Malformed vote message.');
    }
    if (typeof payload !== 'object' || payload === null) {
      throw new ProtocolError('Malformed vote message.');
    }

    // verify challenge
    if (payload.challenge !== challenge) {
      throw new InvalidChallengeError();
    }

    const token =
      (await this.tokenStore.get(payload.serviceName)) || (await this.tokenStore.get('default'));
    if (!token) {
      throw new UnknownServiceError(payload.serviceName);
    }

    // verify signature, decode
    const serverSignature = createHmac('sha256', token).update(message.payload).digest('base64');

    if (message.signature !== serverSignature) {
      throw new InvalidSignatureError();
    }

    return payload;
  }

  /**
   * Initializes the token store and starts listening.
   * On the first start (the store reports `created`), a `default` token is generated, saved
   * and reported with the `tokenGenerated` event.
   */
  public async start(): Promise<void> {
    const result = await this.tokenStore.init?.();
    if (result?.created && this.tokenStore.set) {
      const token = generateToken();
      await this.tokenStore.set('default', token);
      this.emit('tokenGenerated', { serviceName: 'default', token });
    }

    // Errors before listening reject this promise; later ones are emitted as `error`.
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.options.port, () => {
        this.server.off('error', reject);
        this.server.on('error', (error) => this.emit('error', error));
        this.emit('listen');
        resolve();
      });
    });
  }

  public stop(): void {
    this.server.close();
  }
}
