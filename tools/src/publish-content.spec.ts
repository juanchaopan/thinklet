import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assertCleanContentWorktree,
  buildRecordsItemsPayload,
  confirmDeleteRecords,
  CONTENT_IMPORT_WORKFLOW,
  CONTENT_RECORDS_WORKFLOW,
  credentialsFilePath,
  dispatchAndWatchWorkflow,
  executeBucketMirror,
  executePublishSteps,
  findNewRunId,
  importWorkflowArgs,
  listRunsArgs,
  loadPublishCredentials,
  mediaTypeForKey,
  normalizeEtag,
  parseEnvFile,
  parsePublishArgs,
  parseTargetOnlyArg,
  planBucketMirror,
  readLocalMirrorFiles,
  recordsWorkflowArgs,
  runLocalContentCheck,
  validateTarget,
  watchRunArgs,
  type GhRunner,
  type LocalMirrorFile,
  type MirrorStore,
  type RemoteMirrorObject,
} from './publish-content.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fixtureContentDir = join(repoRoot, 'apps', 'api', 'test', 'fixtures', 'lesson-content');

function md5Of(text: string): string {
  return createHash('md5').update(text).digest('hex');
}

describe('target validation and credentials loading', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'thinklet-publish-creds-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('validates target names and resolves default or explicit credential file paths', () => {
    expect(validateTarget('staging')).toBe('staging');
    expect(validateTarget('prod-cn-1')).toBe('prod-cn-1');
    expect(() => validateTarget(undefined)).toThrow(/target/i);
    expect(() => validateTarget('../escape')).toThrow(/target/i);

    expect(credentialsFilePath(tempDir, 'staging')).toBe(join(tempDir, '.env.publish.staging'));
    expect(credentialsFilePath(tempDir, 'staging', 'custom.env')).toBe(join(tempDir, 'custom.env'));
  });

  it('parses publish CLI target and --mirror-only flag', () => {
    expect(parsePublishArgs(['staging'])).toEqual({ target: 'staging', mirrorOnly: false });
    expect(parsePublishArgs(['--', 'staging'])).toEqual({ target: 'staging', mirrorOnly: false });
    expect(parsePublishArgs(['staging', '--mirror-only'])).toEqual({
      target: 'staging',
      mirrorOnly: true,
    });
    expect(parsePublishArgs(['--', '--mirror-only', 'production'])).toEqual({
      target: 'production',
      mirrorOnly: true,
    });
    expect(() => parsePublishArgs([])).toThrow(/exactly one deployment target/i);
    expect(() => parsePublishArgs(['--mirror-only'])).toThrow(/exactly one deployment target/i);
    expect(() => parsePublishArgs(['staging', 'production'])).toThrow(
      /exactly one deployment target/i,
    );
    expect(() => parsePublishArgs(['staging', '--unknown'])).toThrow(/Unknown option/);
    expect(() => parsePublishArgs(['../bad'])).toThrow(/target/i);

    expect(parseTargetOnlyArg(['staging'])).toBe('staging');
    expect(parseTargetOnlyArg(['--', 'production'])).toBe('production');
    expect(() => parseTargetOnlyArg([])).toThrow(/exactly one deployment target/i);
    expect(() => parseTargetOnlyArg(['staging', 'production'])).toThrow(
      /exactly one deployment target/i,
    );
    expect(() => parseTargetOnlyArg(['staging', '--mirror-only'])).toThrow(/Unknown option/);
    expect(() => parseTargetOnlyArg(['staging', '--unknown'])).toThrow(/Unknown option/);
    expect(() => parseTargetOnlyArg(['../bad'])).toThrow(/target/i);
  });

  it('parses dotenv credential files and omits secret values from errors', () => {
    const file = join(tempDir, '.env.publish.staging');
    writeFileSync(
      file,
      [
        '# Staging storage credentials',
        'S3_ENDPOINT=https://storage.example',
        'export S3_REGION="ap-southeast-1"',
        "S3_BUCKET='thinklet-staging'",
        'S3_ACCESS_KEY_ID=key-123',
        'S3_SECRET_ACCESS_KEY=super-secret-value',
        'S3_FORCE_PATH_STYLE=true',
      ].join('\n'),
    );

    expect(loadPublishCredentials(file)).toEqual({
      endpoint: 'https://storage.example',
      region: 'ap-southeast-1',
      bucket: 'thinklet-staging',
      accessKeyId: 'key-123',
      secretAccessKey: 'super-secret-value',
      forcePathStyle: true,
    });

    const incomplete = join(tempDir, '.env.publish.incomplete');
    writeFileSync(
      incomplete,
      'S3_ENDPOINT=https://storage.example\nS3_SECRET_ACCESS_KEY=secret-val\n',
    );
    let message = '';
    try {
      loadPublishCredentials(incomplete);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('S3_REGION');
    expect(message).toContain('S3_BUCKET');
    expect(message).toContain('S3_ACCESS_KEY_ID');
    expect(message).not.toContain('secret-val');

    expect(() => loadPublishCredentials(join(tempDir, 'missing.env'))).toThrow(/not found/i);
    expect(parseEnvFile('INVALID_LINE\n# comment\nA=1\n')).toEqual({ A: '1' });
  });
});

