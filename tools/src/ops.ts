import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import {
  errorResponseSchema,
  opsAuditReportRequestSchema,
  opsAuditReportResponseSchema,
  opsBatchKeysRequestSchema,
  opsBatchKeysResponseSchema,
  opsDeliverKeyRequestSchema,
  opsDeliverKeyResponseSchema,
  opsInspectKeyRequestSchema,
  opsInspectKeyResponseSchema,
  opsReissueKeyRequestSchema,
  opsReissueKeyResponseSchema,
  opsRevokeUnlockRequestSchema,
  opsRevokeUnlockResponseSchema,
  opsSendNoticeRequestSchema,
  opsSendNoticeResponseSchema,
  opsVoidKeysRequestSchema,
  opsVoidKeysResponseSchema,
  toFieldErrors,
  type ErrorResponse,
  type OpsAuditReportRequest,
  type OpsAuditReportResponse,
  type OpsAuditThresholds,
  type OpsBatchKeysRequest,
  type OpsBatchKeysResponse,
  type OpsDeliverKeyRequest,
  type OpsInspectKeyRequest,
  type OpsReissueKeyRequest,
  type OpsRevokeUnlockRequest,
  type OpsSendNoticeRequest,
  type OpsVoidKeysRequest,
} from '@thinklet/contracts';
import { parseEnvFile, validateTarget } from './publish-content.ts';

interface SafeParseSchema<T> {
  safeParse(
    input: unknown,
  ):
    | { readonly success: true; readonly data: T }
    | { readonly success: false; readonly error: Parameters<typeof toFieldErrors>[0] };
}

/** All supported `task ops -- <target> <subcommand>` operations. */
export const OPS_SUBCOMMANDS = [
  'generate-keys',
  'void-keys',
  'inspect-key',
  'revoke-unlock',
  'reissue-key',
  'audit-report',
  'send-notice',
  'deliver-key',
] as const;

export type OpsSubcommand = (typeof OPS_SUBCOMMANDS)[number];

/** Target backend origin and bearer key loaded from `.env.ops.<target>`. */
export interface OpsEnv {
  readonly apiOrigin: string;
  readonly apiKey: string;
}

export type ParsedOpsCommand =
  | { readonly kind: 'help'; readonly usage: string }
  | {
      readonly kind: 'generate-keys';
      readonly target: string;
      readonly payload: OpsBatchKeysRequest;
      readonly outDir?: string;
    }
  | {
      readonly kind: 'void-keys';
      readonly target: string;
      readonly payload: OpsVoidKeysRequest;
    }
  | {
      readonly kind: 'inspect-key';
      readonly target: string;
      readonly payload: OpsInspectKeyRequest;
    }
  | {
      readonly kind: 'revoke-unlock';
      readonly target: string;
      readonly payload: OpsRevokeUnlockRequest;
    }
  | {
      readonly kind: 'reissue-key';
      readonly target: string;
      readonly payload: OpsReissueKeyRequest;
    }
  | {
      readonly kind: 'audit-report';
      readonly target: string;
      readonly payload: OpsAuditReportRequest;
      readonly outDir?: string;
    }
  | {
      readonly kind: 'send-notice';
      readonly target: string;
      readonly payload: OpsSendNoticeRequest;
    }
  | {
      readonly kind: 'deliver-key';
      readonly target: string;
      readonly payload: OpsDeliverKeyRequest;
    };

export type ExecutableOpsCommand = Exclude<ParsedOpsCommand, { readonly kind: 'help' }>;

/** Minimal HTTP fetch contract used by `runOpsCommand` so unit tests can mock it cleanly. */
export type OpsFetch = (
  input: string,
  init: {
    method: 'POST';
    headers: Record<string, string>;
    body: string;
  },
) => Promise<{
  readonly ok: boolean;
  readonly status: number;
  text(): Promise<string>;
}>;

