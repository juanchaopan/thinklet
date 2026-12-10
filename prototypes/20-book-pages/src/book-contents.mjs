// The contents of the books that have them, read from the book's own files in
// the lessons prototype: the units in the order of book.yaml, each a lecture
// and its practices. A unit is named by its lecture's title and numbered by
// its place in the book; a practice lists its parts by their tags, which the
// progress on the contents pages and the result card are drawn from.
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';

const booksDir = new URL('../../20-music-theory-book/content/books/', import.meta.url);

const readYaml = (url) => parse(readFileSync(url, 'utf8'));

const paramsOf = (bookUrl, item) => readYaml(new URL(`items/${item}/item.yaml`, bookUrl)).params ?? {};

/**
 * The units of one book, or null for a book without contents files. Each unit
 * is `{ number, name, lecture, practices }`; the lecture and every practice
 * carry the item's name, and a practice also the tags of its parts in order.
 */
export const unitsOf = (bookId) => {
  const bookUrl = new URL(`${bookId}/`, booksDir);
  const bookFile = new URL('book.yaml', bookUrl);
  if (!existsSync(bookFile)) return null;
  return readYaml(bookFile).units.map((unit, i) => ({
    number: i + 1,
    name: paramsOf(bookUrl, unit.lecture).title,
    lecture: { item: unit.lecture },
    practices: unit.practices.map((item) => ({ item, tags: (paramsOf(bookUrl, item).parts ?? []).map((p) => p.tag) })),
  }));
};

/**
 * A child's records in one book, by item name. A lecture is `true` once
 * watched to the end. A practice holds the latest result of each part, in
 * the order of its parts, one letter each: R done right (every answer of the
 * part right), W done wrong, - not done; parts past the end of the string are
 * not done. An item not listed has never been opened.
 */
export const PROGRESS = {
  xiaomi: {
    'abrsm-theory-grade-5': {
      'time-signatures': true,
      'time-signatures-practice-1': 'RRR',
      'time-signatures-practice-2': 'RW-',
      'rewrite-time': true,
      'rewrite-time-practice-1': 'R',
      'rewrite-time-practice-2': 'R',
      'rewrite-time-practice-3': 'R',
      'beats-and-values': true,
      'beats-and-values-practice-1': 'RW',
      'beats-and-values-practice-2': 'W',
      'note-grouping-practice-1': 'R',
      rests: true,
      'score-reading-practice-1': 'RRWR-RW',
    },
  },
  doudou: {
    'abrsm-theory-grade-5': {
      'time-signatures': true,
      'time-signatures-practice-1': 'RWR',
      'rewrite-time': true,
      'rewrite-time-practice-1': 'W',
      'c-clef-notes': true,
      'c-clef-notes-practice-1': 'R',
      'c-clef-notes-practice-2': 'R',
    },
  },
};

/** The state of every part of a practice from its record: right, wrong or none. */
export const partStates = (practice, record = '') =>
  practice.tags.map((_, i) => ({ R: 'right', W: 'wrong' })[record[i]] ?? 'none');
