import { createConnection } from 'node:net';
import { createHmac } from 'node:crypto';
import type { VoteOptions, VotifierMessage, VotifierPayload, VotifierResponse } from '../types';
import { magicV2 } from '../constants';

export interface VotifierClientOptions {
  token: string;
  serviceName: string;
  host: string;
  /** Defaults to 8192 */
  port?: number;
  protocol?: 2;
  debug?: boolean;
}

export class VotifierClient {
  public readonly host: string;

  public readonly port: number = 8192;

  public readonly token: string;

  public readonly protocolVersion: number = 2;

  public serviceName: string;

  public readonly debug: boolean = false;

  constructor(options: VotifierClientOptions) {
    this.token = options.token;
    this.serviceName = options.serviceName;
    this.host = options.host;
    if (options.port) this.port = options.port;
    if (options.protocol) this.protocolVersion = options.protocol;
    if (options.debug) this.debug = options.debug;
  }

  public sendVote(vote: VoteOptions) {
    return new Promise<void>((resolve, reject) => {
      const socket = createConnection(this.port, this.host);
      socket.setTimeout(5000, () => {
        socket.destroy();
        handleError(new Error('Connection timeout'));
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
          return handleError(new Error('Not a v2 protocol server'));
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
          return handleError(new Error('Message too large'));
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
          return handleError(new Error('Failed to parse response'));
        }

        if (this.debug) console.log('[S->C] Response:', response);

        socket.removeAllListeners('data');
        socket.removeAllListeners('close');
        socket.end();

        if (response.status === 'ok') {
          resolve();
        } else if (response.status === 'error') {
          const err = new Error(response.error);
          err.name = response.cause;
          handleError(err);
        } else {
          handleError(new Error('Unknown response'));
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
      socket.once('error', handleError);
      socket.once('close', () => {
        handleError(new Error('Connection closed before response'));
      });
    });
  }
}
