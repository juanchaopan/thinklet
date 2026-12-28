"use strict";
// Question title: the question's number and title written on the stage in
// ink, as a heading rather than a control, and a small fold mark after it.
// The fold mark is the only thing that can be pressed: it unfolds the
// question's text, Chinese first and the paper's English under it in a
// smaller italic, on a glass panel (stage-glass) that hangs under the
// title inside the component and lies over the stage without moving
// anything. The engine unfolds it in the scenes the workflow marks
// (reading the question) and folds it away after; the child may unfold or
// fold it at any time. A touch outside the panel or Esc folds it. What it
// lies over is up to where the component is placed: it covers what is
// painted before it.
//
// A title may say the question is only being looked at (preview, as a
// parent looks at it): a solid box with 预览 stands after the title, in the
// warm wood of the theme with its dark wood ink, apart from the title's own
// ink and from the violet that marks what can be pressed.
//
// The panel hangs centred under the title, shifted sideways to stay MARGIN
// inside the screen. When it is given less room than it asks for, the
// title gets smaller, down to NAME_MIN of its size, and past that ends with
// an ellipsis (the 预览 box keeps its size); the unfolded text may take at
// most TEXT_SHARE of the screen's height, and no more than the room below
// the title; when it would take more, it gets smaller, down to TEXT_MIN of
// its size, and past that the English folds away and only the Chinese
// stays. The title asks for its full width whatever size it is drawn at,
// so how small it is drawn follows only the room it is given.
//
// Inputs: no, title, text, gloss, preview.
// Interface: title. Commands: title.set {open, preview}.
// State: {open, preview}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const NAME_MIN = 0.78;
    const TEXT_MIN = 0.8;
    const TEXT_SHARE = 0.22;
    const TEXT_STEP = 0.05;
    const MARGIN = 16;
    const OPEN_MS = 240;
    const CLOSE_MS = 160;
    const FOLDED = { opacity: 0, transform: 'translateY(-6px) scale(.97)' };
    const UNFOLDED = { opacity: 1, transform: 'none' };
    const inputOf = (input) => {
        const given = (input ?? {});
        return {
            no: StageGlass.text(given['no']),
            title: StageGlass.text(given['title']),
            text: StageGlass.text(given['text']),
            gloss: StageGlass.text(given['gloss']),
            preview: given['preview'] === true,
        };
    };
    /** The flag a command or a state carries under a key, if it carries it. */
    const flag = (value, key) => {
        if (typeof value !== 'object' || value === null || !(key in value))
            return undefined;
        return value[key] === true;
    };
    class QuestionTitle extends LessonComponents.Base {
        state = { open: false, preview: false };
        root = StageGlass.element('div', 'st-qt');
        name = StageGlass.element('h2', 'st-qt-name');
        ruler = StageGlass.element('span', 'st-qt-ruler');
        badge = StageGlass.element('span', 'st-qt-preview', '预览');
        fold = StageGlass.element('button', 'st-qt-fold');
        more = StageGlass.element('div', 'st-qt-more st-glass');
        empty;
        drawn = false;
        folding = null;
        constructor(host, input) {
            super();
            StageGlass.ui(host);
            const given = inputOf(input);
            this.empty = given.text === '' && given.gloss === '';
            this.build(given);
            host.append(this.root);
            this.listen(host);
            this.mark(given.preview);
            this.shrink();
        }
        call(name, value) {
            if (name !== 'title.set')
                throw new Error(`question-title: ${name}`);
            const preview = flag(value, 'preview');
            if (preview !== undefined && preview !== this.state.preview) {
                this.mark(preview);
                this.shrink();
            }
            const open = flag(value, 'open');
            if (open !== undefined)
                this.open(open, true);
        }
        getState() {
            return { ...this.state };
        }
        setState(state) {
            const preview = flag(state, 'preview');
            if (preview !== undefined) {
                this.mark(preview);
                this.shrink();
            }
            this.open(flag(state, 'open') === true, false);
        }
        stop() {
            if (this.folding === null)
                return;
            this.folding.cancel();
            this.folding = null;
            if (!this.state.open)
                this.more.hidden = true;
        }
        build(given) {
            const head = StageGlass.element('div', 'st-qt-head');
            if (given.no !== '')
                head.append(StageGlass.element('span', 'st-qt-no', given.no));
            this.name.textContent = given.title;
            this.badge.hidden = true;
            this.fold.type = 'button';
            this.fold.hidden = this.empty;
            this.fold.setAttribute('aria-expanded', 'false');
            this.fold.setAttribute('aria-label', '展开题目');
            StageGlass.icon(this.fold, 'down');
            head.append(this.name, this.badge, this.fold);
            const rulerBox = StageGlass.element('div', 'st-qt-rulerbox');
            rulerBox.setAttribute('aria-hidden', 'true');
            this.ruler.textContent = given.title;
            rulerBox.append(this.ruler);
            this.more.hidden = true;
            if (given.text !== '')
                this.paragraph('st-qt-text', given.text, 'zh');
            if (given.gloss !== '')
                this.paragraph('st-qt-gloss', given.gloss, 'en');
            this.root.append(head, rulerBox, this.more);
        }
        paragraph(className, text, lang) {
            const paragraph = StageGlass.element('p', className, text);
            paragraph.lang = lang;
            this.more.append(paragraph);
        }
        listen(host) {
            this.fold.addEventListener('click', () => {
                this.open(!this.state.open, true);
            });
            StageGlass.listen(host, document, 'pointerdown', (event) => {
                if (this.state.open && !this.root.contains(event.target))
                    this.open(false, true);
            });
            StageGlass.listen(host, document, 'keydown', (event) => {
                if (event.key !== 'Escape' || !this.state.open)
                    return;
                this.open(false, true);
                this.fold.focus();
            });
            let width = -1;
            let height = -1;
            const again = () => {
                const across = this.root.clientWidth;
                const tall = document.documentElement.clientHeight;
                if (across === width && tall === height)
                    return;
                width = across;
                height = tall;
                this.shrink();
            };
            new ResizeObserver(again).observe(this.root);
            StageGlass.listen(host, window, 'resize', again);
        }
        /** Shows or takes away the 预览 box; the title is drawn again to the room the box leaves it. */
        mark(on) {
            this.state.preview = on;
            this.badge.hidden = !on;
            this.root.setAttribute('aria-description', on ? '预览' : '');
        }
        /** Draws the title as large as its room allows, and the unfolded text as large as the height allows. */
        shrink() {
            const full = this.ruler.offsetWidth;
            if (full > 0) {
                this.name.style.width = `${Math.ceil(full) + 1}px`;
                const scale = Math.max(NAME_MIN, Math.min(1, this.name.clientWidth / full));
                this.root.style.setProperty('--qt-nk', scale.toFixed(3));
            }
            if (this.more.hidden)
                return;
            this.fitText();
            this.place();
        }
        fitText() {
            const tall = document.documentElement.clientHeight;
            const below = tall - this.root.getBoundingClientRect().bottom - MARGIN;
            const limit = Math.min(tall * TEXT_SHARE, below);
            let scale = 1;
            this.root.classList.remove('st-qt-terse');
            this.root.style.setProperty('--qt-tk', '1');
            while (this.more.offsetHeight > limit && scale - TEXT_STEP >= TEXT_MIN - 1e-6) {
                scale -= TEXT_STEP;
                this.root.style.setProperty('--qt-tk', scale.toFixed(2));
            }
            if (this.more.offsetHeight > limit)
                this.root.classList.add('st-qt-terse');
        }
        /** Centres the panel under the title, shifted sideways onto the screen. */
        place() {
            const wide = document.documentElement.clientWidth;
            const box = this.root.getBoundingClientRect();
            const width = this.more.offsetWidth;
            const left = box.left + box.width / 2 - width / 2;
            let shift = 0;
            if (left < MARGIN)
                shift = MARGIN - left;
            else if (left + width > wide - MARGIN)
                shift = wide - MARGIN - (left + width);
            this.more.style.translate = `${(-width / 2 + shift).toFixed(1)}px 0`;
        }
        /** Unfolds or folds the text; at once when not animated or under reduced motion. */
        open(wanted, animated) {
            const on = wanted && !this.empty;
            if (this.state.open === on && this.drawn)
                return;
            this.state.open = on;
            this.drawn = true;
            this.fold.setAttribute('aria-expanded', String(on));
            this.fold.setAttribute('aria-label', on ? '收起题目' : '展开题目');
            this.folding?.cancel();
            this.folding = null;
            const quick = !animated || StageGlass.still();
            if (on)
                this.unfold(quick);
            else
                this.foldAway(quick);
        }
        /** The panel drops in a little. */
        unfold(quick) {
            this.more.hidden = false;
            this.shrink();
            if (quick)
                return;
            this.more.animate([FOLDED, UNFOLDED], {
                duration: OPEN_MS,
                easing: 'cubic-bezier(.6, 0, .25, 1)',
            });
        }
        /** The panel lifts away. */
        foldAway(quick) {
            if (quick || this.more.hidden) {
                this.more.hidden = true;
                return;
            }
            const folding = this.more.animate([UNFOLDED, FOLDED], {
                duration: CLOSE_MS,
                easing: 'ease-in',
                fill: 'forwards',
            });
            this.folding = folding;
            folding.onfinish = () => {
                this.folding = null;
                folding.cancel();
                if (!this.state.open)
                    this.more.hidden = true;
            };
        }
    }
    LessonComponents.register('question-title', {
        interfaces: ['title'],
        fluid: true,
        create: (host, input) => new QuestionTitle(host, input),
    });
}
