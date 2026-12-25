import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/environment.js';
import { RateLimitedError, type ApiError } from '../errors/api-error.js';
import type { ClientIpHeader } from '../rate-limit/client-ip.js';
import type { FailurePredicate, RateCounter, RateLimiter } from '../rate-limit/rate-limiter.js';
import { extractBearerToken, OPS_AUTH_RATE_LIMIT, OpsAuthGuard } from './ops-auth.guard.js';

const OPS_KEY = 'ops-secret-key-for-unit-tests';

function contextWith(headers: Record<string, string | string[]>) {
  const responseHeaders = new Map<string, string>();
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
      getResponse: () => ({
        setHeader: (name: string, value: string) => responseHeaders.set(name, value),
      }),
    }),
  } as unknown as ExecutionContext;
  return { context, responseHeaders };
}

function createGuard(
  apiKey: string | undefined,
  clientIpValue: string | undefined = '203.0.113.5',
) {
  const attempt = vi.fn(
    async <T>(
      _ip: string | undefined,
      _counters: readonly RateCounter[],
      work: () => Promise<T>,
      isFailure: FailurePredicate,
    ): Promise<T> => {
      try {
        return await work();
      } catch (error) {
        isFailure(error);
        throw error;
      }
    },
  );
  const config = { get: () => apiKey } as unknown as ConfigService<Environment, true>;
  const clientIp = { read: vi.fn(() => clientIpValue) } as unknown as ClientIpHeader;
  const rateLimiter = { attempt } as unknown as RateLimiter;
  return { guard: new OpsAuthGuard(config, clientIp, rateLimiter), attempt, clientIp };
}

describe('extractBearerToken', () => {
  it('extracts a single-space Bearer token', () => {
    expect(extractBearerToken(`Bearer ${OPS_KEY}`)).toBe(OPS_KEY);
  });

  it.each([
    ['missing header', undefined],
    ['empty header', ''],
    ['wrong scheme', `Basic ${OPS_KEY}`],
    ['lowercase bearer', `bearer ${OPS_KEY}`],
    ['empty token', 'Bearer '],
    ['double space', `Bearer  ${OPS_KEY}`],
    ['trailing space', `Bearer ${OPS_KEY} `],
    ['duplicated header', [`Bearer ${OPS_KEY}`, `Bearer ${OPS_KEY}`]],
  ])('rejects %s', (_label, header) => {
    expect(extractBearerToken(header)).toBeUndefined();
  });
});

describe('OpsAuthGuard', () => {
  it('sets Cache-Control: no-store and throws 404 when OPS_API_KEY is unset', () => {
    const { guard, attempt } = createGuard(undefined);
    const { context, responseHeaders } = contextWith({ authorization: `Bearer ${OPS_KEY}` });

    expect(() => guard.canActivate(context)).toThrow(
      expect.objectContaining({ code: 'not_found', status: 404 }) as ApiError,
    );
    expect(responseHeaders.get('Cache-Control')).toBe('no-store');
    expect(attempt).not.toHaveBeenCalled();
  });

  it('allows a valid Bearer token, sets Cache-Control: no-store, and checks rate limit', async () => {
    const { guard, attempt } = createGuard(OPS_KEY, '198.51.100.10');
    const { context, responseHeaders } = contextWith({ authorization: `Bearer ${OPS_KEY}` });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(responseHeaders.get('Cache-Control')).toBe('no-store');
    expect(attempt).toHaveBeenCalledWith(
      '198.51.100.10',
      [OPS_AUTH_RATE_LIMIT],
      expect.any(Function),
      expect.any(Function),
    );
  });

  it.each([
    ['missing Authorization header', {}],
    ['wrong key', { authorization: 'Bearer wrong-ops-key-for-unit-tests' }],
    ['wrong length key', { authorization: `Bearer ${OPS_KEY}x` }],
    ['malformed prefix', { authorization: `Bearer  ${OPS_KEY}` }],
  ])('throws 401 unauthenticated and counts failure for %s', async (_label, headers) => {
    const { guard, attempt } = createGuard(OPS_KEY);
    const { context, responseHeaders } = contextWith(headers);

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      code: 'unauthenticated',
      status: 401,
    });
    expect(responseHeaders.get('Cache-Control')).toBe('no-store');
    const predicate = attempt.mock.calls[0][3];
    expect(predicate(new Error('other'))).toBe(false);
    await expect(guard.canActivate(context)).rejects.toSatisfy((error: unknown) =>
      predicate(error),
    );
  });

  it('propagates 429 rate_limited from RateLimiter', async () => {
    const { guard, attempt } = createGuard(OPS_KEY);
    attempt.mockRejectedValueOnce(new RateLimitedError(420));
    const { context, responseHeaders } = contextWith({ authorization: `Bearer ${OPS_KEY}` });

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      code: 'rate_limited',
      status: 429,
      retryAfterSeconds: 420,
    });
    expect(responseHeaders.get('Cache-Control')).toBe('no-store');
  });
});