/** Injectable dependencies for `runOpsCommand`. */
export interface OpsRunDeps {
  readonly repoRoot: string;
  readonly fetch: OpsFetch;
  readonly ensureDir?: (dirPath: string) => void;
  readonly writeFile: (
    filePath: string,
    content: string,
    options?: { readonly sensitive?: boolean; readonly exclusive?: boolean },
  ) => void;
  readonly now?: () => Date;
  readonly randomSuffix?: () => string;
}

/** Output summary and any local export paths produced by an ops command. */
export interface OpsCommandResult {
  readonly output: string;
  readonly writtenFiles: readonly string[];
}

const UTF8_BOM = '\uFEFF';
const FORMULA_PREFIX_PATTERN = /^[\t\r ]*[=+\-@]|^[\t\r]/;
const INTEGER_PATTERN = /^\d+$/;

const THRESHOLD_FLAGS: ReadonlyArray<readonly [string, keyof OpsAuditThresholds]> = [
  ['yellow-children', 'yellowChildrenCount'],
  ['red-children', 'redChildrenCount'],
  ['yellow-parents', 'yellowParentCount'],
  ['red-parents', 'redParentCount'],
  ['yellow-churn', 'yellowChurnCount'],
  ['red-churn', 'redChurnCount'],
  ['yellow-password-resets', 'yellowPasswordResets'],
  ['red-password-resets', 'redPasswordResets'],
  ['yellow-device-revokes', 'yellowDeviceRevokes'],
  ['red-device-revokes', 'redDeviceRevokes'],
  ['yellow-login-links', 'yellowLoginLinks'],
  ['red-login-links', 'redLoginLinks'],
  ['yellow-remembered-devices', 'yellowRememberedDevices'],
  ['red-remembered-devices', 'redRememberedDevices'],
];

const AUDIT_THRESHOLD_OPTIONS: NonNullable<ParseArgsConfig['options']> = Object.fromEntries(
  THRESHOLD_FLAGS.map(([flag]) => [flag, { type: 'string' as const }]),
);

/** Resolves `.env.ops.<target>` under `repoRoot` unless `overrideEnvFile` (`OPS_ENV_FILE`) is set. */
export function resolveOpsEnvPath(
  repoRoot: string,
  target: string,
  overrideEnvFile?: string,
): string {
  const validTarget = validateTarget(target);
  return overrideEnvFile
    ? resolve(repoRoot, overrideEnvFile)
    : join(repoRoot, `.env.ops.${validTarget}`);
}

function parseOpsOrigin(rawOrigin: string, suffix: string): string {
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid OPS_API_ORIGIN${suffix}: must be a valid http:// or https:// origin.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid OPS_API_ORIGIN${suffix}: must use http: or https:.`);
  }
  if (
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    throw new Error(
      `Invalid OPS_API_ORIGIN${suffix}: must be a plain origin without path, query, hash or credentials.`,
    );
  }
  return parsed.origin;
}

/**
 * Parses `OPS_API_ORIGIN` and `OPS_API_KEY` from an uncommitted `.env.ops.<target>` file.
 * Error messages name only missing or malformed keys and never include `OPS_API_KEY`.
 */
export function parseOpsEnv(content: string, sourceLabel?: string): OpsEnv {
  const suffix = sourceLabel ? ` in ${sourceLabel}` : '';
  const values = parseEnvFile(content);
  const rawOrigin = (values['OPS_API_ORIGIN'] || '').trim();
  const apiKey = (values['OPS_API_KEY'] || '').trim();

  const missing: string[] = [];
  if (rawOrigin === '') missing.push('OPS_API_ORIGIN');
  if (apiKey === '') missing.push('OPS_API_KEY');
  if (missing.length > 0) {
    throw new Error(`Missing required variable(s)${suffix}: ${missing.join(', ')}`);
  }

  return {
    apiOrigin: parseOpsOrigin(rawOrigin, suffix),
    apiKey,
  };
}

