import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  escapeCsvCell,
  formatAuditReportCsv,
  formatKeysCsv,
  loadOpsEnv,
  neutralizeCsvFormula,
  parseOpsArgs,
  parseOpsEnv,
  resolveOpsEnvPath,
  runOpsCommand,
  type OpsEnv,
  type OpsFetch,
} from './ops.ts';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';
const UUID_C = '33333333-3333-4333-8333-333333333333';
const VALID_CODE = '2345-6789-ABCD-EFGH';
const NORMALIZED_CODE = '23456789ABCDEFGH';
const SECRET_API_KEY = 'ops_super_secret_bearer_key_do_not_leak';
const TEST_ENV: OpsEnv = {
  apiOrigin: 'https://ops.example.com',
  apiKey: SECRET_API_KEY,
};

function mockJsonFetch(
  status: number,
  body: unknown,
): {
  fetch: OpsFetch;
  calls: Array<{ url: string; body: string; headers: Record<string, string> }>;
} {
  const calls: Array<{ url: string; body: string; headers: Record<string, string> }> = [];
  const fetch: OpsFetch = (input, init) => {
    calls.push({ url: input, body: init.body, headers: init.headers });
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      text: () => Promise.resolve(text),
    });
  };
  return { fetch, calls };
}

describe('ops environment resolution and parsing', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'thinklet-ops-env-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('resolves default .env.ops.<target> and OPS_ENV_FILE overrides with target validation', () => {
    expect(resolveOpsEnvPath(tempDir, 'staging')).toBe(join(tempDir, '.env.ops.staging'));
    expect(resolveOpsEnvPath(tempDir, 'prod-cn-1', 'custom/ops.env')).toBe(
      join(tempDir, 'custom', 'ops.env'),
    );
    expect(() => resolveOpsEnvPath(tempDir, '../escape')).toThrow(/target/i);
    expect(() => resolveOpsEnvPath(tempDir, 'Staging')).toThrow(/target/i);
  });

  it('parses OPS_API_ORIGIN (trimming trailing slashes) and OPS_API_KEY from dotenv text', () => {
    const env = parseOpsEnv(
      [
        '# Staging ops credentials',
        'export OPS_API_ORIGIN="https://staging.thinklet.example///"',
        `OPS_API_KEY='${SECRET_API_KEY}'`,
      ].join('\n'),
    );
    expect(env).toEqual({
      apiOrigin: 'https://staging.thinklet.example',
      apiKey: SECRET_API_KEY,
    });

    const localEnv = parseOpsEnv(`OPS_API_ORIGIN=http://localhost:3000/\nOPS_API_KEY=local-key\n`);
    expect(localEnv.apiOrigin).toBe('http://localhost:3000');
  });

  it('rejects missing or invalid env values and never echoes OPS_API_KEY', () => {
    const cases = [
      `OPS_API_KEY=${SECRET_API_KEY}\n`,
      `OPS_API_ORIGIN=https://ops.example.com\n`,
      `OPS_API_ORIGIN=not-a-url\nOPS_API_KEY=${SECRET_API_KEY}\n`,
      `OPS_API_ORIGIN=ftp://ops.example.com\nOPS_API_KEY=${SECRET_API_KEY}\n`,
      `OPS_API_ORIGIN=https://ops.example.com/api\nOPS_API_KEY=${SECRET_API_KEY}\n`,
      `OPS_API_ORIGIN=https://user:pass@ops.example.com\nOPS_API_KEY=${SECRET_API_KEY}\n`,
    ];

    for (const content of cases) {
      let message = '';
      try {
        parseOpsEnv(content, '.env.ops.staging');
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message.length).toBeGreaterThan(0);
      expect(message).not.toContain(SECRET_API_KEY);
    }
  });

  it('loads an existing env file from disk and fails cleanly when missing', () => {
    const filePath = join(tempDir, '.env.ops.staging');
    writeFileSync(
      filePath,
      `OPS_API_ORIGIN=https://ops.example.com/\nOPS_API_KEY=${SECRET_API_KEY}\n`,
    );
    expect(loadOpsEnv(filePath)).toEqual(TEST_ENV);
    expect(() => loadOpsEnv(join(tempDir, '.env.ops.missing'))).toThrow(/not found/i);
  });
});

