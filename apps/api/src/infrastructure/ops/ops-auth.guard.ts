import { HttpStatus, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { Environment } from '../config/environment.js';
import { ApiError } from '../errors/api-error.js';
import { matchesSecret } from '../identity-provider/authing-webhook.guard.js';
import { ClientIpHeader } from '../rate-limit/client-ip.js';
import { RateLimiter, type RateCounter } from '../rate-limit/rate-limiter.js';

/** Rate limit for failed `/api/ops/*` authentication attempts per client IP. */
export const OPS_AUTH_RATE_LIMIT: RateCounter = {
  name: 'ops-auth',
  limit: 10,
  windowSeconds: 15 * 60,
};

const BEARER_PREFIX = 'Bearer ';

/**
 * Extracts `<token>` from a single-space `Authorization: Bearer <token>` header;
 * returns undefined for missing, duplicated, empty, or malformed headers.
 */
export function extractBearerToken(header: string | string[] | undefined): string | undefined {
  if (typeof header !== 'string' || !header.startsWith(BEARER_PREFIX)) {
    return undefined;
  }
  const token = header.slice(BEARER_PREFIX.length);
  if (token.length === 0 || /\s/.test(token)) {
    return undefined;
  }
  return token;
}

function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'unauthenticated';
}

/**
 * Protects `/api/ops/*` routes (`.docs/design/interfaces.md`, "平台团队运维接口"):
 * sets `Cache-Control: no-store` on every response, returns 404 `not_found` when
 * `OPS_API_KEY` is unset, rate-limits failed attempts per client IP (10 per 15
 * minutes, releasing the slot on success and failing open when Redis is down),
 * and compares the Bearer token in constant time via SHA-256 digests.
 */
@Injectable()
export class OpsAuthGuard implements CanActivate {
  private readonly apiKey: string | undefined;

  constructor(
    config: ConfigService<Environment, true>,
    private readonly clientIp: ClientIpHeader,
    private readonly rateLimiter: RateLimiter,
  ) {
    this.apiKey = config.get('OPS_API_KEY', { infer: true });
  }

  canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');

    const expectedKey = this.apiKey;
    if (expectedKey === undefined) {
      throw new ApiError('not_found', HttpStatus.NOT_FOUND);
    }

    return this.rateLimiter.attempt(
      this.clientIp.read(request),
      [OPS_AUTH_RATE_LIMIT],
      () => {
        const token = extractBearerToken(request.headers.authorization);
        if (token === undefined || !matchesSecret(token, expectedKey)) {
          return Promise.reject(new ApiError('unauthenticated', HttpStatus.UNAUTHORIZED));
        }
        return Promise.resolve(true);
      },
      isUnauthenticated,
    );
  }
}
