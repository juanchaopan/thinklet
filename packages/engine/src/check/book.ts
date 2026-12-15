import type { BookFile } from '@thinklet/contracts';
import type { BookUnitContext } from '../sequence.js';
import type { ContentDocument, Folder } from './files.js';
import type { ItemKind } from './item.js';

// A book's `book.yaml`: its units in order, each one lecture and its
// practices, every item listed once and found in the book's folder, and
// its shared files, each read by the caller.

/** An item as the book lists it: its unit, its kind and its number in the book. */
export interface ListedItem {
  name: string;
  kind: ItemKind;
  /** The unit's index, from 0. */
  unit: number;
  /** A lecture is numbered by its unit (`3`), a practice by its unit and place (`3-2`). */
  no: string;
}

/** The path of an item's file inside its book's folder. */
export function itemFilePath(name: string): string {
  return `items/${name}/item.yaml`;
}

/** Every item the book lists, in its order. */
export function listedItems(book: BookFile): ListedItem[] {
  return book.units.flatMap((unit, index) => [
    { name: unit.lecture, kind: 'lecture' as const, unit: index, no: String(index + 1) },
    ...unit.practices.map((name, place) => ({
      name,
      kind: 'practice' as const,
      unit: index,
      no: `${index + 1}-${place + 1}`,
    })),
  ]);
}

/** The book's units as the engine gives them to references, each item with its title where it has one. */
export function bookContext(
  book: BookFile,
  titles: Readonly<Record<string, string | undefined>>,
): BookUnitContext[] {
  const items = listedItems(book);
  return book.units.map((unit, index) => ({
    no: String(index + 1),
    title: titles[unit.lecture],
    items: items
      .filter((item) => item.unit === index)
      .map((item) => ({ name: item.name, kind: item.kind, no: item.no, title: titles[item.name] })),
  }));
}

function listedProblems(book: BookFile, folder: Folder): string[] {
  const seen = new Set<string>();
  return listedItems(book).flatMap((item) => {
    const word = item.kind === 'lecture' ? '讲题' : '练习';
    const at = `units.${item.unit} 的${word} ${item.name}`;
    if (seen.has(item.name)) return [`${at} 在书里列了不止一次，一道题只在一个地方`];
    seen.add(item.name);
    return folder.has(itemFilePath(item.name))
      ? []
      : [`${at} 不存在：没有 ${itemFilePath(item.name)}`];
  });
}

/** A book's shared files read, each by its name, and the problems of those that are missing or unreadable. */
export interface SharedFiles {
  values: Record<string, unknown>;
  problems: string[];
}

function sharedOf(book: BookFile, folder: Folder): SharedFiles {
  const values: Record<string, unknown> = {};
  const problems: string[] = [];
  for (const [name, path] of Object.entries(book.shared ?? {})) {
    const document: ContentDocument | undefined = folder.read(path);
    if (document === undefined) problems.push(`shared.${name} 写的文件 ${path} 不存在`);
    else if ('error' in document)
      problems.push(`shared.${name} 写的文件 ${path} 读不出来：${document.error}`);
    else values[name] = document.value;
  }
  return { values, problems };
}

/** The problems of a book's file against its folder, and its shared files' values. */
export function checkBook(book: BookFile, folder: Folder): SharedFiles {
  const shared = sharedOf(book, folder);
  return { values: shared.values, problems: [...listedProblems(book, folder), ...shared.problems] };
}