describe('CLI argument parsing (parseOpsArgs)', () => {
  it('supports --help, -h and leading -- separator, and rejects missing or unknown subcommands', () => {
    expect(parseOpsArgs(['--help']).kind).toBe('help');
    expect(parseOpsArgs(['-h']).kind).toBe('help');
    expect(parseOpsArgs(['--', 'staging', '--help']).kind).toBe('help');
    expect(() => parseOpsArgs([])).toThrow(/Expected <target> <subcommand>/);
    expect(() => parseOpsArgs(['staging'])).toThrow(/Expected <target> <subcommand>/);
    expect(() => parseOpsArgs(['staging', 'unknown-cmd'])).toThrow(/Unknown ops subcommand/);
  });

  it('parses generate-keys and rejects invalid counts or unknown flags', () => {
    const parsed = parseOpsArgs([
      '--',
      'staging',
      'generate-keys',
      '--book',
      'abrsm-theory-grade-5',
      '--count',
      '50',
      '--batch',
      'tb-2026-12',
      '--duration-days',
      '365',
      '--note',
      'Taobao batch',
      '--out',
      'custom-out',
    ]);
    expect(parsed).toEqual({
      kind: 'generate-keys',
      target: 'staging',
      outDir: 'custom-out',
      payload: {
        bookId: 'abrsm-theory-grade-5',
        count: 50,
        batchId: 'tb-2026-12',
        durationDays: 365,
        note: 'Taobao batch',
      },
    });

    expect(() =>
      parseOpsArgs(['staging', 'generate-keys', '--book', 'b1', '--count', '0', '--batch', 'b']),
    ).toThrow(/positive integer/i);
    expect(() =>
      parseOpsArgs(['staging', 'generate-keys', '--book', 'b1', '--count', '501', '--batch', 'b']),
    ).toThrow(/Invalid arguments for generate-keys/);
    expect(() =>
      parseOpsArgs([
        'staging',
        'generate-keys',
        '--book',
        'b1',
        '--count',
        '1',
        '--batch',
        'b',
        '--duration-days',
        '36501',
      ]),
    ).toThrow(/Invalid arguments for generate-keys/);
    expect(() =>
      parseOpsArgs(['staging', 'generate-keys', '--book', 'b1', '--count', '5x', '--batch', 'b']),
    ).toThrow(/positive integer/i);
    expect(() =>
      parseOpsArgs(['staging', 'generate-keys', '--book', 'b1', '--unknown', '1']),
    ).toThrow(/Unknown option/);
  });

  it('parses void-keys and inspect-key, enforcing single selector and hiding invalid codes', () => {
    expect(parseOpsArgs(['staging', 'void-keys', '--key-id', UUID_A])).toEqual({
      kind: 'void-keys',
      target: 'staging',
      payload: { keyId: UUID_A },
    });
    expect(
      parseOpsArgs(['staging', 'void-keys', '--code', VALID_CODE, '--reason', 'mistake']),
    ).toEqual({
      kind: 'void-keys',
      target: 'staging',
      payload: { code: NORMALIZED_CODE, reason: 'mistake' },
    });
    expect(parseOpsArgs(['staging', 'void-keys', '--batch', 'batch-1'])).toEqual({
      kind: 'void-keys',
      target: 'staging',
      payload: { batchId: 'batch-1' },
    });
    expect(() => parseOpsArgs(['staging', 'void-keys'])).toThrow(/Invalid arguments for void-keys/);
    expect(() =>
      parseOpsArgs(['staging', 'void-keys', '--key-id', UUID_A, '--batch', 'b1']),
    ).toThrow(/Invalid arguments for void-keys/);

    expect(parseOpsArgs(['staging', 'inspect-key', '--code', VALID_CODE])).toEqual({
      kind: 'inspect-key',
      target: 'staging',
      payload: { code: NORMALIZED_CODE },
    });
    expect(parseOpsArgs(['staging', 'inspect-key', '--key-id', UUID_A])).toEqual({
      kind: 'inspect-key',
      target: 'staging',
      payload: { keyId: UUID_A },
    });
    let invalidCodeError = '';
    try {
      parseOpsArgs(['staging', 'inspect-key', '--code', 'SENSITIVE-BAD-CODE-0000']);
    } catch (error) {
      invalidCodeError = error instanceof Error ? error.message : String(error);
    }
    expect(invalidCodeError).toContain('code: invalid');
    expect(invalidCodeError).not.toContain('SENSITIVE-BAD-CODE-0000');
  });

  it('parses revoke-unlock and reissue-key with target selectors and boolean flags', () => {
    expect(
      parseOpsArgs([
        'staging',
        'revoke-unlock',
        '--family',
        UUID_A,
        '--book',
        'book-1',
        '--reason',
        'slot_rental',
        '--no-notify',
        '--note',
        'Confirmed abuse',
        '--title',
        'Notice title',
        '--body',
        'Notice body',
      ]),
    ).toEqual({
      kind: 'revoke-unlock',
      target: 'staging',
      payload: {
        familyId: UUID_A,
        bookId: 'book-1',
        reason: 'slot_rental',
        note: 'Confirmed abuse',
        notifyAdmin: false,
        customTitle: 'Notice title',
        customBody: 'Notice body',
      },
    });
    const defaultNotify = parseOpsArgs([
      'staging',
      'revoke-unlock',
      '--key-id',
      UUID_B,
      '--reason',
      'refund',
    ]);
    expect(defaultNotify.kind === 'revoke-unlock' && defaultNotify.payload.notifyAdmin).toBe(true);
    expect(() =>
      parseOpsArgs(['staging', 'revoke-unlock', '--family', UUID_A, '--reason', 'refund']),
    ).toThrow(/bookId: required/);

    expect(
      parseOpsArgs([
        'staging',
        'reissue-key',
        '--code',
        VALID_CODE,
        '--to-email',
        'parent@example.com',
        '--batch',
        'reissue-1',
        '--note',
        'Wrong family',
        '--force',
      ]),
    ).toEqual({
      kind: 'reissue-key',
      target: 'staging',
      payload: {
        code: NORMALIZED_CODE,
        toEmail: 'parent@example.com',
        batchId: 'reissue-1',
        note: 'Wrong family',
        force: true,
      },
    });
    expect(() =>
      parseOpsArgs([
        'staging',
        'reissue-key',
        '--key-id',
        UUID_A,
        '--to-parent',
        UUID_B,
        '--to-email',
        'parent@example.com',
      ]),
    ).toThrow(/Invalid arguments for reissue-key/);
  });

  it('parses audit-report, send-notice and deliver-key', () => {
    expect(parseOpsArgs(['staging', 'audit-report'])).toEqual({
      kind: 'audit-report',
      target: 'staging',
      payload: { windowDays: 90 },
    });
    expect(
      parseOpsArgs([
        'staging',
        'audit-report',
        '--window-days',
        '30',
        '--book',
        'book-1',
        '--yellow-children',
        '3',
        '--red-children',
        '5',
        '--red-login-links',
        '15',
        '--out',
        'reports',
      ]),
    ).toEqual({
      kind: 'audit-report',
      target: 'staging',
      outDir: 'reports',
      payload: {
        windowDays: 30,
        bookId: 'book-1',
        thresholds: {
          yellowChildrenCount: 3,
          redChildrenCount: 5,
          redLoginLinks: 15,
        },
      },
    });
    expect(() => parseOpsArgs(['staging', 'audit-report', '--yellow-children', '8'])).toThrow(
      /Invalid arguments for audit-report/,
    );
    expect(() =>
      parseOpsArgs(['staging', 'audit-report', '--yellow-children', '8', '--red-children', '5']),
    ).toThrow(/Invalid arguments for audit-report/);

    expect(
      parseOpsArgs([
        'staging',
        'send-notice',
        '--email',
        'parent@example.com',
        '--kind',
        'warning',
        '--template',
        'slot_rental_warning',
        '--book',
        'book-1',
      ]),
    ).toEqual({
      kind: 'send-notice',
      target: 'staging',
      payload: {
        email: 'parent@example.com',
        kind: 'warning',
        template: 'slot_rental_warning',
        bookId: 'book-1',
      },
    });
    expect(() =>
      parseOpsArgs(['staging', 'send-notice', '--parent', UUID_A, '--kind', 'notice']),
    ).toThrow(/title: required/);

    expect(
      parseOpsArgs([
        'staging',
        'deliver-key',
        '--parent',
        UUID_A,
        '--book',
        'book-1',
        '--batch',
        'cs-01',
        '--duration-days',
        '180',
        '--note',
        'Manual delivery',
        '--title',
        'Gift key',
        '--body',
        'Enjoy!',
      ]),
    ).toEqual({
      kind: 'deliver-key',
      target: 'staging',
      payload: {
        parentId: UUID_A,
        bookId: 'book-1',
        batchId: 'cs-01',
        durationDays: 180,
        note: 'Manual delivery',
        title: 'Gift key',
        body: 'Enjoy!',
      },
    });
  });
});

