import { execFileSync, spawnSync, type SpawnSyncOptions } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import {
  DeleteObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  recordsItemsSchema,
  type RecordsBook,
  type RecordsItem,
  type RecordsItemsPayload,
  type WorkflowGradeRange,
} from '@thinklet/contracts';
import {
  checkContent,
  COMPONENT_INDEX,
  formatProblem,
  type CheckedBook,
  type ContentDocument,
} from '@thinklet/engine';
import { parse as parseYaml } from 'yaml';
import { git } from './git.ts';

/** GitHub Actions workflow filenames triggered by content publishing commands. */
export const CONTENT_RECORDS_WORKFLOW = 'content-records.yml';
export const CONTENT_IMPORT_WORKFLOW = 'content-import.yml';

/** Maximum character length GitHub Actions allows for a `workflow_dispatch` string input. */
export const MAX_WORKFLOW_INPUT_BYTES = 65_535;

/** Maximum concurrent uploads or deletes during bucket mirroring. */
export const MIRROR_CONCURRENCY = 8;

const TARGET_PATTERN = /^[a-z0-9-]+$/;

const MEDIA_TYPES: Readonly<Record<string, string>> = {
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

/** S3 credentials loaded from the target's uncommitted publish env file. */
export interface PublishBucketAccess {
  readonly endpoint: string;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly forcePathStyle: boolean;
}

/** One local file under `content/` ready to compare and upload. */
export interface LocalMirrorFile {
  readonly key: string;
  readonly fullPath: string;
  readonly size: number;
  readonly md5: string;
}

/** One existing object listed from the target S3 bucket. */
export interface RemoteMirrorObject {
  readonly key: string;
  readonly size: number;
  readonly etag?: string;
}

/** Planned mirror operations: upload every new or changed file before deleting obsolete keys. */
export interface MirrorPlan {
  readonly upload: readonly LocalMirrorFile[];
  readonly skip: readonly string[];
  readonly deleteKeys: readonly string[];
}

/** Counts reported after mirroring `content/` to a target bucket. */
export interface MirrorSummary {
  readonly uploaded: number;
  readonly skipped: number;
  readonly deleted: number;
}

/** Minimal object-storage interface for bucket mirroring, mocked in unit tests. */
export interface MirrorStore {
  listObjects(): Promise<RemoteMirrorObject[]>;
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  deleteObject(key: string): Promise<void>;
}

/** Metadata returned by `gh run list --json ...`. */
export interface WorkflowRunInfo {
  readonly databaseId: number;
  readonly createdAt: string;
  readonly status?: string;
  readonly conclusion?: string | null;
}

/** Injectable runner for `gh` CLI commands. */
export interface GhRunner {
  capture(args: readonly string[]): string;
  inherit(args: readonly string[]): void;
}

/** Injectable synchronous command runner for `runLocalContentCheck`. */
export type ContentCheckSpawn = (
  command: string,
  args: readonly string[],
  options: SpawnSyncOptions,
) => { readonly status: number | null };

/** Parsed CLI arguments for `task publish-content`. */
export interface PublishCliOptions {
  readonly target: string;
  readonly mirrorOnly: boolean;
}

/** Resolved inputs prepared before triggering content-records or content-import workflows. */
export interface PreparedPublishContext {
  readonly target: string;
  readonly contentDir: string;
  readonly itemsJson: string;
}

/** Result of executing remote publish checks, S3 mirroring and optional content import. */
export interface PublishExecutionSummary extends MirrorSummary {
  readonly importSkipped: boolean;
}

/** Code-point ascending comparator so plans and payloads never depend on host locale. */
function compareCodePoints(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Runs `worker` across `items` with at most `limit` in flight, resolving only when every item finishes. */
async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  let nextIndex = 0;
  const runWorker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const item = items[nextIndex];
      nextIndex += 1;
      if (item !== undefined) {
        await worker(item);
      }
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
}

/** Validates a deployment target name (e.g. `staging`) so it cannot escape local file paths. */
export function validateTarget(target: string | undefined): string {
  if (!target || !TARGET_PATTERN.test(target)) {
    throw new Error(
      'Specify a valid deployment target name (lowercase letters, digits and hyphens), e.g. `staging`.',
    );
  }
  return target;
}

/** Resolves the uncommitted credentials file for a target (default `.env.publish.<target>`). */
export function credentialsFilePath(repoRoot: string, target: string, explicit?: string): string {
  const validTarget = validateTarget(target);
  return explicit ? resolve(repoRoot, explicit) : join(repoRoot, `.env.publish.${validTarget}`);
}

/** Parses simple `KEY=VALUE` lines from a dotenv credentials file without mutating `process.env`. */
export function parseEnvFile(raw: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    const stripped = line.startsWith('export ') ? line.slice('export '.length).trim() : line;
    const eqIndex = stripped.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = stripped.slice(0, eqIndex).trim();
    const rawValue = stripped.slice(eqIndex + 1).trim();
    values[key] = unquoteEnvValue(rawValue);
  }
  return values;
}