/** Reads and validates `.env.ops.<target>` from disk without exposing secret values. */
export function loadOpsEnv(filePath: string): OpsEnv {
  if (!existsSync(filePath)) {
    throw new Error(
      `Ops environment file not found: ${filePath}. Create this uncommitted file with OPS_API_ORIGIN and OPS_API_KEY.`,
    );
  }
  return parseOpsEnv(readFileSync(filePath, 'utf8'), filePath);
}

/** Returns concise CLI usage help for `task ops`. */
export function formatOpsUsage(): string {
  return [
    'Usage: pnpm exec task ops -- <target> <subcommand> [...flags]',
    '',
    'Subcommands:',
    '  generate-keys  --book <id> --count <1-500> --batch <batchId> [--duration-days <N>] [--note <text>] [--out <dir>]',
    '  void-keys      (--key-id <uuid> | --code <code> | --batch <batchId>) [--reason <text>]',
    '  inspect-key    (--key-id <uuid> | --code <code>)',
    '  revoke-unlock  ((--family <uuid> --book <id>) | --key-id <uuid> | --code <code>) --reason <refund|slot_rental|account_sharing|reissue|other> [--note <text>] [--no-notify] [--title <text>] [--body <text>]',
    '  reissue-key    ((--family <uuid> --book <id>) | --key-id <uuid> | --code <code>) (--to-parent <uuid> | --to-email <email>) [--batch <batchId>] [--note <text>] [--force]',
    '  audit-report   [--window-days <N>] [--book <id>] [--out <dir>] [--yellow-children <N>] [--red-children <N>] ...',
    '  send-notice    (--parent <uuid> | --email <email>) --kind <notice|warning> [--template <slot_rental_warning|account_sharing_warning|custom>] [--book <id>] [--title <text>] [--body <text>]',
    '  deliver-key    (--parent <uuid> | --email <email>) --book <id> --batch <batchId> [--duration-days <N>] [--note <text>] [--title <text>] [--body <text>]',
    '',
    'Environment: reads .env.ops.<target> (override with OPS_ENV_FILE) containing OPS_API_ORIGIN and OPS_API_KEY.',
  ].join('\n');
}

function parsePositiveIntFlag(raw: string | undefined, flagName: string): number | undefined {
  if (raw === undefined) return undefined;
  if (!INTEGER_PATTERN.test(raw)) {
    throw new Error(`Flag --${flagName} must be a positive integer.`);
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`Flag --${flagName} must be a positive integer.`);
  }
  return value;
}

function stripUndefined(raw: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== undefined));
}

function validatePayload<T>(
  schema: SafeParseSchema<T>,
  raw: Record<string, unknown>,
  subcommand: OpsSubcommand,
): T {
  const parsed = schema.safeParse(stripUndefined(raw));
  if (!parsed.success) {
    // Emit only field paths and error codes so sensitive inputs such as unlock codes are never echoed.
    const details = toFieldErrors(parsed.error)
      .map((issue) => (issue.path ? `${issue.path}: ${issue.code}` : issue.code))
      .join(', ');
    throw new Error(`Invalid arguments for ${subcommand}: ${details}`);
  }
  return parsed.data;
}

function parseSubcommandFlags(
  args: readonly string[],
  options: NonNullable<ParseArgsConfig['options']>,
): Record<string, string | boolean | undefined> {
  const { values } = parseArgs({
    args: [...args],
    options,
    strict: true,
    allowPositionals: false,
  });
  return values as Record<string, string | boolean | undefined>;
}

function stringFlag(
  values: Record<string, string | boolean | undefined>,
  name: string,
): string | undefined {
  const value = values[name];
  return typeof value === 'string' ? value : undefined;
}

