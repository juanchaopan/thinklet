import { bookHero } from './book-hero.mjs';
import { PROGRESS, unitsOf } from './book-contents.mjs';
import { acquiredMark, assignDialog, assignLabel, avatarStack, dashedPlus } from './books.mjs';
import { contentsSection } from './contents.mjs';
import { problem } from './pages-misc.mjs';
import { bookById } from './sample-books.mjs';
import { CHILDREN, appShell, avatar, btnDanger, btnPrimary, btnSecondary, btnText, chevron, confirmDialog, dialog, page } from './ui.mjs';

// The book page, /books/<id>: the book's own page. A band coloured by the
// cover holds the cover as a book, the grades and subject, the title and the
// actions: 获取 while the family does not have the book, and once it does,
// ✓ 已获取 with the button for choosing which children may read it. What the
// book is about follows under the band as plain text, then its contents, and
// at the foot the credits of what its lessons use.

const titleOf = (book) => `${book.title} - 好奇星球`;

// The band reaches the edges of the parents' content area, whose padding
// differs by width, and starts right under the top bar.
const PARENT_EDGE = '-mx-4 -mt-4 px-4 pt-3 pb-14 sm:-mx-6 sm:px-6 sm:pb-16 lg:-mx-10 lg:-mt-20 lg:px-10 lg:pt-10 lg:pb-20';

const retiredNote = (book) => {
  if (!book.retired) return '';
  const replacement = bookById(book.replacement);
  return `<p class="mb-5 rounded-2xl bg-sun px-4 py-3 text-sm text-sun-ink">这本书已下架。可以换成<a href="#" class="inline-block font-bold underline underline-offset-2">《${replacement.title}》</a></p>`;
};

/**
 * Who may read the book, as one capsule that opens the assign dialog: the
 * children's avatars and names, or the dashed plus and 选择谁能读 while nobody
 * has it. With no children in the family there is nobody to choose, so it
 * says so and offers to add a child instead.
 */
const whoCanRead = (book, children) => {
  if (!children.length) {
    return `<span class="flex flex-wrap items-center justify-center gap-x-1"><span class="text-sm text-ink-muted">还没有孩子</span>${btnText('去添加孩子', 'px-2 text-ink underline underline-offset-4')}</span>`;
  }
  const names = book.assigned.map((i) => children[i].name);
  const content = names.length
    ? `${avatarStack(book, 'size-8 text-xs ring-2 ring-surface', '-space-x-2')}<span class="truncate">${names.join('、')}可以读</span>`
    : `${dashedPlus}<span>选择谁能读</span>`;
  return `<button type="button" aria-label="${assignLabel(book)}" class="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-line-strong bg-surface py-1 pr-3 pl-1.5 text-sm font-bold shadow-card hover:bg-canvas">${content}${chevron()}</button>`;
};

const actions = (book, children) =>
  `<div class="mt-7 w-full sm:w-auto">${
    book.acquired
      ? `<div class="flex flex-wrap items-center justify-center gap-3 sm:justify-start"><span class="inline-flex min-h-11 items-center rounded-full bg-mint px-4">${acquiredMark()}</span>${whoCanRead(book, children)}</div>`
      : btnPrimary('获取', 'w-full sm:w-auto sm:min-w-48')
  }</div>`;

// A book leaves 我家的书 only while no child has it, so the button is not
// shown at all while any child does. It stays right under the introduction.
const removeLine = (book, children) =>
  book.acquired && !book.assigned.some((i) => i < children.length)
    ? `<div class="mt-10 flex justify-end border-t border-line pt-4">${btnText('从我家的书里移除', 'text-rose-ink')}</div>`
    : '';

/**
 * The children who read the book, one capsule each, as a single choice: the
 * contents below show the chosen child's progress exactly as that child sees
 * it. The first child is chosen when the page opens.
 */
