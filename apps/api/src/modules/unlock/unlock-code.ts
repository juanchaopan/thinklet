import { createHash, randomInt } from 'node:crypto';
import { formatUnlockCode, UNLOCK_CODE_ALPHABET, UNLOCK_CODE_LENGTH } from '@thinklet/contracts';

/** Generates one 16-character unlock code uniformly from `UNLOCK_CODE_ALPHABET`. */
export function generateUnlockCode(): string {
  let code = '';
  for (let i = 0; i < UNLOCK_CODE_LENGTH; i += 1) {
    code += UNLOCK_CODE_ALPHABET[randomInt(0, UNLOCK_CODE_ALPHABET.length)];
  }
  return code;
}

/** Returns the 64-character lowercase SHA-256 hex digest of a normalized unlock code. */
export function hashUnlockCode(normalized: string): string {
  return createHash('sha256').update(normalized).digest('hex');
}

/** Returns the trailing 4 characters of a normalized unlock code for ops reconciliation. */
export function hintOfUnlockCode(normalized: string): string {
  return normalized.slice(-4);
}

/** Builds the direct web unlock landing URL for a normalized unlock code. */
export function buildUnlockUrl(appOrigin: string, normalized: string): string {
  return `${appOrigin}/unlock/${formatUnlockCode(normalized)}`;
}