function parseGenerateKeys(target: string, args: readonly string[]): ExecutableOpsCommand {
  const values = parseSubcommandFlags(args, {
    book: { type: 'string' },
    count: { type: 'string' },
    batch: { type: 'string' },
    'duration-days': { type: 'string' },
    note: { type: 'string' },
    out: { type: 'string' },
  });
  const payload = validatePayload(
    opsBatchKeysRequestSchema,
    {
      bookId: stringFlag(values, 'book'),
      count: parsePositiveIntFlag(stringFlag(values, 'count'), 'count'),
      batchId: stringFlag(values, 'batch'),
      durationDays: parsePositiveIntFlag(stringFlag(values, 'duration-days'), 'duration-days'),
      note: stringFlag(values, 'note'),
    },
    'generate-keys',
  );
  const outDir = stringFlag(values, 'out');
  return outDir === undefined
    ? { kind: 'generate-keys', target, payload }
    : { kind: 'generate-keys', target, payload, outDir };
}

function parseVoidKeys(target: string, args: readonly string[]): ExecutableOpsCommand {
  const values = parseSubcommandFlags(args, {
    'key-id': { type: 'string' },
    code: { type: 'string' },
    batch: { type: 'string' },
    reason: { type: 'string' },
  });
  const payload = validatePayload(
    opsVoidKeysRequestSchema,
    {
      keyId: stringFlag(values, 'key-id'),
      code: stringFlag(values, 'code'),
      batchId: stringFlag(values, 'batch'),
      reason: stringFlag(values, 'reason'),
    },
    'void-keys',
  );
  return { kind: 'void-keys', target, payload };
}

function parseInspectKey(target: string, args: readonly string[]): ExecutableOpsCommand {
  const values = parseSubcommandFlags(args, {
    'key-id': { type: 'string' },
    code: { type: 'string' },
  });
  const payload = validatePayload(
    opsInspectKeyRequestSchema,
    {
      keyId: stringFlag(values, 'key-id'),
      code: stringFlag(values, 'code'),
    },
    'inspect-key',
  );
  return { kind: 'inspect-key', target, payload };
}

const UNLOCK_TARGET_OPTIONS: NonNullable<ParseArgsConfig['options']> = {
  family: { type: 'string' },
  book: { type: 'string' },
  'key-id': { type: 'string' },
  code: { type: 'string' },
};

function unlockTargetFields(
  values: Record<string, string | boolean | undefined>,
): Record<string, unknown> {
  return {
    familyId: stringFlag(values, 'family'),
    bookId: stringFlag(values, 'book'),
    keyId: stringFlag(values, 'key-id'),
    code: stringFlag(values, 'code'),
  };
}

function parseRevokeUnlock(target: string, args: readonly string[]): ExecutableOpsCommand {
  const values = parseSubcommandFlags(args, {
    ...UNLOCK_TARGET_OPTIONS,
    reason: { type: 'string' },
    note: { type: 'string' },
    'no-notify': { type: 'boolean' },
    title: { type: 'string' },
    body: { type: 'string' },
  });
  const payload = validatePayload(
    opsRevokeUnlockRequestSchema,
    {
      ...unlockTargetFields(values),
      reason: stringFlag(values, 'reason'),
      note: stringFlag(values, 'note'),
      notifyAdmin: values['no-notify'] !== true,
      customTitle: stringFlag(values, 'title'),
      customBody: stringFlag(values, 'body'),
    },
    'revoke-unlock',
  );
  return { kind: 'revoke-unlock', target, payload };
}

function parseReissueKey(target: string, args: readonly string[]): ExecutableOpsCommand {
  const values = parseSubcommandFlags(args, {
    ...UNLOCK_TARGET_OPTIONS,
    'to-parent': { type: 'string' },
    'to-email': { type: 'string' },
    batch: { type: 'string' },
    note: { type: 'string' },
    force: { type: 'boolean' },
  });
  const payload = validatePayload(
    opsReissueKeyRequestSchema,
    {
      ...unlockTargetFields(values),
      toParentId: stringFlag(values, 'to-parent'),
      toEmail: stringFlag(values, 'to-email'),
      batchId: stringFlag(values, 'batch'),
      note: stringFlag(values, 'note'),
      force: values['force'] === true,
    },
    'reissue-key',
  );
  return { kind: 'reissue-key', target, payload };
}

