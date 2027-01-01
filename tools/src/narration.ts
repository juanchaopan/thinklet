import { execFileSync } from 'node:child_process';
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
import { bookFileSchema, itemFileSchema, workflowFileSchema } from '@thinklet/contracts';
import {
  NARRATION_MANIFEST,
  NARRATION_VOICE,
  narrationFolders,
  readNarrationManifest,
  spokenLines,
  withShared,
  type NarrationManifest,
  type SpokenLine,
  type VoiceSettings,
} from '@thinklet/engine';
import { parse as parseYaml } from 'yaml';

/** Python version pinned for `uvx` when running `edge-tts` (decision 0043). */
export const NARRATION_PYTHON_VERSION = '3.12';

/** One item selected for narration recording. */
export interface ItemTarget {
  readonly bookId: string;
  readonly itemName: string;
}

/** Parsed CLI arguments for `task narrate`. */
export interface NarrationCliOptions {
  readonly contentDir?: string;
  readonly book?: string;
  readonly item?: string;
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
}

/** Callback that synthesizes one spoken line into an MP3 file at `outputPath`. */
export type RecordLineFn = (spoken: string, outputPath: string, voice: VoiceSettings) => void;

function compareCodePoints(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Builds the `uvx` command and arguments that synthesize one spoken line
 * with the pinned Xiaoxiao voice at default rate and pitch (decision 0043).
 */
export function edgeTtsCommand(
  spoken: string,
  outputPath: string,
  voice: VoiceSettings = NARRATION_VOICE,
): { readonly command: string; readonly args: readonly string[] } {
  return {
    command: 'uvx',
    args: [
      '--python',
      NARRATION_PYTHON_VERSION,
      `${voice.model}@${voice.revision}`,
      '--voice',
      voice.voice,
      '--text',
      spoken,
      '--write-media',
      outputPath,
    ],
  };
}

/** Runs `uvx edge-tts==7.3.1` to record one spoken line to `outputPath`. */
export function recordWithEdgeTts(
  spoken: string,
  outputPath: string,
  voice: VoiceSettings = NARRATION_VOICE,
): void {
  const { command, args } = edgeTtsCommand(spoken, outputPath, voice);
  execFileSync(command, [...args], { stdio: ['ignore', 'ignore', 'inherit'] });
}

/** Parses optional `--content <dir>` and `<book>` / `<book> <item>` / `<book>/<item>` args. */
export function parseNarrationArgs(argv: readonly string[]): NarrationCliOptions {
  const positional: string[] = [];
  let contentDir: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv.at(index);
    if (token === undefined || token === '--') continue;
    if (token === '--content') {
      const next = argv.at(index + 1);
      if (!next) {
        throw new Error('--content requires a directory path.');
      }
      contentDir = next;
      index += 1;
      continue;
    }
    positional.push(token);
  }

  return parsePositionalFilter(positional, contentDir);
}

function parsePositionalFilter(
  positional: readonly string[],
  contentDir: string | undefined,
): NarrationCliOptions {
  const base = contentDir === undefined ? {} : { contentDir };
  const first = positional.at(0);
  const second = positional.at(1);
  if (first === undefined) return base;
  if (positional.length > 2) {
    throw new Error('Expected at most `<book> <item>` arguments.');
  }
  if (first.includes('/') && second === undefined) {
    const parts = first.split('/');
    const book = parts.at(0);
    const item = parts.at(1);
    if (!book || !item || parts.length !== 2) {
      throw new Error(`Invalid item filter "${first}"; expected "<book>/<item>".`);
    }
    return { ...base, book, item };
  }
  return second === undefined ? { ...base, book: first } : { ...base, book: first, item: second };
}

/**
 * Plans which narration MP3s in a folder to keep, copy from a moved path,
 * record fresh with edge-tts, or delete as stale.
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
  readonly dir: string;
  readonly lines: readonly SpokenLine[];
  readonly voice: VoiceSettings;
  readonly recordLine: RecordLineFn;
  readonly log: (message: string) => void;
}

function narrateFolder(
  options: FolderNarrationOptions,
): Omit<ItemNarrationSummary, 'bookId' | 'itemName' | 'folders'> {
  const { dir, lines, voice, recordLine, log } = options;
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
  try {
    const stagedFiles: string[] = [];
    if (stageDir !== undefined) {
      for (const move of plan.reused) {
        copyFileSync(join(dir, move.from), join(stageDir, move.to));
        stagedFiles.push(move.to);
        log(`reused ${move.from} as ${move.to}`);
      }
      for (const line of plan.toRecord) {
        recordLine(line.say ?? line.text, join(stageDir, line.file), voice);
        stagedFiles.push(line.file);
        log(`recorded ${line.file}  ${line.text}`);
      }
      for (const file of stagedFiles) {
        renameSync(join(stageDir, file), join(dir, file));
      }
    }
    for (const stale of plan.toRemove) {
      unlinkSync(join(dir, stale));
      log(`removed ${stale}`);
    }
    writeFileSync(manifestFile, `${JSON.stringify(plan.manifest, null, 2)}\n`, 'utf8');
  } finally {
    if (stageDir !== undefined) {
      rmSync(stageDir, { recursive: true, force: true });
    }
  }

  return {
    kept: plan.kept.length,
    reused: plan.reused.length,
    recorded: plan.toRecord.length,
    removed: plan.toRemove.length,
  };
}

/** Options for narrating one item in a content directory. */
export interface NarrateItemOptions {
  readonly contentDir: string;
  readonly bookId: string;
  readonly itemName: string;
  readonly voice?: VoiceSettings;
  readonly recordLine?: RecordLineFn;
  readonly log?: (message: string) => void;
}

/**
 * Records missing or changed spoken lines for one item into each of its
 * narration folders and writes `manifest.json`.
 */
export function narrateItem(options: NarrateItemOptions): ItemNarrationSummary {
  const {
    contentDir,
    bookId,
    itemName,
    voice = NARRATION_VOICE,
    recordLine = recordWithEdgeTts,
    log = (message) => console.log(message),
  } = options;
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
  const folders = narrationFolders(workflow, params);
  if (folders.length === 0) {
    return { bookId, itemName, folders: 0, kept: 0, reused: 0, recorded: 0, removed: 0 };
  }
  const lines = spokenLines(workflow.params, params, voice);
  const totals = { kept: 0, reused: 0, recorded: 0, removed: 0 };
  for (const relativeFolder of folders) {
    const counts = narrateFolder({
      dir: join(itemFolder, relativeFolder),
      lines,
      voice,
      recordLine,
      log,
    });
    totals.kept += counts.kept;
    totals.reused += counts.reused;
    totals.recorded += counts.recorded;
    totals.removed += counts.removed;
  }
  return { bookId, itemName, folders: folders.length, ...totals };
}
