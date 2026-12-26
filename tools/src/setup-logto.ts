import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { parseEnvFile, validateTarget } from './publish-content.ts';

/** Display name of the Traditional Web OIDC application managed in Logto. */
export const LOGTO_APP_NAME = '好奇星球';

/** Display name of the `User.Deleted` webhook managed in Logto. */
export const LOGTO_HOOK_NAME = 'thinklet-user-deleted';

/** Built-in Logto connector factory id for Google OAuth. */
export const LOGTO_GOOGLE_CONNECTOR_ID = 'google-universal';

/** Default per-request HTTP timeout for Logto API and discovery calls. */
export const LOGTO_REQUEST_TIMEOUT_MS = 15_000;

/** Minimum acceptable length for the Logto webhook HMAC signing key. */
export const MIN_WEBHOOK_SIGNING_KEY_LENGTH = 16;

/** Default uncommitted local env file read when neither `--env-file` nor `LOGTO_SETUP_ENV_FILE` is set. */
export const DEFAULT_LOGTO_SETUP_ENV_FILE = '.env.ops.local';

/** Parsed CLI arguments for `tools/bin/setup-logto.ts`. */
export type ParsedSetupLogtoArgs =
  | { readonly kind: 'help'; readonly usage: string }
  | {
      readonly kind: 'run';
      readonly target: string;
      readonly appOrigin?: string;
      readonly managementResource?: string;
      readonly envFile?: string;
      readonly skipGithub: boolean;
    };

/** Executable subset of parsed CLI arguments. */
export type SetupLogtoRunOptions = Exclude<ParsedSetupLogtoArgs, { readonly kind: 'help' }>;

/** Optional Google OAuth credentials used to configure the `google-universal` social connector. */
export interface LogtoGoogleOAuthConfig {
  readonly clientId: string;
  readonly clientSecret: string;
}

/** Logto M2M and optional Google OAuth credentials loaded from an uncommitted local env file. */
export interface LogtoSetupCredentials {
  readonly endpoint: string;
  readonly managementResource?: string;
  readonly m2mAppId: string;
  readonly m2mAppSecret: string;
  readonly googleOAuth?: LogtoGoogleOAuthConfig;
}

/** Minimal fetch interface used for Logto Management API and OIDC discovery requests. */
export type SetupLogtoFetch = (
  input: string,
  init?: {
    readonly method?: string;
    readonly headers?: Record<string, string>;
    readonly body?: string;
    readonly signal?: AbortSignal;
  },
) => Promise<{
  readonly ok: boolean;
  readonly status: number;
  text(): Promise<string>;
}>;

/** Injectable runner for GitHub CLI environment variable and secret operations. */
export interface SetupLogtoGhRunner {
  getVariable(target: string, name: string): string;
  setVariable(target: string, name: string, value: string): void;
  setSecret(target: string, name: string, value: string): void;
}

/** Injectable dependencies for `runSetupLogto`. */
export interface SetupLogtoDeps {
  readonly fetch?: SetupLogtoFetch;
  readonly gh?: SetupLogtoGhRunner;
  readonly timeoutMs?: number;
}

/** Non-sensitive summary returned after configuring a Logto tenant. */
export interface SetupLogtoSummary {
  readonly target: string;
  readonly endpoint: string;
  readonly managementResource?: string;
  readonly appOrigin: string;
  readonly issuer: string;
  readonly clientId: string;
  readonly applicationAction: 'created' | 'updated';
  readonly hookId: string;
  readonly hookAction: 'created' | 'updated';
  readonly googleConnectorAction: 'created' | 'updated' | 'skipped';
  readonly githubSynced: boolean;
}

interface LogtoApiContext {
  readonly endpoint: string;
  readonly accessToken: string;
  readonly fetch: SetupLogtoFetch;
  readonly timeoutMs: number;
}

interface LogtoApplicationRecord {
  readonly id: string;
  readonly name?: string;
  readonly type?: string;
  readonly secret?: string;
}

interface LogtoApplicationSecretRecord {
  readonly value?: string;
  readonly expiresAt?: number | null;
}