function parseAuditThresholds(
  values: Record<string, string | boolean | undefined>,
): OpsAuditThresholds | undefined {
  const overrides: OpsAuditThresholds = {};
  for (const [flag, key] of THRESHOLD_FLAGS) {
    const parsed = parsePositiveIntFlag(stringFlag(values, flag), flag);
    if (parsed !== undefined) {
      overrides[key] = parsed;
    }
  }
  return Object.keys(overrides).length > 0 ? overrides : undefined;
}

function parseAuditReport(target: string, args: readonly string[]): ExecutableOpsCommand {
  const values = parseSubcommandFlags(args, {
    'window-days': { type: 'string' },
    book: { type: 'string' },
    out: { type: 'string' },
    ...AUDIT_THRESHOLD_OPTIONS,
  });
  const payload = validatePayload(
    opsAuditReportRequestSchema,
    {
      windowDays: parsePositiveIntFlag(stringFlag(values, 'window-days'), 'window-days'),
      bookId: stringFlag(values, 'book'),
      thresholds: parseAuditThresholds(values),
    },
    'audit-report',
  );
  const outDir = stringFlag(values, 'out');
  return outDir === undefined
    ? { kind: 'audit-report', target, payload }
    : { kind: 'audit-report', target, payload, outDir };
}

function parseSendNotice(target: string, args: readonly string[]): ExecutableOpsCommand {
  const values = parseSubcommandFlags(args, {
    parent: { type: 'string' },
    email: { type: 'string' },
    kind: { type: 'string' },
    template: { type: 'string' },
    book: { type: 'string' },
    title: { type: 'string' },
    body: { type: 'string' },
  });
  const payload = validatePayload(
    opsSendNoticeRequestSchema,
    {
      parentId: stringFlag(values, 'parent'),
      email: stringFlag(values, 'email'),
      kind: stringFlag(values, 'kind'),
      template: stringFlag(values, 'template'),
      bookId: stringFlag(values, 'book'),
      title: stringFlag(values, 'title'),
      body: stringFlag(values, 'body'),
    },
    'send-notice',
  );
  return { kind: 'send-notice', target, payload };
}

function parseDeliverKey(target: string, args: readonly string[]): ExecutableOpsCommand {
  const values = parseSubcommandFlags(args, {
    parent: { type: 'string' },
    email: { type: 'string' },
    book: { type: 'string' },
    batch: { type: 'string' },
    'duration-days': { type: 'string' },
    note: { type: 'string' },
    title: { type: 'string' },
    body: { type: 'string' },
  });
  const payload = validatePayload(
    opsDeliverKeyRequestSchema,
    {
      parentId: stringFlag(values, 'parent'),
      email: stringFlag(values, 'email'),
      bookId: stringFlag(values, 'book'),
      batchId: stringFlag(values, 'batch'),
      durationDays: parsePositiveIntFlag(stringFlag(values, 'duration-days'), 'duration-days'),
      note: stringFlag(values, 'note'),
      title: stringFlag(values, 'title'),
      body: stringFlag(values, 'body'),
    },
    'deliver-key',
  );
  return { kind: 'deliver-key', target, payload };
}

type SubcommandParser = (target: string, args: readonly string[]) => ExecutableOpsCommand;

const SUBCOMMAND_PARSERS: Readonly<Record<OpsSubcommand, SubcommandParser>> = {
  'generate-keys': parseGenerateKeys,
  'void-keys': parseVoidKeys,
  'inspect-key': parseInspectKey,
  'revoke-unlock': parseRevokeUnlock,
  'reissue-key': parseReissueKey,
  'audit-report': parseAuditReport,
  'send-notice': parseSendNotice,
  'deliver-key': parseDeliverKey,
};

function isOpsSubcommand(value: string | undefined): value is OpsSubcommand {
  return value !== undefined && Object.hasOwn(SUBCOMMAND_PARSERS, value);
}

