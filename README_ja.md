[English](README.md) | 日本語

# VotifierX

[![npm](https://img.shields.io/npm/v/votifier-x)](https://www.npmjs.com/package/votifier-x)

TypeScriptによるシンプルな[Votifier](https://github.com/NuVotifier/NuVotifier)の実装です。Votifier v2プロトコルのスタンドアロンサーバーおよびクライアントを含みます。

## インストール

```bash
npm install votifier-x
```

## 使い方

### サーバー

```typescript
import { VotifierServer } from 'votifier-x';

const server = new VotifierServer({
  port: 8192, // オプション、デフォルトは 8192
  tokenPath: 'path/to/tokens.json', // オプション、デフォルトは 'tokens.json'
});

server.on('vote', (vote) => {
  console.log(`${vote.username} が ${vote.address} から投票しました！`);
});

// 投票を拒否したときに発行されます（不正なパケット、署名の不一致、不明なサービスなど）
server.on('voteError', (error) => {
  console.warn('投票を拒否しました:', error.message);
});

// 初回起動時に `default` トークンが生成されると発行されます
server.on('tokenGenerated', ({ serviceName, token }) => {
  console.log(`${serviceName} トークンを生成しました: ${token}`);
});

await server.start();
```

### クライアント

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

`sendVote` は失敗すると、次のいずれかのエラーで reject します。どれも `VotifierError` のサブクラスです。

| エラー              | 発生する場面                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `VoteRejectedError` | サーバーが投票を拒否しました。`reason` にはサーバーが返したエラー名（`InvalidSignatureError` など）が入ります。 |
| `ConnectionError`   | サーバーに接続できないか、接続が切れました。`cause` にはソケットのエラーが入ります（ある場合）。                |
| `TimeoutError`      | サーバーが時間内に応答しませんでした。`ConnectionError` のサブクラスです。                                      |
| `ProtocolError`     | サーバーが Votifier v2 に対応していません。                                                                     |

## トークンの仕様 (`tokens.json`)

サーバーは異なる投票サイトからの投票を認証するために `tokens.json` ファイルを使用します。これはキーが `serviceName` (サービス名)、値が対応するトークン文字列となる単純なキーバリュー型のJSONオブジェクトです。

```json
{
  "default": "auto-generated-token-string",
  "your-service-name": "another-token-here"
}
```

サーバーの起動時に指定された `tokenPath` のファイルが存在しない場合、サーバーは自動的に新しい設定ファイルを生成し、`default` トークンを1つ発行して `tokenGenerated` イベントを発行します。このトークンは、投票サイトにサーバーを登録する際に必要になります。

`serviceName` に対応するトークンがない投票は、`default` トークンで検証されます。`default` トークンが生成されるのは初回起動時だけです。削除した場合、再び生成されることはありません。

`await server.start()` は、待ち受けを開始できなかった場合（ポートが使用中など）に失敗します。それ以降に起きたエラーは `error` イベントとして発行されます。

## トークンの保存先を変更する

`tokens` を渡すと、JSONファイル以外にトークンを保存できます。オブジェクトを渡した場合はメモリ上で保持します。

```typescript
const server = new VotifierServer({
  tokens: { 'your-service-name': 'your-token' },
});
```

`TokenStore` を実装すれば、データベースや Redis、Workers KV などからトークンを読み込めます。必須なのは `get` だけです。`get` は `null` を返してもよいので、Workers KV はそのまま組み込めます。

```typescript
import { generateToken, type TokenStore } from 'votifier-x';

const kvStore = (kv: KVNamespace, prefix = 'votifier:'): TokenStore => ({
  get: (serviceName) => kv.get(prefix + serviceName),
  set: (serviceName, token) => kv.put(prefix + serviceName, token),
});

// 新しい投票サイト用のトークンを発行する
await kvStore(env.TOKENS).set('your-service-name', generateToken());
```

| メソッド                  | 必須   | 説明                                                                                                                                                      |
| ------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get(serviceName)`        | はい   | トークンを返します。なければ `undefined` か `null` を返します。                                                                                           |
| `set(serviceName, token)` | いいえ | トークンを保存します。読み取り専用の保存先では省略できます。                                                                                              |
| `init()`                  | いいえ | `start()` から一度だけ呼ばれます。保存先を新しく作成したときに `{ created: true }` を返すと、サーバーが `default` トークンを生成して `set` で保存します。 |

## 謝辞

- [NuVotifier](https://github.com/NuVotifier/NuVotifier)
- [Votifier(original)](https://github.com/vexsoftware/votifier)
- [votifier2-js](https://github.com/NuVotifier/votifier2-js) Votifier v2 のJavaScript実装