interface LogtoConnectorRecord {
  readonly id: string;
  readonly connectorId?: string;
  readonly target?: string;
}

interface LogtoHookRecord {
  readonly id: string;
  readonly name?: string;
  readonly signingKey?: string;
  readonly config?: Record<string, unknown>;
}

const REQUIRED_DISCOVERY_ENDPOINTS = [
  'authorization_endpoint',
  'token_endpoint',
  'jwks_uri',
  'end_session_endpoint',
  'userinfo_endpoint',
] as const;

/** Returns CLI usage text for `task setup-logto`. */
export function formatSetupLogtoUsage(): string {
  return [
    'Usage: pnpm exec task setup-logto -- <target> [--app-origin <url>] [--management-resource <url>] [--env-file <path>] [--skip-github] [--help]',
    '',
    'Options:',
    '  --app-origin <url>           Application origin (defaults to GitHub env variable APP_ORIGIN)',
    '  --management-resource <url>  Management API resource URI (defaults to <endpoint>/api)',
    '  --env-file <path>            Credentials env file (defaults to LOGTO_SETUP_ENV_FILE or .env.ops.local)',
    '  --skip-github                Configure Logto and verify OIDC discovery without syncing GitHub env',
    '  -h, --help                   Show this usage message',
  ].join('\n');
}

function parseHttpUrl(raw: string, label: string): URL {
  const cleaned = raw.trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(cleaned);
  } catch {
    throw new Error(`Invalid ${label}: must be a valid http:// or https:// URL.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Invalid ${label}: must use http: or https:.`);
  }
  if (url.search !== '' || url.hash !== '' || url.username !== '' || url.password !== '') {
    throw new Error(`Invalid ${label}: must not contain query, hash or embedded credentials.`);
  }
  return url;
}

/** Validates and normalizes an application origin (`http://` or `https://` with no path). */
export function normalizeAppOrigin(raw: string, label = 'APP_ORIGIN'): string {
  const url = parseHttpUrl(raw, label);
  if (url.pathname !== '/') {
    throw new Error(`Invalid ${label}: must be a plain origin without a path.`);
  }
  return url.origin;
}

/** Validates and normalizes a Logto root endpoint (strict origin, stripping only trailing slashes). */
export function normalizeLogtoEndpoint(raw: string, label = 'LOGTO_ENDPOINT'): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  const url = parseHttpUrl(trimmed, label);
  if (url.origin !== trimmed) {
    throw new Error(
      `Invalid ${label}: must be a plain origin such as https://tenant.logto.app with no path, query, hash, default port or uppercase host.`,
    );
  }
  return url.origin;
}

