import { bookHero } from './book-hero.mjs';
import { PROGRESS, unitsOf } from './book-contents.mjs';
import { PLUS, acquiredMark, bookName, childChoice, dashedPlus } from './books.mjs';
import { contentsSection } from './contents.mjs';
import { problem } from './pages-misc.mjs';
import { bookById } from './sample-books.mjs';
import { CHILDREN, appShell, avatar, btnDanger, btnPrimary, btnSecondary, btnText, dialog, page } from './ui.mjs';

// The book page, /books/<id>: the book's own page. A band coloured by the
// cover holds the cover as a book, the grades and subject, the title and the
// actions: 获取 while the family does not have the book; once it does,
// ✓ 已获取, a chip for each child reading it and a + for letting more
// children read it. What the book is about follows under the band as plain
// text, then its units, then what can be undone (no longer letting the chosen
// child read it, or removing the book), and at the foot the credits of what
// its lessons use.

const titleOf = (book) => `${book.title} - 好奇星球`;

// The band reaches the edges of the parents' content area, whose padding
// differs by width, and starts right under the top bar.
const PARENT_EDGE = '-mx-4 -mt-4 px-4 pt-3 pb-14 sm:-mx-6 sm:px-6 sm:pb-16 lg:-mx-10 lg:-mt-20 lg:px-10 lg:pt-10 lg:pb-20';

const press = 'transition duration-100 active:scale-[0.97]';

const retiredNote = (book) => {
  if (!book.retired) return '';
  const replacement = bookById(book.replacement);
  return `<p class="mb-5 rounded-2xl bg-sun px-4 py-3 text-sm text-sun-ink">这本书已下架。可以换成<a href="#" class="inline-block font-bold underline underline-offset-2">《${replacement.title}》</a></p>`;
};

/** Who in the family reads the book and who could, as indexes into the family's children. */
const readersOf = (book, children) => {
  const readers = book.assigned.filter((i) => i < children.length);
  const others = book.retired ? [] : children.map((_, i) => i).filter((i) => !readers.includes(i));
  return { readers, others };
};

/** The child chosen on the page: the one asked for if it reads the book, else the first reader. */
const chosenReader = (readers, chosen) => (readers.includes(chosen) ? chosen : readers[0]);

/**
 * A child reading the book, as a capsule with the avatar and nickname. The
 * capsules are one choice: the chosen child's progress shows on the units
 * below, and the last action on the page concerns that child.
 */
const readerChip = (child, on) =>
  `<button type="button" role="radio" aria-checked="${on}" class="inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pr-4 pl-1.5 text-sm font-bold shadow-card ${press} ${
    on ? 'border-violet bg-tint' : 'border-line-strong bg-surface hover:bg-canvas'
  }">${avatar(child.name, child.color, 'size-8 text-xs')}${child.name}</button>`;

/**
 * Letting more children read the book: a round + after the chips, or, while
 * nobody reads it, the dashed + with 选择谁能读. Either opens the dialog that
 * lists only the children who do not read it yet. A retired book goes to
 * nobody new, so it has neither.
 */
const addButton = (book, hasReaders) =>
  hasReaders
    ? `<button type="button" aria-label="让更多孩子读《${book.title}》" class="inline-flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-line-strong bg-surface/80 text-ink-soft hover:bg-canvas ${press}">${PLUS}</button>`
    : `<button type="button" class="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface py-1 pr-4 pl-1.5 text-sm font-bold shadow-card hover:bg-canvas ${press}">${dashedPlus}选择谁能读</button>`;

/**
 * The actions under the title. With no children in the family there is
 * nobody to choose, so it says so and offers to add a child instead.
 */
const actions = (book, children, chosen) => {
  if (!book.acquired) return `<div class="mt-7 w-full sm:w-auto">${btnPrimary('获取', 'w-full sm:w-auto sm:min-w-48')}</div>`;
  const acquired = `<span class="inline-flex min-h-11 items-center rounded-full bg-mint px-4">${acquiredMark()}</span>`;
  let rest;
  if (!children.length) {
    rest = `<span class="flex flex-wrap items-center justify-center gap-x-1"><span class="text-sm text-ink-muted">还没有孩子</span>${btnText('去添加孩子', 'px-2 text-ink underline underline-offset-4')}</span>`;
  } else {
    const { readers, others } = readersOf(book, children);
    const reader = chosenReader(readers, chosen);
    const chips = readers.length
      ? `<div role="radiogroup" aria-label="在读的孩子" class="contents">${readers.map((i) => readerChip(children[i], i === reader)).join('')}</div>`
      : '';
    rest = `${chips}${others.length ? addButton(book, readers.length > 0) : ''}`;
  }
  return `<div class="mt-7 flex flex-wrap items-center justify-center gap-2 sm:justify-start">${acquired}${rest}</div>`;
};

/**
 * The book's units. A family that has the book opens every item from here
 * in the player as a preview; while children read it, the tiles also show
 * the chosen child's progress. A family that does not have the book only
 * sees what it holds. A book without contents files has no units here.
 */
const contents = (book, children, chosen) => {
  const units = unitsOf(book.id);
  if (!units) return '';
  if (!book.acquired) return contentsSection(units, { locked: true, note: '获取以后可以预览每一道题。', extra: 'mt-12' });
  const { readers } = readersOf(book, children);
  if (!readers.length) return contentsSection(units, { extra: 'mt-12' });
  const reader = chosenReader(readers, chosen);
  return contentsSection(units, { records: PROGRESS[CHILDREN[reader].account]?.[book.id] ?? {}, extra: 'mt-12' });
};

