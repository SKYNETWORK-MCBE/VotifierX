import { readFile, writeFile } from 'node:fs/promises';
import { randomBase32 } from './random';

type MaybePromise<T> = T | Promise<T>;

export interface TokenStoreInitResult {
  /**
   * `true` if the store was newly created on this start (first run).
   * Only then does the server generate a `default` token and save it with `set`.
   */
  created: boolean;
}

/**
 * Where the server looks up the token of each voting service.
 */
export interface TokenStore {
  /**
   * Called once by `VotifierServer#start()` before listening.
   * Return `{ created: true }` when the store was newly created, so that the server
   * generates a `default` token. A `default` token that was removed on purpose is never
   * generated again, because `created` is only true on the first run.
   */
  init?(): MaybePromise<TokenStoreInitResult | void>;

  /** Returns the token for `serviceName`, or `undefined` / `null` if there is none. */
  get(serviceName: string): MaybePromise<string | null | undefined>;

  /** Saves a token. Read-only stores may leave it out. */
  set?(serviceName: string, token: string): MaybePromise<void>;
}

/**
 * Generates a new token: 130 random bits in base 32, the same format as NuVotifier.
 */
export function generateToken(): string {
  return randomBase32();
}

/**
 * Keeps tokens in a JSON file of `{ [serviceName]: token }`.
 * The file is read on `init()` and created as `{}` if it does not exist.
 */
export class FileTokenStore implements TokenStore {
  private tokens = new Map<string, string>();

  private writing: Promise<void> = Promise.resolve();

  constructor(public readonly path: string = 'tokens.json') {}

  public async init(): Promise<TokenStoreInitResult> {
    let file: string;
    try {
      file = await readFile(this.path, 'utf-8');
    } catch (error: any) {
      if (error?.code !== 'ENOENT') throw error;
      this.tokens = new Map();
      await this.write();
      return { created: true };
    }
    this.tokens = new Map(Object.entries(JSON.parse(file)));
    return { created: false };
  }

  public get(serviceName: string): string | undefined {
    return this.tokens.get(serviceName);
  }

  public set(serviceName: string, token: string): Promise<void> {
    this.tokens.set(serviceName, token);
    return this.write();
  }

  private write(): Promise<void> {
    // Serialize writes so that concurrent `set` calls never interleave on disk.
    const data = JSON.stringify(Object.fromEntries(this.tokens), null, 2);
    const result = this.writing.then(() => writeFile(this.path, data));
    this.writing = result.catch(() => {});
    return result;
  }
}

/**
 * Keeps tokens in memory only. Nothing is generated or persisted.
 */
export class MemoryTokenStore implements TokenStore {
  private readonly tokens: Map<string, string>;

  constructor(tokens: Record<string, string> = {}) {
    this.tokens = new Map(Object.entries(tokens));
  }

  public get(serviceName: string): string | undefined {
    return this.tokens.get(serviceName);
  }

  public set(serviceName: string, token: string): void {
    this.tokens.set(serviceName, token);
  }
}