/** Validates and normalizes an optional Logto Management API resource URI. */
export function normalizeManagementResource(
  raw: string,
  label = 'LOGTO_MANAGEMENT_RESOURCE',
): string {
  const url = parseHttpUrl(raw, label);
  return url.pathname === '/' ? url.origin : `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

function parseOptionalFlag<K extends string>(
  raw: string | undefined,
  key: K,
  normalize: (value: string) => string,
): Partial<Record<K, string>> {
  return raw === undefined ? {} : ({ [key]: normalize(raw) } as Partial<Record<K, string>>);
}

function normalizeEnvFileFlag(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '') {
    throw new Error('Flag --env-file must not be empty.');
  }
  return trimmed;
}

/** Parses CLI arguments for `setup-logto`. */
export function parseSetupLogtoArgs(argv: readonly string[]): ParsedSetupLogtoArgs {
  const normalized = argv[0] === '--' ? argv.slice(1) : [...argv];
  const { values, positionals } = parseArgs({
    args: normalized,
    options: {
      'app-origin': { type: 'string' },
      'management-resource': { type: 'string' },
      'env-file': { type: 'string' },
      'skip-github': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: true,
    allowPositionals: true,
  });

  if (values.help) {
    return { kind: 'help', usage: formatSetupLogtoUsage() };
  }
  if (positionals.length !== 1) {
    throw new Error(`Expected exactly one <target> argument.\n\n${formatSetupLogtoUsage()}`);
  }

  return {
    kind: 'run',
    target: validateTarget(positionals[0]),
    ...parseOptionalFlag(values['app-origin'], 'appOrigin', (v) =>
      normalizeAppOrigin(v, '--app-origin'),
    ),
    ...parseOptionalFlag(values['management-resource'], 'managementResource', (v) =>
      normalizeManagementResource(v, '--management-resource'),
    ),
    ...parseOptionalFlag(values['env-file'], 'envFile', normalizeEnvFileFlag),
    skipGithub: values['skip-github'],
  };
}

/** Resolves the credentials env file path (`--env-file` > `LOGTO_SETUP_ENV_FILE` > `.env.ops.local`). */
export function resolveSetupLogtoEnvPath(
  repoRoot: string,
  cliEnvFile?: string,
  envOverride?: string,
): string {
  const chosen = cliEnvFile?.trim() || envOverride?.trim() || DEFAULT_LOGTO_SETUP_ENV_FILE;
  return resolve(repoRoot, chosen);
}

function targetEnvPrefix(target: string): string {
  return validateTarget(target).toUpperCase().replaceAll('-', '_');
}

function readEnvValue(values: Record<string, string>, key: string): string {
  return (values[key] || '').trim();
}

function parseOptionalGoogleOAuth(
  values: Record<string, string>,
): LogtoGoogleOAuthConfig | undefined {
  const clientId = readEnvValue(values, 'GOOGLE_OAUTH_CLIENT_ID');
  const clientSecret = readEnvValue(values, 'GOOGLE_OAUTH_CLIENT_SECRET');
  if (clientId === '' || clientSecret === '') return undefined;
  return { clientId, clientSecret };
}

/**
 * Parses `LOGTO_<UPPER_TARGET>_*` and optional `GOOGLE_OAUTH_*` credentials from dotenv text.
 * Error messages name only missing or malformed keys and never expose secret values.
 */
export function parseLogtoSetupCredentials(
  content: string,
  target: string,
  sourceLabel?: string,
): LogtoSetupCredentials {
  const upper = targetEnvPrefix(target);
  const endpointKey = `LOGTO_${upper}_ENDPOINT`;
  const resourceKey = `LOGTO_${upper}_MANAGEMENT_RESOURCE`;
  const appIdKey = `LOGTO_${upper}_M2M_APP_ID`;
  const appSecretKey = `LOGTO_${upper}_M2M_APP_SECRET`;

  const values = parseEnvFile(content);
  const requiredKeys = [endpointKey, appIdKey, appSecretKey] as const;
  const missing = requiredKeys.filter((key) => readEnvValue(values, key) === '');
  if (missing.length > 0) {
    const suffix = sourceLabel ? ` in ${sourceLabel}` : '';
    throw new Error(`Missing required variable(s)${suffix}: ${missing.join(', ')}`);
  }

  const endpoint = normalizeLogtoEndpoint(readEnvValue(values, endpointKey), endpointKey);
  const rawResource = readEnvValue(values, resourceKey);
  const managementResource =
    rawResource === '' ? undefined : normalizeManagementResource(rawResource, resourceKey);
  const m2mAppId = readEnvValue(values, appIdKey);
  const m2mAppSecret = readEnvValue(values, appSecretKey);
  const googleOAuth = parseOptionalGoogleOAuth(values);

  return {
    endpoint,
    ...(managementResource === undefined ? {} : { managementResource }),
    m2mAppId,
    m2mAppSecret,
    ...(googleOAuth === undefined ? {} : { googleOAuth }),
  };
}

/** Reads and validates Logto setup credentials from disk without exposing secret values. */
export function loadLogtoSetupCredentials(filePath: string, target: string): LogtoSetupCredentials {
  const upper = targetEnvPrefix(target);
  if (!existsSync(filePath)) {
    throw new Error(
      `Logto setup env file not found: ${filePath}. Create this uncommitted file with LOGTO_${upper}_ENDPOINT, LOGTO_${upper}_M2M_APP_ID and LOGTO_${upper}_M2M_APP_SECRET.`,
    );
  }
  return parseLogtoSetupCredentials(readFileSync(filePath, 'utf8'), target, filePath);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function extractSafeErrorCode(bodyText: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (!isRecord(parsed)) return undefined;
    return nonEmptyString(parsed['code']) ?? nonEmptyString(parsed['error']);
  } catch {
    return undefined;
  }
}

async function requestJson(options: {
  readonly fetch: SetupLogtoFetch;
  readonly url: string;
  readonly method: string;
  readonly label: string;
  readonly headers?: Record<string, string>;
  readonly body?: string;
  readonly timeoutMs: number;
}): Promise<unknown> {
  const response = await options.fetch(options.url, {
    method: options.method,
    ...(options.headers === undefined ? {} : { headers: options.headers }),
    ...(options.body === undefined ? {} : { body: options.body }),
    signal: AbortSignal.timeout(options.timeoutMs),
  });
  const bodyText = await response.text();
  if (!response.ok) {
    const code = extractSafeErrorCode(bodyText);
    const codePart = code ? ` (${code})` : '';
    throw new Error(`Logto ${options.label} failed with HTTP ${response.status}${codePart}.`);
  }
  try {
    return JSON.parse(bodyText) as unknown;
  } catch {
    throw new Error(`Logto ${options.label} returned invalid JSON.`);
  }
}

function callManagementApi(
  ctx: LogtoApiContext,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  payload?: unknown,
): Promise<unknown> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${ctx.accessToken}`,
    Accept: 'application/json',
  };
  let body: string | undefined;
  if (payload !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(payload);
  }
  return requestJson({
    fetch: ctx.fetch,
    url: `${ctx.endpoint}${path}`,
    method,
    label: `${method} ${path}`,
    headers,
    ...(body === undefined ? {} : { body }),
    timeoutMs: ctx.timeoutMs,
  });
}