describe('clean content worktree guard and local content check', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'thinklet-clean-content-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('passes when git status reports a clean worktree and refuses modified or untracked files', () => {
    expect(() => assertCleanContentWorktree(tempDir, () => '')).not.toThrow();
    expect(() =>
      assertCleanContentWorktree(tempDir, () => ' M books/b1/book.yaml\n?? books/b1/new.png\n'),
    ).toThrow(/uncommitted changes[\s\S]*books\/b1\/book\.yaml[\s\S]*books\/b1\/new\.png/);
    expect(() => assertCleanContentWorktree(join(tempDir, 'missing'), () => '')).toThrow(
      /does not exist/i,
    );
  });

  it('passes explicit content directories with spaces via CONTENT_DIR env instead of shell CLI args', () => {
    const spacedPath = 'C:\\Users\\demo\\AI Projects\\thinklet\\content';
    const spawnMock = vi.fn(() => ({ status: 0 }));

    runLocalContentCheck(tempDir, spacedPath, spawnMock);

    expect(spawnMock).toHaveBeenCalledWith(
      'pnpm',
      ['exec', 'task', 'content'],
      expect.objectContaining({
        cwd: tempDir,
        stdio: 'inherit',
        env: expect.objectContaining({ CONTENT_DIR: spacedPath }),
      }),
    );

    const failingSpawn = vi.fn(() => ({ status: 1 }));
    expect(() => runLocalContentCheck(tempDir, undefined, failingSpawn)).toThrow(/exit code 1/);
  });
});

describe('RECORDS_ITEMS payload builder', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'thinklet-records-items-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('builds compact RECORDS_ITEMS JSON with workflows, grades, items and practice parts from content/', () => {
    const { payload, json } = buildRecordsItemsPayload(fixtureContentDir);

    expect(payload).toEqual({
      workflows: {
        'sample-lecture': { from: 'grade-4', to: 'grade-8' },
        'sample-practice': { from: 'grade-4', to: 'grade-8' },
      },
      books: [
        {
          id: 'abrsm-theory-grade-5',
          items: [
            { name: 'rhythm-intro', kind: 'lecture', workflow: 'sample-lecture' },
            {
              name: 'rhythm-practice-1',
              kind: 'practice',
              workflow: 'sample-practice',
              parts: ['(a)', '(b)'],
            },
            {
              name: 'rhythm-practice-2',
              kind: 'practice',
              workflow: 'sample-practice',
              parts: ['(a)', '(b)'],
            },
            { name: 'pitch-intro', kind: 'lecture', workflow: 'sample-lecture' },
            {
              name: 'pitch-practice-1',
              kind: 'practice',
              workflow: 'sample-practice',
              parts: ['(a)', '(b)'],
            },
          ],
        },
      ],
    });
    expect(JSON.parse(json)).toEqual(payload);
  });

  it('rejects broken content folders before building RECORDS_ITEMS', () => {
    cpSync(fixtureContentDir, tempDir, { recursive: true });
    writeFileSync(join(tempDir, 'books', 'abrsm-theory-grade-5', 'book.yaml'), 'units: []\n');

    expect(() => buildRecordsItemsPayload(tempDir)).toThrow(/Content check failed/);
  });
});

