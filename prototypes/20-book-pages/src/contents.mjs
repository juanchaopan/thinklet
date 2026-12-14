import { partStates } from './book-contents.mjs';
import { CHECK, CLOSE, dialog } from './ui.mjs';

// A book's contents: every unit in the book's order as one card, headed by
// its number and name, holding its items as tiles: 讲题, then 练习 1, 2, 3
// and as many more as the unit has. The list carries no visible heading; it
// follows what stands above it on the page. Tiles sit two to a row on phones
// and four from 640 px, and wrap onto further rows when a unit has more; from
// 1024 px the unit's heading stands to the left of them.
//
// - With `records`, each tile is also a progress bar: it fills in deep green
//   from the left as far as the child has come. A watched lecture is filled,
//   an unwatched one empty; a practice fills by the parts done right over its
//   parts and always shows that count at its right end. The child's own page
//   and the parents' page with a child chosen draw it alike.
// - Without, the tiles only name the items; on the parents' page they open
//   the item in the player as a preview.
// - `locked` tiles (a book the family does not have) are muted and lead
//   nowhere.
//
// On the children's pages the type and the targets are a size bigger.

const press = 'transition duration-100 ease-[var(--ease-move)] active:scale-[0.97]';

const SIZE = {
  child: { tile: 'min-h-14 text-lg', count: 'text-base', heading: 'text-xl' },
  parent: { tile: 'min-h-12 text-base', count: 'text-sm', heading: 'text-lg' },
};

/** How far a child has come in an item: the share to fill, the count to show and what screen readers hear. */
const progressOf = (entry, record) => {
  if (!entry.tags) {
    return { share: record ? 1 : 0, count: '', spoken: record ? '，看完了' : '' };
  }
  const right = partStates(entry, record).filter((s) => s === 'right').length;
  const total = entry.tags.length;
  return { share: right / total, count: `${right}/${total}`, spoken: `，做出来 ${right} 题，共 ${total} 题` };
};

/** A tile's label and count, laid out the same on the plain tile and on its fill. */
const tileText = (label, count, countSize, countColour) =>
  `<span class="min-w-0 truncate">${label}</span>${count ? `<span class="font-bold tabular-nums ${countSize} ${countColour}">${count}</span>` : ''}`;

/**
 * The fill: a deep green copy of the tile's face in white type, laid exactly
 * over it and cut off at the share done. Wherever the fill reaches, the text
 * is white on green (mint-ink, 5.4:1); beyond it, the plain tile shows ink on
 * white. A full fill covers the tile to its rounded corners.
 */
const fill = (share, label, count, s) =>
  share
    ? `<span aria-hidden="true" class="absolute inset-0 flex items-center justify-between gap-2 bg-mint-ink px-4 text-white" style="clip-path:inset(0 ${(100 - share * 100).toFixed(1)}% 0 0)">${tileText(label, count, s.count, 'text-white')}</span>`
    : '';

const tile = (label, { size, locked, progress }) => {
  const s = SIZE[size];
  if (locked) {
    return `<li><span class="flex w-full items-center rounded-2xl bg-canvas px-4 font-bold text-ink-muted ${s.tile}">${label}</span></li>`;
  }
  const count = progress?.count ?? '';
  const full = progress?.share === 1;
  return `<li><a href="#" class="relative isolate flex w-full items-center justify-between gap-2 overflow-hidden rounded-2xl border bg-surface px-4 text-left font-bold hover:bg-canvas ${
    full ? 'border-mint-ink' : 'border-line'
  } ${s.tile} ${press}">${tileText(label, count, s.count, 'text-ink-soft')}${progress ? fill(progress.share, label, count, s) : ''}${
    progress?.spoken ? `<span class="sr-only">${progress.spoken}</span>` : ''
  }</a></li>`;
};

const unitCard = (unit, { size, locked, records }) => {
  const progress = (entry) => (records ? progressOf(entry, records[entry.item]) : null);
  const items = [
    tile('讲题', { size, locked, progress: progress(unit.lecture) }),
    ...unit.practices.map((p, i) => tile(`练习 ${i + 1}`, { size, locked, progress: progress(p) })),
  ];
  return `
<li class="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5 lg:flex lg:items-center lg:gap-6">
  <h3 class="${SIZE[size].heading} leading-snug font-black lg:w-80 lg:shrink-0"><span class="text-ink-muted">第 ${unit.number} 单元 · </span>${unit.name}</h3>
  <ul class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:mt-0 lg:flex-1">${items.join('')}</ul>
</li>`;
};

/**
 * The contents section, named 目录 for screen readers only. `records` holds
 * one child's records in the book (see PROGRESS) to draw that child's
 * progress; `note` stands above the list; `extra` places the section on its
 * page.
 */
export const contentsSection = (units, { size = 'parent', records = null, locked = false, note = '', extra = '' }) => `
<section aria-labelledby="contents-title" class="mx-auto w-full max-w-5xl ${extra}">
  <h2 id="contents-title" class="sr-only">目录</h2>
  ${note ? `<p class="mb-4 text-base text-ink-muted">${note}</p>` : ''}
  <ol class="flex flex-col gap-3">${units.map((u) => unitCard(u, { size, locked, records })).join('')}</ol>
</section>`;

const CROSS = CLOSE.replace('stroke-width="1.8"', 'stroke-width="2.4"');

// A part done right is the deep green of the progress fill with a tick, one
// done wrong the deep rose with a cross, both in white type (5.4:1 and above);
// a part not done yet is plain.
const PART_LOOK = {
  right: { cls: 'bg-mint-ink text-white', mark: CHECK, spoken: '做对了' },
  wrong: { cls: 'bg-rose-ink text-white', mark: CROSS, spoken: '做错了' },
  none: { cls: 'border border-line-strong bg-surface text-ink', mark: '', spoken: '没做' },
};

// A chip shows its tag, and under it, centred, a tick or a cross once the
// part has been done; every chip is the same height, so the tags of a row
// line up whether a sign stands under them or not. Screen readers hear the
// tag and how it went.
const partChip = (tag, state) => {
  const look = PART_LOOK[state];
  return `<li><a href="#" aria-label="${tag}，${look.spoken}" class="flex min-h-20 w-full flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 ${look.cls} ${press}">
    <span class="text-xl leading-7 font-black">${tag}</span><span class="flex size-5 items-center justify-center">${look.mark}</span>
  </a></li>`;
};

/**
 * The result card of a practice done before, floating over the child's
 * contents page: the practice and its unit, then every part as a large chip,
 * three to a row. A practice of more than three parts takes the wide card,
 * four to a row from 640 px. A chip opens the player at that part; a tap
 * outside the card closes it, so it has no buttons. A practice never done
 * opens the player straight away instead.
 */
export const partsCard = (unit, index, record) => {
  const practice = unit.practices[index];
  const states = partStates(practice, record);
  const wide = practice.tags.length > 3;
  return dialog({
    title: `练习 ${index + 1} · ${unit.name}`,
    wide,
    body: `<ul class="mt-5 grid grid-cols-3 gap-3 ${wide ? 'sm:grid-cols-4' : ''}">${practice.tags.map((t, i) => partChip(t, states[i])).join('')}</ul>`,
  });
};
