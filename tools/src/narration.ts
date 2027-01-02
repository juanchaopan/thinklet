import { spawn, type ChildProcess } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { bookFileSchema, itemFileSchema, workflowFileSchema } from '@thinklet/contracts';
import {
  checkParams,
  NARRATION_MANIFEST,
  NARRATION_VOICE,
  narrationFolders,
  normalizeSpokenForTts,
  readNarrationManifest,
  spokenLines,
  withShared,
  type NarrationManifest,
  type NarrationSegment,
  type SpokenLine,
  type VoiceSettings,
} from '@thinklet/engine';
import { parse as parseYaml } from 'yaml';

/** Default GPU inference batch size for Qwen3-TTS narration synthesis (decision 0043). */
export const DEFAULT_BATCH_SIZE = 6;

const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;
const SHUTDOWN_TIMEOUT_MS = 10_000;

/** One item selected for narration recording. */
export interface ItemTarget {
  readonly bookId: string;
  readonly itemName: string;
}

/** Parsed CLI arguments for `task narrate`. */
export interface NarrationCliOptions {
  readonly contentDir?: string;
  readonly batchSize?: number;
  readonly book?: string;
  readonly item?: string;
}

/** One line sent to the Qwen3-TTS batch worker for synthesis. */
export interface SynthesisRequest {
  readonly id: string;
  readonly text: string;
  readonly segments?: readonly NarrationSegment[];
  readonly instruct: string;
  readonly outputPath: string;
}

/** Per-line result returned by the Qwen3-TTS batch worker. */
export interface SynthesisResult {
  readonly id: string;
  readonly outputPath: string;
  readonly durationSec: number;
  readonly effectiveChars: number;
  readonly secPerChar: number;
  readonly attempts: number;
  readonly flagged: boolean;
}

/** Recording whose duration stayed outside bounds after retries and needs listening review. */
export interface FlaggedRecording {
  readonly bookId: string;
  readonly itemName: string;
  readonly path: string;
  readonly file: string;
  readonly effectiveChars: number;
  readonly durationSec: number;
  readonly secPerChar: number;
  readonly attempts: number;
}

/** Callback that synthesizes a batch of spoken lines into MP3 files. */
export type BatchSynthesizeFn = (
  requests: readonly SynthesisRequest[],
  voice: VoiceSettings,
) => Promise<readonly SynthesisResult[]>;

/** Command specification for spawning the persistent Qwen3-TTS worker. */
export interface WorkerCommandSpec {
  readonly command: string;
  readonly args: readonly string[];
}

/** Options for creating the lazy persistent Qwen3-TTS worker. */
export interface QwenTtsWorkerOptions {
  readonly repoRoot: string;
  readonly voice?: VoiceSettings;
  readonly batchSize?: number;
  readonly commandOverride?: WorkerCommandSpec;
}

/** Persistent lazy GPU worker wrapper for `tools/narration-tts/synthesize.py`. */
export interface QwenTtsWorker {
  synthesizeBatch(requests: readonly SynthesisRequest[]): Promise<readonly SynthesisResult[]>;
  close(): Promise<void>;
}

/** Planned file actions for one narration folder. */
export interface NarrationPlan {
  readonly manifest: NarrationManifest;
  readonly kept: readonly string[];
  readonly reused: ReadonlyArray<{ readonly from: string; readonly to: string }>;
  readonly toRecord: readonly SpokenLine[];
  readonly toRemove: readonly string[];
}

/** Summary of narration actions performed for one item. */
export interface ItemNarrationSummary {
  readonly bookId: string;
  readonly itemName: string;
  readonly folders: number;
  readonly kept: number;
  readonly reused: number;
  readonly recorded: number;
  readonly removed: number;
  readonly flagged: readonly FlaggedRecording[];
}

interface LineQueue {
  nextLine(): Promise<string>;
  close(): void;
}

interface WorkerSession {
  readonly child: ChildProcess;
  readonly queue: LineQueue;
}

type WorkerEvent =
  | { readonly event: 'ready' }
  | { readonly event: 'result'; readonly results: readonly SynthesisResult[] }
  | { readonly event: 'error'; readonly message: string };

