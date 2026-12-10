import { bookCover, gradeRange } from './books.mjs';
import { BACK, btnText } from './ui.mjs';

// The band at the top of a book's own page, the parents' book page and a
// child's contents page alike: the cover drawn as a book over a soft glow of
// the cover's own colour, the grades and subject, and the title. What follows
// the title (the parents' actions) is the page's own.

/**
 * The cover as a book: corners rounder on the open side than at the spine,
 * a shaded spine with a thin crease beside it, and a deep soft shadow that
 * lifts it off the page.
 */
const bookObject = (book, width) => `
<div class="${width} shrink-0">
  <div class="relative rounded-l-md rounded-r-2xl shadow-[0_28px_48px_-18px_rgb(22_26_43/0.5),0_6px_14px_rgb(22_26_43/0.12)]">
    ${bookCover(book, { cls: 'rounded-l-md rounded-r-2xl' })}
    <span aria-hidden="true" class="pointer-events-none absolute inset-y-0 left-0 w-5 rounded-l-md bg-gradient-to-r from-ink/30 via-ink/10 to-transparent"></span>
    <span aria-hidden="true" class="pointer-events-none absolute inset-y-0 left-5 w-px bg-surface/40"></span>
  </div>
</div>`;

/**
 * The cover's own colour, spread soft behind the band: the cover picture
 * blown up and blurred, so no colour is added that the cover does not have;
 * a book without a cover yet takes the tint colour. The layer thins out
 * towards its bottom edge, so the band melts into the page instead of ending
 * on a line.
 */
const coverGlow = (book) => `
<div aria-hidden="true" class="absolute inset-0 overflow-hidden opacity-80 [mask-image:linear-gradient(to_bottom,black_45%,transparent)]">
  ${book.cover ? `<img src="../covers/${book.id}/cover.png" alt="" class="size-full scale-150 object-cover opacity-70 blur-3xl" />` : '<div class="size-full bg-tint"></div>'}
</div>`;

const pill = (text) => `<span class="rounded-full bg-surface/85 px-3 py-1 text-sm font-bold text-ink-soft ring-1 ring-line">${text}</span>`;

/**
 * The band spans the content area from edge to edge and from the top; `edge`
 * holds the negative margins and padding that cancel the page's own padding,
 * which differ between the parents' and the children's frames. 返回 leads
 * back to where the page was opened from. The cover stands at the left as a
 * book, with the grades and subject, the title in very large type and
 * `after` beside it, lined up with the cover's foot; on phones everything is
 * centred under the cover. `notice` heads the details.
 */
export const bookHero = (book, { edge, back = '', notice = '', after = '' }) => `
<section class="relative ${edge}">
  ${coverGlow(book)}
  <div class="relative mx-auto max-w-5xl">
    ${btnText(`${BACK}返回`, `-ml-3 pl-2 ${back}`)}
    <div class="mt-4 flex flex-col items-center gap-8 sm:flex-row sm:items-end sm:gap-10 lg:mt-8 lg:gap-14">
      ${bookObject(book, 'w-44 sm:w-52 lg:w-64')}
      <div class="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:pb-2 sm:text-left">
        ${notice}
        <div class="flex flex-wrap justify-center gap-2 sm:justify-start">${pill(gradeRange(book))}${pill(book.subject)}</div>
        <h1 class="mt-4 text-4xl leading-tight font-black tracking-tight sm:text-5xl">${book.title}</h1>
        ${after}
      </div>
    </div>
  </div>
</section>`;
