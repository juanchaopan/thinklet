import { describe, expect, it } from 'vitest';
import { CONSENT_VERSION, logoutResponseSchema } from './auth.js';

describe('CONSENT_VERSION', () => {
  it('names the current version of the legal agreements', () => {
    expect(CONSENT_VERSION).toBe('2026-12-26');
  });
});

describe('logoutResponseSchema', () => {
  it('carries the address to sign out of Logto at', () => {
    const body = { endSessionUrl: 'https://example.logto.app/oidc/session/end?client_id=abc' };

    expect(logoutResponseSchema.parse(body)).toEqual(body);
  });

  it('rejects a value that is not an address', () => {
    expect(logoutResponseSchema.safeParse({ endSessionUrl: 'not a url' }).success).toBe(false);
  });
});
