// Votifier v2 wire format. Internal: not exported from the package.

export const magicV2 = 0x733a;

export const protocolVersion = 2;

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