function compareCodePoints(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Builds the `uv run` command and arguments for the persistent Qwen3-TTS
 * GPU batch worker (`tools/narration-tts/synthesize.py`, decision 0043).
 */
export function qwenTtsWorkerCommand(options: {
  readonly repoRoot: string;
  readonly voice?: VoiceSettings;
  readonly batchSize?: number;
}): WorkerCommandSpec {
  const voice = options.voice ?? NARRATION_VOICE;
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const projectDir = join(options.repoRoot, 'tools', 'narration-tts');
  const scriptPath = join(projectDir, 'synthesize.py');
  return {
    command: 'uv',
    args: [
      'run',
      '--project',
      projectDir,
      '--frozen',
      'python',
      scriptPath,
      '--model',
      voice.model,
      '--revision',
      voice.revision,
      '--speaker',
      voice.voice,
      '--language',
      voice.language,
      '--batch-size',
      String(batchSize),
    ],
  };
}

function isExpectedStdinCloseError(error: NodeJS.ErrnoException): boolean {
  return error.code === 'EPIPE' || error.code === 'ERR_STREAM_DESTROYED';
}

function isChildAlive(child: ChildProcess): boolean {
  return child.pid !== undefined && child.exitCode === null && child.signalCode === null;
}

function isSessionWritable(child: ChildProcess): boolean {
  return (
    isChildAlive(child) && child.stdin !== null && !child.stdin.destroyed && child.stdin.writable
  );
}

function createLineQueue(child: ChildProcess): LineQueue {
  if (!child.stdout) {
    throw new Error('Qwen3-TTS worker stdout pipe is not available.');
  }
  const buffered: string[] = [];
  const waiters: Array<{ resolve: (line: string) => void; reject: (error: Error) => void }> = [];
  let closedError: Error | undefined;

  const failAll = (error: Error): void => {
    closedError ??= error;
    while (waiters.length > 0) waiters.shift()?.reject(closedError);
  };

  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
  reader.on('line', (line) => {
    const waiter = waiters.shift();
    if (waiter) waiter.resolve(line);
    else buffered.push(line);
  });
  child.stdin?.on('error', (error: NodeJS.ErrnoException) => {
    if (!isExpectedStdinCloseError(error)) failAll(error);
  });
  child.once('error', (error) => failAll(error));
  child.once('close', (code, signal) => {
    failAll(
      new Error(
        `Qwen3-TTS worker exited unexpectedly (code=${String(code)}, signal=${String(signal)}).`,
      ),
    );
  });

  return {
    nextLine() {
      const queued = buffered.shift();
      if (queued !== undefined) return Promise.resolve(queued);
      if (closedError !== undefined) return Promise.reject(closedError);
      return new Promise<string>((resolve, reject) => {
        waiters.push({ resolve, reject });
      });
    },
    close() {
      reader.close();
    },
  };
}

function parseWorkerEvent(rawLine: string): WorkerEvent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawLine);
  } catch {
    throw new Error(`Invalid JSONL message from Qwen3-TTS worker: ${rawLine}`);
  }
  if (typeof parsed !== 'object' || parsed === null || !('event' in parsed)) {
    throw new Error(`Malformed event from Qwen3-TTS worker: ${rawLine}`);
  }
  const record = parsed as Record<string, unknown>;
  const event = record['event'];
  if (event === 'ready') return { event: 'ready' };
  if (event === 'error') {
    const message = typeof record['message'] === 'string' ? record['message'] : rawLine;
    return { event: 'error', message };
  }
  if (event === 'result' && Array.isArray(record['results'])) {
    return { event: 'result', results: record['results'] as SynthesisResult[] };
  }
  throw new Error(`Unexpected event from Qwen3-TTS worker: ${rawLine}`);
}

function parseSynthesisResultEvent(rawLine: string): readonly SynthesisResult[] {
  const event = parseWorkerEvent(rawLine);
  if (event.event === 'error') {
    throw new Error(`Qwen3-TTS synthesis failed: ${event.message}`);
  }
  if (event.event !== 'result') {
    throw new Error(`Expected 'result' from Qwen3-TTS worker, got '${event.event}'.`);
  }
  return event.results;
}

function terminateChild(child: ChildProcess, queue: LineQueue): void {
  queue.close();
  child.stdin?.destroy();
  child.stdout?.destroy();
  if (isChildAlive(child)) child.kill();
}