describe('bucket mirror planning and upload-before-delete execution', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'thinklet-mirror-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('skips unchanged files, uploads new/changed files FIRST and deletes obsolete keys AFTER', async () => {
    const sameBytes = Buffer.from('unchanged-yaml');
    const changedBytes = Buffer.from('updated-yaml-v2');
    const newCoverBytes = Buffer.from('webp-cover-bytes');

    const localFiles: LocalMirrorFile[] = [
      {
        key: 'books/abrsm-theory-grade-5/book.yaml',
        fullPath: '/local/book.yaml',
        size: sameBytes.byteLength,
        md5: md5Of(sameBytes.toString()),
      },
      {
        key: 'books/abrsm-theory-grade-5/cover.webp',
        fullPath: '/local/cover.webp',
        size: newCoverBytes.byteLength,
        md5: md5Of(newCoverBytes.toString()),
      },
      {
        key: 'themes/warm-paper.yaml',
        fullPath: '/local/warm-paper.yaml',
        size: changedBytes.byteLength,
        md5: md5Of(changedBytes.toString()),
      },
    ];
    const remoteObjects: RemoteMirrorObject[] = [
      {
        key: 'books/abrsm-theory-grade-5/book.yaml',
        size: sameBytes.byteLength,
        etag: `"${md5Of(sameBytes.toString())}"`,
      },
      {
        key: 'books/abrsm-theory-grade-5/cover.png',
        size: 123,
        etag: '"deadbeef"',
      },
      {
        key: 'books/sample-book-1/cover.png',
        size: 456,
        etag: '"cafebabe"',
      },
      {
        key: 'themes/warm-paper.yaml',
        size: 10,
        etag: '"00000000000000000000000000000000"',
      },
    ];

    const plan = planBucketMirror(localFiles, remoteObjects);
    expect(plan.skip).toEqual(['books/abrsm-theory-grade-5/book.yaml']);
    expect(plan.upload.map((file) => file.key)).toEqual([
      'books/abrsm-theory-grade-5/cover.webp',
      'themes/warm-paper.yaml',
    ]);
    expect(plan.deleteKeys).toEqual([
      'books/abrsm-theory-grade-5/cover.png',
      'books/sample-book-1/cover.png',
    ]);

    const events: string[] = [];
    const store: MirrorStore = {
      listObjects: () => Promise.resolve(remoteObjects),
      putObject: (key, _body, contentType) => {
        events.push(`put:${key}:${contentType}`);
        return Promise.resolve();
      },
      deleteObject: (key) => {
        events.push(`delete:${key}`);
        return Promise.resolve();
      },
    };
    const fileMap: Record<string, Buffer> = {
      '/local/cover.webp': newCoverBytes,
      '/local/warm-paper.yaml': changedBytes,
    };

    const summary = await executeBucketMirror(
      store,
      localFiles,
      (fullPath) => fileMap[fullPath] ?? Buffer.alloc(0),
    );

    expect(summary).toEqual({ uploaded: 2, skipped: 1, deleted: 2 });
    // Every upload finishes before any delete starts (`cover.webp` uploaded before `cover.png` deleted).
    expect(events).toEqual([
      'put:books/abrsm-theory-grade-5/cover.webp:image/webp',
      'put:themes/warm-paper.yaml:application/yaml',
      'delete:books/abrsm-theory-grade-5/cover.png',
      'delete:books/sample-book-1/cover.png',
    ]);
  });

  it('bounds concurrent uploads and deletes while keeping every upload ahead of every delete', async () => {
    const localFiles: LocalMirrorFile[] = Array.from({ length: 7 }, (_, index) => ({
      key: `books/b1/items/i1/narration/line-${index}.mp3`,
      fullPath: `/local/line-${index}.mp3`,
      size: 4,
      md5: md5Of(`mp3${index}`),
    }));
    const remoteObjects: RemoteMirrorObject[] = Array.from({ length: 5 }, (_, index) => ({
      key: `books/b1/items/i1/narration/old-${index}.mp3`,
      size: 4,
      etag: '"0000"',
    }));

    let inFlightPuts = 0;
    let peakPuts = 0;
    let finishedPuts = 0;
    let inFlightDeletes = 0;
    let peakDeletes = 0;
    let deleteSawIncompletePuts = false;

    const tick = () => new Promise<void>((resolvePromise) => setTimeout(resolvePromise, 5));
    const store: MirrorStore = {
      listObjects: () => Promise.resolve(remoteObjects),
      putObject: async () => {
        inFlightPuts += 1;
        peakPuts = Math.max(peakPuts, inFlightPuts);
        await tick();
        inFlightPuts -= 1;
        finishedPuts += 1;
      },
      deleteObject: async () => {
        if (finishedPuts !== localFiles.length) {
          deleteSawIncompletePuts = true;
        }
        inFlightDeletes += 1;
        peakDeletes = Math.max(peakDeletes, inFlightDeletes);
        await tick();
        inFlightDeletes -= 1;
      },
    };

    const summary = await executeBucketMirror(store, localFiles, () => Buffer.from('mp3!'), 3);

    expect(summary).toEqual({ uploaded: 7, skipped: 0, deleted: 5 });
    expect(peakPuts).toBe(3);
    expect(peakDeletes).toBe(3);
    expect(deleteSawIncompletePuts).toBe(false);
  });

  it('reads local mirror files skipping .git and resolves media types and ETags', () => {
    mkdirSync(join(tempDir, '.git'), { recursive: true });
    mkdirSync(join(tempDir, 'books', 'b1'), { recursive: true });
    writeFileSync(join(tempDir, '.git', 'HEAD'), 'ref: refs/heads/content\n');
    writeFileSync(join(tempDir, 'books', 'b1', 'cover.png'), 'pngdata');

    const files = readLocalMirrorFiles(tempDir);
    expect(files).toEqual([
      {
        key: 'books/b1/cover.png',
        fullPath: join(tempDir, 'books/b1/cover.png'),
        size: 7,
        md5: md5Of('pngdata'),
      },
    ]);
    expect(normalizeEtag('"ABCD"')).toBe('abcd');
    expect(normalizeEtag(undefined)).toBeUndefined();
    expect(mediaTypeForKey('a.json')).toBe('application/json');
    expect(mediaTypeForKey('a.mp3')).toBe('audio/mpeg');
    expect(mediaTypeForKey('a.bin')).toBe('application/octet-stream');
  });
});

