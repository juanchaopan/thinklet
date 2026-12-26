import { createHmac } from 'node:crypto';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/environment.js';
import type { ApiError } from '../errors/api-error.js';
import {
  LOGTO_WEBHOOK_SIGNATURE_HEADER,
  LogtoWebhookGuard,
  matchesSecret,
  verifyLogtoSignature,
} from './logto-webhook.guard.js';

const SIGNING_KEY = 'webhook-signing-key-of-the-tests';
const PAYLOAD = Buffer.from(JSON.stringify({ event: 'User.Deleted', data: { id: 'user-1' } }));
const VALID_SIGNATURE = createHmac('sha256', SIGNING_KEY).update(PAYLOAD).digest('hex');

function contextWith(
  headers: Record<string, string | string[]>,
  rawBody: Buffer | undefined,
): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers, rawBody }) }),
  } as unknown as ExecutionContext;
}

const guard = new LogtoWebhookGuard({
  get: () => SIGNING_KEY,
} as unknown as ConfigService<Environment, true>);

describe('matchesSecret', () => {
  it('matches the secret itself', () => {
    expect(matchesSecret(SIGNING_KEY, SIGNING_KEY)).toBe(true);
  });

  it.each([
    ['no value', undefined],
    ['an empty value', ''],
    ['a value one character short', SIGNING_KEY.slice(0, -1)],
    ['a value one character long', `${SIGNING_KEY}x`],
    ['the secret in another case', SIGNING_KEY.toUpperCase()],
    ['the secret with spaces around', ` ${SIGNING_KEY} `],
    ['the header sent twice', [SIGNING_KEY, SIGNING_KEY]],
  ])('refuses %s', (_case, value) => {
    expect(matchesSecret(value, SIGNING_KEY)).toBe(false);
  });
});

describe('verifyLogtoSignature', () => {
  it('accepts the exact lowercase HMAC-SHA256 hex digest of rawBody', () => {
    expect(verifyLogtoSignature(PAYLOAD, VALID_SIGNATURE, SIGNING_KEY)).toBe(true);
  });

  it.each([
    ['missing rawBody', undefined, VALID_SIGNATURE],
    ['tampered rawBody', Buffer.from(`${PAYLOAD.toString('utf8')} `), VALID_SIGNATURE],
    ['missing signature', PAYLOAD, undefined],
    ['empty signature', PAYLOAD, ''],
    ['uppercase signature', PAYLOAD, VALID_SIGNATURE.toUpperCase()],
    ['truncated signature', PAYLOAD, VALID_SIGNATURE.slice(0, -1)],
    ['wrong signature of the same length', PAYLOAD, '0'.repeat(64)],
    ['duplicated header', PAYLOAD, [VALID_SIGNATURE, VALID_SIGNATURE]],
  ])('refuses %s', (_case, rawBody, signature) => {
    expect(verifyLogtoSignature(rawBody, signature, SIGNING_KEY)).toBe(false);
  });
});

describe('LogtoWebhookGuard', () => {
  it('verifies the signature from the logto-signature-sha-256 header', () => {
    expect(LOGTO_WEBHOOK_SIGNATURE_HEADER).toBe('logto-signature-sha-256');
    expect(
      guard.canActivate(
        contextWith({ [LOGTO_WEBHOOK_SIGNATURE_HEADER]: VALID_SIGNATURE }, PAYLOAD),
      ),
    ).toBe(true);
  });

  it.each([
    ['without the header', {}, PAYLOAD],
    ['with a wrong signature', { [LOGTO_WEBHOOK_SIGNATURE_HEADER]: '0'.repeat(64) }, PAYLOAD],
    ['with the signing key itself', { [LOGTO_WEBHOOK_SIGNATURE_HEADER]: SIGNING_KEY }, PAYLOAD],
    ['with the signature in another header', { 'x-logto-signature': VALID_SIGNATURE }, PAYLOAD],
    ['without rawBody', { [LOGTO_WEBHOOK_SIGNATURE_HEADER]: VALID_SIGNATURE }, undefined],
  ])('refuses a notification %s with 401 unauthenticated', (_case, headers, rawBody) => {
    expect(() => guard.canActivate(contextWith(headers, rawBody))).toThrow(
      expect.objectContaining({ code: 'unauthenticated', status: 401 }) as ApiError,
    );
  });
});
