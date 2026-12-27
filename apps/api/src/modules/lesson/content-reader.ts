import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BookFile, ItemFile } from '@thinklet/contracts';
import {
  checkContent,
  COMPONENT_INDEX,
  isRecord,
  isSharedReference,
  plainPath,
  type ContentDocument,
  type ContentFiles,
  type ContentReport,
  type ValueParser,
} from '@thinklet/engine';
import abcjs from 'abcjs';
import katex from 'katex';
import { parse as parseYaml } from 'yaml';
import type { StorageService } from '../../infrastructure/storage/storage.service.js';

/** Strips HTML markup abcjs embeds in parser warnings. */
export function stripHtml(text: string): string {
  let result = '';
  let insideTag = false;
  for (const char of text) {
    if (char === '<') {
      insideTag = true;
    } else if (char === '>') {
      insideTag = false;
    } else if (!insideTag) {
      result += char;
    }
  }
  return result.trim();
}

/**
 * Parses an ABC notation string with abcjs and returns any syntax warnings
 * or structural problems; empty when the score parses cleanly.
 */
export function parseAbc(value: unknown): string[] {
  if (typeof value !== 'string') {
    return ['应该是文字'];
  }
  if (value.trim() === '') {
    return ['ABC 谱不能是空的'];
  }
  let tunes: ReturnType<typeof abcjs.parseOnly>;
  try {
    tunes = abcjs.parseOnly(value);
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
  const warnings = tunes
    .flatMap((tune) => tune.warnings ?? [])
    .map(stripHtml)
    .filter((warning) => warning !== '');
  if (warnings.length > 0) {
    return warnings;
  }
  // `every` is also true when `tunes` is empty, catching scores with no music lines.
  if (tunes.every((tune) => tune.lines.length === 0)) {
    return ['没有解析出乐谱'];
  }
  return [];
}

/**
 * Parses a LaTeX math expression with KaTeX in strict error-throwing mode
 * and returns any syntax problems; empty when the formula renders cleanly.
 */
export function parseTex(value: unknown): string[] {
  if (typeof value !== 'string') {
    return ['应该是文字'];
  }
  if (value.trim() === '') {
    return ['公式不能是空的'];
  }
  try {
    katex.renderToString(value, {
      throwOnError: true,
      strict: 'ignore',
      trust: false,
      maxExpand: 1000,
      maxSize: 20,
    });
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
  return [];
}

/** Parameter parsers passed into `@thinklet/engine` content checks. */
export const CONTENT_PARSERS: Readonly<Record<string, ValueParser>> = {
  abc: parseAbc,
  tex: parseTex,
};

/** Whether a content file is structured YAML or JSON parsed for content checks. */
export function isDocumentPath(path: string): boolean {
  return path.endsWith('.yaml') || path.endsWith('.yml') || path.endsWith('.json');
}

/** Parses one YAML or JSON document into a `ContentDocument`, catching syntax errors. */
export function parseContentDocument(path: string, raw: string): ContentDocument {
  try {
    const value: unknown = path.endsWith('.json') ? JSON.parse(raw) : parseYaml(raw);
    return { value };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/** Code-point ascending sort so hashes and lists never vary by host locale. */
export function sortPaths(paths: readonly string[]): string[] {
  return [...paths].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

/** Lists every file under `directory` as `/`-separated relative paths, skipping `.git`. */
async function walkDirectory(directory: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths: string[] = [];
  for (const entry of entries) {
    if (entry.name === '.git') {
      continue;
    }
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      paths.push(...(await walkDirectory(fullPath, relative)));
    } else if (entry.isFile()) {
      paths.push(relative);
    }
  }
  return paths;
}

/**
 * Reads a local content folder (such as the `content/` worktree) into
 * `ContentFiles` without touching the database or object storage.
 */
export async function readLocalContent(directory: string): Promise<ContentFiles> {
  const paths = sortPaths(await walkDirectory(directory));
  const documents: Record<string, ContentDocument> = {};
  await Promise.all(
    paths.filter(isDocumentPath).map(async (path) => {
      const raw = await readFile(join(directory, path), 'utf8');
      documents[path] = parseContentDocument(path, raw);
    }),
  );
  return { paths, documents };
}

/** Runs the full content check against a local content directory. */
export async function checkLocalContent(directory: string): Promise<ContentReport> {
  const content = await readLocalContent(directory);
  return checkContent({ content, components: COMPONENT_INDEX, parsers: CONTENT_PARSERS });
}

/** Content read from object storage, keeping raw bytes of already-fetched documents for hashing. */
export interface BucketContent {
  readonly content: ContentFiles;
  readonly cachedBytes: ReadonlyMap<string, Uint8Array>;
}

/** Whether a bucket key belongs to the global library or one of the known books. */
function isRelevantBucketKey(key: string, bookIds: ReadonlySet<string>): boolean {
  if (key.startsWith('workflows/') || key.startsWith('themes/')) {
    return true;
  }
  const bookId = /^books\/([^/]+)\//.exec(key)?.[1];
  return bookId !== undefined && bookIds.has(bookId);
}

/**
 * Lists relevant keys in object storage (workflows, themes, and books present
 * in the `books` table) and downloads structured YAML/JSON documents for
 * validation. Binary assets stay un-downloaded until validation passes.
 */
export async function readBucketContent(
  storage: StorageService,
  bookIds: ReadonlySet<string>,
): Promise<BucketContent> {
  const allKeys = await storage.listKeys();
  const paths = sortPaths(
    allKeys.map(plainPath).filter((key) => isRelevantBucketKey(key, bookIds)),
  );
  const documents: Record<string, ContentDocument> = {};
  const cachedBytes = new Map<string, Uint8Array>();
  await Promise.all(
    paths.filter(isDocumentPath).map(async (path) => {
      const stored = await storage.getObject(path);
      if (stored === undefined) {
        return;
      }
      cachedBytes.set(path, stored.body);
      documents[path] = parseContentDocument(path, Buffer.from(stored.body).toString('utf8'));
    }),
  );
  return { content: { paths, documents }, cachedBytes };
}

/** Walks a raw item's parameter tree and collects the unique shared file names it references. */
export function referencedSharedNames(params: unknown): string[] {
  const names = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!isRecord(value)) {
      return;
    }
    if (isSharedReference(value)) {
      const [name = ''] = value.shared.split('.');
      if (name !== '') {
        names.add(name);
      }
      return;
    }
    Object.values(value).forEach(visit);
  };
  visit(params);
  return sortPaths([...names]);
}

/** An item file path and raw bytes contributing to an item's content hash. */
export interface ContentHashEntry {
  readonly path: string;
  readonly bytes: Uint8Array;
}

/**
 * Deterministic SHA-256 hex digest over a set of files: sorted by canonical
 * path with explicit path and byte-length framing so no two distinct file
 * sets collide.
 */
export function hashContentFiles(entries: readonly ContentHashEntry[]): string {
  const ordered = [...entries].sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
  const hash = createHash('sha256');
  for (const entry of ordered) {
    hash.update(entry.path);
    hash.update('\0');
    hash.update(String(entry.bytes.byteLength));
    hash.update('\0');
    hash.update(entry.bytes);
    hash.update('\0');
  }
  return hash.digest('hex');
}

/** Collects every bucket path whose bytes contribute to an item's content hash. */
export function itemContentPaths(options: {
  bookId: string;
  itemName: string;
  item: ItemFile;
  book: BookFile;
  allPaths: readonly string[];
}): string[] {
  const { bookId, itemName, item, book, allPaths } = options;
  const itemPrefix = `books/${bookId}/items/${itemName}/`;
  const files = new Set<string>(allPaths.filter((path) => path.startsWith(itemPrefix)));
  files.add(`workflows/${item.workflow}.yaml`);
  files.add(`themes/${item.theme}.yaml`);
  const sharedMap = book.shared ?? {};
  for (const sharedName of referencedSharedNames(item.params)) {
    const relative = Object.hasOwn(sharedMap, sharedName) ? sharedMap[sharedName] : undefined;
    if (relative !== undefined) {
      files.add(`books/${bookId}/${plainPath(relative)}`);
    }
  }
  return sortPaths([...files]);
}

/** Reads bytes from the document cache first, fetching one-shot binary assets directly from storage without retaining them in memory. */
async function readBytes(
  path: string,
  cachedBytes: ReadonlyMap<string, Uint8Array>,
  storage: StorageService,
): Promise<Uint8Array> {
  const cached = cachedBytes.get(path);
  if (cached !== undefined) {
    return cached;
  }
  const stored = await storage.getObject(path);
  if (stored === undefined) {
    throw new Error(`Object ${path} vanished during content import`);
  }
  return stored.body;
}

/** Computes an item's content SHA-256 from all item folder files, workflow, theme and referenced shared files. */
export async function hashItemContent(options: {
  bookId: string;
  itemName: string;
  item: ItemFile;
  book: BookFile;
  bucket: BucketContent;
  storage: StorageService;
}): Promise<string> {
  const paths = itemContentPaths({
    bookId: options.bookId,
    itemName: options.itemName,
    item: options.item,
    book: options.book,
    allPaths: options.bucket.content.paths,
  });
  const entries = await Promise.all(
    paths.map(async (path) => ({
      path,
      bytes: await readBytes(path, options.bucket.cachedBytes, options.storage),
    })),
  );
  return hashContentFiles(entries);
}
