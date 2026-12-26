import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createSetupLogtoGhRunner,
  formatSetupLogtoSummary,
  loadLogtoSetupCredentials,
  LOGTO_APP_NAME,
  LOGTO_GOOGLE_CONNECTOR_ID,
  LOGTO_HOOK_NAME,
  normalizeLogtoEndpoint,
  parseLogtoSetupCredentials,
  parseSetupLogtoArgs,
  resolveSetupLogtoEnvPath,
  runSetupLogto,
  validateOidcDiscovery,
  type LogtoSetupCredentials,
  type SetupLogtoFetch,
  type SetupLogtoGhRunner,
} from './setup-logto.ts';

const TEST_ENDPOINT = 'https://tenant.logto.example';
const TEST_APP_ORIGIN = 'https://thinklet-web.vercel.app';
const TEST_M2M_ID = 'm2m-app-id-123';
const TEST_M2M_SECRET = 'super_secret_m2m_value_never_log';
const TEST_ACCESS_TOKEN = 'super_secret_access_token_never_log';
const TEST_CLIENT_ID = 'trad-app-id-456';
const TEST_CLIENT_SECRET = 'super_secret_client_value_never_log';
const TEST_HOOK_ID = 'hook-id-789';
const TEST_HOOK_KEY = 'super_secret_webhook_signing_key_1234';
const TEST_GOOGLE_ID = 'google-client-id-abc';
const TEST_GOOGLE_SECRET = 'super_secret_google_value_never_log';

const BASE_CREDENTIALS: LogtoSetupCredentials = {
  endpoint: TEST_ENDPOINT,
  m2mAppId: TEST_M2M_ID,
  m2mAppSecret: TEST_M2M_SECRET,
};

const GOOGLE_CREDENTIALS: LogtoSetupCredentials = {
  ...BASE_CREDENTIALS,
  googleOAuth: { clientId: TEST_GOOGLE_ID, clientSecret: TEST_GOOGLE_SECRET },
};

function validDiscovery(endpoint = TEST_ENDPOINT): Record<string, unknown> {
  return {
    issuer: `${endpoint}/oidc`,
    authorization_endpoint: `${endpoint}/oidc/auth`,
    token_endpoint: `${endpoint}/oidc/token`,
    jwks_uri: `${endpoint}/oidc/jwks`,
    end_session_endpoint: `${endpoint}/oidc/session/end`,
    userinfo_endpoint: `${endpoint}/oidc/me`,
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
  };
}

interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly path: string;
  readonly headers: Record<string, string>;
  readonly body?: string;
}

interface MockRouteResult {
  readonly status?: number;
  readonly body: unknown;
}

function toMockResponse(route: MockRouteResult): Promise<{
  readonly ok: boolean;
  readonly status: number;
  text(): Promise<string>;
}> {
  const status = route.status ?? 200;
  const text = typeof route.body === 'string' ? route.body : JSON.stringify(route.body);
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(text),
  });
}

function createRouteFetch(routes: Record<string, MockRouteResult>): {
  fetch: SetupLogtoFetch;
  requests: RecordedRequest[];
} {
  const requests: RecordedRequest[] = [];
  const fetch: SetupLogtoFetch = (input, init) => {
    const method = init?.method ?? 'GET';
    const path = new URL(input).pathname;
    requests.push({
      method,
      url: input,
      path,
      headers: init?.headers ?? {},
      ...(init?.body === undefined ? {} : { body: init.body }),
    });
    const route = routes[`${method} ${path}`];
    if (!route) {
      throw new Error(`Unexpected request: ${method} ${input}`);
    }
    return toMockResponse(route);
  };
  return { fetch, requests };
}

function defaultCreateRoutes(
  overrides: Record<string, MockRouteResult> = {},
): Record<string, MockRouteResult> {
  return {
    'POST /oidc/token': { body: { access_token: TEST_ACCESS_TOKEN } },
    'GET /api/applications': {
      body: [{ id: 'other', name: 'Other', type: 'MachineToMachine' }],
    },
    'POST /api/applications': { body: { id: TEST_CLIENT_ID, secret: TEST_CLIENT_SECRET } },
    'PATCH /api/sign-in-exp': { body: { ok: true } },
    'GET /api/hooks': { body: [] },
    'POST /api/hooks': { body: { id: TEST_HOOK_ID, signingKey: TEST_HOOK_KEY } },
    'GET /oidc/.well-known/openid-configuration': { body: validDiscovery() },
    ...overrides,
  };
}

