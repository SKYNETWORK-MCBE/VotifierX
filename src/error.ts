/** Base class of every error thrown or emitted by VotifierX. */
export class VotifierError extends Error {
  /** Server side: address of the peer that sent the rejected vote. */
  public remoteAddress?: string;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = this.constructor.name;
  }
}

/** The peer did not follow the Votifier v2 protocol. */
export class ProtocolError extends VotifierError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

// ---- Server side: why a vote was rejected ----

export class InvalidChallengeError extends VotifierError {
  constructor(message: string = 'Challenge is not valid') {
    super(message);
  }
}

export class UnknownServiceError extends VotifierError {
  constructor(serviceName: string) {
    super(`Unknown service '${serviceName}'`);
  }
}

export class InvalidSignatureError extends VotifierError {
  constructor(message: string = 'Signature is not valid (invalid token?)') {
    super(message);
  }
}

// ---- Client side ----

/** Could not reach the server, or the connection broke before the response. `cause` holds the socket error, if any. */
export class ConnectionError extends VotifierError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

/** The server did not answer in time. */
export class TimeoutError extends ConnectionError {
  constructor(message: string = 'Connection timeout') {
    super(message);
  }
}

/** The server answered with an error and did not accept the vote. */
export class VoteRejectedError extends VotifierError {
  /** Error name sent by the server, e.g. `InvalidSignatureError` or `UnknownServiceError`. */
  public readonly reason: string;

  constructor(reason: string, message: string) {
    super(message);
    this.reason = reason;
  }
}