/** Parses `task ops -- <target> <subcommand> [...flags]` and validates payloads with `@thinklet/contracts`. */
export function parseOpsArgs(argv: readonly string[]): ParsedOpsCommand {
  const normalized = argv[0] === '--' ? argv.slice(1) : [...argv];
  if (normalized.includes('--help') || normalized.includes('-h')) {
    return { kind: 'help', usage: formatOpsUsage() };
  }
  if (normalized.length < 2) {
    throw new Error(`Expected <target> <subcommand>.\n\n${formatOpsUsage()}`);
  }
  const target = validateTarget(normalized[0]);
  const subcommand = normalized[1];
  if (!isOpsSubcommand(subcommand)) {
    throw new Error(
      `Unknown ops subcommand "${subcommand}". Valid subcommands: ${OPS_SUBCOMMANDS.join(', ')}.`,
    );
  }
  return SUBCOMMAND_PARSERS[subcommand](target, normalized.slice(2));
}

/** Prefixes free-text CSV cells that could be evaluated as formulas in Excel or Sheets. */
export function neutralizeCsvFormula(value: string): string {
  return FORMULA_PREFIX_PATTERN.test(value) ? `'${value}` : value;
}

/** Encodes a single cell according to RFC 4180. */
export function escapeCsvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function serializeCsv(headers: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`;
}

/** Formats newly generated unlock keys into a UTF-8 BOM RFC-4180 CSV for spreadsheet import. */
export function formatKeysCsv(response: OpsBatchKeysResponse): string {
  const headers = ['id', 'book_id', 'batch_id', 'code', 'code_hint', 'unlock_url', 'duration_days'];
  const safeBatch = neutralizeCsvFormula(response.batchId);
  const duration = response.durationDays === null ? '' : String(response.durationDays);
  const rows = response.keys.map((key) => [
    key.id,
    response.bookId,
    safeBatch,
    key.code,
    key.codeHint,
    key.unlockUrl,
    duration,
  ]);
  return serializeCsv(headers, rows);
}

/** Formats an unlock anti-abuse audit report into a UTF-8 BOM RFC-4180 CSV with formula neutralization. */
export function formatAuditReportCsv(response: OpsAuditReportResponse): string {
  const headers = [
    'tier',
    'signals',
    'family_id',
    'family_name',
    'admin_parent_id',
    'admin_name',
    'admin_email',
    'book_id',
    'book_title',
    'unlocked_at',
    'distinct_children_assigned',
    'current_children_count',
    'parent_count',
    'churn_count',
    'max_child_password_resets',
    'max_child_device_revokes',
    'max_child_login_links',
    'max_child_remembered_devices',
  ];
  const rows = response.items.map((item) => [
    item.tier,
    item.signals.join('; '),
    item.familyId,
    neutralizeCsvFormula(item.familyName),
    item.adminParentId ?? '',
    item.adminName ? neutralizeCsvFormula(item.adminName) : '',
    item.adminEmail ? neutralizeCsvFormula(item.adminEmail) : '',
    item.bookId,
    neutralizeCsvFormula(item.bookTitle),
    item.unlockedAt,
    String(item.metrics.distinctChildrenAssigned),
    String(item.metrics.currentChildrenCount),
    String(item.metrics.parentCount),
    String(item.metrics.churnCount),
    String(item.metrics.maxChildPasswordResets),
    String(item.metrics.maxChildDeviceRevokes),
    String(item.metrics.maxChildLoginLinks),
    String(item.metrics.maxChildRememberedDevices),
  ]);
  return serializeCsv(headers, rows);
}

function formatExportTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace('.', '');
}

function sanitizeFileSegment(value: string): string {
  const cleaned = value
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return cleaned || 'batch';
}

function parseApiErrorBody(bodyText: string): ErrorResponse['error'] | undefined {
  try {
    const parsed = errorResponseSchema.safeParse(JSON.parse(bodyText));
    return parsed.success ? parsed.data.error : undefined;
  } catch {
    return undefined;
  }
}

function errorHintForStatus(status: number, code: string | undefined): string {
  if (status === 401) {
    return ' Check OPS_API_KEY in your .env.ops.<target> file.';
  }
  if (status === 404 && code === 'not_found') {
    return ' Verify the resource exists and OPS_API_KEY is enabled on the target backend.';
  }
  return '';
}

function formatApiError(status: number, bodyText: string, endpoint: string): string {
  const apiError = parseApiErrorBody(bodyText);
  if (!apiError) {
    return `Ops request POST ${endpoint} failed with HTTP ${status}.${errorHintForStatus(status, undefined)}`;
  }
  const parts = [
    `Ops request POST ${endpoint} failed with HTTP ${status} (${apiError.code}, requestId=${apiError.requestId})`,
  ];
  if (apiError.fields && apiError.fields.length > 0) {
    const fields = apiError.fields.map((field) => `${field.path}:${field.code}`).join(', ');
    parts.push(`fields=[${fields}]`);
  }
  if (apiError.retryAfterSeconds !== undefined) {
    parts.push(`retryAfter=${apiError.retryAfterSeconds}s`);
  }
  return `${parts.join('; ')}.${errorHintForStatus(status, apiError.code)}`;
}

async function postOpsEndpoint<TResponse>(options: {
  readonly env: OpsEnv;
  readonly fetch: OpsFetch;
  readonly endpoint: string;
  readonly payload: unknown;
  readonly schema: SafeParseSchema<TResponse>;
}): Promise<TResponse> {
  const response = await options.fetch(`${options.env.apiOrigin}${options.endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.env.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(options.payload),
  });
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(formatApiError(response.status, bodyText, options.endpoint));
  }
  let json: unknown;
  try {
    json = JSON.parse(bodyText);
  } catch {
    throw new Error(`Ops request POST ${options.endpoint} returned invalid JSON.`);
  }
  const parsed = options.schema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`Ops request POST ${options.endpoint} returned an unexpected response shape.`);
  }
  return parsed.data;
}