function waitForProcessExit(child: ChildProcess): Promise<void> {
  if (!isChildAlive(child)) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      if (isChildAlive(child)) child.kill();
      resolve();
    }, SHUTDOWN_TIMEOUT_MS);
    child.once('close', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function startWorkerSession(spec: WorkerCommandSpec): Promise<WorkerSession> {
  const child = spawn(spec.command, [...spec.args], { stdio: ['pipe', 'pipe', 'inherit'] });
  const queue = createLineQueue(child);
  try {
    const firstEvent = parseWorkerEvent(await queue.nextLine());
    if (firstEvent.event === 'error') {
      throw new Error(`Qwen3-TTS worker failed to start: ${firstEvent.message}`);
    }
    if (firstEvent.event !== 'ready') {
      throw new Error(`Expected 'ready' from Qwen3-TTS worker, got '${firstEvent.event}'.`);
    }
    return { child, queue };
  } catch (error) {
    terminateChild(child, queue);
    await waitForProcessExit(child);
    throw error;
  }
}

async function shutdownSession(session: WorkerSession): Promise<void> {
  const { child, queue } = session;
  if (isSessionWritable(child) && child.stdin) {
    try {
      child.stdin.write(`${JSON.stringify({ type: 'shutdown' })}\n`);
      child.stdin.end();
    } catch {
      // Ignore write errors during teardown if the worker exited concurrently.
    }
  }
  await waitForProcessExit(child);
  queue.close();
}

/**
 * Creates a lazy persistent Qwen3-TTS worker. The GPU Python process is only
 * spawned when the first non-empty synthesis batch is requested.
 */
export function createQwenTtsWorker(options: QwenTtsWorkerOptions): QwenTtsWorker {
  const spec = options.commandOverride ?? qwenTtsWorkerCommand(options);
  let sessionPromise: Promise<WorkerSession> | undefined;

  const clearIfCurrent = (pending: Promise<WorkerSession>): void => {
    if (sessionPromise === pending) sessionPromise = undefined;
  };

  const ensureSession = (): Promise<WorkerSession> => {
    if (sessionPromise !== undefined) return sessionPromise;
    const created = startWorkerSession(spec)
      .then((session) => {
        const onExit = () => clearIfCurrent(created);
        session.child.once('exit', onExit);
        session.child.once('close', onExit);
        if (!isChildAlive(session.child)) onExit();
        return session;
      })
      .catch((error: unknown) => {
        clearIfCurrent(created);
        throw error;
      });
    sessionPromise = created;
    return created;
  };

  return {
    async synthesizeBatch(requests) {
      if (requests.length === 0) return [];
      const pending = ensureSession();
      const { child, queue } = await pending;
      if (!isSessionWritable(child) || !child.stdin) {
        clearIfCurrent(pending);
        throw new Error('Qwen3-TTS worker stdin is closed.');
      }
      child.stdin.write(`${JSON.stringify({ type: 'synthesize', items: requests })}\n`);
      return parseSynthesisResultEvent(await queue.nextLine());
    },
    async close() {
      if (!sessionPromise) return;
      const pending = sessionPromise;
      sessionPromise = undefined;
      const session = await pending.catch(() => undefined);
      if (session) await shutdownSession(session);
    },
  };
}

function parsePositiveIntFlag(flag: string, value: string | undefined): number {
  if (!value || !POSITIVE_INT_PATTERN.test(value)) {
    throw new Error(`${flag} requires a positive integer.`);
  }
  return Number.parseInt(value, 10);
}

/**
 * Parses optional `--content <dir>`, `--batch-size <N>` and
 * `<book>` / `<book> <item>` / `<book>/<item>` arguments.
 */
export function parseNarrationArgs(argv: readonly string[]): NarrationCliOptions {
  const positional: string[] = [];
  let contentDir: string | undefined;
  let batchSize: number | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv.at(index);
    if (token === undefined || token === '--') continue;
    if (token === '--content') {
      const next = argv.at(index + 1);
      if (!next) throw new Error('--content requires a directory path.');
      contentDir = next;
      index += 1;
      continue;
    }
    if (token === '--batch-size') {
      batchSize = parsePositiveIntFlag('--batch-size', argv.at(index + 1));
      index += 1;
      continue;
    }
    if (token.startsWith('-')) {
      throw new Error(`Unknown option "${token}".`);
    }
    positional.push(token);
  }

  return parsePositionalFilter(positional, { contentDir, batchSize });
}