function createMockGh(initialVars: Record<string, string> = {}): {
  gh: SetupLogtoGhRunner;
  variables: Array<{ target: string; name: string; value: string }>;
  secrets: Array<{ target: string; name: string; value: string }>;
} {
  const variables: Array<{ target: string; name: string; value: string }> = [];
  const secrets: Array<{ target: string; name: string; value: string }> = [];
  const gh: SetupLogtoGhRunner = {
    getVariable(_target, name) {
      return initialVars[name] ?? '';
    },
    setVariable(target, name, value) {
      variables.push({ target, name, value });
    },
    setSecret(target, name, value) {
      secrets.push({ target, name, value });
    },
  };
  return { gh, variables, secrets };
}

function findRequestJson(
  requests: readonly RecordedRequest[],
  method: string,
  path: string,
): Record<string, unknown> {
  const match = requests.find((req) => req.method === method && req.path === path);
  expect(match).toBeDefined();
  return JSON.parse(match?.body ?? '{}') as Record<string, unknown>;
}

function assertNoSecretsInText(text: string): void {
  for (const secret of [
    TEST_M2M_SECRET,
    TEST_ACCESS_TOKEN,
    TEST_CLIENT_SECRET,
    TEST_HOOK_KEY,
    TEST_GOOGLE_SECRET,
  ]) {
    expect(text).not.toContain(secret);
  }
}

describe('CLI argument parsing (parseSetupLogtoArgs)', () => {
  it('parses help flags with or without leading --', () => {
    expect(parseSetupLogtoArgs(['--help'])).toMatchObject({ kind: 'help' });
    expect(parseSetupLogtoArgs(['--', '-h'])).toMatchObject({ kind: 'help' });
  });

  it('parses target and optional flags and normalizes --app-origin and --management-resource', () => {
    expect(
      parseSetupLogtoArgs([
        '--',
        'staging',
        '--app-origin',
        'https://thinklet-web.vercel.app///',
        '--management-resource',
        'https://default.logto.app/api/',
        '--env-file',
        '.env.custom',
        '--skip-github',
      ]),
    ).toEqual({
      kind: 'run',
      target: 'staging',
      appOrigin: TEST_APP_ORIGIN,
      managementResource: 'https://default.logto.app/api',
      envFile: '.env.custom',
      skipGithub: true,
    });

    expect(parseSetupLogtoArgs(['production'])).toEqual({
      kind: 'run',
      target: 'production',
      skipGithub: false,
    });
  });

  it('rejects missing/extra positionals, invalid target, invalid origin/resource, and empty --env-file', () => {
    expect(() => parseSetupLogtoArgs([])).toThrow(/target/i);
    expect(() => parseSetupLogtoArgs(['staging', 'extra'])).toThrow(/target/i);
    expect(() => parseSetupLogtoArgs(['../escape'])).toThrow(/target/i);
    expect(() =>
      parseSetupLogtoArgs(['staging', '--app-origin', 'https://a.example/path']),
    ).toThrow(/plain origin/i);
    expect(() => parseSetupLogtoArgs(['staging', '--app-origin', 'ftp://a.example'])).toThrow(
      /http:/i,
    );
    expect(() =>
      parseSetupLogtoArgs(['staging', '--app-origin', 'https://user:pass@a.example']),
    ).toThrow(/credentials/i);
    expect(() => parseSetupLogtoArgs(['staging', '--management-resource', 'not-a-url'])).toThrow(
      /--management-resource/i,
    );
    expect(() => parseSetupLogtoArgs(['staging', '--env-file', '   '])).toThrow(/--env-file/i);
  });
});