describe('CSV formatting and formula injection neutralization', () => {
  it('neutralizes spreadsheet formula prefixes and encodes RFC-4180 cells', () => {
    expect(neutralizeCsvFormula('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(neutralizeCsvFormula('+cmd|calc')).toBe("'+cmd|calc");
    expect(neutralizeCsvFormula('-1+1')).toBe("'-1+1");
    expect(neutralizeCsvFormula('@SUM(1)')).toBe("'@SUM(1)");
    expect(neutralizeCsvFormula('\t=1+1')).toBe("'\t=1+1");
    expect(neutralizeCsvFormula('\r=1+1')).toBe("'\r=1+1");
    expect(neutralizeCsvFormula('  =1+1')).toBe("'  =1+1");
    expect(neutralizeCsvFormula('林悦的家')).toBe('林悦的家');
    expect(neutralizeCsvFormula('linyue@example.com')).toBe('linyue@example.com');

    expect(escapeCsvCell('plain')).toBe('plain');
    expect(escapeCsvCell('a, "b"\nc')).toBe('"a, ""b""\nc"');
  });

  it('formats generated keys CSV with UTF-8 BOM while keeping codes and URLs untouched', () => {
    const csv = formatKeysCsv({
      batchId: '=tb-2026',
      bookId: 'abrsm-theory-grade-5',
      bookTitle: '乐理五级',
      durationDays: null,
      keys: [
        {
          id: UUID_A,
          code: VALID_CODE,
          codeHint: '2345-****-****-EFGH',
          unlockUrl: `https://thinklet.example/unlock?code=${VALID_CODE}`,
        },
      ],
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('id,book_id,batch_id,code,code_hint,unlock_url,duration_days');
    expect(lines[1]).toBe(
      `${UUID_A},abrsm-theory-grade-5,'=tb-2026,${VALID_CODE},2345-****-****-EFGH,https://thinklet.example/unlock?code=${VALID_CODE},`,
    );
    expect(lines[2]).toBe('');
  });

  it('formats audit report CSV with UTF-8 BOM and formula-safe text columns', () => {
    const csv = formatAuditReportCsv({
      generatedAt: '2026-12-25T10:00:00Z',
      windowDays: 90,
      summary: { total: 2, red: 1, yellow: 0, green: 1 },
      items: [
        {
          familyId: UUID_A,
          familyName: '=cmd|"林悦,家"',
          adminParentId: UUID_B,
          adminName: '+管理员',
          adminEmail: '@evil@example.com',
          bookId: 'book-1',
          bookTitle: '-《乐理五级》',
          unlockedAt: '2026-10-01T00:00:00Z',
          tier: 'red',
          signals: ['children_all_time_red', 'churn_in_window_yellow'],
          metrics: {
            distinctChildrenAssigned: 7,
            currentChildrenCount: 2,
            parentCount: 3,
            churnCount: 4,
            maxChildPasswordResets: 5,
            maxChildDeviceRevokes: 2,
            maxChildLoginLinks: 9,
            maxChildRememberedDevices: 4,
          },
        },
        {
          familyId: UUID_C,
          familyName: '外婆家',
          adminParentId: null,
          adminName: null,
          adminEmail: null,
          bookId: 'book-2',
          bookTitle: '四季里的古诗',
          unlockedAt: '2026-11-01T00:00:00Z',
          tier: 'green',
          signals: [],
          metrics: {
            distinctChildrenAssigned: 1,
            currentChildrenCount: 1,
            parentCount: 1,
            churnCount: 0,
            maxChildPasswordResets: 0,
            maxChildDeviceRevokes: 0,
            maxChildLoginLinks: 1,
            maxChildRememberedDevices: 1,
          },
        },
      ],
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(
      'tier,signals,family_id,family_name,admin_parent_id,admin_name,admin_email,book_id,book_title,unlocked_at,distinct_children_assigned,current_children_count,parent_count,churn_count,max_child_password_resets,max_child_device_revokes,max_child_login_links,max_child_remembered_devices',
    );
    expect(lines[1]).toBe(
      `red,children_all_time_red; churn_in_window_yellow,${UUID_A},"'=cmd|""林悦,家""",${UUID_B},'+管理员,'@evil@example.com,book-1,'-《乐理五级》,2026-10-01T00:00:00Z,7,2,3,4,5,2,9,4`,
    );
    expect(lines[2]).toBe(
      `green,,${UUID_C},外婆家,,,,book-2,四季里的古诗,2026-11-01T00:00:00Z,1,1,1,0,0,0,1,1`,
    );
  });
});

describe('command runner (runOpsCommand)', () => {
  const fixedNow = () => new Date('2026-12-25T22:17:11.123Z');
  const fixedSuffix = () => 'a1b2c3';

  it('runs generate-keys, ensures outDir before minting, writes exclusive CSV with ms+hex suffix, and NEVER prints plaintext codes or API key', async () => {
    const order: string[] = [];
    const { fetch: baseFetch, calls } = mockJsonFetch(201, {
      batchId: 'tb/2026 12',
      bookId: 'book-1',
      bookTitle: '乐理五级',
      durationDays: 365,
      keys: [
        {
          id: UUID_A,
          code: VALID_CODE,
          codeHint: '2345-****-****-EFGH',
          unlockUrl: `https://thinklet.example/unlock?code=${VALID_CODE}`,
        },
      ],
    });
    const fetch: OpsFetch = (input, init) => {
      order.push('fetch');
      return baseFetch(input, init);
    };
    const written = new Map<
      string,
      { content: string; sensitive?: boolean; exclusive?: boolean }
    >();
    const command = parseOpsArgs([
      'staging',
      'generate-keys',
      '--book',
      'book-1',
      '--count',
      '1',
      '--batch',
      'tb/2026 12',
      '--duration-days',
      '365',
    ]);
    if (command.kind !== 'generate-keys') throw new Error('expected generate-keys');

    const result = await runOpsCommand(command, TEST_ENV, {
      repoRoot: '/repo',
      fetch,
      ensureDir: (dirPath) => {
        order.push(`ensureDir:${dirPath}`);
      },
      writeFile: (filePath, content, options) => {
        order.push('writeFile');
        written.set(filePath, {
          content,
          ...(options?.sensitive ? { sensitive: true } : {}),
          ...(options?.exclusive ? { exclusive: true } : {}),
        });
      },
      now: fixedNow,
      randomSuffix: fixedSuffix,
    });

    expect(order).toEqual([`ensureDir:${join('/repo', 'ops-output')}`, 'fetch', 'writeFile']);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://ops.example.com/api/ops/unlock-keys/batch');
    expect(calls[0]?.headers['Authorization']).toBe(`Bearer ${SECRET_API_KEY}`);

    const expectedPath = join(
      '/repo',
      'ops-output',
      'keys-staging-tb-2026-12-20261225T221711123Z-a1b2c3.csv',
    );
    expect(result.writtenFiles).toEqual([expectedPath]);
    expect(written.get(expectedPath)?.sensitive).toBe(true);
    expect(written.get(expectedPath)?.exclusive).toBe(true);
    expect(written.get(expectedPath)?.content).toContain(VALID_CODE);

    expect(result.output).toContain('tb/2026 12');
    expect(result.output).toContain('乐理五级');
    expect(result.output).toContain('1 unlock key(s)');
    expect(result.output).toContain(expectedPath);
    expect(result.output).not.toContain(VALID_CODE);
    expect(result.output).not.toContain(NORMALIZED_CODE);
    expect(result.output).not.toContain(SECRET_API_KEY);
  });

  it('aborts generate-keys before calling the API if ensureDir fails, and warns with void-keys guidance on post-mint write failure', async () => {
    const command = parseOpsArgs([
      'staging',
      'generate-keys',
      '--book',
      'book-1',
      '--count',
      '2',
      '--batch',
      'tb-late-fail',
    ]);
    if (command.kind !== 'generate-keys') throw new Error('expected generate-keys');

    const preflight = mockJsonFetch(201, {});
    await expect(
      runOpsCommand(command, TEST_ENV, {
        repoRoot: '/repo',
        fetch: preflight.fetch,
        ensureDir: () => {
          throw new Error('EACCES: permission denied');
        },
        writeFile: vi.fn(),
        now: fixedNow,
        randomSuffix: fixedSuffix,
      }),
    ).rejects.toThrow(/EACCES/);
    expect(preflight.calls).toHaveLength(0);

    const postMint = mockJsonFetch(201, {
      batchId: 'tb-late-fail',
      bookId: 'book-1',
      bookTitle: '乐理五级',
      durationDays: null,
      keys: [
        {
          id: UUID_A,
          code: VALID_CODE,
          codeHint: '2345-****-****-EFGH',
          unlockUrl: `https://thinklet.example/unlock/${VALID_CODE}`,
        },
      ],
    });
    let lateError = '';
    try {
      await runOpsCommand(command, TEST_ENV, {
        repoRoot: '/repo',
        fetch: postMint.fetch,
        ensureDir: vi.fn(),
        writeFile: () => {
          throw new Error('ENOSPC: no space left on device');
        },
        now: fixedNow,
        randomSuffix: fixedSuffix,
      });
    } catch (error) {
      lateError = error instanceof Error ? error.message : String(error);
    }
    expect(lateError).toContain('tb-late-fail');
    expect(lateError).toContain('void-keys --batch tb-late-fail');
    expect(lateError).toContain('ENOSPC');
    expect(lateError).not.toContain(VALID_CODE);
    expect(lateError).not.toContain(NORMALIZED_CODE);
    expect(lateError).not.toContain(SECRET_API_KEY);
  });

  it('produces unique filenames when generate-keys runs twice in the same millisecond', async () => {
    const command = parseOpsArgs([
      'staging',
      'generate-keys',
      '--book',
      'book-1',
      '--count',
      '1',
      '--batch',
      '中文批次',
    ]);
    if (command.kind !== 'generate-keys') throw new Error('expected generate-keys');

    const { fetch } = mockJsonFetch(201, {
      batchId: '中文批次',
      bookId: 'book-1',
      bookTitle: '乐理五级',
      durationDays: null,
      keys: [
        {
          id: UUID_A,
          code: VALID_CODE,
          codeHint: '2345-****-****-EFGH',
          unlockUrl: `https://thinklet.example/unlock/${VALID_CODE}`,
        },
      ],
    });
    const first = await runOpsCommand(command, TEST_ENV, {
      repoRoot: '/repo',
      fetch,
      writeFile: vi.fn(),
      now: fixedNow,
    });
    const second = await runOpsCommand(command, TEST_ENV, {
      repoRoot: '/repo',
      fetch,
      writeFile: vi.fn(),
      now: fixedNow,
    });
    expect(first.writtenFiles[0]).not.toBe(second.writtenFiles[0]);
  });

  it('runs audit-report, writes both CSV and JSON files and prints summary counts', async () => {
    const reportBody = {
      generatedAt: '2026-12-25T22:17:11Z',
      windowDays: 90,
      summary: { total: 5, red: 1, yellow: 2, green: 2 },
      items: [],
    };
    const { fetch, calls } = mockJsonFetch(200, reportBody);
    const written = new Map<string, string>();
    const command = parseOpsArgs(['staging', 'audit-report', '--out', 'exports']);
    if (command.kind !== 'audit-report') throw new Error('expected audit-report');

    const result = await runOpsCommand(command, TEST_ENV, {
      repoRoot: '/repo',
      fetch,
      writeFile: (filePath, content) => {
        written.set(filePath, content);
      },
      now: fixedNow,
      randomSuffix: fixedSuffix,
    });

    expect(calls[0]?.url).toBe('https://ops.example.com/api/ops/audit-report');
    const csvPath = resolve('/repo', 'exports', 'audit-staging-20261225T221711123Z-a1b2c3.csv');
    const jsonPath = resolve('/repo', 'exports', 'audit-staging-20261225T221711123Z-a1b2c3.json');
    expect(result.writtenFiles).toEqual([csvPath, jsonPath]);
    expect(written.get(csvPath)?.startsWith('\uFEFF')).toBe(true);
    expect(JSON.parse(written.get(jsonPath) ?? '')).toEqual(reportBody);
    expect(result.output).toContain('total=5, red=1, yellow=2, green=2');
    expect(result.output).toContain(csvPath);
    expect(result.output).toContain(jsonPath);
    expect(result.output).not.toContain(SECRET_API_KEY);
  });

  it('dispatches the remaining 6 subcommands to their exact endpoints and formats JSON summaries', async () => {
    const scenarios = [
      {
        argv: ['staging', 'void-keys', '--batch', 'b-1'],
        endpoint: '/api/ops/unlock-keys/void',
        response: { voidedCount: 3 },
      },
      {
        argv: ['staging', 'inspect-key', '--key-id', UUID_A],
        endpoint: '/api/ops/unlock-keys/inspect',
        response: {
          id: UUID_A,
          bookId: 'book-1',
          bookTitle: '乐理五级',
          batchId: 'b-1',
          codeHint: '2345-****-****-EFGH',
          status: 'claimed',
          durationDays: null,
          deliveredToParentId: null,
          claimedFamilyId: UUID_B,
          claimedFamilyName: '林悦的家',
          claimedByParentId: UUID_C,
          claimedAt: '2026-12-01T00:00:00Z',
          voidedAt: null,
          note: null,
          createdAt: '2026-11-30T00:00:00Z',
          unlockStatus: 'active',
          unlockExpiresAt: null,
          hasPaidUnitUsage: true,
          usageSummary: {
            practiceResultsCount: 2,
            lectureViewsCount: 1,
            studySessionsCount: 1,
            auditEventsCount: 3,
            distinctChildrenCount: 1,
          },
        },
      },
      {
        argv: ['staging', 'revoke-unlock', '--key-id', UUID_A, '--reason', 'refund'],
        endpoint: '/api/ops/unlocks/revoke',
        response: {
          familyId: UUID_B,
          bookId: 'book-1',
          status: 'revoked',
          revokedAt: '2026-12-25T00:00:00Z',
          notifiedAdminParentId: UUID_C,
        },
      },
      {
        argv: ['staging', 'reissue-key', '--key-id', UUID_A, '--to-parent', UUID_C],
        endpoint: '/api/ops/unlocks/reissue',
        response: {
          revokedFamilyId: UUID_B,
          bookId: 'book-1',
          newKeyId: UUID_A,
          deliveredToParentId: UUID_C,
          messageId: UUID_B,
          oldAdminNotifiedParentId: UUID_C,
        },
      },
      {
        argv: [
          'staging',
          'send-notice',
          '--email',
          'parent@example.com',
          '--kind',
          'notice',
          '--title',
          'Hello',
          '--body',
          'World',
        ],
        endpoint: '/api/ops/inbox/notice',
        response: { messageId: UUID_A, parentId: UUID_B, kind: 'notice' },
      },
      {
        argv: ['staging', 'deliver-key', '--parent', UUID_B, '--book', 'book-1', '--batch', 'cs-1'],
        endpoint: '/api/ops/inbox/deliver-key',
        response: {
          keyId: UUID_A,
          messageId: UUID_C,
          parentId: UUID_B,
          bookId: 'book-1',
          batchId: 'cs-1',
        },
      },
    ] as const;

    for (const scenario of scenarios) {
      const command = parseOpsArgs(scenario.argv);
      if (command.kind === 'help') throw new Error('unexpected help');
      const { fetch, calls } = mockJsonFetch(200, scenario.response);
      const writeFile = vi.fn();

      const result = await runOpsCommand(command, TEST_ENV, {
        repoRoot: '/repo',
        fetch,
        writeFile,
      });

      expect(calls[0]?.url).toBe(`https://ops.example.com${scenario.endpoint}`);
      expect(calls[0]?.headers['Authorization']).toBe(`Bearer ${SECRET_API_KEY}`);
      expect(writeFile).not.toHaveBeenCalled();
      expect(result.writtenFiles).toEqual([]);
      expect(JSON.parse(result.output)).toEqual(scenario.response);
      expect(result.output).not.toContain(SECRET_API_KEY);
    }
  });

  it('maps 401, 404, 400, 409, 429 and malformed responses into clear errors without leaking secrets', async () => {
    const command = parseOpsArgs(['staging', 'void-keys', '--batch', 'b-1']);
    if (command.kind === 'help') throw new Error('unexpected help');

    const errorCases: Array<{ status: number; body: unknown; expected: RegExp }> = [
      {
        status: 401,
        body: { error: { code: 'unauthenticated', requestId: 'req-401' } },
        expected: /HTTP 401 \(unauthenticated, requestId=req-401\).*OPS_API_KEY/,
      },
      {
        status: 404,
        body: { error: { code: 'not_found', requestId: 'req-404' } },
        expected: /HTTP 404 \(not_found, requestId=req-404\).*OPS_API_KEY is enabled/,
      },
      {
        status: 400,
        body: {
          error: {
            code: 'invalid_request',
            requestId: 'req-400',
            fields: [{ path: 'batchId', code: 'invalid' }],
          },
        },
        expected: /HTTP 400 \(invalid_request, requestId=req-400\); fields=\[batchId:invalid\]/,
      },
      {
        status: 409,
        body: { error: { code: 'book_in_use', requestId: 'req-409' } },
        expected: /HTTP 409 \(book_in_use, requestId=req-409\)/,
      },
      {
        status: 429,
        body: { error: { code: 'rate_limited', requestId: 'req-429', retryAfterSeconds: 420 } },
        expected: /HTTP 429 \(rate_limited, requestId=req-429\); retryAfter=420s/,
      },
      {
        status: 502,
        body: '<html>Bad Gateway</html>',
        expected: /HTTP 502/,
      },
      {
        status: 200,
        body: 'not-json',
        expected: /invalid JSON/,
      },
      {
        status: 200,
        body: { unexpected: true },
        expected: /unexpected response shape/,
      },
    ];

    for (const testCase of errorCases) {
      const { fetch } = mockJsonFetch(testCase.status, testCase.body);
      let message = '';
      try {
        await runOpsCommand(command, TEST_ENV, {
          repoRoot: '/repo',
          fetch,
          writeFile: vi.fn(),
        });
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toMatch(testCase.expected);
      expect(message).not.toContain(SECRET_API_KEY);
    }
  });
});