function resolveOutDir(explicitOutDir: string | undefined, deps: OpsRunDeps): string {
  return explicitOutDir
    ? resolve(deps.repoRoot, explicitOutDir)
    : join(deps.repoRoot, 'ops-output');
}

function buildExportStamp(deps: OpsRunDeps): string {
  const timestamp = formatExportTimestamp((deps.now ?? (() => new Date()))());
  const suffix = (deps.randomSuffix ?? (() => randomBytes(3).toString('hex')))();
  return `${timestamp}-${suffix}`;
}

async function postForExport<TResponse>(options: {
  readonly explicitOutDir: string | undefined;
  readonly env: OpsEnv;
  readonly deps: OpsRunDeps;
  readonly endpoint: string;
  readonly payload: unknown;
  readonly schema: SafeParseSchema<TResponse>;
}): Promise<{ readonly outDir: string; readonly stamp: string; readonly response: TResponse }> {
  const outDir = resolveOutDir(options.explicitOutDir, options.deps);
  // Verify the export directory exists and is writable before calling the ops endpoint.
  options.deps.ensureDir?.(outDir);
  const response = await postOpsEndpoint({
    env: options.env,
    fetch: options.deps.fetch,
    endpoint: options.endpoint,
    payload: options.payload,
    schema: options.schema,
  });
  return { outDir, stamp: buildExportStamp(options.deps), response };
}

