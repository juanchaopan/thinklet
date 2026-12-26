import { Logger } from '@nestjs/common';
import {
  IdentityProviderError,
  LOGTO_TOKEN_PATH,
  LOGTO_USERS_PATH,
  LogtoManagement,
  MANAGEMENT_TIMEOUT_MS,
} from './logto-management.js';

const ENDPOINT = 'https://logto.example';
const M2M_APP_ID = 'm2m-app-id-1';
const M2M_APP_SECRET = 'm2m-app-secret-1';
const TOKEN = 'management-token-1';

interface Call {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: string | undefined;
  redirect: RequestRedirect | undefined;
}

type Answer =
  { status: number; body?: unknown } | { status: number; text: string } | 'hang' | 'unreachable';

const TOKEN_ANSWER: Answer = {
  status: 200,
  body: { access_token: TOKEN, expires_in: 3600, token_type: 'Bearer', scope: 'all' },
};
const DELETED_ANSWER: Answer = { status: 204 };

function answerToResponse(answer: Answer, signal?: AbortSignal | null): Promise<Response> {
  if (answer === 'unreachable') {
    return Promise.reject(new TypeError('fetch failed'));
  }
  if (answer === 'hang') {
    return new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener('abort', () => {
        reject(signal.reason as Error);
      });
    });
  }
  if ('text' in answer) {
    return Promise.resolve(new Response(answer.text, { status: answer.status }));
  }
  return Promise.resolve(
    answer.body === undefined
      ? new Response(null, { status: answer.status })
      : Response.json(answer.body, { status: answer.status }),
  );
}

function stubFetch(answers: { token?: Answer; delete?: Answer }) {
  const calls: Call[] = [];
  const stub = ((input: URL, init?: RequestInit) => {
    const url = input.href;
    calls.push({
      url,
      method: init?.method,
      headers: init?.headers as Record<string, string>,
      body:
        init?.body instanceof URLSearchParams
          ? init.body.toString()
          : (init?.body as string | undefined),
      redirect: init?.redirect,
    });
    const answer =
      (url.endsWith(LOGTO_TOKEN_PATH) ? answers.token : answers.delete) ?? DELETED_ANSWER;
    return answerToResponse(answer, init?.signal);
  }) as typeof fetch;
  return { calls, stub };
}

function client(
  fetchStub: typeof fetch,
  options: { timeoutMs?: number; managementResource?: string } = {},
): LogtoManagement {
  return new LogtoManagement({
    endpoint: ENDPOINT,
    m2mAppId: M2M_APP_ID,
    m2mAppSecret: M2M_APP_SECRET,
    fetch: fetchStub,
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.managementResource === undefined
      ? {}
      : { managementResource: options.managementResource }),
  });
}