/**
 * What can be undone, last on the page in red type under a thin line, at the
 * right: no longer letting the chosen child read the book, while any child
 * reads it; otherwise removing the book from 我家的书. Taking the book from a
 * child with learning records in it is confirmed first; without records it
 * happens at once.
 */
const undoLine = (book, children, chosen) => {
  if (!book.acquired) return '';
  const { readers } = readersOf(book, children);
  const text = readers.length ? `不让${children[chosenReader(readers, chosen)].name}读这本书` : '从我家的书里移除';
  return `<div class="mx-auto mt-10 flex w-full max-w-5xl justify-end border-t border-line pt-4">${btnText(text, 'text-rose-ink')}</div>`;
};

// Small and muted in the page's bottom corner: the credits the licences of
// what the lessons use ask for. A line breaks only between its comma-parted
// pieces, so names such as a repository path are never split; on phones the
// lines start at the left like the text above them.
const creditLine = (text) =>
  `<p class="text-xs leading-relaxed text-ink-muted sm:text-right">${text
    .split('，')
    .map((piece) => `<span class="inline-block">${piece}</span>`)
    .join('，')}</p>`;

const credits = (book) =>
  book.credits.length ? `<footer class="mx-auto mt-12 w-full max-w-5xl">${book.credits.map(creditLine).join('')}</footer>` : '';

const bookBody = (book, children, chosen) => `
<div class="stagger flex flex-col">
  ${bookHero(book, { edge: PARENT_EDGE, notice: retiredNote(book), after: actions(book, children, chosen) })}
  <section class="mx-auto w-full max-w-5xl">
    <p class="max-w-2xl text-lg leading-loose text-ink-soft">${book.intro}</p>
  </section>
  ${contents(book, children, chosen)}
  ${undoLine(book, children, chosen)}
  ${credits(book)}
</div>`;

const bookPage = (book, { children = CHILDREN, chosen = 0, overlay = '' } = {}) =>
  page(titleOf(book), appShell({ active: 'library', content: bookBody(book, children, chosen), overlay }));

// The music book in each of the family's situations, so every state shows
// its units: not acquired, read by 小米 and 豆豆, and acquired with nobody
// reading it.
const ACQUIRED = bookById('abrsm-theory-grade-5');
const NOT_ACQUIRED = { ...ACQUIRED, acquired: false, assigned: [] };
const UNASSIGNED = { ...ACQUIRED, assigned: [] };
const RETIRED = bookById('bunny-counts');

const notFound = appShell({
  active: 'library',
  content: problem({ iconName: 'search', title: '找不到这本书', action: '回到书库' }),
});

// The question names the book, so it takes the wide dialog to keep a long
// title on as few lines as possible; the book's name itself is never split.
const removeDialog = dialog({
  iconName: 'door',
  title: `从我家的书里移除${bookName(UNASSIGNED)}？`,
  wide: true,
  body: '<p class="mt-3 text-base text-ink-soft">这本书还在书库里时，可以再获取。</p>',
  actions: `${btnSecondary('取消')}${btnDanger('移除')}`,
});

// Taking the book from the chosen child, who has learning records in it.
const withdrawDialog = dialog({
  iconName: 'door',
  title: `不让${CHILDREN[0].name}读${bookName(ACQUIRED)}？`,
  wide: true,
  body: `<p class="mt-3 text-base text-ink-soft">${CHILDREN[0].name}在这本书上的学习记录会一起删掉，不能恢复。</p>`,
  actions: `${btnSecondary('取消')}${btnDanger('不让读')}`,
});

/**
 * Letting more children read the book: only the children who do not read it
 * yet, ticked like the rows of every child list. 确定 appears once at least
 * one child is ticked and gives the book to the ticked children.
 */
const addChildDialog = (book, ticked) => {
  const { others } = readersOf(book, CHILDREN);
  return dialog({
    title: `让谁读${bookName(book)}`,
    wide: true,
    body: `<ul class="mt-4 flex flex-col gap-1">${others.map((i) => childChoice(CHILDREN[i], ticked.includes(i))).join('')}</ul>`,
    actions: ticked.length ? `${btnSecondary('取消')}${btnPrimary('确定')}` : btnSecondary('取消'),
  });
};

export default [
  { name: 'book', html: bookPage(NOT_ACQUIRED) },
  { name: 'book-acquired', html: bookPage(ACQUIRED) },
  { name: 'book-acquired-child2', html: bookPage(ACQUIRED, { chosen: 1 }) },
  { name: 'book-acquired-unassigned', html: bookPage(UNASSIGNED) },
  { name: 'book-retired', html: bookPage(RETIRED) },
  { name: 'book-no-children', html: bookPage(UNASSIGNED, { children: [] }) },
  { name: 'book-not-found', html: page('找不到这本书 - 好奇星球', notFound) },
  { name: 'dialog-book-add-child', viewportOnly: true, html: bookPage(ACQUIRED, { overlay: addChildDialog(ACQUIRED, [2]) }) },
  { name: 'dialog-assign-records', viewportOnly: true, html: bookPage(ACQUIRED, { overlay: withdrawDialog }) },
  { name: 'dialog-remove-book', viewportOnly: true, html: bookPage(UNASSIGNED, { overlay: removeDialog }) },
];
