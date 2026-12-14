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
