import { describe, expect, it } from 'vitest';
import type { CheckedBook, CheckedItem } from './content.js';
import { formatGradeNotice, gradeNotices, type GradeCheckBook } from './grades.js';

const item = (name: string, from: string, to: string): CheckedItem => ({
  name,
  kind: 'practice',
  no: '1-1',
  title: name,
  workflow: `${name}-flow`,
  theme: 'plain',
  grades: { from, to },
  components: [],
  parts: [],
});

const book: CheckedBook = {
  id: 'sample-book',
  units: [
    {
      no: '1',
      title: '数一数',
      free: true,
      lecture: item('count', 'grade-4', 'grade-6'),
      practices: [
        item('count-practice-1', 'grade-1', 'grade-2'),
        item('count-practice-2', 'grade-x', 'grade-6'),
      ],
    },
  ],
};

const levels = { 'grade-1': 1, 'grade-2': 2, 'grade-4': 4, 'grade-6': 6 };

describe('gradeNotices', () => {
  it('lists the items whose workflow is not written for the teaching grade, and is not a problem', () => {
    const notices = gradeNotices(book, 'grade-6', levels);
    expect(notices.map((notice) => notice.item)).toEqual(['count-practice-1', 'count-practice-2']);
    const [first] = notices;
    expect(first && formatGradeNotice(first)).toBe(
      '书 sample-book 的题目 count-practice-1 用的流程 count-practice-1-flow 适用 grade-1～grade-2，不包括书的教学年级 grade-6',
    );
  });

  it('lists every item when the teaching grade is not known', () => {
    expect(gradeNotices(book, 'grade-9', levels)).toHaveLength(3);
  });

  it('lists nothing when every workflow covers the teaching grade', () => {
    const covering = { ...levels, 'grade-x': 1, 'grade-1': 5, 'grade-2': 7 };
    expect(gradeNotices(book, 'grade-6', covering)).toEqual([]);
  });

  it('accepts a minimal flat item list without unit wrappers', () => {
    const flat: GradeCheckBook = {
      id: 'flat-book',
      items: [
        { name: 'lec', workflow: 'lec-flow', grades: { from: 'grade-4', to: 'grade-6' } },
        { name: 'prac', workflow: 'prac-flow', grades: { from: 'grade-1', to: 'grade-2' } },
      ],
    };
    expect(gradeNotices(flat, 'grade-6', levels)).toEqual([
      {
        book: 'flat-book',
        item: 'prac',
        workflow: 'prac-flow',
        from: 'grade-1',
        to: 'grade-2',
        teaching: 'grade-6',
      },
    ]);
  });
});