async function fetchManagementToken(
  credentials: LogtoSetupCredentials,
  managementResource: string | undefined,
  fetch: SetupLogtoFetch,
  timeoutMs: number,
): Promise<string> {
  const basic = Buffer.from(`${credentials.m2mAppId}:${credentials.m2mAppSecret}`).toString(
    'base64',
  );
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    resource: managementResource ?? `${credentials.endpoint}/api`,
    scope: 'all',
  }).toString();

  const data = await requestJson({
    fetch,
    url: `${credentials.endpoint}/oidc/token`,
    method: 'POST',
    label: 'POST /oidc/token',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body,
    timeoutMs,
  });

  const token = isRecord(data) ? nonEmptyString(data['access_token']) : undefined;
  if (!token) {
    throw new Error('Logto POST /oidc/token response did not contain an access_token.');
  }
  return token;
}

function parseApplicationRecord(raw: unknown, label: string): LogtoApplicationRecord {
  if (!isRecord(raw)) {
    throw new Error(`Logto ${label} returned a non-object application payload.`);
  }
  const id = nonEmptyString(raw['id']);
  if (!id) {
    throw new Error(`Logto ${label} response is missing application id.`);
  }
  const name = nonEmptyString(raw['name']);
  const type = nonEmptyString(raw['type']);
  const secret = nonEmptyString(raw['secret']);
  return {
    id,
    ...(name === undefined ? {} : { name }),
    ...(type === undefined ? {} : { type }),
    ...(secret === undefined ? {} : { secret }),
  };
}

function findActiveSecret(rawSecrets: unknown): string | undefined {
  if (!Array.isArray(rawSecrets)) return undefined;
  const now = Date.now();
  for (const item of rawSecrets) {
    if (!isRecord(item)) continue;
    const record = item as LogtoApplicationSecretRecord;
    const value = nonEmptyString(record.value);
    const notExpired =
      record.expiresAt === undefined ||
      record.expiresAt === null ||
      (typeof record.expiresAt === 'number' && record.expiresAt > now);
    if (value && notExpired) {
      return value;
    }
  }
  return undefined;
}

