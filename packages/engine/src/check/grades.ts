import type { CheckedBook } from './content.js';

// A workflow's grades are a reference only (decision 0047): an item whose
// workflow is not written for its book's teaching grade is pointed out
// when content is published and imported, and is not a problem. Grades
// are compared by the levels the grades table gives them.

/** Minimal item shape needed to check whether a workflow's grades cover a book's teaching grade. */
export interface GradeCheckItem {
  readonly name: string;
  readonly workflow: string;
  readonly grades: { readonly from: string; readonly to: string };
}

/** A book whose items are checked for workflow grade notices: either a `CheckedBook` or a flat item list. */
export type GradeCheckBook =
  CheckedBook | { readonly id: string; readonly items: readonly GradeCheckItem[] };

/** An item whose workflow's grades do not include its book's teaching grade. */
export interface GradeNotice {
  book: string;
  item: string;
  workflow: string;
  from: string;
  to: string;
  teaching: string;
}

/**
 * The items of a book whose workflow's grades, from `from` to `to`, do
 * not include the book's teaching grade. `levels` gives each grade's
 * level; a grade it does not know never includes the teaching grade.
 */
export function gradeNotices(
  book: GradeCheckBook,
  teaching: string,
  levels: Readonly<Record<string, number>>,
): GradeNotice[] {
  const level = (grade: string) => (Object.hasOwn(levels, grade) ? levels[grade] : undefined);
  const at = level(teaching);
  const items: readonly GradeCheckItem[] =
    'items' in book ? book.items : book.units.flatMap((unit) => [unit.lecture, ...unit.practices]);
  return items.flatMap((item) => {
    const from = level(item.grades.from);
    const to = level(item.grades.to);
    const covers = at !== undefined && from !== undefined && to !== undefined;
    if (covers && from <= at && at <= to) return [];
    const { from: low, to: high } = item.grades;
    return [
      { book: book.id, item: item.name, workflow: item.workflow, from: low, to: high, teaching },
    ];
  });
}

/** A notice as one line. */
export function formatGradeNotice(notice: GradeNotice): string {
  return `书 ${notice.book} 的题目 ${notice.item} 用的流程 ${notice.workflow} 适用 ${notice.from}～${notice.to}，不包括书的教学年级 ${notice.teaching}`;
}
