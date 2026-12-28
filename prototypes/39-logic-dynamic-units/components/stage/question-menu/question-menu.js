"use strict";
// Question menu: a round glass button (stage-glass) with a list icon;
// pressing it lays a layer over the whole screen: the stage dimmed, and in
// the middle a glass panel with the book's questions unit by unit. Each
// unit is a row with its number, its title and how many practices it has,
// folded; unfolded, it shows its lecture (讲题) and its practices (练习 1,
// 2, …) as round-ended buttons, or a quiet line where the unit has no
// practices yet. The layer opens with only the current question's unit
// unfolded and that question marked with a violet ring; tapping another
// unit unfolds it and folds the one open before, so the list stays short,
// and tapping an open unit folds it. Picking a question asks for it and
// closes the layer; the close button, a touch on the dimmed stage or Esc
// close it too. It stays open while the stage moves on to another scene,
// until the child closes it or picks. With fewer than two questions the
// button cannot be pressed.
//
// A question may come with how far the child has got with it (progress),
// drawn as the book's contents page draws it: the button is a progress
// bar, its background filling from the left with the theme's deep green
// for what the child got right, in proportion to the parts right of all
// its parts; a practice also says "x/y" (parts right, all parts) at the
// end of its button. A lecture watched to the end is full green, with no
// numbers. A question without it has no bar and no numbers. What the
// numbers mean is the player's; the menu only draws them. A question's
// accessible name holds its unit, then the words seen on it in the order
// they are seen, then the numbers said in words, so what a speech-input
// user reads on the button names it.
//
// Nothing scrolls: the panel is never taller than the screen, and when the
// units need more height than it has, the list slides inside it with a
// finger, a mouse drag or the mouse wheel, an end with units beyond it
// fades out, and the list slides on its own to bring an unfolded unit, or
// a question reached by the keyboard, into view. A drag does not press
// what it started on. With reduced motion the layer comes and goes at
// once, and units fold at once.
//
// Inputs: units [{no, title, items [{id, kind (lecture or practice),
// progress {done, got, total}}]}], current (an id).
// Interface: questions. Commands: questions.set {units, current}.
// Events: questions.pick {id}.
// State: {current, open}, so a redraw keeps an open layer open.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    /** A unit's chevron, turned down when it is open. */
    const CHEVRON = '<path d="M9.5 6.5L15 12l-5.5 5.5"/>';
    /** A small padlock icon for locked units and their disabled question pills. */
    const LOCK = '<rect x="5" y="11" width="14" height="9" rx="2.2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';
    /** An unfolded unit is brought this far below the top of the list. */
    const LEAD = 4;
    /** A unit has finished unfolding this long after it starts. */
    const UNFOLD_MS = 380;
    const progressOf = (value) => typeof value === 'object' && value !== null ? value : null;
    const unitsOf = (value) => LessonComponents.util.list(value).map((unit) => {
        const given = (unit ?? {});
        return {
            no: StageGlass.text(given['no']),
            title: StageGlass.text(given['title']),
            locked: given['locked'] === true,
            items: LessonComponents.util.list(given['items']).map((item) => {
                const question = (item ?? {});
                return {
                    id: StageGlass.text(question['id']),
                    kind: StageGlass.text(question['kind']),
                    progress: progressOf(question['progress']),
                };
            }),
        };
    });
    /** A practice fills in proportion to its parts right and says x/y; a lecture watched is full; none without progress. */
    const markOf = (progress) => {
        const total = progress?.total ?? 0;
        if (total > 0) {
            const got = progress?.got ?? 0;
            return {
                share: Math.max(0, Math.min(1, got / total)),
                numbers: `${got}/${total}`,
                said: `，做对 ${got} 题，共 ${total} 题`,
            };
        }
        if (progress?.done === true)
            return { share: 1, numbers: '', said: '，看完了' };
        return { share: null, numbers: '', said: '' };
    };
    /** A question's accessible name: its unit, the words on it as seen, then its numbers said in words. */
    const nameOf = (unit, label, mark) => {
        const seen = mark.numbers === '' ? label : `${label} ${mark.numbers}`;
        return `${unit.title} ${seen}${mark.said}`;
    };
    class QuestionMenu extends LessonComponents.Base {
        units;
        current;
        root = StageGlass.element('div', 'st-qm');
        button = StageGlass.element('button', 'st-btn st-glass st-qm-btn');
        close = StageGlass.element('button', 'st-btn st-qm-x');
        view = StageGlass.element('div', 'st-qm-view');
        list = StageGlass.element('div', 'st-qm-list');
        layer;
        slide;
        unfolded = -1;
        here = -1;
        settle;
        constructor(host, input) {
            super();
            StageGlass.ui(host);
            const given = (input ?? {});
            this.units = unitsOf(given.units);
            this.current = StageGlass.text(given.current);
            host.append(this.root);
            this.layer = StageGlass.layer(this.root, '换一道题', () => {
                this.dismiss();
            });
            this.slide = StageGlass.slide(this.view, this.list, 'y', true);
            this.build();
            this.listen(host);
            this.render();
        }
        call(name, value) {
            if (name !== 'questions.set')
                throw new Error(`question-menu: ${name}`);
            const given = (value ?? {});
            if (given.units !== undefined)
                this.units = unitsOf(given.units);
            if (given.current !== undefined)
                this.current = StageGlass.text(given.current);
            this.render();
        }
        getState() {
            return { current: this.current, open: this.layer.open };
        }
        setState(state) {
            if (typeof state !== 'object' || state === null)
                return;
            const given = state;
            if ('current' in given) {
                this.current = StageGlass.text(given.current);
                this.render();
            }
            if ('open' in given)
                this.open(given.open === true);
        }
        /** Closes the layer at once, for a stage that is taken down. */
        stop() {
            clearTimeout(this.settle);
            this.layer.hide();
            this.button.setAttribute('aria-expanded', 'false');
        }
        build() {
            this.button.type = 'button';
            this.button.setAttribute('aria-haspopup', 'dialog');
            this.button.setAttribute('aria-expanded', 'false');
            this.button.setAttribute('aria-label', '换一道题');
            StageGlass.icon(this.button, 'list');
            this.root.prepend(this.button);
            this.close.type = 'button';
            this.close.setAttribute('aria-label', '关上');
            StageGlass.icon(this.close, 'close');
            const top = StageGlass.element('div', 'st-qm-top');
            top.append(StageGlass.element('span', 'st-qm-heading', '换一道题'), this.close);
            this.view.append(this.list);
            this.layer.panel.append(top, this.view);
        }
        listen(host) {
            this.button.addEventListener('click', () => {
                this.open(!this.layer.open);
            });
            this.close.addEventListener('click', () => {
                this.dismiss();
            });
            this.list.addEventListener('click', (event) => {
                this.press(event.target);
            });
            this.list.addEventListener('focusin', (event) => {
                if (!this.slide.pressing && event.target instanceof HTMLElement) {
                    this.bring(event.target, true);
                }
            });
            const hold = () => {
                if (this.layer.open)
                    this.slide.moveTo(this.slide.offset, false);
            };
            StageGlass.listen(host, window, 'resize', hold);
            new ResizeObserver(hold).observe(this.list);
        }
        /** A unit's row folds or unfolds it; a question asks for it and closes the layer. */
        press(target) {
            if (this.slide.dragged || !(target instanceof Element))
                return;
            const head = target.closest('.st-qm-head');
            if (head !== null) {
                const index = Number(head.dataset['unit']);
                this.unfold(index === this.unfolded ? -1 : index, true);
                return;
            }
            const question = target.closest('.st-qm-item');
            if (question === null || question.disabled)
                return;
            this.open(false);
            const id = question.dataset['id'] ?? '';
            if (id !== this.current)
                this.emit({ name: 'questions.pick', id });
        }
        dismiss() {
            this.open(false);
            this.button.focus({ preventScroll: true });
        }
        /** Each unit as a folded row with its questions under it; the units and their open one are drawn afresh. */
        render() {
            this.here = this.units.findIndex((unit) => unit.items.some((item) => item.id === this.current));
            this.list.replaceChildren(...this.units.map((unit, index) => this.unit(unit, index)));
            const count = this.units.reduce((sum, unit) => sum + unit.items.length, 0);
            this.button.disabled = count < 2;
            this.unfold(this.unfolded, false);
        }
        unit(unit, index) {
            const section = StageGlass.element('section', `st-qm-unit${index === this.here ? ' st-qm-here' : ''}${unit.locked ? ' st-qm-locked' : ''}`);
            section.setAttribute('aria-label', unit.title);
            const items = StageGlass.element('div', 'st-qm-items');
            let practices = 0;
            for (const item of unit.items) {
                if (item.kind === 'practice')
                    practices += 1;
                const label = item.kind === 'practice' ? `练习 ${practices}` : '讲题';
                items.append(this.question(unit, item, label));
            }
            if (practices === 0)
                items.append(StageGlass.element('span', 'st-qm-none', '练习还没做'));
            const head = StageGlass.element('button', 'st-qm-head');
            head.type = 'button';
            head.dataset['unit'] = String(index);
            head.setAttribute('aria-expanded', 'false');
            const chevron = StageGlass.element('span', 'st-qm-chev');
            StageGlass.drawing(chevron, CHEVRON);
            const tail = unit.locked
                ? this.lockTag()
                : StageGlass.element('span', 'st-qm-count', practices > 0 ? `${practices} 道练习` : '');
            head.append(StageGlass.element('span', 'st-no', unit.no), StageGlass.element('span', 'st-qm-title', unit.title), tail, chevron);
            const body = StageGlass.element('div', 'st-qm-body');
            const fold = StageGlass.element('div', 'st-qm-fold');
            fold.append(items);
            body.append(fold);
            section.append(head, body);
            return section;
        }
        lockTag() {
            const tag = StageGlass.element('span', 'st-qm-lock-tag');
            const icon = StageGlass.element('span', 'st-qm-lock-ico');
            StageGlass.drawing(icon, LOCK);
            tag.append(icon, '需解锁');
            return tag;
        }
        /**
         * A question's button: its bar, its words and its numbers. A space stands
         * between the words and the numbers in the text the button holds, though
         * the flex row draws none, so that text reads as the name says it.
         * Questions inside a locked unit stay readable as disabled pills with a lock icon.
         */
        question(unit, item, label) {
            if (unit.locked) {
                const button = StageGlass.element('button', 'st-qm-item st-qm-item-locked');
                button.type = 'button';
                button.disabled = true;
                button.dataset['id'] = item.id;
                button.setAttribute('aria-label', `${unit.title} ${label}，需解锁`);
                button.append(StageGlass.element('span', 'st-qm-label', label));
                const icon = StageGlass.element('span', 'st-qm-item-lock');
                StageGlass.drawing(icon, LOCK);
                button.append(icon);
                return button;
            }
            const mark = markOf(item.progress);
            const button = StageGlass.element('button', 'st-qm-item');
            button.type = 'button';
            button.dataset['id'] = item.id;
            if (item.id === this.current)
                button.setAttribute('aria-current', 'true');
            button.setAttribute('aria-label', nameOf(unit, label, mark));
            if (mark.share !== null && mark.share > 0) {
                const fill = StageGlass.element('span', `st-qm-fill${mark.share >= 1 ? ' st-qm-full' : ''}`);
                fill.setAttribute('aria-hidden', 'true');
                fill.style.width = `${(mark.share * 100).toFixed(1)}%`;
                button.append(fill);
            }
            button.append(StageGlass.element('span', 'st-qm-label', label));
            if (mark.numbers !== '') {
                button.append(' ', StageGlass.element('span', 'st-qm-mark', mark.numbers));
            }
            return button;
        }
        /** Unfolds one unit and folds every other, or folds them all for -1; then slides the unfolded one into view. */
        unfold(index, animated) {
            const quick = !animated || StageGlass.still();
            this.unfolded = index;
            const sections = [...this.list.querySelectorAll('.st-qm-unit')];
            sections.forEach((section, at) => {
                const on = at === index;
                section.classList.toggle('st-qm-open', on);
                section.querySelector('.st-qm-head')?.setAttribute('aria-expanded', String(on));
                section.querySelector('.st-qm-body')?.classList.toggle('st-still', quick);
                for (const item of section.querySelectorAll('.st-qm-item')) {
                    item.tabIndex = on && !item.disabled ? 0 : -1;
                }
            });
            clearTimeout(this.settle);
            const section = sections.find((_, at) => at === index);
            if (section === undefined) {
                this.slide.moveTo(this.slide.offset, !quick);
                return;
            }
            if (quick) {
                this.bring(section, false);
                return;
            }
            this.settle = setTimeout(() => {
                this.bring(section, true);
            }, UNFOLD_MS);
        }
        /** Slides the list so an element is in view: a unit from its top, a question whole. */
        bring(target, animated) {
            const top = this.slide.startOf(target);
            const height = target.offsetHeight;
            const view = this.view.clientHeight;
            const offset = this.slide.offset;
            let wanted = offset;
            if (target.classList.contains('st-qm-unit') || top + offset < 0)
                wanted = -(top - LEAD);
            else if (top + height + offset > view)
                wanted = view - (top + height + LEAD);
            this.slide.moveTo(wanted, animated && wanted !== offset);
        }
        /** Opens with the current question's unit unfolded and in view, the focus on it; closes the same way back. */
        open(on) {
            if (on === this.layer.open)
                return;
            this.button.setAttribute('aria-expanded', String(on));
            this.layer.show(on, true);
            if (!on)
                return;
            this.unfold(this.here, false);
            const current = this.list.querySelector('[aria-current="true"]');
            if (current !== null)
                this.bring(current, false);
            (current ?? this.close).focus({ preventScroll: true });
        }
    }
    LessonComponents.register('question-menu', {
        interfaces: ['questions'],
        fluid: true,
        create: (host, input) => new QuestionMenu(host, input),
    });
}
