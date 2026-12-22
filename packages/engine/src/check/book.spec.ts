import type { BookFile } from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import { contentOf } from '../fixtures/content.js';
import { bookContext, checkBook, listedItems } from './book.js';
import { folderOf } from './files.js';

const book: BookFile = {
  units: [
    { lecture: 'count', practices: ['count-practice-1', 'count-practice-2'] },
    { lecture: 'sort', practices: [] },
  ],
  shared: { facts: 'shared/facts.yaml', words: 'shared/words.yaml' },
};

/** A book folder holding the item files of some items and some shared files. */
function folderWith(items: string[], shared: Record<string, unknown>) {
  const files: Record<string, unknown> = { ...shared };
  for (const name of items) files[`items/${name}/item.yaml`] = {};
  return folderOf(contentOf(files));
}

describe('listedItems', () => {
  it('numbers a lecture by its unit and a practice by its unit and place', () => {
    expect(listedItems(book).map((item) => `${item.kind} ${item.name} ${item.no}`)).toEqual([
      'lecture count 1',
      'practice count-practice-1 1-1',
      'practice count-practice-2 1-2',
      'lecture sort 2',
    ]);
  });
});

describe('bookContext', () => {
  it('gives each unit its lecture’s title and each item its number and title', () => {
    const units = bookContext(book, { count: '数一数', 'count-practice-1': '练一练' });
    expect(units[0]).toEqual({
      no: '1',
      title: '数一数',
      items: [
        { name: 'count', kind: 'lecture', no: '1', title: '数一数' },
        { name: 'count-practice-1', kind: 'practice', no: '1-1', title: '练一练' },
        { name: 'count-practice-2', kind: 'practice', no: '1-2', title: undefined },
      ],
    });
  });
});

describe('checkBook', () => {
  const items = ['count', 'count-practice-1', 'count-practice-2', 'sort'];

  it('reads the shared files when every listed item is there', () => {
    const shared = { 'shared/facts.yaml': { a: 1 }, 'shared/words.yaml': ['x'] };
    expect(checkBook(book, folderWith(items, shared))).toEqual({
      values: { facts: { a: 1 }, words: ['x'] },
      problems: [],
    });
  });

  it('reports an item that is missing or listed twice, and shared files that are missing or unreadable', () => {
    const twice: BookFile = {
      ...book,
      units: [...book.units, { lecture: 'count', practices: [] }],
    };
    const folder = folderWith(items.slice(0, 3), { 'shared/facts.yaml': { a: 1 } });
    const unreadable = folderOf({
      paths: [],
      documents: { 'shared/words.yaml': { error: '缩进不对' } },
    });
    expect(checkBook(twice, folder).problems).toEqual([
      'units.1 的讲题 sort 不存在：没有 items/sort/item.yaml',
      'units.2 的讲题 count 在书里列了不止一次，一道题只在一个地方',
      'shared.words 写的文件 shared/words.yaml 不存在',
    ]);
    expect(checkBook({ ...book, units: [] }, unreadable).problems).toEqual([
      'shared.facts 写的文件 shared/facts.yaml 不存在',
      'shared.words 写的文件 shared/words.yaml 读不出来：缩进不对',
    ]);
  });
});