async function runGenerateKeys(
  command: Extract<ExecutableOpsCommand, { readonly kind: 'generate-keys' }>,
  env: OpsEnv,
  deps: OpsRunDeps,
): Promise<OpsCommandResult> {
  const { outDir, stamp, response } = await postForExport({
    explicitOutDir: command.outDir,
    env,
    deps,
    endpoint: '/api/ops/unlock-keys/batch',
    payload: command.payload,
    schema: opsBatchKeysResponseSchema,
  });
  const filePath = join(
    outDir,
    `keys-${command.target}-${sanitizeFileSegment(response.batchId)}-${stamp}.csv`,
  );
  try {
    deps.writeFile(filePath, formatKeysCsv(response), { sensitive: true, exclusive: true });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Failed to write unlock keys CSV to ${filePath} (${reason}). ` +
        `WARNING: batch "${response.batchId}" (${response.keys.length} key(s)) was already created on the server and plaintext codes cannot be retrieved again. ` +
        `Void this batch before retrying: pnpm exec task ops -- ${command.target} void-keys --batch ${response.batchId}`,
      { cause: error },
    );
  }

  const duration = response.durationDays === null ? 'permanent' : `${response.durationDays} days`;
  const output = [
    `Generated ${response.keys.length} unlock key(s) for 《${response.bookTitle}》 (${response.bookId}).`,
    `Batch: ${response.batchId}`,
    `Duration: ${duration}`,
    `Saved CSV: ${filePath}`,
  ].join('\n');
  return { output, writtenFiles: [filePath] };
}

async function runAuditReport(
  command: Extract<ExecutableOpsCommand, { readonly kind: 'audit-report' }>,
  env: OpsEnv,
  deps: OpsRunDeps,
): Promise<OpsCommandResult> {
  const { outDir, stamp, response } = await postForExport({
    explicitOutDir: command.outDir,
    env,
    deps,
    endpoint: '/api/ops/audit-report',
    payload: command.payload,
    schema: opsAuditReportResponseSchema,
  });
  const csvPath = join(outDir, `audit-${command.target}-${stamp}.csv`);
  const jsonPath = join(outDir, `audit-${command.target}-${stamp}.json`);

  deps.writeFile(csvPath, formatAuditReportCsv(response), { sensitive: true, exclusive: true });
  deps.writeFile(jsonPath, `${JSON.stringify(response, null, 2)}\n`, {
    sensitive: true,
    exclusive: true,
  });

  const { total, red, yellow, green } = response.summary;
  const output = [
    `Audit report (window: ${response.windowDays} days, generated: ${response.generatedAt}):`,
    `Summary: total=${total}, red=${red}, yellow=${yellow}, green=${green}`,
    `Saved CSV: ${csvPath}`,
    `Saved JSON: ${jsonPath}`,
  ].join('\n');
  return { output, writtenFiles: [csvPath, jsonPath] };
}

type SimpleOpsCommandKind = Exclude<OpsSubcommand, 'generate-keys' | 'audit-report'>;

const SIMPLE_ENDPOINTS: Readonly<
  Record<
    SimpleOpsCommandKind,
    { readonly endpoint: string; readonly schema: SafeParseSchema<unknown> }
  >
> = {
  'void-keys': { endpoint: '/api/ops/unlock-keys/void', schema: opsVoidKeysResponseSchema },
  'inspect-key': { endpoint: '/api/ops/unlock-keys/inspect', schema: opsInspectKeyResponseSchema },
  'revoke-unlock': { endpoint: '/api/ops/unlocks/revoke', schema: opsRevokeUnlockResponseSchema },
  'reissue-key': { endpoint: '/api/ops/unlocks/reissue', schema: opsReissueKeyResponseSchema },
  'send-notice': { endpoint: '/api/ops/inbox/notice', schema: opsSendNoticeResponseSchema },
  'deliver-key': { endpoint: '/api/ops/inbox/deliver-key', schema: opsDeliverKeyResponseSchema },
};

/** Executes a parsed ops command against `/api/ops/*` and exports CSV/JSON artifacts when applicable. */
export async function runOpsCommand(
  command: ExecutableOpsCommand,
  env: OpsEnv,
  deps: OpsRunDeps,
): Promise<OpsCommandResult> {
  if (command.kind === 'generate-keys') {
    return runGenerateKeys(command, env, deps);
  }
  if (command.kind === 'audit-report') {
    return runAuditReport(command, env, deps);
  }
  const spec = SIMPLE_ENDPOINTS[command.kind];
  const response = await postOpsEndpoint({
    env,
    fetch: deps.fetch,
    endpoint: spec.endpoint,
    payload: command.payload,
    schema: spec.schema,
  });
  return {
    output: JSON.stringify(response, null, 2),
    writtenFiles: [],
  };
}