const readerSwitch = (readers, chosen) => `
<div role="radiogroup" aria-label="看谁的进度" class="mb-6 flex flex-wrap gap-2">
  ${readers
    .map((i) => {
      const child = CHILDREN[i];
      const on = i === chosen;
      return `<button type="button" role="radio" aria-checked="${on}" class="inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pr-4 pl-1.5 text-sm font-bold transition duration-100 active:scale-[0.97] ${
        on ? 'border-violet bg-tint' : 'border-line-strong bg-surface hover:bg-canvas'
      }">${avatar(child.name, child.color, 'size-8 text-xs')}${child.name}</button>`;
    })
    .join('')}
</div>`;

/**
 * The book's contents. A family that has the book opens every item from here
 * in the player as a preview; while children read it, the tiles also show
 * the chosen child's progress. A family that does not have the book only
 * sees what it holds. A book without contents files has no such section.
 */
const contents = (book, children, chosen) => {
  const units = unitsOf(book.id);
  if (!units) return '';
  if (!book.acquired) return contentsSection(units, { locked: true, note: '获取以后可以预览每一道题。', extra: 'mt-12' });
  const readers = book.assigned.filter((i) => i < children.length);
  if (!readers.length) return contentsSection(units, { extra: 'mt-12' });
  const reader = readers.includes(chosen) ? chosen : readers[0];
  return contentsSection(units, {
    records: PROGRESS[CHILDREN[reader].account]?.[book.id] ?? {},
    lead: readerSwitch(readers, reader),
    extra: 'mt-12',
  });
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
  ${bookHero(book, { edge: PARENT_EDGE, notice: retiredNote(book), after: actions(book, children) })}
  <section class="mx-auto w-full max-w-5xl">
    <p class="max-w-2xl text-lg leading-loose text-ink-soft">${book.intro}</p>
    ${removeLine(book, children)}
  </section>
  ${contents(book, children, chosen)}
  ${credits(book)}
</div>`;

const bookPage = (book, { children = CHILDREN, chosen = 0, overlay = '' } = {}) =>
  page(titleOf(book), appShell({ active: 'library', content: bookBody(book, children, chosen), overlay }));

// The music book in each of the family's situations, so every state shows
// its contents: not acquired, read by 小米 and 豆豆, and acquired with nobody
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
// title on as few lines as possible.
const removeDialog = dialog({
  iconName: 'door',
  title: `从我家的书里移除《${UNASSIGNED.title}》？`,
  wide: true,
  body: '<p class="mt-3 text-base text-ink-soft">这本书还在书库里时，可以再获取。</p>',
  actions: `${btnSecondary('取消')}${btnDanger('移除')}`,
});

// Taking a book back from a child who has learning records in it is asked
// from the assign dialog after 确定, so the question stands over the dialog,
// which still shows the choice: 小米 unticked. 取消 returns to that choice.
const withdrawDialog = `${assignDialog(ACQUIRED, [1])}${confirmDialog({
  iconName: 'door',
  title: `撤回《${ACQUIRED.title}》？`,
  text: `撤回以后，${CHILDREN[0].name}在这本书上的学习记录会删掉，不能恢复。`,
  action: '撤回',
  danger: true,
})}`;

export default [
  { name: 'book', html: bookPage(NOT_ACQUIRED) },
  { name: 'book-acquired', html: bookPage(ACQUIRED) },
  { name: 'book-acquired-child2', html: bookPage(ACQUIRED, { chosen: 1 }) },
  { name: 'book-acquired-unassigned', html: bookPage(UNASSIGNED) },
  { name: 'book-retired', html: bookPage(RETIRED) },
  { name: 'book-no-children', html: bookPage(UNASSIGNED, { children: [] }) },
  { name: 'book-not-found', html: page('找不到这本书 - 好奇星球', notFound) },
  { name: 'dialog-assign-book', viewportOnly: true, html: bookPage(ACQUIRED, { overlay: assignDialog(ACQUIRED) }) },
  { name: 'dialog-assign-records', viewportOnly: true, html: bookPage(ACQUIRED, { overlay: withdrawDialog }) },
  { name: 'dialog-remove-book', viewportOnly: true, html: bookPage(UNASSIGNED, { overlay: removeDialog }) },
];