describe('gh workflow commands, polling and delete confirmation', () => {
  it('builds exact gh args for content-records, content-import, run list and run watch', () => {
    expect(recordsWorkflowArgs('staging', 'check', '{"books":[]}')).toEqual([
      'workflow',
      'run',
      CONTENT_RECORDS_WORKFLOW,
      '--ref',
      'main',
      '-f',
      'target=staging',
      '-f',
      'action=check',
      '-f',
      'items={"books":[]}',
    ]);
    expect(recordsWorkflowArgs('staging', 'delete', '{"books":[]}')).toEqual([
      'workflow',
      'run',
      CONTENT_RECORDS_WORKFLOW,
      '--ref',
      'main',
      '-f',
      'target=staging',
      '-f',
      'action=delete',
      '-f',
      'items={"books":[]}',
    ]);
    expect(importWorkflowArgs('staging')).toEqual([
      'workflow',
      'run',
      CONTENT_IMPORT_WORKFLOW,
      '--ref',
      'main',
      '-f',
      'target=staging',
    ]);
    expect(listRunsArgs(CONTENT_IMPORT_WORKFLOW)).toContain('workflow_dispatch');
    expect(watchRunArgs(999)).toEqual(['run', 'watch', '999', '--exit-status']);
  });

  it('dispatches a workflow, polls until the new run appears and watches it', async () => {
    const startedAt = Date.parse('2026-12-22T01:00:00Z');
    const capturedCalls: Array<readonly string[]> = [];
    const inheritedCalls: Array<readonly string[]> = [];
    let pollCount = 0;

    const runner: GhRunner = {
      capture(args) {
        capturedCalls.push(args);
        pollCount += 1;
        if (pollCount === 1) {
          return JSON.stringify([{ databaseId: 100, createdAt: '2026-12-22T00:50:00Z' }]);
        }
        if (pollCount === 2) {
          return JSON.stringify([{ databaseId: 100, createdAt: '2026-12-22T00:50:00Z' }]);
        }
        return JSON.stringify([
          { databaseId: 101, createdAt: '2026-12-22T01:00:01Z' },
          { databaseId: 100, createdAt: '2026-12-22T00:50:00Z' },
        ]);
      },
      inherit(args) {
        inheritedCalls.push(args);
      },
    };
    const sleep = vi.fn().mockResolvedValue(undefined);

    const runId = await dispatchAndWatchWorkflow({
      workflow: CONTENT_IMPORT_WORKFLOW,
      dispatchArgs: importWorkflowArgs('staging'),
      runner,
      sleep,
      now: () => startedAt,
      maxPolls: 5,
      pollIntervalMs: 10,
    });

    expect(runId).toBe(101);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(capturedCalls).toHaveLength(3);
    expect(inheritedCalls).toEqual([importWorkflowArgs('staging'), watchRunArgs(101)]);

    // Fails clearly if no new run appears within maxPolls.
    const emptyRunner: GhRunner = {
      capture: () => '[]',
      inherit: vi.fn(),
    };
    await expect(
      dispatchAndWatchWorkflow({
        workflow: CONTENT_IMPORT_WORKFLOW,
        dispatchArgs: importWorkflowArgs('staging'),
        runner: emptyRunner,
        sleep: () => Promise.resolve(),
        now: () => startedAt,
        maxPolls: 2,
        pollIntervalMs: 1,
      }),
    ).rejects.toThrow(/Timed out/);

    expect(
      findNewRunId([{ databaseId: 50, createdAt: '2026-12-21T00:00:00Z' }], new Set(), startedAt),
    ).toBeUndefined();
  });

  it('requires typing the exact target name to confirm delete-records', async () => {
    expect(await confirmDeleteRecords('staging', () => Promise.resolve('staging'))).toBe(true);
    expect(await confirmDeleteRecords('staging', () => Promise.resolve('  staging  '))).toBe(true);
    expect(await confirmDeleteRecords('staging', () => Promise.resolve('yes'))).toBe(false);
    expect(await confirmDeleteRecords('staging', () => Promise.resolve(''))).toBe(false);
  });

  it('skips content-import.yml when mirrorOnly is true while still checking records and mirroring', async () => {
    const dispatched: string[] = [];
    const logs: string[] = [];
    const putKeys: string[] = [];
    const store: MirrorStore = {
      listObjects: () => Promise.resolve([]),
      putObject: (key) => {
        putKeys.push(key);
        return Promise.resolve();
      },
      deleteObject: () => Promise.resolve(),
    };
    const runner: GhRunner = { capture: () => '[]', inherit: vi.fn() };
    const localFiles: LocalMirrorFile[] = [
      { key: 'books/b1/book.yaml', fullPath: '/local/book.yaml', size: 5, md5: md5Of('hello') },
    ];
    const loadLocalFiles = vi.fn(() => localFiles);
    const dispatch = vi.fn((opts: { readonly workflow: string }) => {
      dispatched.push(opts.workflow);
      return Promise.resolve(123);
    });

    const mirrorOnlyResult = await executePublishSteps({
      target: 'staging',
      mirrorOnly: true,
      itemsJson: '{"workflows":{},"books":[]}',
      bucket: 'thinklet-staging',
      contentDir: '/repo/content',
      loadLocalFiles,
      store,
      runner,
      readBytes: () => Buffer.from('hello'),
      dispatch,
      log: (message) => logs.push(message),
    });

    expect(mirrorOnlyResult).toEqual({
      uploaded: 1,
      skipped: 0,
      deleted: 0,
      importSkipped: true,
    });
    expect(loadLocalFiles).toHaveBeenCalledTimes(1);
    expect(loadLocalFiles).toHaveBeenCalledWith('/repo/content');
    expect(dispatched).toEqual([CONTENT_RECORDS_WORKFLOW]);
    expect(putKeys).toEqual(['books/b1/book.yaml']);
    expect(logs.some((line) => line.includes('--mirror-only'))).toBe(true);

    dispatched.length = 0;
    const fullResult = await executePublishSteps({
      target: 'staging',
      mirrorOnly: false,
      itemsJson: '{"workflows":{},"books":[]}',
      bucket: 'thinklet-staging',
      contentDir: '/repo/content',
      loadLocalFiles,
      store,
      runner,
      readBytes: () => Buffer.from('hello'),
      dispatch,
      log: () => {},
    });

    expect(fullResult).toEqual({
      uploaded: 1,
      skipped: 0,
      deleted: 0,
      importSkipped: false,
    });
    expect(dispatched).toEqual([CONTENT_RECORDS_WORKFLOW, CONTENT_IMPORT_WORKFLOW]);
  });

  it('defers loading local mirror files until content-records.yml succeeds', async () => {
    const loadLocalFiles = vi.fn(() => []);
    const listObjects = vi.fn(() => Promise.resolve([]));
    const store: MirrorStore = {
      listObjects,
      putObject: vi.fn(() => Promise.resolve()),
      deleteObject: vi.fn(() => Promise.resolve()),
    };
    const runner: GhRunner = { capture: () => '[]', inherit: vi.fn() };

    await expect(
      executePublishSteps({
        target: 'staging',
        mirrorOnly: false,
        itemsJson: '{"workflows":{},"books":[]}',
        bucket: 'thinklet-staging',
        contentDir: '/repo/content',
        loadLocalFiles,
        store,
        runner,
        dispatch: () => Promise.reject(new Error('records check failed')),
        log: () => {},
      }),
    ).rejects.toThrow(/records check failed/);

    expect(loadLocalFiles).not.toHaveBeenCalled();
    expect(listObjects).not.toHaveBeenCalled();
  });
});