async function resolveApplicationSecret(
  ctx: LogtoApiContext,
  appId: string,
  candidates: ReadonlyArray<string | undefined>,
): Promise<string> {
  for (const candidate of candidates) {
    if (candidate) return candidate;
  }

  const encodedId = encodeURIComponent(appId);
  const detail = await callManagementApi(ctx, 'GET', `/api/applications/${encodedId}`);
  const detailSecret = isRecord(detail) ? nonEmptyString(detail['secret']) : undefined;
  if (detailSecret) return detailSecret;

  const secrets = await callManagementApi(ctx, 'GET', `/api/applications/${encodedId}/secrets`);
  const activeSecret = findActiveSecret(secrets);
  if (!activeSecret) {
    throw new Error(`Logto application ${appId} has no active client secret.`);
  }
  return activeSecret;
}

async function upsertApplication(
  ctx: LogtoApiContext,
  appOrigin: string,
): Promise<{
  readonly id: string;
  readonly secret: string;
  readonly action: 'created' | 'updated';
}> {
  const oidcClientMetadata = {
    redirectUris: [`${appOrigin}/api/auth/callback`],
    postLogoutRedirectUris: [`${appOrigin}/`],
  };

  const listed = await callManagementApi(ctx, 'GET', '/api/applications');
  if (!Array.isArray(listed)) {
    throw new Error('Logto GET /api/applications did not return an array.');
  }

  const existing = listed
    .filter(isRecord)
    .map((item) => parseApplicationRecord(item, 'GET /api/applications'))
    .find((app) => app.name === LOGTO_APP_NAME && app.type === 'Traditional');

  if (existing) {
    const rawUpdated = await callManagementApi(
      ctx,
      'PATCH',
      `/api/applications/${encodeURIComponent(existing.id)}`,
      { oidcClientMetadata },
    );
    const updated = parseApplicationRecord(rawUpdated, 'PATCH /api/applications/:id');
    const secret = await resolveApplicationSecret(ctx, existing.id, [
      updated.secret,
      existing.secret,
    ]);
    return { id: existing.id, secret, action: 'updated' };
  }

  const rawCreated = await callManagementApi(ctx, 'POST', '/api/applications', {
    name: LOGTO_APP_NAME,
    type: 'Traditional',
    oidcClientMetadata,
  });
  const created = parseApplicationRecord(rawCreated, 'POST /api/applications');
  const secret = await resolveApplicationSecret(ctx, created.id, [created.secret]);
  return { id: created.id, secret, action: 'created' };
}

function parseConnectorRecord(raw: Record<string, unknown>): LogtoConnectorRecord | undefined {
  const id = nonEmptyString(raw['id']);
  if (!id) return undefined;
  const connectorId = nonEmptyString(raw['connectorId']);
  const target = nonEmptyString(raw['target']);
  return {
    id,
    ...(connectorId === undefined ? {} : { connectorId }),
    ...(target === undefined ? {} : { target }),
  };
}

async function upsertGoogleConnector(
  ctx: LogtoApiContext,
  googleOAuth: LogtoGoogleOAuthConfig,
): Promise<'created' | 'updated'> {
  const listed = await callManagementApi(ctx, 'GET', '/api/connectors');
  if (!Array.isArray(listed)) {
    throw new Error('Logto GET /api/connectors did not return an array.');
  }
  const existing = listed
    .filter(isRecord)
    .map(parseConnectorRecord)
    .find(
      (connector): connector is LogtoConnectorRecord =>
        connector !== undefined &&
        (connector.connectorId === LOGTO_GOOGLE_CONNECTOR_ID || connector.target === 'google'),
    );

  const config = {
    clientId: googleOAuth.clientId,
    clientSecret: googleOAuth.clientSecret,
  };
  if (existing) {
    await callManagementApi(ctx, 'PATCH', `/api/connectors/${encodeURIComponent(existing.id)}`, {
      config,
    });
    return 'updated';
  }
  await callManagementApi(ctx, 'POST', '/api/connectors', {
    connectorId: LOGTO_GOOGLE_CONNECTOR_ID,
    config,
  });
  return 'created';
}