describe('credentials resolution and loading', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'thinklet-setup-logto-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('resolves env file with priority --env-file > LOGTO_SETUP_ENV_FILE > .env.ops.local', () => {
    expect(resolveSetupLogtoEnvPath(tempDir)).toBe(join(tempDir, '.env.ops.local'));
    expect(resolveSetupLogtoEnvPath(tempDir, undefined, 'custom/from-env.env')).toBe(
      join(tempDir, 'custom', 'from-env.env'),
    );
    expect(resolveSetupLogtoEnvPath(tempDir, 'cli.env', 'custom/from-env.env')).toBe(
      join(tempDir, 'cli.env'),
    );
  });

  it('parses target-scoped LOGTO_* vars and optional Google OAuth credentials', () => {
    const raw = [
      `LOGTO_STAGING_ENDPOINT="${TEST_ENDPOINT}/"`,
      `LOGTO_STAGING_M2M_APP_ID=${TEST_M2M_ID}`,
      `LOGTO_STAGING_M2M_APP_SECRET='${TEST_M2M_SECRET}'`,
      `GOOGLE_OAUTH_CLIENT_ID=${TEST_GOOGLE_ID}`,
      `GOOGLE_OAUTH_CLIENT_SECRET=${TEST_GOOGLE_SECRET}`,
    ].join('\n');

    expect(parseLogtoSetupCredentials(raw, 'staging')).toEqual(GOOGLE_CREDENTIALS);
  });

  it('supports hyphenated target names, optional management resource, and omits partial Google OAuth', () => {
    const raw = [
      `LOGTO_PROD_CN_1_ENDPOINT=${TEST_ENDPOINT}/`,
      `LOGTO_PROD_CN_1_MANAGEMENT_RESOURCE=https://default.logto.app/api/`,
      `LOGTO_PROD_CN_1_M2M_APP_ID=${TEST_M2M_ID}`,
      `LOGTO_PROD_CN_1_M2M_APP_SECRET=${TEST_M2M_SECRET}`,
      `GOOGLE_OAUTH_CLIENT_ID=${TEST_GOOGLE_ID}`,
      `GOOGLE_OAUTH_CLIENT_SECRET=`,
    ].join('\n');

    expect(parseLogtoSetupCredentials(raw, 'prod-cn-1')).toEqual({
      endpoint: TEST_ENDPOINT,
      managementResource: 'https://default.logto.app/api',
      m2mAppId: TEST_M2M_ID,
      m2mAppSecret: TEST_M2M_SECRET,
    });
  });

  it('validates LOGTO_ENDPOINT as a strict origin, stripping only a trailing slash on root origin', () => {
    expect(normalizeLogtoEndpoint('https://tenant.logto.app/')).toBe('https://tenant.logto.app');
    expect(normalizeLogtoEndpoint('http://127.0.0.1:8090/')).toBe('http://127.0.0.1:8090');

    for (const invalid of [
      'https://tenant.logto.app/api',
      'https://tenant.logto.app/sub/',
      'https://tenant.logto.app?a=1',
      'https://tenant.logto.app#top',
      'https://tenant.logto.app:443',
      'HTTPS://TENANT.LOGTO.APP',
    ]) {
      expect(() => normalizeLogtoEndpoint(invalid)).toThrow(/LOGTO_ENDPOINT/i);
    }
  });

  it('rejects missing or invalid credentials without ever exposing secrets', () => {
    const cases = [
      `LOGTO_STAGING_M2M_APP_SECRET=${TEST_M2M_SECRET}\n`,
      `LOGTO_STAGING_ENDPOINT=not-a-url\nLOGTO_STAGING_M2M_APP_ID=${TEST_M2M_ID}\nLOGTO_STAGING_M2M_APP_SECRET=${TEST_M2M_SECRET}\n`,
    ];

    for (const content of cases) {
      let message = '';
      try {
        parseLogtoSetupCredentials(content, 'staging', '.env.ops.local');
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message.length).toBeGreaterThan(0);
      assertNoSecretsInText(message);
    }
  });

  it('loads credentials from disk and reports missing files cleanly', () => {
    const envPath = join(tempDir, '.env.ops.local');
    writeFileSync(
      envPath,
      [
        `LOGTO_STAGING_ENDPOINT=${TEST_ENDPOINT}`,
        `LOGTO_STAGING_M2M_APP_ID=${TEST_M2M_ID}`,
        `LOGTO_STAGING_M2M_APP_SECRET=${TEST_M2M_SECRET}`,
      ].join('\n'),
    );
    expect(loadLogtoSetupCredentials(envPath, 'staging')).toEqual(BASE_CREDENTIALS);
    expect(() => loadLogtoSetupCredentials(join(tempDir, 'missing.env'), 'staging')).toThrow(
      /not found/i,
    );
  });
});

