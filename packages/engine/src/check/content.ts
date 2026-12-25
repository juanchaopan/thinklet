import {
  bookFileSchema,
  contentNameSchema,
  itemFileSchema,
  themeFileSchema,
  workflowFileSchema,
  type BookFile,
  type ItemFile,
  type ThemeFile,
  type WorkflowFile,
} from '@thinklet/contracts';
import type { ComponentIndex } from '../component-index.js';
import { withShared } from '../shared.js';
import { bookContext, checkBook, itemFilePath, listedItems, type ListedItem } from './book.js';
import { folderOf, plainPath, type ContentFiles, type Folder } from './files.js';
import { checkItem, type ItemKind, type ValueParser } from './item.js';
import { inFile, parseWith, type ContentProblem, type Schema } from './problems.js';
import { checkWorkflow, TITLE_PARAM } from './workflow.js';

// The whole content folder checked (decision 0047): every workflow and
// theme fits its schema, every book's `book.yaml` lists items that are in
// its folder, and every listed item fits its schema, uses a workflow and
// a theme that exist and is checked against them. The same rules run
// before content is published and when it is imported.

/** What the content is checked with. */
export interface ContentCheck {
  content: ContentFiles;
  components: ComponentIndex;
  /** Parsers by parameter type, such as one that reads a score. */
  parsers?: Readonly<Record<string, ValueParser>>;
}

/** An item that passed its checks, as the book lists it. */
export interface CheckedItem {
  name: string;
  kind: ItemKind;
  no: string;
  title: string;
  workflow: string;
  theme: string;
  /** The grades its workflow is written for. */
  grades: WorkflowFile['grades'];
  /** The components it puts on stage, with those they need, in loading order. */
  components: string[];
  /** A practice's parts, by their labels; none for a lecture. */
  parts: string[];
}

/** A unit of a checked book. */
export interface CheckedUnit {
  no: string;
  /** The unit's name: its lecture's title. */
  title: string;
  /** Whether the unit is free for all families; defaults to `true` when omitted in `book.yaml`. */
  free: boolean;
  lecture: CheckedItem;
  practices: CheckedItem[];
}

/** A book that passed its checks. */
export interface CheckedBook {
  id: string;
  units: CheckedUnit[];
}

/** The problems found, and each book's units whose items passed: all of them when there are no problems. */
export interface ContentReport {
  problems: ContentProblem[];
  books: CheckedBook[];
}

/** The workflows and themes that fit their schemas, by name, and the names of all there are. */
interface Library {
  workflows: Map<string, WorkflowFile>;
  themes: Map<string, ThemeFile>;
  names: Set<string>;
}

/** Reads a document of the content and checks it against a schema. */
function readDocument<T>(
  folder: Folder,
  file: string,
  schema: Schema<T>,
): { value?: T; problems: ContentProblem[] } {
  const at = folder.at(file);
  const document = folder.read(file);
  if (document === undefined) {
    const why = folder.has(file) ? '没有读出这个文件' : '文件不存在';
    return { problems: inFile(at, [why]) };
  }
  if ('error' in document) return { problems: inFile(at, [`读不出来：${document.error}`]) };
  const parsed = parseWith(schema, document.value);
  if (!parsed.ok) return { problems: inFile(at, parsed.problems) };
  return { value: parsed.value, problems: [] };
}

/** Reads each `<top>/<name>.yaml` into a map by name; any other file in the folder is a problem. */
function readNamed<T>(
  check: ContentCheck,
  top: string,
  schema: Schema<T>,
  problems: ContentProblem[],
): Map<string, T> {
  const root = folderOf(check.content);
  const read = new Map<string, T>();
  for (const path of check.content.paths.map(plainPath)) {
    if (!path.startsWith(`${top}/`)) continue;
    const name = /^[^/]+\/([^/]+)\.yaml$/.exec(path)?.[1];
    if (name === undefined || !contentNameSchema.safeParse(name).success) {
      const message = `${top} 里只放 <名字>.yaml，名字用小写字母、数字和连字符`;
      problems.push({ file: path, message });
      continue;
    }
    const file = readDocument(root, path, schema);
    problems.push(...file.problems);
    if (file.value !== undefined) read.set(name, file.value);
  }
  return read;
}

function namesIn(paths: readonly string[]): Set<string> {
  return new Set(paths.map((path) => plainPath(path).replace(/\.yaml$/, '')));
}

function readLibrary(check: ContentCheck, problems: ContentProblem[]): Library {
  const workflows = readNamed(check, 'workflows', workflowFileSchema, problems);
  const themes = readNamed(check, 'themes', themeFileSchema, problems);
  for (const [name, workflow] of workflows) {
    problems.push(...inFile(`workflows/${name}.yaml`, checkWorkflow(workflow, check.components)));
  }
  return { workflows, themes, names: namesIn(check.content.paths) };
}