async function updateSignInExperience(
  ctx: LogtoApiContext,
  appOrigin: string,
  enableGoogle: boolean,
): Promise<void> {
  await callManagementApi(ctx, 'PATCH', '/api/sign-in-exp', {
    languageInfo: { autoDetect: false, fallbackLanguage: 'zh-CN' },
    signInMode: 'SignInAndRegister',
    signUp: { identifiers: ['email'], password: true, verify: true },
    signIn: {
      methods: [
        {
          identifier: 'email',
          password: true,
          verificationCode: false,
          isPasswordPrimary: true,
        },
      ],
    },
    termsOfUseUrl: `${appOrigin}/legal/terms`,
    privacyPolicyUrl: `${appOrigin}/legal/privacy`,
    agreeToTermsPolicy: 'ManualRegistrationOnly',
    socialSignInConnectorTargets: enableGoogle ? ['google'] : [],
  });
}

function parseHookRecord(raw: unknown, label: string): LogtoHookRecord {
  if (!isRecord(raw)) {
    throw new Error(`Logto ${label} returned a non-object webhook payload.`);
  }
  const id = nonEmptyString(raw['id']);
  if (!id) {
    throw new Error(`Logto ${label} response is missing webhook id.`);
  }
  const name = nonEmptyString(raw['name']);
  const signingKey = nonEmptyString(raw['signingKey']);
  const config = isRecord(raw['config']) ? raw['config'] : undefined;
  return {
    id,
    ...(name === undefined ? {} : { name }),
    ...(signingKey === undefined ? {} : { signingKey }),
    ...(config === undefined ? {} : { config }),
  };
}

function assertValidSigningKey(signingKey: string | undefined): string {
  if (!signingKey || signingKey.length < MIN_WEBHOOK_SIGNING_KEY_LENGTH) {
    throw new Error(
      `Logto webhook signingKey must be at least ${MIN_WEBHOOK_SIGNING_KEY_LENGTH} characters long.`,
    );
  }
  return signingKey;
}

async function upsertUserDeletedHook(
  ctx: LogtoApiContext,
  appOrigin: string,
): Promise<{
  readonly id: string;
  readonly signingKey: string;
  readonly action: 'created' | 'updated';
}> {
  const hookUrl = `${appOrigin}/api/webhooks/logto`;
  const listed = await callManagementApi(ctx, 'GET', '/api/hooks');
  if (!Array.isArray(listed)) {
    throw new Error('Logto GET /api/hooks did not return an array.');
  }

  const existing = listed
    .filter(isRecord)
    .map((item) => parseHookRecord(item, 'GET /api/hooks'))
    .find((hook) => hook.name === LOGTO_HOOK_NAME);

  if (existing) {
    const rawUpdated = await callManagementApi(
      ctx,
      'PATCH',
      `/api/hooks/${encodeURIComponent(existing.id)}`,
      {
        events: ['User.Deleted'],
        config: { ...(existing.config ?? {}), url: hookUrl },
        enabled: true,
      },
    );
    const updated = parseHookRecord(rawUpdated, 'PATCH /api/hooks/:id');
    const signingKey = assertValidSigningKey(updated.signingKey ?? existing.signingKey);
    return { id: existing.id, signingKey, action: 'updated' };
  }

  const rawCreated = await callManagementApi(ctx, 'POST', '/api/hooks', {
    name: LOGTO_HOOK_NAME,
    events: ['User.Deleted'],
    config: { url: hookUrl },
    enabled: true,
  });
  const created = parseHookRecord(rawCreated, 'POST /api/hooks');
  return {
    id: created.id,
    signingKey: assertValidSigningKey(created.signingKey),
    action: 'created',
  };
}

function hasStringItem(value: unknown, expected: string): boolean {
  return Array.isArray(value) && value.includes(expected);
}

/** Validates required OIDC discovery metadata against the expected Logto issuer. */
export function validateOidcDiscovery(raw: unknown, endpoint: string): string {
  const expectedIssuer = `${endpoint}/oidc`;
  if (!isRecord(raw)) {
    throw new Error('OIDC discovery document must be a JSON object.');
  }
  const problems: string[] = [];
  if (raw['issuer'] !== expectedIssuer) {
    problems.push(`issuer must equal "${expectedIssuer}"`);
  }
  for (const field of REQUIRED_DISCOVERY_ENDPOINTS) {
    if (!nonEmptyString(raw[field])) {
      problems.push(`missing ${field}`);
    }
  }
  if (!hasStringItem(raw['code_challenge_methods_supported'], 'S256')) {
    problems.push('code_challenge_methods_supported must include "S256"');
  }
  if (!hasStringItem(raw['token_endpoint_auth_methods_supported'], 'client_secret_post')) {
    problems.push('token_endpoint_auth_methods_supported must include "client_secret_post"');
  }
  if (problems.length > 0) {
    throw new Error(`OIDC discovery validation failed: ${problems.join('; ')}.`);
  }
  return expectedIssuer;
}