describe('OIDC discovery validation', () => {
  it('accepts a valid discovery document', () => {
    expect(validateOidcDiscovery(validDiscovery(), TEST_ENDPOINT)).toBe(`${TEST_ENDPOINT}/oidc`);
  });

  it('rejects missing endpoints, mismatched issuer, or missing PKCE/auth methods', () => {
    expect(() => validateOidcDiscovery('not-an-object', TEST_ENDPOINT)).toThrow(/JSON object/i);

    const broken = {
      ...validDiscovery(),
      issuer: 'https://other.example/oidc',
      end_session_endpoint: '',
      code_challenge_methods_supported: ['plain'],
      token_endpoint_auth_methods_supported: ['client_secret_basic'],
    };
    expect(() => validateOidcDiscovery(broken, TEST_ENDPOINT)).toThrow(
      /issuer.*end_session_endpoint.*S256.*client_secret_post/i,
    );
  });
});

describe('GitHub CLI runner (createSetupLogtoGhRunner)', () => {
  it('passes variable and secret values strictly via stdin and never in CLI args', () => {
    const calls: Array<{ args: readonly string[]; input?: string }> = [];
    const runner = createSetupLogtoGhRunner('/repo', (args, input) => {
      calls.push({ args, ...(input === undefined ? {} : { input }) });
      if (args[0] === 'variable' && args[1] === 'get') {
        return { status: 0, stdout: `${TEST_APP_ORIGIN}\n`, error: undefined };
      }
      return { status: 0, stdout: '', error: undefined };
    });

    expect(runner.getVariable('staging', 'APP_ORIGIN')).toBe(TEST_APP_ORIGIN);
    runner.setVariable('staging', 'OIDC_ISSUER', `${TEST_ENDPOINT}/oidc`);
    runner.setSecret('staging', 'OIDC_CLIENT_SECRET', TEST_CLIENT_SECRET);

    expect(calls).toEqual([
      { args: ['variable', 'get', 'APP_ORIGIN', '--env', 'staging'] },
      {
        args: ['variable', 'set', 'OIDC_ISSUER', '--env', 'staging'],
        input: `${TEST_ENDPOINT}/oidc`,
      },
      {
        args: ['secret', 'set', 'OIDC_CLIENT_SECRET', '--env', 'staging'],
        input: TEST_CLIENT_SECRET,
      },
    ]);
    for (const call of calls) {
      expect(call.args.join(' ')).not.toContain(TEST_CLIENT_SECRET);
    }
  });

  it('fails without leaking secret values when gh exits non-zero or fails to spawn', () => {
    const nonZeroRunner = createSetupLogtoGhRunner('/repo', () => ({
      status: 1,
      stdout: '',
      error: undefined,
    }));
    let errMsg = '';
    try {
      nonZeroRunner.setSecret('staging', 'OIDC_CLIENT_SECRET', TEST_CLIENT_SECRET);
    } catch (error) {
      errMsg = error instanceof Error ? error.message : String(error);
    }
    expect(errMsg).toContain('gh secret set OIDC_CLIENT_SECRET --env staging');
    assertNoSecretsInText(errMsg);

    const spawnErrRunner = createSetupLogtoGhRunner('/repo', () => ({
      status: null,
      stdout: '',
      error: new Error('ENOENT'),
    }));
    expect(() => spawnErrRunner.getVariable('staging', 'APP_ORIGIN')).toThrow(/ENOENT/);
  });
});