function splitBookItemFilter(token: string): { readonly book: string; readonly item: string } {
  const parts = token.split('/');
  const [book, item] = parts;
  if (!book || !item || parts.length !== 2) {
    throw new Error(`Invalid item filter "${token}"; expected "<book>/<item>".`);
  }
  return { book, item };
}

function parsePositionalFilter(
  positional: readonly string[],
  flags: { readonly contentDir?: string; readonly batchSize?: number },
): NarrationCliOptions {
  const base: NarrationCliOptions = {
    ...(flags.contentDir === undefined ? {} : { contentDir: flags.contentDir }),
    ...(flags.batchSize === undefined ? {} : { batchSize: flags.batchSize }),
  };
  const first = positional.at(0);
  const second = positional.at(1);
  if (first === undefined) return base;
  if (positional.length > 2) {
    throw new Error('Expected at most `<book> <item>` arguments.');
  }
  if (first.includes('/') && second === undefined) {
    return { ...base, ...splitBookItemFilter(first) };
  }
  return second === undefined ? { ...base, book: first } : { ...base, book: first, item: second };
}

/**
 * Plans which narration MP3s in a folder to keep, copy from a moved path,
 * record fresh with Qwen3-TTS, or delete as stale.
 */
export function planNarrationFolder(
  lines: readonly SpokenLine[],
  oldManifest: NarrationManifest,
  existingMp3s: ReadonlySet<string>,
): NarrationPlan {
  const byHash = new Map<string, string>();
  for (const [file, entry] of Object.entries(oldManifest)) {
    if (existingMp3s.has(file) && !byHash.has(entry.hash)) {
      byHash.set(entry.hash, file);
    }
  }

  const manifest: NarrationManifest = {};
  const keep = new Set<string>();
  const kept: string[] = [];
  const reused: Array<{ from: string; to: string }> = [];
  const toRecord: SpokenLine[] = [];

  for (const line of lines) {
    manifest[line.file] = { path: line.path, text: line.text, hash: line.hash };
    keep.add(line.file);
    const existingEntry = Object.hasOwn(oldManifest, line.file)
      ? oldManifest[line.file]
      : undefined;
    if (existingEntry?.hash === line.hash && existingMp3s.has(line.file)) {
      kept.push(line.file);
      continue;
    }
    const prior = byHash.get(line.hash);
    if (prior !== undefined) {
      reused.push({ from: prior, to: line.file });
      continue;
    }
    toRecord.push(line);
  }

  const toRemove = [...existingMp3s]
    .filter((file) => file.endsWith('.mp3') && !keep.has(file))
    .sort(compareCodePoints);

  return { manifest, kept, reused, toRecord, toRemove };
}

function listBookItems(bookId: string, itemsRoot: string, itemFilter?: string): ItemTarget[] {
  if (!existsSync(itemsRoot)) return [];
  return readdirSync(itemsRoot, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        (itemFilter === undefined || entry.name === itemFilter) &&
        existsSync(join(itemsRoot, entry.name, 'item.yaml')),
    )
    .map((entry) => entry.name)
    .sort(compareCodePoints)
    .map((itemName) => ({ bookId, itemName }));
}