async function fetchAndVerifyDiscovery(
  endpoint: string,
  fetch: SetupLogtoFetch,
  timeoutMs: number,
): Promise<string> {
  const document = await requestJson({
    fetch,
    url: `${endpoint}/oidc/.well-known/openid-configuration`,
    method: 'GET',
    label: 'GET /oidc/.well-known/openid-configuration',
    headers: { Accept: 'application/json' },
    timeoutMs,
  });
  return validateOidcDiscovery(document, endpoint);
}

type GhSpawn = (
  args: readonly string[],
  input?: string,
) => Pick<SpawnSyncReturns<string>, 'status' | 'stdout' | 'error'>;

/** Builds a `SetupLogtoGhRunner` backed by the local `gh` CLI (passing every value via stdin). */
export function createSetupLogtoGhRunner(cwd: string, run?: GhSpawn): SetupLogtoGhRunner {
  const execGh: GhSpawn =
    run ??
    ((args, input) =>
      spawnSync('gh', [...args], {
        cwd,
        ...(input === undefined ? {} : { input }),
        encoding: 'utf8',
        stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      }));

  const assertOk = (
    result: Pick<SpawnSyncReturns<string>, 'status' | 'error'>,
    description: string,
  ): void => {
    if (result.error) {
      throw new Error(`Failed to run ${description}: ${result.error.message}`);
    }
    if (result.status !== 0) {
      throw new Error(`${description} failed with exit code ${String(result.status)}.`);
    }
  };

  return {
    getVariable(target, name) {
      const args = ['variable', 'get', name, '--env', target];
      const result = execGh(args);
      assertOk(result, `gh variable get ${name} --env ${target}`);
      return (result.stdout || '').trim();
    },
    setVariable(target, name, value) {
      const args = ['variable', 'set', name, '--env', target];
      const result = execGh(args, value);
      assertOk(result, `gh variable set ${name} --env ${target}`);
    },
    setSecret(target, name, value) {
      const args = ['secret', 'set', name, '--env', target];
      const result = execGh(args, value);
      assertOk(result, `gh secret set ${name} --env ${target}`);
    },
  };
}

function syncToGitHub(
  gh: SetupLogtoGhRunner,
  target: string,
  values: {
    readonly issuer: string;
    readonly clientId: string;
    readonly clientSecret: string;
    readonly endpoint: string;
    readonly managementResource?: string;
    readonly m2mAppId: string;
    readonly m2mAppSecret: string;
    readonly webhookSigningKey: string;
  },
): void {
  gh.setVariable(target, 'OIDC_ISSUER', values.issuer);
  gh.setVariable(target, 'OIDC_CLIENT_ID', values.clientId);
  gh.setVariable(target, 'LOGTO_ENDPOINT', values.endpoint);
  if (values.managementResource !== undefined) {
    gh.setVariable(target, 'LOGTO_MANAGEMENT_RESOURCE', values.managementResource);
  }
  gh.setVariable(target, 'LOGTO_M2M_APP_ID', values.m2mAppId);
  gh.setSecret(target, 'OIDC_CLIENT_SECRET', values.clientSecret);
  gh.setSecret(target, 'LOGTO_M2M_APP_SECRET', values.m2mAppSecret);
  gh.setSecret(target, 'LOGTO_WEBHOOK_SIGNING_KEY', values.webhookSigningKey);
}

function resolveAppOrigin(
  options: SetupLogtoRunOptions,
  gh: SetupLogtoGhRunner | undefined,
): string {
  if (options.appOrigin) return options.appOrigin;
  if (!gh) {
    throw new Error('Provide --app-origin or a GitHub CLI runner to read APP_ORIGIN.');
  }
  const raw = gh.getVariable(options.target, 'APP_ORIGIN');
  if (raw === '') {
    throw new Error(
      `GitHub environment "${options.target}" variable APP_ORIGIN is empty. Set it or pass --app-origin <url>.`,
    );
  }
  return normalizeAppOrigin(raw, 'APP_ORIGIN');
}

