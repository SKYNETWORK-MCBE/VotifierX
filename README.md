English | [日本語](README_ja.md)

# VotifierX

[![npm](https://img.shields.io/npm/v/votifier-x)](https://www.npmjs.com/package/votifier-x)

A simple [Votifier](https://github.com/NuVotifier/NuVotifier) implementation in TypeScript. Including standalone server and client of Votifier v2 protocol.

## Installation

```bash
npm install votifier-x
```

## Usage

### Server

```typescript
import { VotifierServer } from 'votifier-x';

const server = new VotifierServer({
  port: 8192, // optional, default is 8192
  tokenPath: 'path/to/tokens.json', // optional, default is 'tokens.json'
});

server.on('vote', (vote) => {
  console.log(`Received vote from ${vote.username} at ${vote.address}`);
});

// A vote was rejected: malformed packet, invalid signature, unknown service, etc.
server.on('voteError', (error) => {
  console.warn('Rejected a vote:', error.message);
});

// Emitted when the `default` token is generated on the first start.
server.on('tokenGenerated', ({ serviceName, token }) => {
  console.log(`Generated the ${serviceName} token: ${token}`);
});

await server.start();
```

### Client

```typescript
import { VotifierClient } from 'votifier-x';

const client = new VotifierClient({
  host: '0.0.0.0',
  port: 8192,
  token: 'your-token',
  serviceName: 'your-service-name',
});

await client.sendVote({
  username: 'username',
  address: 'address',
});
```

`sendVote` rejects with one of these errors, all subclasses of `VotifierError`:

| Error               | When                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| `VoteRejectedError` | The server refused the vote. `reason` is the error name it sent, e.g. `InvalidSignatureError`.    |
| `ConnectionError`   | The server could not be reached or closed the connection. `cause` holds the socket error, if any. |
| `TimeoutError`      | The server did not answer in time. A subclass of `ConnectionError`.                               |
| `ProtocolError`     | The server does not speak Votifier v2.                                                            |

## Tokens Configuration (`tokens.json`)

The server uses a `tokens.json` file to authenticate incoming votes from different voting lists. It is a simple key-value JSON object where keys are the `serviceName` and values are the corresponding token strings.

```json
{
  "default": "auto-generated-token-string",
  "your-service-name": "another-token-here"
}
```

If the specified `tokenPath` file does not exist when the server starts, the server will automatically generate a new configuration file containing a single `default` token and emit the `tokenGenerated` event. You will need to provide this token when you register your server on a voting list.

A vote whose `serviceName` has no token of its own is checked against the `default` token. The `default` token is only generated on the first start: if you remove it, it is not generated again.

`await server.start()` rejects if the server cannot listen (e.g. the port is in use). Errors after that are emitted as `error`.

## Custom Token Storage

Pass `tokens` to keep tokens somewhere else than a JSON file. A plain object is kept in memory:

```typescript
const server = new VotifierServer({
  tokens: { 'your-service-name': 'your-token' },
});
```

Or implement `TokenStore` to read tokens from a database, Redis, Workers KV, and so on. Only `get` is required. `get` may return `null`, so a Workers KV namespace fits as it is:

```typescript
import { generateToken, type TokenStore } from 'votifier-x';

const kvStore = (kv: KVNamespace, prefix = 'votifier:'): TokenStore => ({
  get: (serviceName) => kv.get(prefix + serviceName),
  set: (serviceName, token) => kv.put(prefix + serviceName, token),
});

// Issue a token for a new voting list
await kvStore(env.TOKENS).set('your-service-name', generateToken());
```

| Method                    | Required | Description                                                                                                                                                |
| ------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get(serviceName)`        | yes      | Returns the token, or `undefined` / `null` if there is none.                                                                                               |
| `set(serviceName, token)` | no       | Saves a token. Leave it out for a read-only store.                                                                                                         |
| `init()`                  | no       | Called once by `start()`. Return `{ created: true }` when the store was newly created, and the server generates a `default` token and saves it with `set`. |

## Acknowledgements

- [NuVotifier](https://github.com/NuVotifier/NuVotifier)
- [Votifier(original)](https://github.com/vexsoftware/votifier)
- [votifier2-js](https://github.com/NuVotifier/votifier2-js) Votifier v2 implementation in JavaScript