/** Lists all target items in `contentDir/books/<book>/items/<item>/item.yaml` matching `filter`. */
export function listTargetItems(
  contentDir: string,
  filter: { readonly book?: string; readonly item?: string } = {},
): ItemTarget[] {
  const booksRoot = join(contentDir, 'books');
  if (!existsSync(booksRoot)) {
    throw new Error(`Content books folder not found: ${booksRoot}`);
  }
  const bookIds = readdirSync(booksRoot, { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && (filter.book === undefined || entry.name === filter.book),
    )
    .map((entry) => entry.name)
    .sort(compareCodePoints);

  const targets = bookIds.flatMap((bookId) =>
    listBookItems(bookId, join(booksRoot, bookId, 'items'), filter.item),
  );
  if ((filter.book !== undefined || filter.item !== undefined) && targets.length === 0) {
    const label = filter.item ? `${filter.book ?? '*'}/${filter.item}` : (filter.book ?? '');
    throw new Error(`No matching item found under ${contentDir} for "${label}".`);
  }
  return targets;
}

function readBookSharedValues(bookFolder: string): Record<string, unknown> {
  const bookPath = join(bookFolder, 'book.yaml');
  if (!existsSync(bookPath)) return {};
  const book = bookFileSchema.parse(parseYaml(readFileSync(bookPath, 'utf8')));
  const shared: Record<string, unknown> = {};
  for (const [name, relativePath] of Object.entries(book.shared ?? {})) {
    const fullPath = join(bookFolder, relativePath);
    if (!existsSync(fullPath)) continue;
    const raw = readFileSync(fullPath, 'utf8');
    shared[name] = relativePath.endsWith('.json') ? JSON.parse(raw) : parseYaml(raw);
  }
  return shared;
}

function loadExistingManifest(manifestFile: string): NarrationManifest {
  if (!existsSync(manifestFile)) return {};
  const parsed: unknown = JSON.parse(readFileSync(manifestFile, 'utf8'));
  return readNarrationManifest(parsed) ?? {};
}

interface FolderNarrationOptions {
  readonly bookId: string;
  readonly itemName: string;
  readonly dir: string;
  readonly lines: readonly SpokenLine[];
  readonly voice: VoiceSettings;
  readonly synthesizeBatch: BatchSynthesizeFn;
  readonly log: (message: string) => void;
}

async function synthesizeFolderLines(
  options: Pick<
    FolderNarrationOptions,
    'bookId' | 'itemName' | 'voice' | 'synthesizeBatch' | 'log'
  >,
  stageDir: string,
  toRecord: readonly SpokenLine[],
): Promise<FlaggedRecording[]> {
  if (toRecord.length === 0) return [];
  const requests: SynthesisRequest[] = toRecord.map((line) => ({
    id: line.path,
    text: normalizeSpokenForTts(line.say ?? line.text),
    segments: line.segments,
    instruct: line.instruct,
    outputPath: join(stageDir, line.file),
  }));
  const results = await options.synthesizeBatch(requests, options.voice);
  const byId = new Map(results.map((result) => [result.id, result]));
  const flagged: FlaggedRecording[] = [];

  for (const line of toRecord) {
    const result = byId.get(line.path);
    if (!result) {
      throw new Error(`Synthesis worker did not return a result for "${line.path}".`);
    }
    const flagTag = result.flagged ? ', 待复听' : '';
    options.log(
      `recorded ${line.file} (${result.durationSec.toFixed(2)}s, ${result.secPerChar.toFixed(2)}s/字${flagTag})  ${line.text}`,
    );
    if (result.flagged) {
      flagged.push({
        bookId: options.bookId,
        itemName: options.itemName,
        path: line.path,
        file: line.file,
        effectiveChars: result.effectiveChars,
        durationSec: result.durationSec,
        secPerChar: result.secPerChar,
        attempts: result.attempts,
      });
    }
  }
  return flagged;
}

async function narrateFolder(
  options: FolderNarrationOptions,
): Promise<Omit<ItemNarrationSummary, 'bookId' | 'itemName' | 'folders'>> {
  const { dir, lines, log } = options;
  mkdirSync(dir, { recursive: true });
  const manifestFile = join(dir, NARRATION_MANIFEST);
  const oldManifest = loadExistingManifest(manifestFile);
  const existingMp3s = new Set(readdirSync(dir).filter((file) => file.endsWith('.mp3')));
  const plan = planNarrationFolder(lines, oldManifest, existingMp3s);

  // Stage reused copies and fresh recordings inside a sibling temp folder before
  // moving them into place so shifted/swapped targets never clobber unread sources
  // and mid-run synthesis failures leave the folder consistent with its manifest.
  const needsStaging = plan.reused.length > 0 || plan.toRecord.length > 0;
  const stageDir = needsStaging ? mkdtempSync(join(dir, '.narrate-stage-')) : undefined;
  let flagged: FlaggedRecording[] = [];
  try {
    if (stageDir !== undefined) {
      const stagedFiles: string[] = [];
      for (const move of plan.reused) {
        copyFileSync(join(dir, move.from), join(stageDir, move.to));
        stagedFiles.push(move.to);
        log(`reused ${move.from} as ${move.to}`);
      }
      flagged = await synthesizeFolderLines(options, stageDir, plan.toRecord);
      for (const line of plan.toRecord) stagedFiles.push(line.file);
      for (const file of stagedFiles) renameSync(join(stageDir, file), join(dir, file));
    }
    for (const stale of plan.toRemove) {
      unlinkSync(join(dir, stale));
      log(`removed ${stale}`);
    }
    writeFileSync(manifestFile, `${JSON.stringify(plan.manifest, null, 2)}\n`, 'utf8');
  } finally {
    if (stageDir !== undefined) rmSync(stageDir, { recursive: true, force: true });
  }

  return {
    kept: plan.kept.length,
    reused: plan.reused.length,
    recorded: plan.toRecord.length,
    removed: plan.toRemove.length,
    flagged,
  };
}

/** Options for narrating one item in a content directory. */
export interface NarrateItemOptions {
  readonly contentDir: string;
  readonly bookId: string;
  readonly itemName: string;
  readonly voice?: VoiceSettings;
  readonly synthesizeBatch: BatchSynthesizeFn;
  readonly log?: (message: string) => void;
}

function loadItemNarrationPlanInputs(
  contentDir: string,
  bookId: string,
  itemName: string,
  voice: VoiceSettings,
): { readonly itemFolder: string; readonly folders: string[]; readonly lines: SpokenLine[] } {
  const bookFolder = join(contentDir, 'books', bookId);
  const itemFolder = join(bookFolder, 'items', itemName);
  const item = itemFileSchema.parse(parseYaml(readFileSync(join(itemFolder, 'item.yaml'), 'utf8')));
  const workflow = workflowFileSchema.parse(
    parseYaml(readFileSync(join(contentDir, 'workflows', `${item.workflow}.yaml`), 'utf8')),
  );
  const resolved = withShared(item.params ?? {}, readBookSharedValues(bookFolder));
  if (resolved.problems.length > 0) {
    throw new Error(
      `Failed to resolve shared values for ${bookId}/${itemName}: ${resolved.problems.join('; ')}`,
    );
  }
  const params = resolved.value as Record<string, unknown>;
  const paramProblems = checkParams(workflow.params, params);
  if (paramProblems.length > 0) {
    throw new Error(`Invalid parameters for ${bookId}/${itemName}: ${paramProblems.join('; ')}`);
  }
  const folders = narrationFolders(workflow, params);
  const lines = folders.length === 0 ? [] : spokenLines(workflow.params, params, voice);
  return { itemFolder, folders, lines };
}

/**
 * Records missing or changed spoken lines for one item into each of its
 * narration folders and writes `manifest.json`.
 */
export async function narrateItem(options: NarrateItemOptions): Promise<ItemNarrationSummary> {
  const {
    contentDir,
    bookId,
    itemName,
    voice = NARRATION_VOICE,
    synthesizeBatch,
    log = (message) => console.log(message),
  } = options;
  const { itemFolder, folders, lines } = loadItemNarrationPlanInputs(
    contentDir,
    bookId,
    itemName,
    voice,
  );
  const totals = { kept: 0, reused: 0, recorded: 0, removed: 0 };
  const flagged: FlaggedRecording[] = [];
  for (const relativeFolder of folders) {
    const counts = await narrateFolder({
      bookId,
      itemName,
      dir: join(itemFolder, relativeFolder),
      lines,
      voice,
      synthesizeBatch,
      log,
    });
    totals.kept += counts.kept;
    totals.reused += counts.reused;
    totals.recorded += counts.recorded;
    totals.removed += counts.removed;
    flagged.push(...counts.flagged);
  }
  return { bookId, itemName, folders: folders.length, ...totals, flagged };
}

/** Formats the end-of-run review list for recordings whose duration stayed out of bounds. */
export function formatFlaggedReport(flagged: readonly FlaggedRecording[]): string {
  if (flagged.length === 0) return '';
  const rows = flagged.map(
    (entry) =>
      `- ${entry.bookId}/${entry.itemName} | ${entry.path} (${entry.file}) | ` +
      `有效字数 ${entry.effectiveChars} | 时长 ${entry.durationSec.toFixed(2)}s | ` +
      `${entry.secPerChar.toFixed(3)}s/字 | 尝试 ${entry.attempts} 次`,
  );
  return [`异常时长待复听清单（共 ${flagged.length} 条）：`, ...rows].join('\n');
}