/**
 * Idempotently configures a Logto tenant via Management API, verifies OIDC discovery,
 * and optionally syncs OIDC_* and LOGTO_* variables/secrets to the target GitHub environment.
 */
export async function runSetupLogto(
  options: SetupLogtoRunOptions,
  credentials: LogtoSetupCredentials,
  deps: SetupLogtoDeps = {},
): Promise<SetupLogtoSummary> {
  const fetch = deps.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const timeoutMs = deps.timeoutMs ?? LOGTO_REQUEST_TIMEOUT_MS;
  const appOrigin = resolveAppOrigin(options, deps.gh);
  const managementResource = options.managementResource ?? credentials.managementResource;

  const accessToken = await fetchManagementToken(credentials, managementResource, fetch, timeoutMs);
  const ctx: LogtoApiContext = { endpoint: credentials.endpoint, accessToken, fetch, timeoutMs };

  const application = await upsertApplication(ctx, appOrigin);
  const googleConnectorAction = credentials.googleOAuth
    ? await upsertGoogleConnector(ctx, credentials.googleOAuth)
    : 'skipped';
  await updateSignInExperience(ctx, appOrigin, credentials.googleOAuth !== undefined);
  const hook = await upsertUserDeletedHook(ctx, appOrigin);
  const issuer = await fetchAndVerifyDiscovery(credentials.endpoint, fetch, timeoutMs);

  let githubSynced = false;
  if (!options.skipGithub) {
    if (!deps.gh) {
      throw new Error('GitHub CLI runner is required unless --skip-github is specified.');
    }
    syncToGitHub(deps.gh, options.target, {
      issuer,
      clientId: application.id,
      clientSecret: application.secret,
      endpoint: credentials.endpoint,
      ...(managementResource === undefined ? {} : { managementResource }),
      m2mAppId: credentials.m2mAppId,
      m2mAppSecret: credentials.m2mAppSecret,
      webhookSigningKey: hook.signingKey,
    });
    githubSynced = true;
  }

  return {
    target: options.target,
    endpoint: credentials.endpoint,
    ...(managementResource === undefined ? {} : { managementResource }),
    appOrigin,
    issuer,
    clientId: application.id,
    applicationAction: application.action,
    hookId: hook.id,
    hookAction: hook.action,
    googleConnectorAction,
    githubSynced,
  };
}

/** Formats a non-sensitive human-readable report of the Logto setup run. */
export function formatSetupLogtoSummary(summary: SetupLogtoSummary): string {
  const syncedVars = [
    'OIDC_ISSUER',
    'OIDC_CLIENT_ID',
    'LOGTO_ENDPOINT',
    ...(summary.managementResource === undefined ? [] : ['LOGTO_MANAGEMENT_RESOURCE']),
    'LOGTO_M2M_APP_ID',
  ].join(', ');
  const lines = [
    `Logto setup complete for target "${summary.target}".`,
    `  Endpoint: ${summary.endpoint}`,
    ...(summary.managementResource === undefined
      ? []
      : [`  Management Resource: ${summary.managementResource}`]),
    `  App Origin: ${summary.appOrigin}`,
    `  OIDC Issuer: ${summary.issuer}`,
    `  OIDC App (${LOGTO_APP_NAME}): ${summary.clientId} (${summary.applicationAction})`,
    `  Google Connector: ${summary.googleConnectorAction}`,
    `  Webhook (${LOGTO_HOOK_NAME}): ${summary.hookId} (${summary.hookAction})`,
    summary.githubSynced
      ? `  GitHub env "${summary.target}": synced variables (${syncedVars}) and secrets (OIDC_CLIENT_SECRET, LOGTO_M2M_APP_SECRET, LOGTO_WEBHOOK_SIGNING_KEY).`
      : '  GitHub env sync: skipped (--skip-github).',
  ];
  return lines.join('\n');
}