/** The ids of the books with a folder in the content. */
function bookIds(paths: readonly string[]): string[] {
  const ids = paths.flatMap((path) => /^books\/([^/]+)\//.exec(plainPath(path))?.[1] ?? []);
  return [...new Set(ids)];
}

/** What one book is checked with. */
interface BookCheck {
  check: ContentCheck;
  library: Library;
  folder: Folder;
  book: BookFile;
  shared: Readonly<Record<string, unknown>>;
}

/** An item the book lists, read, its shared values in place; a missing one is the book's problem. */
function readItem(at: BookCheck, listed: ListedItem) {
  const path = itemFilePath(listed.name);
  if (!at.folder.has(path)) return { listed, problems: [] };
  const read = readDocument(at.folder, path, itemFileSchema);
  if (read.value === undefined) return { listed, problems: read.problems };
  const placed = withShared(read.value.params ?? {}, at.shared);
  const item: ItemFile = { ...read.value, params: placed.value as Record<string, unknown> };
  const messages = placed.problems.map((problem) => `参数 ${problem}`);
  return { listed, item, problems: inFile(at.folder.at(path), messages) };
}

/** The workflow and theme an item uses, if both fit their schemas, and those that do not exist. */
function usedFiles(library: Library, item: ItemFile) {
  const messages: string[] = [];
  if (!library.names.has(`workflows/${item.workflow}`))
    messages.push(`流程 ${item.workflow} 不存在`);
  if (!library.names.has(`themes/${item.theme}`)) messages.push(`主题 ${item.theme} 不存在`);
  const workflow = library.workflows.get(item.workflow);
  return { workflow: library.themes.has(item.theme) ? workflow : undefined, messages };
}

/** The titles items give, by name. */
function titlesOf(items: ReadonlyArray<{ listed: ListedItem; item?: ItemFile }>) {
  return Object.fromEntries(
    items.map(({ listed, item }) => {
      const title = item?.params?.[TITLE_PARAM];
      return [listed.name, typeof title === 'string' ? title : undefined];
    }),
  );
}

/** Checks one item the book lists, and what it is if it can be checked. */
function checkListed(
  at: BookCheck,
  read: { listed: ListedItem; item: ItemFile },
  titles: Readonly<Record<string, string | undefined>>,
  problems: ContentProblem[],
): CheckedItem | undefined {
  const { listed, item } = read;
  const file = at.folder.at(itemFilePath(listed.name));
  const used = usedFiles(at.library, item);
  problems.push(...inFile(file, used.messages));
  if (used.workflow === undefined) return undefined;
  const report = checkItem({
    file,
    kind: listed.kind,
    item,
    workflow: used.workflow,
    components: at.check.components,
    context: { name: listed.name, book: bookContext(at.book, titles) },
    folder: at.folder.folder(`items/${listed.name}`),
    parsers: at.check.parsers,
  });
  problems.push(...report.problems);
  return {
    name: listed.name,
    kind: listed.kind,
    no: listed.no,
    title: titles[listed.name] ?? '',
    workflow: item.workflow,
    theme: item.theme,
    grades: used.workflow.grades,
    components: report.components,
    parts: listed.kind === 'practice' ? report.parts : [],
  };
}

/** Checks a book's listed items; those that can be checked, by name. */
function checkItems(at: BookCheck, problems: ContentProblem[]): Map<string, CheckedItem> {
  const read = listedItems(at.book).map((listed) => readItem(at, listed));
  const titles = titlesOf(read);
  const checked = new Map<string, CheckedItem>();
  for (const entry of read) {
    problems.push(...entry.problems);
    if (entry.item === undefined) continue;
    const item = checkListed(at, { listed: entry.listed, item: entry.item }, titles, problems);
    if (item !== undefined) checked.set(item.name, item);
  }
  return checked;
}

/** The units of a book whose items could all be checked. */
function unitsOf(book: BookFile, checked: ReadonlyMap<string, CheckedItem>): CheckedUnit[] {
  return book.units.flatMap((unit, index) => {
    const lecture = checked.get(unit.lecture);
    const practices = unit.practices.flatMap((name) => checked.get(name) ?? []);
    if (lecture === undefined || practices.length !== unit.practices.length) return [];
    return [
      { no: String(index + 1), title: lecture.title, free: unit.free ?? true, lecture, practices },
    ];
  });
}

function checkOneBook(
  check: ContentCheck,
  library: Library,
  id: string,
  problems: ContentProblem[],
): CheckedBook | null {
  const folder = folderOf(check.content, `books/${id}`);
  if (!folder.has('book.yaml') && !folder.hasFolder('items')) return null;
  const read = readDocument(folder, 'book.yaml', bookFileSchema);
  problems.push(...read.problems);
  if (read.value === undefined) return null;
  const book = read.value;
  const own = checkBook(book, folder);
  problems.push(...inFile(folder.at('book.yaml'), own.problems));
  const checked = checkItems({ check, library, folder, book, shared: own.values }, problems);
  return { id, units: unitsOf(book, checked) };
}

/**
 * Checks the content folder: each workflow and theme, and each book with
 * its items. A book folder holding nothing but its cover has no content
 * and is left out.
 */
export function checkContent(check: ContentCheck): ContentReport {
  const problems: ContentProblem[] = [];
  const library = readLibrary(check, problems);
  const books = bookIds(check.content.paths).flatMap(
    (id) => checkOneBook(check, library, id, problems) ?? [],
  );
  return { problems, books };
}
