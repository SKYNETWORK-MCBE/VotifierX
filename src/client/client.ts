import { createConnection } from 'node:net';
import { createHmac } from 'node:crypto';
import type { VoteOptions } from '../types';
import { ConnectionError, ProtocolError, TimeoutError, VoteRejectedError } from '../error';
import {
  magicV2,
  type VotifierMessage,
  type VotifierPayload,
  type VotifierResponse,
} from '../protocol';

export interface VotifierClientOptions {
  token: string;
  serviceName: string;
  host: string;
  /** Defaults to 8192 */
  port?: number;
  debug?: boolean;
}

export class VotifierClient {
  public readonly host: string;

  public readonly port: number = 8192;

  private readonly token: string;

  public readonly serviceName: string;

  private readonly debug: boolean = false;

  constructor(options: VotifierClientOptions) {
    this.token = options.token;
    this.serviceName = options.serviceName;
    this.host = options.host;
    if (options.port) this.port = options.port;
    if (options.debug) this.debug = options.debug;
  }

  /**
   * Sends a vote and resolves once the server accepts it.
   * Rejects with `ConnectionError` (or `TimeoutError`), `ProtocolError` or `VoteRejectedError`.
   */
  public sendVote(vote: VoteOptions): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const socket = createConnection(this.port, this.host);
      socket.setTimeout(5000, () => {
        handleError(new TimeoutError());
      });

      const handleError = (error: Error) => {
        socket.destroy();
        socket.removeAllListeners();
        reject(error);
      };

      const handleGreeting = (data: Buffer) => {
        const greeting = data.toString();
        if (this.debug) console.log('[S->C] Greeting:', greeting);

        const headers = greeting.split(' ');
        if (headers.length !== 3) {
          return handleError(new ProtocolError('Not a v2 protocol server'));
        }

        const payload: VotifierPayload = {
          username: vote.username,
          address: vote.address,
          timestamp: vote.timestamp ?? Date.now(),
          serviceName: vote.serviceName ?? this.serviceName,
          challenge: headers[2]!.trim(),
          additionalData: (typeof vote.additionalData === 'string'
            ? Buffer.from(vote.additionalData)
            : vote.additionalData
          )?.toString('base64'),
        };
        if (this.debug) console.log('[C->S] Payload:', payload, payload.challenge.length);
        const serializedPayload = JSON.stringify(payload);

        const signature = createHmac('sha256', this.token)
          .update(serializedPayload)
          .digest('base64');

        const message: VotifierMessage = {
          payload: serializedPayload,
          signature,
        };
        const serializedMessage = JSON.stringify(message);

        const messageByteLength = Buffer.byteLength(serializedMessage);
        if (messageByteLength > 0xffff) {
          return handleError(new ProtocolError('Message too large'));
        }
        const buffer = Buffer.alloc(4 + messageByteLength);
        buffer.writeUInt16BE(magicV2, 0);
        buffer.writeUInt16BE(messageByteLength, 2);
        buffer.write(serializedMessage, 4);

        socket.write(new Uint8Array(buffer));
        socket.once('data', handleResponse);
      };

      const handleResponse = (data: Buffer) => {
        let response: VotifierResponse;
        try {
          response = JSON.parse(data.toString());
        } catch {
          return handleError(new ProtocolError('Failed to parse response'));
        }

        if (this.debug) console.log('[S->C] Response:', response);

        socket.removeAllListeners('data');
        socket.removeAllListeners('close');
        socket.end();

        if (response.status === 'ok') {
          resolve();
        } else if (response.status === 'error') {
          handleError(new VoteRejectedError(String(response.cause), String(response.error)));
        } else {
          handleError(new ProtocolError('Unknown response'));
        }
      };

      let greetingBuffer = Buffer.alloc(0);
      const onGreetingData = (chunk: Buffer) => {
        greetingBuffer = Buffer.concat([greetingBuffer, chunk]);
        if (!greetingBuffer.includes(0x0a)) return;
        socket.removeListener('data', onGreetingData);
        handleGreeting(greetingBuffer);
      };
      socket.on('data', onGreetingData);
      socket.once('error', (error) => {
        handleError(new ConnectionError(error.message, { cause: error }));
      });
      socket.once('close', () => {
        handleError(new ConnectionError('Connection closed before response'));
      });
    });
  }
}
