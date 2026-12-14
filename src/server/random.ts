import { randomBytes } from 'node:crypto';

/**
 * 130 random bits in base 32, like NuVotifier's `new BigInteger(130, random).toString(32)`.
 * Used for both tokens and challenges.
 */
export function randomBase32(): string {
  // 17 bytes = 136 bits; drop 6 to keep 130.
  return (BigInt('0x' + randomBytes(17).toString('hex')) >> 6n).toString(32);
}
