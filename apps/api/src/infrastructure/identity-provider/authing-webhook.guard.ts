import { HttpStatus, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import type { Environment } from '../config/environment.js';
import { ApiError } from '../errors/api-error.js';

/**
 * The request header Authing's webhook carries its secret in, in Node's
 * lower case. Authing sends the secret set with the webhook unchanged in
 * this header, with the user pool's id in `x-authing-userpool-id` beside it.
 */
export const AUTHING_WEBHOOK_SECRET_HEADER = 'x-authing-token';

/**
 * Whether the header's value is the secret, compared in constant time using
 * UTF-8 buffers and `timingSafeEqual`. When byte lengths differ, a dummy
 * comparison against the expected buffer runs before returning false. A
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
 * Lets Authing's webhook through only with AUTHING_WEBHOOK_SECRET in its
 * secret header; anything else is answered with 401 `unauthenticated`
 * before the body is read (`.docs/design/interfaces.md`, "Authing 的通知").
 */
@Injectable()
export class AuthingWebhookGuard implements CanActivate {
  private readonly secret: string;

  constructor(config: ConfigService<Environment, true>) {
    this.secret = config.get('AUTHING_WEBHOOK_SECRET', { infer: true });
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!matchesSecret(request.headers[AUTHING_WEBHOOK_SECRET_HEADER], this.secret)) {
      throw new ApiError('unauthenticated', HttpStatus.UNAUTHORIZED);
    }
    return true;
  }
}
