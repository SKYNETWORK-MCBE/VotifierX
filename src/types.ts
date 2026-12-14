export interface VoteOptions {
  username: string;
  address: string;
  serviceName?: string;
  timestamp?: number;
  additionalData?: string | Buffer;
}

/** A verified vote, as reported by the server's `vote` event. */
export interface Vote {
  /** Name of the voting service that sent the vote. */
  serviceName: string;
  username: string;
  address: string;
  /** Time of the vote, as sent by the voting service (usually milliseconds since the epoch). */
  timestamp: number;
  /** Extra data sent with the vote, if any. */
  additionalData?: Buffer;
}

export interface VotifierPayload {
  serviceName: string;
  username: string;
  address: string;
  timestamp: number;
  challenge: string;
  additionalData?: string;
}

export interface VotifierMessage {
  payload: string;
  signature: string;
}

export type VotifierResponse =
  | {
      status: 'error';
      cause: string;
      error: string;
    }
  | {
      status: 'ok';
    };