function unquoteEnvValue(value: string): string {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

const REQUIRED_CREDENTIAL_KEYS = [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

/**
 * Loads target S3 credentials from an uncommitted local file. Error messages
 * name only the file path and missing variable names, never any secret value.
 */
export function loadPublishCredentials(filePath: string): PublishBucketAccess {
  if (!existsSync(filePath)) {
    throw new Error(
      `Publish credentials file not found: ${filePath}. Create this uncommitted file with S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_FORCE_PATH_STYLE.`,
    );
  }
  const env = parseEnvFile(readFileSync(filePath, 'utf8'));
  const missing = REQUIRED_CREDENTIAL_KEYS.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required variable(s) in ${filePath}: ${missing.join(', ')}`);
  }
  return {
    endpoint: env['S3_ENDPOINT'] ?? '',
    region: env['S3_REGION'] ?? '',
    bucket: env['S3_BUCKET'] ?? '',
    accessKeyId: env['S3_ACCESS_KEY_ID'] ?? '',
    secretAccessKey: env['S3_SECRET_ACCESS_KEY'] ?? '',
    forcePathStyle: env['S3_FORCE_PATH_STYLE'] === 'true',
  };
}

/**
 * Refuses to proceed when the `content/` git worktree has uncommitted
 * modifications or untracked files.
 */
export function assertCleanContentWorktree(
  contentDir: string,
  runGit: (cwd: string, args: string[]) => string = git,
): void {
  if (!existsSync(contentDir)) {
    throw new Error(`Content directory does not exist: ${contentDir}`);
  }
  const status = runGit(contentDir, ['status', '--porcelain', '--untracked-files=all']);
  const dirty = status
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line !== '');
  if (dirty.length > 0) {
    throw new Error(
      [
        `Refusing to proceed: ${contentDir} has uncommitted changes. Commit or discard them first:`,
        ...dirty.map((line) => `  ${line}`),
      ].join('\n'),
    );
  }
}

/**
 * Runs `pnpm exec task content` and throws on failure. Passes an explicit
 * directory through `CONTENT_DIR` in the child environment so paths containing
 * spaces are not split by the Windows command shell.
 */
export function runLocalContentCheck(
  repoRoot: string,
  explicitContentDir?: string,
  run: ContentCheckSpawn = spawnSync,
): void {
  const env =
    explicitContentDir === undefined
      ? process.env
      : { ...process.env, CONTENT_DIR: explicitContentDir };
  const result = run('pnpm', ['exec', 'task', 'content'], {
    cwd: repoRoot,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    throw new Error(`Local content check failed (exit code ${String(result.status)}).`);
  }
}

/** Parses `<target>` and optional `--mirror-only` for `task publish-content`. */
export function parsePublishArgs(argv: readonly string[]): PublishCliOptions {
  const positional: string[] = [];
  let mirrorOnly = false;

  for (const token of argv) {
    if (token === '--') continue;
    if (token === '--mirror-only') {
      mirrorOnly = true;
      continue;
    }
    if (token.startsWith('-')) {
      throw new Error(`Unknown option "${token}". Supported flag: --mirror-only.`);
    }
    positional.push(token);
  }

  if (positional.length !== 1) {
    throw new Error('Expected exactly one deployment target name, e.g. `staging`.');
  }
  return { target: validateTarget(positional[0]), mirrorOnly };
}

/** Parses a single `<target>` argument (rejecting flags such as `--mirror-only`). */
export function parseTargetOnlyArg(argv: readonly string[]): string {
  const positional: string[] = [];
  for (const token of argv) {
    if (token === '--') continue;
    if (token.startsWith('-')) {
      throw new Error(`Unknown option "${token}".`);
    }
    positional.push(token);
  }
  if (positional.length !== 1) {
    throw new Error('Expected exactly one deployment target name, e.g. `staging`.');
  }
  return validateTarget(positional[0]);
}

/** Verifies clean `content/`, runs `task content`, and builds the `RECORDS_ITEMS` payload. */
export function preparePublishContext(repoRoot: string, target: string): PreparedPublishContext {
  const validTarget = validateTarget(target);
  const explicitContentDir = process.env['CONTENT_DIR'];
  const contentDir = explicitContentDir || join(repoRoot, 'content');
  assertCleanContentWorktree(contentDir);
  console.log('Running local content check (`task content`)...');
  runLocalContentCheck(repoRoot, explicitContentDir);
  const { json: itemsJson } = buildRecordsItemsPayload(contentDir);
  return { target: validTarget, contentDir, itemsJson };
}

/** Walks `directory` recursively (skipping `.git` files and folders) into sorted `/`-paths. */
export function walkContentFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const parent = relative(directory, entry.parentPath);
      return (parent === '' ? entry.name : `${parent}/${entry.name}`).replaceAll('\\', '/');
    })
    .filter((path) => path !== '.git' && !path.startsWith('.git/'))
    .sort(compareCodePoints);
}

/** Collects every local file under `contentDir` with its byte length and lowercase hex MD5. */
export function readLocalMirrorFiles(contentDir: string): LocalMirrorFile[] {
  return walkContentFiles(contentDir).map((key) => {
    const fullPath = join(contentDir, key);
    const bytes = readFileSync(fullPath);
    return {
      key,
      fullPath,
      size: bytes.byteLength,
      md5: createHash('md5').update(bytes).digest('hex'),
    };
  });
}

function readContentDocuments(
  contentDir: string,
  paths: readonly string[],
): Record<string, ContentDocument> {
  const entries: Array<[string, ContentDocument]> = [];
  for (const path of paths) {
    if (!/\.(?:ya?ml|json)$/.test(path)) continue;
    const raw = readFileSync(join(contentDir, path), 'utf8');
    try {
      const parsed: unknown = path.endsWith('.json') ? JSON.parse(raw) : parseYaml(raw);
      entries.push([path, { value: parsed }]);
    } catch (error) {
      entries.push([path, { error: error instanceof Error ? error.message : String(error) }]);
    }
  }
  return Object.fromEntries(entries);
}

/** Builds the validated `RECORDS_ITEMS` payload from checked books. */
export function buildRecordsItemsFromBooks(
  checkedBooks: readonly CheckedBook[],
): RecordsItemsPayload {
  const workflows = new Map<string, WorkflowGradeRange>();
  const books: RecordsBook[] = [...checkedBooks]
    .sort((left, right) => compareCodePoints(left.id, right.id))
    .map((book) => {
      const items: RecordsItem[] = book.units.flatMap((unit) => {
        workflows.set(unit.lecture.workflow, unit.lecture.grades);
        const lecture: RecordsItem = {
          name: unit.lecture.name,
          kind: 'lecture',
          workflow: unit.lecture.workflow,
        };
        const practices: RecordsItem[] = unit.practices.map((practice) => {
          workflows.set(practice.workflow, practice.grades);
          return {
            name: practice.name,
            kind: 'practice',
            workflow: practice.workflow,
            parts: [...practice.parts],
          };
        });
        return [lecture, ...practices];
      });
      return { id: book.id, items };
    });

  const sortedWorkflows: Record<string, WorkflowGradeRange> = {};
  for (const name of [...workflows.keys()].sort(compareCodePoints)) {
    const range = workflows.get(name);
    if (range !== undefined) {
      sortedWorkflows[name] = range;
    }
  }
  return recordsItemsSchema.parse({ workflows: sortedWorkflows, books });
}

/**
 * Reads `contentDir`, validates structure with `@thinklet/engine` and serializes
 * the compact `RECORDS_ITEMS` JSON payload for `content-records.yml`.
 */
export function buildRecordsItemsPayload(contentDir: string): {
  payload: RecordsItemsPayload;
  json: string;
} {
  const paths = walkContentFiles(contentDir);
  const documents = readContentDocuments(contentDir, paths);
  const report = checkContent({ content: { paths, documents }, components: COMPONENT_INDEX });
  if (report.problems.length > 0) {
    throw new Error(
      [
        `Content check failed with ${report.problems.length} problem(s):`,
        ...report.problems.map((problem) => `- ${formatProblem(problem)}`),
      ].join('\n'),
    );
  }
  const payload = buildRecordsItemsFromBooks(report.books);
  const json = JSON.stringify(payload);
  if (Buffer.byteLength(json, 'utf8') > MAX_WORKFLOW_INPUT_BYTES) {
    throw new Error(
      `RECORDS_ITEMS payload exceeds GitHub Actions input limit (${MAX_WORKFLOW_INPUT_BYTES} bytes).`,
    );
  }
  return { payload, json };
}

/** Normalizes an S3 ETag by removing surrounding quotes and lowercasing. */
export function normalizeEtag(etag: string | undefined): string | undefined {
  if (!etag) return undefined;
  return etag.replace(/^"+|"+$/g, '').toLowerCase();
}

/** Returns the MIME type for a content object key. */
export function mediaTypeForKey(key: string): string {
  const extension = /\.[a-z0-9]+$/i.exec(key)?.[0].toLowerCase();
  return (extension && MEDIA_TYPES[extension]) || 'application/octet-stream';
}

/**
 * Plans how to mirror `localFiles` onto `remoteObjects`: uploads new or
 * modified objects (comparing byte size and single-part MD5 ETag), skips
 * identical ones, and marks obsolete remote keys for deletion afterwards.
 */
export function planBucketMirror(
  localFiles: readonly LocalMirrorFile[],
  remoteObjects: readonly RemoteMirrorObject[],
): MirrorPlan {
  const remoteByKey = new Map(remoteObjects.map((object) => [object.key, object]));
  const localKeys = new Set<string>();
  const upload: LocalMirrorFile[] = [];
  const skip: string[] = [];

  for (const file of [...localFiles].sort((left, right) =>
    compareCodePoints(left.key, right.key),
  )) {
    localKeys.add(file.key);
    const remote = remoteByKey.get(file.key);
    const matches = remote?.size === file.size && normalizeEtag(remote.etag) === file.md5;
    if (matches) {
      skip.push(file.key);
    } else {
      upload.push(file);
    }
  }

  const deleteKeys = remoteObjects
    .map((object) => object.key)
    .filter((key) => !localKeys.has(key))
    .sort(compareCodePoints);

  return { upload, skip, deleteKeys };
}

/**
 * Executes a bucket mirror in two strict phases with bounded concurrency:
 * every new and changed file upload finishes BEFORE any obsolete remote key
 * delete begins, so format changes such as `cover.png` -> `cover.webp` never
 * leave a book without a cover.
 */
export async function executeBucketMirror(
  store: MirrorStore,
  localFiles: readonly LocalMirrorFile[],
  readBytes: (fullPath: string) => Buffer = (fullPath) => readFileSync(fullPath),
  concurrency = MIRROR_CONCURRENCY,
): Promise<MirrorSummary> {
  const remoteObjects = await store.listObjects();
  const plan = planBucketMirror(localFiles, remoteObjects);

  await runWithConcurrency(plan.upload, concurrency, async (file) => {
    await store.putObject(file.key, readBytes(file.fullPath), mediaTypeForKey(file.key));
  });
  await runWithConcurrency(plan.deleteKeys, concurrency, async (key) => {
    await store.deleteObject(key);
  });

  return {
    uploaded: plan.upload.length,
    skipped: plan.skip.length,
    deleted: plan.deleteKeys.length,
  };
}

/** Creates an S3-backed `MirrorStore` for a target bucket. */
export function createS3MirrorStore(access: PublishBucketAccess): {
  store: MirrorStore;
  close: () => void;
} {
  const client = new S3Client({
    endpoint: access.endpoint,
    region: access.region,
    forcePathStyle: access.forcePathStyle,
    credentials: { accessKeyId: access.accessKeyId, secretAccessKey: access.secretAccessKey },
  });

  const store: MirrorStore = {
    async listObjects() {
      const objects: RemoteMirrorObject[] = [];
      let continuationToken: string | undefined;
      for (;;) {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: access.bucket, ContinuationToken: continuationToken }),
        );
        for (const item of page.Contents ?? []) {
          if (item.Key !== undefined) {
            objects.push({
              key: item.Key,
              size: item.Size ?? -1,
              ...(item.ETag === undefined ? {} : { etag: item.ETag }),
            });
          }
        }
        if (!page.IsTruncated || page.NextContinuationToken === undefined) break;
        continuationToken = page.NextContinuationToken;
      }
      return objects;
    },
    async putObject(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: access.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },
    async deleteObject(key) {
      await client.send(new DeleteObjectCommand({ Bucket: access.bucket, Key: key }));
    },
  };

  return { store, close: () => client.destroy() };
}

/** Builds `gh` arguments to dispatch `content-records.yml` (`check` or `delete`). */
export function recordsWorkflowArgs(
  target: string,
  action: 'check' | 'delete',
  itemsJson: string,
): string[] {
  return [
    'workflow',
    'run',
    CONTENT_RECORDS_WORKFLOW,
    '--ref',
    'main',
    '-f',
    `target=${target}`,
    '-f',
    `action=${action}`,
    '-f',
    `items=${itemsJson}`,
  ];
}

/** Builds `gh` arguments to dispatch `content-import.yml`. */
export function importWorkflowArgs(target: string): string[] {
  return ['workflow', 'run', CONTENT_IMPORT_WORKFLOW, '--ref', 'main', '-f', `target=${target}`];
}

/** Builds `gh` arguments to list recent manual runs of a workflow on `main`. */
export function listRunsArgs(workflow: string): string[] {
  return [
    'run',
    'list',
    '--workflow',
    workflow,
    '--branch',
    'main',
    '--event',
    'workflow_dispatch',
    '--limit',
    '10',
    '--json',
    'databaseId,createdAt,status,conclusion',
  ];
}

/** Builds `gh` arguments to wait for a workflow run and exit non-zero on failure. */
export function watchRunArgs(runId: number): string[] {
  return ['run', 'watch', String(runId), '--exit-status'];
}

/** Locates the newly created workflow run that appeared after dispatch. */
export function findNewRunId(
  runs: readonly WorkflowRunInfo[],
  previousIds: ReadonlySet<number>,
  startedAtMs: number,
): number | undefined {
  const earliestAllowed = startedAtMs - 10_000;
  const fresh = runs
    .filter(
      (run) => !previousIds.has(run.databaseId) && Date.parse(run.createdAt) >= earliestAllowed,
    )
    .sort((left, right) => right.databaseId - left.databaseId);
  return fresh[0]?.databaseId;
}

/** Default `gh` runner backed by `child_process`. */
export function systemGhRunner(cwd: string): GhRunner {
  return {
    capture(args) {
      return execFileSync('gh', [...args], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    },
    inherit(args) {
      const result = spawnSync('gh', [...args], { cwd, stdio: 'inherit' });
      if (result.status !== 0) {
        throw new Error(
          `gh ${args.slice(0, 2).join(' ')} failed with exit code ${String(result.status)}.`,
        );
      }
    },
  };
}

/** Options for triggering a GitHub Actions workflow via `gh` and waiting for completion. */
export interface DispatchWorkflowOptions {
  readonly workflow: string;
  readonly dispatchArgs: readonly string[];
  readonly runner: GhRunner;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
  readonly maxPolls?: number;
  readonly pollIntervalMs?: number;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function parseRuns(raw: string): WorkflowRunInfo[] {
  return JSON.parse(raw) as WorkflowRunInfo[];
}

/** Triggers a workflow via `gh workflow run`, finds its run id, and watches it until completion. */
export async function dispatchAndWatchWorkflow(options: DispatchWorkflowOptions): Promise<number> {
  const {
    workflow,
    dispatchArgs,
    runner,
    sleep = defaultSleep,
    now = () => Date.now(),
    maxPolls = 30,
    pollIntervalMs = 2_000,
  } = options;

  const previousIds = new Set(
    parseRuns(runner.capture(listRunsArgs(workflow))).map((run) => run.databaseId),
  );
  const startedAtMs = now();
  runner.inherit(dispatchArgs);

  let runId: number | undefined;
  for (let attempt = 0; attempt < maxPolls; attempt += 1) {
    const runs = parseRuns(runner.capture(listRunsArgs(workflow)));
    runId = findNewRunId(runs, previousIds, startedAtMs);
    if (runId !== undefined) break;
    await sleep(pollIntervalMs);
  }
  if (runId === undefined) {
    throw new Error(`Timed out waiting for GitHub Actions run of ${workflow} to appear.`);
  }
  runner.inherit(watchRunArgs(runId));
  return runId;
}

/** Options for executing the remote steps of `task publish-content`. */
export interface ExecutePublishStepsOptions {
  readonly target: string;
  readonly mirrorOnly: boolean;
  readonly itemsJson: string;
  readonly bucket: string;
  readonly contentDir: string;
  readonly store: MirrorStore;
  readonly runner: GhRunner;
  readonly loadLocalFiles?: (contentDir: string) => readonly LocalMirrorFile[];
  readonly readBytes?: (fullPath: string) => Buffer;
  readonly dispatch?: (options: DispatchWorkflowOptions) => Promise<number>;
  readonly log?: (message: string) => void;
}

/**
 * Runs the remote publish sequence:
 * 1. `content-records.yml` (`action=check`) via `gh`
 * 2. Bucket mirror (upload new/changed first, delete obsolete keys after)
 * 3. `content-import.yml` via `gh` unless `mirrorOnly` is true (two-step hash cutover).
 */
export async function executePublishSteps(
  options: ExecutePublishStepsOptions,
): Promise<PublishExecutionSummary> {
  const {
    target,
    mirrorOnly,
    itemsJson,
    bucket,
    contentDir,
    store,
    runner,
    loadLocalFiles = readLocalMirrorFiles,
    readBytes,
    dispatch = dispatchAndWatchWorkflow,
    log = (message) => console.log(message),
  } = options;

  log(`Checking child records on ${target} via ${CONTENT_RECORDS_WORKFLOW}...`);
  await dispatch({
    workflow: CONTENT_RECORDS_WORKFLOW,
    dispatchArgs: recordsWorkflowArgs(target, 'check', itemsJson),
    runner,
  });

  log(`Mirroring ${contentDir} to bucket ${bucket} (${target})...`);
  const localFiles = loadLocalFiles(contentDir);
  const summary = await executeBucketMirror(store, localFiles, readBytes);
  log(
    `Bucket mirror finished: ${summary.uploaded} uploaded, ${summary.skipped} unchanged, ${summary.deleted} deleted.`,
  );

  if (mirrorOnly) {
    log(
      `Mirror to ${target} completed; skipped ${CONTENT_IMPORT_WORKFLOW} because --mirror-only was specified.`,
    );
    return { ...summary, importSkipped: true };
  }

  log(`Importing content on ${target} via ${CONTENT_IMPORT_WORKFLOW}...`);
  await dispatch({
    workflow: CONTENT_IMPORT_WORKFLOW,
    dispatchArgs: importWorkflowArgs(target),
    runner,
  });
  log(`Content publish to ${target} succeeded.`);
  return { ...summary, importSkipped: false };
}

/** Prompts the developer to confirm deleting orphaned records by typing the target name. */
export async function confirmDeleteRecords(
  target: string,
  ask: (prompt: string) => Promise<string>,
): Promise<boolean> {
  const validTarget = validateTarget(target);
  const prompt = `即将删除环境 ${validTarget} 中新内容里没有了的题目和小题的孩子学习记录，且无法撤销。请输入 "${validTarget}" 确认：`;
  const answer = await ask(prompt);
  return answer.trim() === validTarget;
}
