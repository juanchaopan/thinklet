import { UNLOCK_CODE_ALPHABET, UNLOCK_CODE_LENGTH } from '@thinklet/contracts';
import {
  buildUnlockUrl,
  generateUnlockCode,
  hashUnlockCode,
  hintOfUnlockCode,
} from './unlock-code.js';

describe('unlock-code helpers', () => {
  it('generates 16-character codes strictly from UNLOCK_CODE_ALPHABET', () => {
    const alphabet = new Set(UNLOCK_CODE_ALPHABET);
    const seen = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      const code = generateUnlockCode();
      expect(code).toHaveLength(UNLOCK_CODE_LENGTH);
      for (const char of code) {
        expect(alphabet.has(char)).toBe(true);
      }
      seen.add(code);
    }
    expect(seen.size).toBe(100);
  });

  it('hashes normalized codes into 64 lowercase hex characters deterministically', () => {
    const digest = hashUnlockCode('23456789ABCDEFGH');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(hashUnlockCode('23456789ABCDEFGH')).toBe(digest);
    expect(hashUnlockCode('23456789ABCDEFGJ')).not.toBe(digest);
  });

  it('extracts the last 4 characters as the reconciliation hint', () => {
    expect(hintOfUnlockCode('23456789ABCDEFGH')).toBe('EFGH');
  });

  it('builds the hyphen-grouped unlock landing URL from appOrigin and normalized code', () => {
    expect(buildUnlockUrl('https://thinklet.example', '23456789ABCDEFGH')).toBe(
      'https://thinklet.example/unlock/2345-6789-ABCD-EFGH',
    );
  });
});