function existingAppRoutes(
  overrides: Record<string, MockRouteResult> = {},
): Record<string, MockRouteResult> {
  return defaultCreateRoutes({
    'GET /api/applications': {
      body: [{ id: TEST_CLIENT_ID, name: LOGTO_APP_NAME, type: 'Traditional' }],
    },
    [`PATCH /api/applications/${TEST_CLIENT_ID}`]: { body: { id: TEST_CLIENT_ID } },
    ...overrides,
  });
}

describe('runSetupLogto end-to-end flows', () => {
  it('creates app, configures sign-in experience without Google, creates webhook, verifies discovery, and syncs GitHub', async () => {
    const { fetch, requests } = createRouteFetch(defaultCreateRoutes());
    const { gh, variables, secrets } = createMockGh({ APP_ORIGIN: `${TEST_APP_ORIGIN}/` });

    const summary = await runSetupLogto(
      { kind: 'run', target: 'staging', skipGithub: false },
      BASE_CREDENTIALS,
      { fetch, gh },
    );

    expect(summary).toEqual({
      target: 'staging',
      endpoint: TEST_ENDPOINT,
      appOrigin: TEST_APP_ORIGIN,
      issuer: `${TEST_ENDPOINT}/oidc`,
      clientId: TEST_CLIENT_ID,
      applicationAction: 'created',
      hookId: TEST_HOOK_ID,
      hookAction: 'created',
      googleConnectorAction: 'skipped',
      githubSynced: true,
    });

    const tokenReq = requests[0];
    const expectedBasic = Buffer.from(`${TEST_M2M_ID}:${TEST_M2M_SECRET}`).toString('base64');
    expect(tokenReq?.headers['Authorization']).toBe(`Basic ${expectedBasic}`);
    expect(tokenReq?.body).toBe(
      `grant_type=client_credentials&resource=${encodeURIComponent(`${TEST_ENDPOINT}/api`)}&scope=all`,
    );

    expect(findRequestJson(requests, 'POST', '/api/applications')).toEqual({
      name: LOGTO_APP_NAME,
      type: 'Traditional',
      oidcClientMetadata: {
        redirectUris: [`${TEST_APP_ORIGIN}/api/auth/callback`],
        postLogoutRedirectUris: [`${TEST_APP_ORIGIN}/`],
      },
    });

    const sie = findRequestJson(requests, 'PATCH', '/api/sign-in-exp');
    expect(sie['languageInfo']).toEqual({ autoDetect: false, fallbackLanguage: 'zh-CN' });
    expect(sie['signInMode']).toBe('SignInAndRegister');
    expect(sie['signUp']).toEqual({ identifiers: ['email'], password: true, verify: true });
    expect(sie['signIn']).toEqual({
      methods: [
        { identifier: 'email', password: true, verificationCode: false, isPasswordPrimary: true },
      ],
    });
    expect(sie['termsOfUseUrl']).toBe(`${TEST_APP_ORIGIN}/legal/terms`);
    expect(sie['privacyPolicyUrl']).toBe(`${TEST_APP_ORIGIN}/legal/privacy`);
    expect(sie['agreeToTermsPolicy']).toBe('ManualRegistrationOnly');
    expect(sie['socialSignInConnectorTargets']).toEqual([]);

    expect(findRequestJson(requests, 'POST', '/api/hooks')).toEqual({
      name: LOGTO_HOOK_NAME,
      events: ['User.Deleted'],
      config: { url: `${TEST_APP_ORIGIN}/api/webhooks/logto` },
      enabled: true,
    });

    expect(variables).toEqual([
      { target: 'staging', name: 'OIDC_ISSUER', value: `${TEST_ENDPOINT}/oidc` },
      { target: 'staging', name: 'OIDC_CLIENT_ID', value: TEST_CLIENT_ID },
      { target: 'staging', name: 'LOGTO_ENDPOINT', value: TEST_ENDPOINT },
      { target: 'staging', name: 'LOGTO_M2M_APP_ID', value: TEST_M2M_ID },
    ]);
    expect(secrets).toEqual([
      { target: 'staging', name: 'OIDC_CLIENT_SECRET', value: TEST_CLIENT_SECRET },
      { target: 'staging', name: 'LOGTO_M2M_APP_SECRET', value: TEST_M2M_SECRET },
      { target: 'staging', name: 'LOGTO_WEBHOOK_SIGNING_KEY', value: TEST_HOOK_KEY },
    ]);

    const formatted = formatSetupLogtoSummary(summary);
    expect(formatted).toContain(TEST_CLIENT_ID);
    expect(formatted).toContain('synced variables');
    assertNoSecretsInText(formatted);
    assertNoSecretsInText(JSON.stringify(summary));
  });

  it('uses explicit managementResource for token requests and syncs LOGTO_MANAGEMENT_RESOURCE to GitHub', async () => {
    const customResource = 'https://default.logto.app/api';
    const { fetch, requests } = createRouteFetch(defaultCreateRoutes());
    const { gh, variables } = createMockGh({ APP_ORIGIN: TEST_APP_ORIGIN });

    const summary = await runSetupLogto(
      {
        kind: 'run',
        target: 'staging',
        managementResource: customResource,
        skipGithub: false,
      },
      { ...BASE_CREDENTIALS, managementResource: 'https://ignored.logto.app/api' },
      { fetch, gh },
    );

    expect(summary.managementResource).toBe(customResource);
    expect(requests[0]?.body).toBe(
      `grant_type=client_credentials&resource=${encodeURIComponent(customResource)}&scope=all`,
    );
    expect(variables).toContainEqual({
      target: 'staging',
      name: 'LOGTO_MANAGEMENT_RESOURCE',
      value: customResource,
    });
    expect(formatSetupLogtoSummary(summary)).toContain('LOGTO_MANAGEMENT_RESOURCE');
  });

  it('updates existing app via /secrets fallback, creates Google connector, updates hook, and skips GitHub', async () => {
    const { fetch, requests } = createRouteFetch(
      existingAppRoutes({
        [`GET /api/applications/${TEST_CLIENT_ID}`]: { body: { id: TEST_CLIENT_ID } },
        [`GET /api/applications/${TEST_CLIENT_ID}/secrets`]: {
          body: [
            { value: 'expired_secret', expiresAt: Date.now() - 60_000 },
            { value: TEST_CLIENT_SECRET, expiresAt: null },
          ],
        },
        'GET /api/connectors': { body: [] },
        'POST /api/connectors': { body: { id: 'conn-google-1' } },
        'GET /api/hooks': {
          body: [
            {
              id: TEST_HOOK_ID,
              name: LOGTO_HOOK_NAME,
              signingKey: TEST_HOOK_KEY,
              config: { url: 'https://old.example/api/webhooks/logto', retries: 3 },
            },
          ],
        },
        [`PATCH /api/hooks/${TEST_HOOK_ID}`]: { body: { id: TEST_HOOK_ID } },
      }),
    );

    const summary = await runSetupLogto(
      { kind: 'run', target: 'staging', appOrigin: TEST_APP_ORIGIN, skipGithub: true },
      GOOGLE_CREDENTIALS,
      { fetch },
    );

    expect(summary).toMatchObject({
      applicationAction: 'updated',
      hookAction: 'updated',
      googleConnectorAction: 'created',
      githubSynced: false,
    });
    expect(findRequestJson(requests, 'POST', '/api/connectors')).toEqual({
      connectorId: LOGTO_GOOGLE_CONNECTOR_ID,
      config: { clientId: TEST_GOOGLE_ID, clientSecret: TEST_GOOGLE_SECRET },
    });
    expect(findRequestJson(requests, 'PATCH', '/api/sign-in-exp')).toMatchObject({
      socialSignInConnectorTargets: ['google'],
    });
    expect(findRequestJson(requests, 'PATCH', `/api/hooks/${TEST_HOOK_ID}`)).toEqual({
      events: ['User.Deleted'],
      config: { retries: 3, url: `${TEST_APP_ORIGIN}/api/webhooks/logto` },
      enabled: true,
    });
    expect(formatSetupLogtoSummary(summary)).toContain('skipped (--skip-github)');
  });

  it('updates an existing Google connector and resolves app secret from GET /api/applications/:id', async () => {
    const { fetch, requests } = createRouteFetch(
      existingAppRoutes({
        [`GET /api/applications/${TEST_CLIENT_ID}`]: {
          body: { id: TEST_CLIENT_ID, secret: TEST_CLIENT_SECRET },
        },
        'GET /api/connectors': {
          body: [{ id: 'conn-1', connectorId: LOGTO_GOOGLE_CONNECTOR_ID, target: 'google' }],
        },
        'PATCH /api/connectors/conn-1': { body: { id: 'conn-1' } },
      }),
    );

    const summary = await runSetupLogto(
      { kind: 'run', target: 'staging', appOrigin: TEST_APP_ORIGIN, skipGithub: true },
      GOOGLE_CREDENTIALS,
      { fetch },
    );

    expect(summary.googleConnectorAction).toBe('updated');
    expect(findRequestJson(requests, 'PATCH', '/api/connectors/conn-1')).toEqual({
      config: { clientId: TEST_GOOGLE_ID, clientSecret: TEST_GOOGLE_SECRET },
    });
  });

  it('aborts on short webhook signingKey or Logto HTTP errors without leaking secrets or syncing GitHub', async () => {
    const { gh, variables, secrets } = createMockGh({ APP_ORIGIN: TEST_APP_ORIGIN });

    const shortKeyFetch = createRouteFetch(
      defaultCreateRoutes({
        'POST /api/hooks': { body: { id: TEST_HOOK_ID, signingKey: 'too-short' } },
      }),
    ).fetch;

    await expect(
      runSetupLogto({ kind: 'run', target: 'staging', skipGithub: false }, BASE_CREDENTIALS, {
        fetch: shortKeyFetch,
        gh,
      }),
    ).rejects.toThrow(/signingKey/i);
    expect(variables).toEqual([]);
    expect(secrets).toEqual([]);

    const errorFetch = createRouteFetch({
      'POST /oidc/token': {
        status: 401,
        body: { code: 'oidc.invalid_client', detail: TEST_M2M_SECRET },
      },
    }).fetch;

    let errorMessage = '';
    try {
      await runSetupLogto(
        { kind: 'run', target: 'staging', appOrigin: TEST_APP_ORIGIN, skipGithub: true },
        BASE_CREDENTIALS,
        { fetch: errorFetch },
      );
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error);
    }
    expect(errorMessage).toContain('HTTP 401');
    expect(errorMessage).toContain('oidc.invalid_client');
    assertNoSecretsInText(errorMessage);
  });

  it('fails when application has no active secret or discovery validation fails before GitHub sync', async () => {
    const { gh, variables, secrets } = createMockGh({ APP_ORIGIN: TEST_APP_ORIGIN });

    const noSecretFetch = createRouteFetch(
      defaultCreateRoutes({
        'POST /api/applications': { body: { id: TEST_CLIENT_ID } },
        [`GET /api/applications/${TEST_CLIENT_ID}`]: { body: { id: TEST_CLIENT_ID } },
        [`GET /api/applications/${TEST_CLIENT_ID}/secrets`]: { body: [] },
      }),
    ).fetch;

    await expect(
      runSetupLogto(
        { kind: 'run', target: 'staging', appOrigin: TEST_APP_ORIGIN, skipGithub: true },
        BASE_CREDENTIALS,
        { fetch: noSecretFetch },
      ),
    ).rejects.toThrow(/no active client secret/i);

    const badDiscoveryFetch = createRouteFetch(
      defaultCreateRoutes({
        'GET /oidc/.well-known/openid-configuration': {
          body: { ...validDiscovery(), code_challenge_methods_supported: [] },
        },
      }),
    ).fetch;

    await expect(
      runSetupLogto({ kind: 'run', target: 'staging', skipGithub: false }, BASE_CREDENTIALS, {
        fetch: badDiscoveryFetch,
        gh,
      }),
    ).rejects.toThrow(/S256/);
    expect(variables).toEqual([]);
    expect(secrets).toEqual([]);
  });
});