describe('LogtoManagement', () => {
  let logged: unknown[][];

  beforeEach(() => {
    logged = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((...args: unknown[]) => {
      logged.push(args);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests a fresh M2M token with Basic auth, then deletes the encoded user id with Bearer auth', async () => {
    const { calls, stub } = stubFetch({ token: TOKEN_ANSWER });

    await client(stub).deleteUser('user/with space?1');

    const expectedBasic = Buffer.from(`${M2M_APP_ID}:${M2M_APP_SECRET}`, 'utf8').toString('base64');
    expect(calls).toEqual([
      {
        url: `${ENDPOINT}${LOGTO_TOKEN_PATH}`,
        method: 'POST',
        headers: {
          authorization: `Basic ${expectedBasic}`,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          resource: `${ENDPOINT}/api`,
          scope: 'all',
        }).toString(),
        redirect: 'error',
      },
      {
        url: `${ENDPOINT}${LOGTO_USERS_PATH}/${encodeURIComponent('user/with space?1')}`,
        method: 'DELETE',
        headers: {
          authorization: `Bearer ${TOKEN}`,
        },
        body: undefined,
        redirect: 'error',
      },
    ]);
    expect(logged).toEqual([]);
  });

  it('uses a custom managementResource when provided', async () => {
    const { calls, stub } = stubFetch({ token: TOKEN_ANSWER });
    const customResource = 'https://default.logto.app/api';

    await client(stub, { managementResource: customResource }).deleteUser('user-1');

    expect(calls[0]?.url).toBe(`${ENDPOINT}${LOGTO_TOKEN_PATH}`);
    expect(calls[0]?.body).toBe(
      new URLSearchParams({
        grant_type: 'client_credentials',
        resource: customResource,
        scope: 'all',
      }).toString(),
    );
  });

  it('requests a new token for every deletion', async () => {
    const { calls, stub } = stubFetch({ token: TOKEN_ANSWER });
    const management = client(stub);

    await management.deleteUser('user-1');
    await management.deleteUser('user-2');

    expect(calls.map(({ method, url }) => `${method} ${url.slice(ENDPOINT.length)}`)).toEqual([
      `POST ${LOGTO_TOKEN_PATH}`,
      `DELETE ${LOGTO_USERS_PATH}/user-1`,
      `POST ${LOGTO_TOKEN_PATH}`,
      `DELETE ${LOGTO_USERS_PATH}/user-2`,
    ]);
  });

  it.each([
    ['an error status', { status: 401, body: { error: 'invalid_client' } }],
    ['no access_token', { status: 200, body: {} }],
    ['an empty access_token', { status: 200, body: { access_token: '' } }],
    ['a body that is not JSON', { status: 502, text: '<html>Bad gateway</html>' }],
  ] as const)('fails without deleting when the token request gets %s', async (_case, answer) => {
    const { calls, stub } = stubFetch({ token: answer });

    await expect(client(stub).deleteUser('user-1')).rejects.toThrow(IdentityProviderError);

    expect(calls).toHaveLength(1);
  });

  it.each([
    ['500', { status: 500, body: { message: 'boom' } }],
    ['404', { status: 404, body: { code: 'entity.not_exists' } }],
    ['403', { status: 403, text: 'forbidden' }],
  ] as const)('fails when the deletion gets HTTP %s', async (_case, answer) => {
    const { stub } = stubFetch({ token: TOKEN_ANSWER, delete: answer });

    await expect(client(stub).deleteUser('user-1')).rejects.toMatchObject({
      step: 'delete',
      reason: `status ${answer.status}`,
    });
  });

  it('fails when Logto cannot be reached', async () => {
    const { stub } = stubFetch({ token: 'unreachable' });

    await expect(client(stub).deleteUser('user-1')).rejects.toMatchObject({
      step: 'token',
      reason: 'unreachable',
    });
  });

  it.each(['token', 'delete'] as const)(
    'gives up on a %s call that does not answer in time',
    async (step) => {
      const { stub } = stubFetch(
        step === 'token' ? { token: 'hang' } : { token: TOKEN_ANSWER, delete: 'hang' },
      );

      await expect(client(stub, { timeoutMs: 50 }).deleteUser('user-1')).rejects.toMatchObject({
        step,
        reason: 'timeout',
      });
    },
  );

  it.each([
    ['times out', new DOMException('The operation timed out', 'TimeoutError'), 'timeout'],
    ['aborts', new DOMException('The operation was aborted', 'AbortError'), 'unreachable'],
  ] as const)(
    'reports %s when reading the token response body fails instead of HTTP 200',
    async (_case, bodyError, expectedReason) => {
      const stub = (() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.reject(bodyError),
        } as unknown as Response)) as typeof fetch;

      await expect(client(stub).deleteUser('user-1')).rejects.toMatchObject({
        step: 'token',
        reason: expectedReason,
      });
    },
  );

  it('waits ten seconds for each call by default', () => {
    expect(MANAGEMENT_TIMEOUT_MS).toBe(10_000);
  });

  it('logs a failure with step, reason and HTTP status only, never the token, secret or response body', async () => {
    const { stub } = stubFetch({
      token: TOKEN_ANSWER,
      delete: {
        status: 403,
        body: { message: `bad ${TOKEN} ${M2M_APP_SECRET}` },
      },
    });

    await expect(client(stub).deleteUser('user-1')).rejects.toThrow(IdentityProviderError);

    expect(logged).toEqual([
      [{ step: 'delete', reason: 'status 403', status: 403 }, 'Logto management API failed'],
    ]);
    const text = JSON.stringify(logged);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain(M2M_APP_SECRET);
  });

  it('names the step and what went wrong in its error, and no secret', async () => {
    const { stub } = stubFetch({ token: { status: 401, body: { error: 'invalid_client' } } });

    const error = await client(stub)
      .deleteUser('user-1')
      .catch((failure: unknown) => failure);

    expect(error).toBeInstanceOf(IdentityProviderError);
    expect((error as Error).message).toBe('Logto management API failed at token: status 401');
  });
});
