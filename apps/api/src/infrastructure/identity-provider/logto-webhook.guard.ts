import {
  HttpStatus,
  Injectable,
  type CanActivate,
  type ExecutionContext,
  type RawBodyRequest,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Environment } from '../config/environment.js';
import { ApiError } from '../errors/api-error.js';

/**
 * The request header Logto's webhook carries its HMAC-SHA256 hex digest in,
 * in Node's lower case.
 */
export const LOGTO_WEBHOOK_SIGNATURE_HEADER = 'logto-signature-sha-256';

/**
 * Whether the header's value equals the expected secret, compared in constant
 * time using UTF-8 buffers and `timingSafeEqual`. When byte lengths differ, a
 * dummy comparison against the expected buffer runs before returning false. A
 * missing header, or one sent more than once, never matches.
 */
export function matchesSecret(value: string | string[] | undefined, secret: string): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const expected = Buffer.from(secret, 'utf8');
  const candidate = Buffer.from(value, 'utf8');
  if (candidate.length !== expected.length) {
    timingSafeEqual(expected, expected);
    return false;
  }
  return timingSafeEqual(candidate, expected);
}

/**
 * Verifies Logto's `logto-signature-sha-256` HMAC-SHA256 signature over the
 * raw request body bytes in constant time. Rejects missing raw bodies,
 * non-string or duplicated headers, uppercase digests, and mismatched digests.
 */
export function verifyLogtoSignature(
  rawBody: Buffer | undefined,
  signature: string | string[] | undefined,
  signingKey: string,
): boolean {
  if (!Buffer.isBuffer(rawBody)) {
    return false;
  }
  const expected = createHmac('sha256', signingKey).update(rawBody).digest('hex');
  return matchesSecret(signature, expected);
}

/**
 * Lets Logto's webhook through only when `logto-signature-sha-256` matches
 * the HMAC-SHA256 digest of the raw request body with `LOGTO_WEBHOOK_SIGNING_KEY`;
 * anything else is rejected with 401 `unauthenticated` (`.docs/design/interfaces.md`,
 * "Logto 的通知").
 */
@Injectable()
export class LogtoWebhookGuard implements CanActivate {
  private readonly signingKey: string;

  constructor(config: ConfigService<Environment, true>) {
    this.signingKey = config.get('LOGTO_WEBHOOK_SIGNING_KEY', { infer: true });
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RawBodyRequest<Request>>();
    if (
      !verifyLogtoSignature(
        request.rawBody,
        request.headers[LOGTO_WEBHOOK_SIGNATURE_HEADER],
        this.signingKey,
      )
    ) {
      throw new ApiError('unauthenticated', HttpStatus.UNAUTHORIZED);
    }
    return true;
  }
}
