"use strict";
// Conclusion stack (the conclusion board): keeps the conclusions a lecture
// has reached and shows them on one dark glass panel, the look of the
// lecture's controls (stage glass). With nothing on it there is no panel:
// the board hides itself, taking no room, and appears with the first
// conclusion or the first blank.
//
// A blank is the place of the conclusion still being worked out
// (conclude.expect): a dashed outline after the others, as big as the
// conclusion will be, with its step number and none of its words yet.
// Pushing that conclusion (conclude.push) fills the blank where it stands.
// There is at most one blank, always the last; a tap on it only turns the
// wheel to it.
//
// How big the panel is depends on how it is placed:
// - Given only a place (fit(null)), the panel covers it and the
//   conclusions stand on it as a wheel: the one in focus in the middle at
//   full size, the ones before and after shrinking and fading with their
//   distance from it, down to a faint slip; only a slip the wheel has
//   turned past the panel's edge goes out of sight. In a short wide place
//   it turns sideways. Where the place takes its height from the board (a
//   row sized by what it holds), the board asks for the height of a
//   sideways wheel; a place lower than that gets a board as low as it is.
// - Given a view, the most room it may take (fit(view)), the panel is only
//   as long as its conclusions laid one after another, and grows with each
//   new one; once they no longer fit in the view the panel takes all of it
//   and they stand as the wheel.
// The wheel turns under a finger, a mouse wheel or a mouse drag and comes
// to rest on the nearest conclusion. A tap on a conclusion turns to it and
// sends go.origin with its path, so the lecture goes back to the first
// scene that used it, where it began to be worked out.
//
// A conclusion built on others carries their step numbers as rings on its
// top edge; while it is in focus, a line runs from each of those
// conclusions to its ring, so the relation reads in a still picture as
// well as in motion. A conclusion pushed with the place on screen it was
// reached (ctx.from) flies from there: a lifted copy of its slip crosses to
// its place on the panel while the wheel turns to it, in the stage's flight
// layer (env.lift) so it passes over every other control (with no flight
// layer, over the board's own panel), and the slip, or its blank, filled,
// shows once the copy lands. Without that place a conclusion grows in its
// place, or its blank inks in. The look comes from the stage glass and the
// teach paper; every colour is a theme constant.
//
// Inputs: items ({path: {parts: [{text} | {term} | {tex} | {op} | {abc} | {gloss}],
// from: [keys], final}}), every conclusion of the item by the path of its
// value. A key in `from` is read as a conclusion beside it; where there is
// none, as one of the same group of a level above it, the nearest first, so
// the answer for one point of a part can be built on what the whole part
// worked out. Interfaces: conclude, point, mask, positions.
//   conclude.expect (ctx.ref)       the blank of the conclusion at that path
//   conclude.push (ctx.ref, ctx.from)  puts that conclusion up, flying from
//                                   where it was reached; waits till it lands
//   conclude.set [paths]            shows exactly these, at once; [] clears
//   point.highlight / spotlight [paths], point.clear
//   mask.hide / mask.reveal [paths] a cover over a conclusion's words
//   positions.rect path             a slip's place on screen; none while the
//                                   board shows nothing
// Events: go.origin {ref}. State: {order, pending}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    /** How big and how clear a slip is at a distance of 0, 1, 2, 3… from the focus, read between the steps. */
    const SCALE = [1, 0.8, 0.68, 0.6];
    const ALPHA = [1, 0.82, 0.55, 0.3, 0];
    /** A slip farther from the focus that still stands inside the panel stays this clear. */
    const FAR_ALPHA = 0.3;
    const GAP = 12;
    const PAD = 10;
    const MAX_W = 300;
    const X_W = 230;
    /** A board wider than this many times its height turns sideways. */
    const SIDEWAYS = 1.6;
    /** A press that moves less than this is a tap; more, and it turns the wheel. */
    const DRAG_PX = 6;
    /** Past either end the wheel gives only this much of the hand's movement. */
    const RUBBER = 0.35;
    /** How far ahead a flick carries the wheel, in milliseconds of its speed. */
    const FLICK_MS = 180;
    const WHEEL_PX = 140;
    const WHEEL_IDLE_MS = 140;
    const MOVE_MS = 520;
    const FLY_MS = 800;
    const FLY_FADE = 0.14;
    const ARC = 0.16;
    const ARC_MAX = 64;
    const FLASH_MS = 2000;
    const REVEAL_MS = 500;
    const SINK_MS = 200;
    /** How long a push waits after it lands, before the step goes on. */
    const AFTER_PUSH_MS = 300;
    const STAFF_END = 10;
    const STAFF_SCALE = 0.8;
    const EASE = 'cubic-bezier(.6, 0, .25, 1)';
    /** How far a line to a ring bows out to the side, more for each conclusion farther back. */
    const BOW = 18;
    const BOW_STEP = 9;
    const OPS = {
        '=': '<path d="M3 6h10M3 10h10"/>',
        '≠': '<path d="M3 6h10M3 10h10M10.5 2.5l-5 11"/>',
        '+': '<path d="M8 3v10M3 8h10"/>',
        '→': '<path d="M2 8h11M9 4l4 4-4 4"/>',
    };
    const OP_WORDS = {
        '=': '等于',
        '≠': '不等于',
        '+': '加',
        '→': '得出',
    };
    const KINDS = ['abc', 'tex', 'op', 'gloss', 'term', 'text'];
    const ARROWS = {
        ArrowDown: 1,
        ArrowRight: 1,
        ArrowUp: -1,
        ArrowLeft: -1,
    };
    const SVG = 'http://www.w3.org/2000/svg';
    const CHINESE = /[㐀-鿿]/;
    const util = LessonComponents.util;
    const { element, text, record } = TeachPaper;
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
    /** The theme's easing curve, cubic-bezier(.6, 0, .25, 1), for motion moved frame by frame. */
    const ease = (t) => {
        const curve = (u, a, b) => 3 * u * (1 - u) * (1 - u) * a + 3 * u * u * (1 - u) * b + u * u * u;
        let low = 0;
        let high = 1;
        let u = t;
        for (let step = 0; step < 26; step++) {
            u = (low + high) / 2;
            if (curve(u, 0.6, 0.25) < t)
                low = u;
            else
                high = u;
        }
        return curve(u, 0, 1);
    };
    /** A value of a table read between its steps at a distance from the focus. */
    const table = (steps, distance) => {
        const d = Math.abs(distance);
        const i = Math.floor(d);
        const last = steps.at(-1) ?? 0;
        if (i >= steps.length - 1)
            return last;
        const here = steps.at(i) ?? last;
        return here + ((steps.at(i + 1) ?? last) - here) * (d - i);
    };
    /** Where a descendant's middle lies inside an element, in its own (unscaled) pixels. */
    const local = (node, root) => {
        let x = node.offsetWidth / 2;
        let y = node.offsetHeight / 2;
        let at = node;
        while (at instanceof HTMLElement && at !== root) {
            x += at.offsetLeft;
            y += at.offsetTop;
            at = at.offsetParent;
        }
        return { x, y };
    };
    const fixed = (value) => value.toFixed(1);
    const isRect = (value) => {
        const rect = record(value);
        return ['left', 'top', 'width', 'height'].every((key) => typeof rect[key] === 'number');
    };
    /** The place a push is reached from: a rect, or the first of a list of them. */
    const rectFrom = (value) => util.list(value).find(isRect) ?? null;
    const isLifted = (value) => {
        const lifted = record(value);
        return typeof lifted['align'] === 'function' && typeof lifted['drop'] === 'function';
    };
    const partOf = (value) => {
        const part = record(value);
        const kind = KINDS.find((one) => part[one] !== undefined) ?? 'text';
        return { kind, value: text(part[kind]) };
    };
    const conclusionOf = (value) => {
        const conclusion = record(value);
        return {
            parts: util.list(conclusion['parts']).map(partOf),
            from: util.list(conclusion['from']).map(text),
            final: conclusion['final'] === true,
        };
    };
    /**
     * The path of the conclusion a key names, seen from the conclusion at
     * `path`: beside it, else in the same group (`conclusions`) of a level
     * above, the nearest first.
     */
    const resolveKey = (paths, path, key) => {
        const base = path.slice(0, path.lastIndexOf('.') + 1);
        if (paths.has(base + key))
            return base + key;
        const names = base.split('.').filter(Boolean);
        const group = names.at(-1) ?? '';
        for (let n = names.length - 2; n >= 0; n--) {
            const found = [...names.slice(0, n), group, key].join('.');
            if (paths.has(found))
                return found;
        }
        return base + key;
    };
    /** Every conclusion of the inputs by its path, the keys it is built on turned into paths. */
    const linked = (input) => {
        const items = record(record(input)['items']);
        const paths = new Set(Object.keys(items));
        return new Map(Object.entries(items).map(([path, value]) => {
            const conclusion = conclusionOf(value);
            const from = conclusion.from.map((key) => resolveKey(paths, path, key));
            return [path, { ...conclusion, from }];
        }));
    };
    const wordsOf = (conclusion) => conclusion.parts
        .map((part) => {
        if (part.kind === 'abc')
            return '♪';
        if (part.kind === 'op')
            return OP_WORDS[part.value] ?? part.value;
        return part.value;
    })
        .join(' ');
    class ConclusionStack extends LessonComponents.Base {
        items;
        lecture;
        lifter;
        root = element('div', 'tl-cs st-ui');
        ask = element('div', 'tl-cs-ask');
        view = element('div', 'tl-cs-view');
        over = element('div', 'tl-cs-over');
        lines = document.createElementNS(SVG, 'svg');
        order = [];
        els = new Map();
        sizes = new Map();
        growing = new Map();
        grown = new Map();
        pending = null;
        masked = new Set();
        held = [];
        spot = null;
        flash = [];
        p = 0;
        gliding = null;
        flight = null;
        press = null;
        raf = 0;
        wheelTimer;
        flashTimer;
        given = null;
        lock = null;
        list = false;
        axis = 'y';
        width = 0;
        W = 0;
        H = 0;
        commands = {
            'conclude.expect': (_value, context) => {
                if (context.ref !== '')
                    this.expect(context.ref, !context.hurry);
            },
            'conclude.push': (_value, context) => this.pushed(context),
            'conclude.set': (value) => {
                this.set(this.paths(value), null);
            },
            'point.highlight': (value) => {
                this.held = this.known(this.paths(value));
                this.frame();
            },
            'point.spotlight': (value) => {
                const spot = this.known(this.paths(value));
                this.spot = spot.length > 0 ? spot : null;
                this.frame();
            },
            'point.clear': () => {
                this.held = [];
                this.spot = null;
                this.frame();
            },
            'mask.hide': (value) => {
                for (const id of this.paths(value))
                    this.masked.add(id);
                this.applyMasks(false);
            },
            'mask.reveal': (value, context) => {
                for (const id of this.paths(value))
                    this.masked.delete(id);
                this.applyMasks(!context.hurry);
                return context.hurry ? undefined : util.sleep(REVEAL_MS);
            },
            'positions.rect': (value) => this.rectAt(text(value)),
        };
        constructor(holder, input, environment) {
            super();
            this.items = linked(input);
            this.lecture = environment['mode'] !== 'practice';
            this.lifter = environment['lift'];
            this.build(holder);
            this.listen();
        }
        call(name, value, context) {
            const command = this.commands[name];
            if (command === undefined)
                throw new Error(`conclusion-stack: ${name}`);
            const given = record(context);
            return command(value, {
                hurry: given['hurry'] === true,
                ref: text(given['ref']),
                from: rectFrom(given['from']),
            });
        }
        fit(view) {
            this.given = TeachPaper.view(view);
            this.root.classList.toggle('tl-cs-own', this.given !== null);
            if (this.given === null) {
                this.root.style.width = '';
                this.root.style.height = '';
            }
            this.measure();
            this.frame();
            return null;
        }
        getState() {
            return { order: this.reached(), pending: this.pending };
        }
        setState(state) {
            const given = record(state);
            const pending = given['pending'];
            this.set(this.paths(given['order']), typeof pending === 'string' ? pending : null);
        }
        /** Stops anything moving: a glide ends where it was going, a growing slip is whole, a flight lands. */
        stop() {
            cancelAnimationFrame(this.raf);
            this.raf = 0;
            if (this.gliding !== null) {
                this.p = this.gliding.to;
                this.gliding = null;
            }
            this.growing.clear();
            this.grown.clear();
            this.land(false);
            this.frame();
        }
        // ---------- What it holds ----------
        paths(value) {
            return util.list(value).map(text).filter(Boolean);
        }
        item(id) {
            return this.items.get(id) ?? { parts: [], from: [], final: false };
        }
        /** The ids of a list that are on the board, in that order. */
        known(ids) {
            return ids.filter((id) => this.order.includes(id));
        }
        /** The conclusions reached, without the blank. */
        reached() {
            return this.order.filter((id) => id !== this.pending);
        }
        /** The conclusions on the board a conclusion is built on. */
        refsOf(id) {
            return this.known(this.item(id).from).filter((from) => from !== id);
        }
        last() {
            return Math.max(0, this.order.length - 1);
        }
        focusIndex() {
            return clamp(Math.round(this.p), 0, this.last());
        }
        stepOf(id) {
            return this.order.indexOf(id) + 1;
        }
        // ---------- Drawing a slip ----------
        build(holder) {
            this.root.classList.toggle('tl-cs-practice', !this.lecture);
            this.root.hidden = true;
            const panel = element('div', 'tl-cs-panel st-glass');
            for (const part of [this.ask, panel, this.over])
                part.setAttribute('aria-hidden', 'true');
            this.view.tabIndex = 0;
            this.view.setAttribute('role', 'list');
            this.view.setAttribute('aria-label', '结论');
            this.lines.setAttribute('class', 'tl-cs-links');
            this.lines.setAttribute('aria-hidden', 'true');
            this.view.append(this.lines);
            this.root.append(this.ask, panel, this.view, this.over);
            TeachPaper.mount(holder, this.root);
        }
        /**
         * One conclusion as a slip: its step number (a seal for the answer), the
         * steps it is built on as rings on its top edge, then its parts in a row
         * that wraps by words. The blank is the same slip, so it is as big as the
         * conclusion will be, with only its outline and its number showing.
         */
        slip(id) {
            const conclusion = this.item(id);
            const slip = element('div', 'tl-cs-slip');
            slip.classList.toggle('tl-cs-final', conclusion.final);
            slip.classList.toggle('tl-cs-pending', id === this.pending);
            slip.dataset['id'] = id;
            slip.setAttribute('role', 'listitem');
            const refs = this.refsOf(id);
            if (refs.length > 0)
                slip.append(this.rings(refs));
            slip.append(conclusion.final ? this.seal() : this.number(String(this.stepOf(id))));
            const body = element('div', 'tl-cs-body');
            for (const part of conclusion.parts)
                body.append(this.part(part));
            slip.append(body);
            slip.setAttribute('aria-label', this.label(id));
            return slip;
        }
        rings(refs) {
            const rings = element('span', 'tl-cs-refs');
            rings.setAttribute('aria-hidden', 'true');
            for (const ref of refs) {
                const ring = element('span', 'tl-cs-ref', String(this.stepOf(ref)));
                ring.dataset['ref'] = ref;
                rings.append(ring);
            }
            return rings;
        }
        seal() {
            const seal = element('span', 'tl-cs-seal');
            seal.setAttribute('aria-hidden', 'true');
            seal.append(element('span', '', '∴'));
            return seal;
        }
        number(step) {
            const number = element('span', 'tl-cs-num', step);
            number.setAttribute('aria-hidden', 'true');
            return number;
        }
        part(part) {
            if (part.kind === 'abc')
                return this.staff(part.value);
            if (part.kind === 'tex')
                return this.formula(part.value);
            if (part.kind === 'op') {
                const sign = element('span', 'tl-cs-op');
                TeachPaper.drawing(sign, OPS[part.value] ?? '', '0 0 16 16');
                return sign;
            }
            const chinese = part.kind !== 'gloss' && CHINESE.test(part.value);
            const classes = { gloss: 'tl-cs-gloss', term: 'tl-cs-text tl-cs-term', text: 'tl-cs-text' };
            const words = element('span', classes[part.kind]);
            words.classList.toggle('tl-cs-zh', chinese);
            if (part.kind === 'gloss')
                words.lang = 'en';
            TeachPaper.write(words, part.value);
            return words;
        }
        /** A part's LaTeX formula rendered locally via KaTeX when loaded. */
        formula(tex) {
            const holder = element('span', 'tl-cs-tex');
            holder.append(TeachPaper.mathNode(tex));
            return holder;
        }
        /** A part's ABC on a short stave cropped to what is drawn on it. */
        staff(abc) {
            const holder = element('span', 'tl-cs-staff');
            const staff = TeachPaper.staff(holder, abc);
            if (staff === null)
                return holder;
            const width = Math.ceil(staff.right + STAFF_END);
            staff.svg.setAttribute('viewBox', `0 ${staff.top} ${width} ${staff.height}`);
            staff.svg.style.width = `${fixed(width * STAFF_SCALE)}px`;
            return holder;
        }
        /** What a screen reader says for a slip: its step and what it says, or, for the blank, that it is not reached yet. */
        label(id) {
            const conclusion = this.item(id);
            const head = conclusion.final ? '答案' : `第 ${this.stepOf(id)} 步`;
            if (id === this.pending)
                return `${head}：还没得出`;
            const refs = this.refsOf(id).map((ref) => this.stepOf(ref));
            const from = refs.length > 0 ? `，由第 ${refs.join('、')} 步得出` : '';
            const said = this.masked.has(id) ? '还遮着' : wordsOf(conclusion);
            return `${head}${from}：${said}`;
        }
        /** A blank becomes its conclusion: the outline goes and the words show, inking in when animated. */
        unblank(slip, animated) {
            if (!slip.classList.contains('tl-cs-pending'))
                return;
            slip.classList.remove('tl-cs-pending');
            slip.setAttribute('aria-label', this.label(slip.dataset['id'] ?? ''));
            if (!animated || TeachPaper.still())
                return;
            for (const shown of slip.querySelectorAll('.tl-cs-body > *, .tl-cs-refs')) {
                shown.classList.remove('tl-inked');
                shown.getBoundingClientRect();
                shown.classList.add('tl-inked');
            }
        }
        /** Takes the blank off the board. */
        drop() {
            const blank = this.pending;
            if (blank === null)
                return;
            this.pending = null;
            this.els.get(blank)?.remove();
            this.els.delete(blank);
            this.sizes.delete(blank);
            this.order = this.order.filter((id) => id !== blank);
        }
        /** Puts a new slip after the others. */
        add(id) {
            this.order.push(id);
            const slip = this.slip(id);
            this.els.set(id, slip);
            this.view.append(slip);
            return slip;
        }
        applyMasks(animated) {
            for (const [id, slip] of this.els) {
                const body = slip.querySelector('.tl-cs-body');
                if (body !== null)
                    TeachPaper.cover(body, this.masked.has(id), animated);
                if (!slip.classList.contains('tl-cs-pending')) {
                    slip.setAttribute('aria-label', this.label(id));
                }
            }
        }
        // ---------- The panel's size ----------
        /** The room the board decides by: the view it was given, the place it covers once open, or the place it covers now. */
        room() {
            return (this.given ?? this.lock ?? { width: this.view.clientWidth, height: this.view.clientHeight });
        }
        /**
         * Reads the board's size: which way the wheel turns, how wide a slip is,
         * and each slip's size. With a view the panel is as long as its slips
         * laid one after another (a list) while they fit, and the whole view
         * when they do not.
         */
        measure() {
            const room = this.room();
            if (this.order.length === 0 || room.width === 0 || room.height === 0)
                return;
            const upright = this.orient(room);
            const { total, tallest } = this.lengths(room);
            this.list = this.given !== null && total <= (upright ? room.height : room.width);
            if (this.list)
                for (const size of this.sizes.values())
                    size.fit = 1;
            this.root.classList.toggle('tl-cs-list', this.list);
            if (this.given !== null)
                this.ownSize(total, tallest, room);
            this.readView(room);
        }
        /** Which way the wheel turns in a room, and how wide a slip is; whether it stands upright. */
        orient(room) {
            const upright = room.width <= room.height * SIDEWAYS;
            this.axis = upright ? 'y' : 'x';
            this.root.classList.toggle('tl-cs-x', !upright);
            this.root.classList.toggle('tl-cs-y', upright);
            this.width = upright
                ? Math.min(MAX_W, room.width - 2 * PAD)
                : Math.min(X_W, Math.round(room.width * 0.62));
            return upright;
        }
        /** Reads every slip's size: their lengths laid one after another, and the tallest of them. */
        lengths(room) {
            let total = 2 * PAD + GAP * (this.order.length - 1);
            let tallest = 0;
            for (const id of this.order) {
                const size = this.sizeOf(id, room);
                total += size.len;
                tallest = Math.max(tallest, size.h);
            }
            return { total, tallest };
        }
        /** The view's size the slips stand in, the room's while the view has none yet. */
        readView(room) {
            this.W = this.view.clientWidth || room.width;
            this.H = this.view.clientHeight || room.height;
        }
        /** A slip's size, and where its number and the rings on its edge stand, the ends of its lines. */
        sizeOf(id, room) {
            const slip = this.els.get(id);
            if (slip === undefined)
                return this.sizeFor(id);
            const upright = this.axis === 'y';
            slip.style.width = `${this.width}px`;
            const h = slip.offsetHeight;
            const fit = upright ? (room.height * 0.7) / h : (room.height - 16) / h;
            const mark = slip.querySelector('.tl-cs-num, .tl-cs-seal');
            const rings = new Map();
            for (const ring of slip.querySelectorAll('.tl-cs-ref')) {
                rings.set(ring.dataset['ref'] ?? '', local(ring, slip));
            }
            const size = {
                len: upright ? h : this.width,
                cross: upright ? this.width : h,
                w: this.width,
                h,
                fit: Math.min(1, fit),
                mark: mark === null ? { x: 20, y: h / 2 } : local(mark, slip),
                rings,
            };
            this.sizes.set(id, size);
            return size;
        }
        /** A slip's size as last read; nothing yet before it is first read. */
        sizeFor(id) {
            const known = this.sizes.get(id);
            if (known !== undefined)
                return known;
            return { len: 0, cross: 0, w: 0, h: 0, fit: 1, mark: { x: 0, y: 0 }, rings: new Map() };
        }
        /** Given a view, the panel is as long as its slips while they fit, and as high (or wide) as they need. */
        ownSize(total, tallest, room) {
            const upright = this.axis === 'y';
            const along = Math.round(Math.min(total, upright ? room.height : room.width));
            const across = upright
                ? Math.round(room.width)
                : Math.round(Math.min(room.height, tallest + 2 * PAD));
            this.root.style.width = `${upright ? across : along}px`;
            this.root.style.height = `${upright ? along : across}px`;
        }
        /** Sets the panel's size at once, with no motion. */
        settle() {
            this.root.style.transition = 'none';
            this.measure();
            this.root.getBoundingClientRect();
            this.root.style.transition = '';
        }
        /**
         * The panel shows exactly while there is a slip on it, a blank included.
         * It appears opening along its length from nothing: with a view, from no
         * length to its own; covering a place, by growing the height it asks of
         * that place from nothing, deciding meanwhile by the room it will have.
         */
        show(animated) {
            const on = this.order.length > 0;
            if (this.root.hidden === !on)
                return;
            this.root.hidden = !on;
            if (!on)
                return;
            if (!animated || TeachPaper.still()) {
                this.settle();
                return;
            }
            this.root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
            if (this.given !== null) {
                this.open();
                return;
            }
            this.lock = { width: this.view.clientWidth, height: this.view.clientHeight };
            const growing = this.ask.animate([{ height: '0px' }, { height: `${this.ask.offsetHeight}px` }], { duration: MOVE_MS, easing: EASE });
            const opened = () => {
                this.lock = null;
                this.measure();
                this.frame();
            };
            growing.onfinish = opened;
            growing.oncancel = opened;
        }
        /** Given a view, the panel opens along its length from none to its own. */
        open() {
            this.settle();
            const length = this.axis === 'y' ? 'height' : 'width';
            const to = this.root.style[length];
            this.root.style.transition = 'none';
            this.root.style[length] = '0px';
            this.root.getBoundingClientRect();
            this.root.style.transition = '';
            this.root.style[length] = to;
        }
        // ---------- Where the slips stand ----------
        growth(id) {
            return this.grown.get(id) ?? 1;
        }
        slipOf(id) {
            return this.els.get(id) ?? this.root;
        }
        /**
         * Where every slip stands for a wheel position p (a conclusion's index,
         * between two while it turns): as a list, one after another from the
         * panel's start at full size; as a wheel, the focus at the middle, each
         * neighbour packed against the next by its shrunken length.
         */
        geometry(p) {
            if (this.order.length === 0 || this.W === 0)
                return [];
            return this.list ? this.listed() : this.wheel(p);
        }
        listed() {
            let at = PAD;
            return this.order.map((id, i) => {
                const size = this.sizeFor(id);
                const g = this.growth(id);
                const ext = size.len * g;
                const place = {
                    id,
                    i,
                    el: this.slipOf(id),
                    size,
                    g,
                    s: 0.85 + 0.15 * g,
                    ext,
                    gap: GAP * g,
                    a: g,
                    c: at + ext / 2,
                };
                at += ext + GAP * g;
                return place;
            });
        }
        wheel(p) {
            const out = this.order.map((id, i) => {
                const size = this.sizeFor(id);
                const g = this.growth(id);
                const s = size.fit * table(SCALE, i - p);
                return {
                    id,
                    i,
                    el: this.slipOf(id),
                    size,
                    g,
                    s: s * (0.85 + 0.15 * g),
                    ext: size.len * s * g,
                    gap: GAP * s * g,
                    a: table(ALPHA, i - p) * g,
                    c: 0,
                };
            });
            const apart = (i) => {
                const one = out.at(i);
                const next = out.at(i + 1);
                if (one === undefined || next === undefined)
                    return 0;
                return (one.ext + next.ext) / 2 + (one.gap + next.gap) / 2;
            };
            const room = this.axis === 'y' ? this.H : this.W;
            const f = clamp(Math.floor(p), 0, out.length - 1);
            const focus = out.at(f);
            if (focus === undefined)
                return out;
            const t = p - f;
            const step = t >= 0 && f < out.length - 1 ? apart(f) : focus.ext + focus.gap;
            focus.c = room / 2 - t * step;
            for (let i = f + 1; i < out.length; i++)
                this.follow(out, i, i - 1, apart(i - 1));
            for (let i = f - 1; i >= 0; i--)
                this.follow(out, i, i + 1, -apart(i));
            for (const place of out) {
                const inside = place.c + place.ext / 2 > 0 && place.c - place.ext / 2 < room;
                if (inside)
                    place.a = Math.max(place.a, FAR_ALPHA * place.g);
            }
            return out;
        }
        /** Puts a slip a distance from the neighbour already placed. */
        follow(out, i, from, apart) {
            const place = out.at(i);
            const placed = out.at(from);
            if (place !== undefined && placed !== undefined)
                place.c = placed.c + apart;
        }
        /** A point given in a slip's own pixels, where it stands in the view for the slip's place. */
        at(place, point) {
            const cx = this.axis === 'y' ? this.W / 2 : place.c;
            const cy = this.axis === 'y' ? place.c : this.H / 2;
            return {
                x: cx + (point.x - place.size.w / 2) * place.s,
                y: cy + (point.y - place.size.h / 2) * place.s,
            };
        }
        dim(id) {
            return this.spot !== null && !this.spot.includes(id) ? 0.35 : 1;
        }
        /** Puts every slip where it stands now; the nearest the focus paints on top. */
        frame() {
            const places = this.geometry(this.p);
            const focus = this.focusIndex();
            const lit = [...this.held, ...this.flash];
            for (const place of places) {
                const { el, size } = place;
                const x = this.axis === 'y' ? (this.W - size.cross) / 2 : place.c - size.len / 2;
                const y = this.axis === 'y' ? place.c - size.len / 2 : (this.H - size.cross) / 2;
                el.style.transform = `translate(${fixed(x)}px,${fixed(y)}px) scale(${place.s.toFixed(4)})`;
                el.style.opacity = (place.a * this.dim(place.id)).toFixed(3);
                el.style.visibility = place.a < 0.02 ? 'hidden' : '';
                el.style.zIndex = String(100 - Math.round(Math.abs(place.i - this.p) * 10));
                el.classList.toggle('tl-cs-focus', place.i === focus);
                el.classList.toggle('tl-lit', lit.includes(place.id));
            }
            this.link(places);
        }
        /**
         * The lines of a conclusion built on others: from each of those
         * conclusions' number to its ring on this one's edge, bowing out to the
         * side the slips do not follow one another along. They belong to the
         * conclusion in focus, fade as the wheel turns away, and are no clearer
         * than the fainter of their two ends. A slip still flying in, or still a
         * blank, has no lines yet.
         */
        link(places) {
            const where = new Map(places.map((place) => [place.id, place]));
            const away = (slip) => slip.classList.contains('tl-cs-landing') || slip.classList.contains('tl-cs-pending');
            const paths = [];
            for (const place of places) {
                const near = Math.max(0, 1 - Math.abs(place.i - this.p));
                if (near < 0.02 || away(place.el))
                    continue;
                for (const [source, ring] of place.size.rings) {
                    const from = where.get(source);
                    if (from === undefined || away(from.el))
                        continue;
                    const path = this.line(from, place, ring, near);
                    if (path !== null)
                        paths.push(path);
                }
            }
            this.lines.replaceChildren(...paths);
        }
        line(from, to, ring, near) {
            const alpha = near * Math.min(from.a * this.dim(from.id), to.a * this.dim(to.id));
            if (alpha < 0.02)
                return null;
            const a = this.at(from, from.size.mark);
            const b = this.at(to, ring);
            const bow = (BOW + BOW_STEP * Math.max(0, Math.abs(to.i - from.i) - 1)) * to.s;
            const curve = this.axis === 'y'
                ? [
                    a.x - bow,
                    a.y + (b.y - a.y) * 0.2,
                    b.x - bow * 0.6,
                    b.y - Math.min(bow, Math.abs(b.y - a.y) * 0.5),
                ]
                : [
                    a.x + (b.x - a.x) * 0.2,
                    a.y - bow,
                    b.x - Math.min(bow, Math.abs(b.x - a.x) * 0.5),
                    b.y - bow * 0.6,
                ];
            const path = document.createElementNS(SVG, 'path');
            path.dataset['from'] = from.id;
            path.dataset['to'] = to.id;
            path.setAttribute('d', `M${fixed(a.x)} ${fixed(a.y)}C${curve.map(fixed).join(' ')} ${fixed(b.x)} ${fixed(b.y)}`);
            path.setAttribute('stroke-opacity', alpha.toFixed(3));
            return path;
        }
        // ---------- Motion ----------
        /** The board's motion, one frame at a time: a glide, a slip growing into its place, a slip flying in. */
        kick() {
            if (this.raf !== 0)
                return;
            const tick = (now) => {
                this.raf = 0;
                if (this.advance(now))
                    this.raf = requestAnimationFrame(tick);
            };
            this.raf = requestAnimationFrame(tick);
        }
        /** Moves everything on to a moment; whether anything is still moving. */
        advance(now) {
            let busy = this.glideTo(now);
            for (const [id, start] of this.growing) {
                const t = clamp((now - start) / MOVE_MS, 0, 1);
                this.grown.set(id, ease(t));
                if (t < 1)
                    busy = true;
                else {
                    this.growing.delete(id);
                    this.grown.delete(id);
                }
            }
            this.frame();
            return this.flyFrame(now) || busy;
        }
        /** Moves a glide on to a moment; whether it is still under way. */
        glideTo(now) {
            const glide = this.gliding;
            if (glide === null)
                return false;
            const t = clamp((now - glide.t0) / glide.ms, 0, 1);
            this.p = glide.from + (glide.to - glide.from) * ease(t);
            if (t < 1)
                return true;
            this.gliding = null;
            return false;
        }
        glide(to, ms) {
            const target = clamp(to, 0, this.last());
            if (TeachPaper.still() || Math.abs(target - this.p) < 0.001) {
                this.gliding = null;
                this.p = target;
                this.frame();
                return;
            }
            const length = ms ?? Math.min(620, 260 + 140 * Math.abs(target - this.p));
            this.gliding = { from: this.p, to: target, t0: performance.now(), ms: length };
            this.kick();
        }
        /** A new slip grows into its place from nothing. */
        grow(id) {
            this.grown.set(id, 0);
            this.growing.set(id, performance.now());
        }
        /** The distance between two neighbours' middles near the focus, so the wheel follows the hand one for one. */
        unit() {
            const places = this.geometry(this.p);
            const f = this.focusIndex();
            const a = places.at(Math.max(0, f - 1));
            const b = places.at(Math.min(places.length - 1, Math.max(1, f)));
            if (a === undefined || b === undefined || places.length < 2)
                return 80;
            return Math.max(30, Math.abs(b.c - a.c) || 80);
        }
        /** The scale a transform above the board draws it at. */
        scale() {
            return this.root.getBoundingClientRect().width / (this.root.offsetWidth || 1) || 1;
        }
        // ---------- Flying in ----------
        /**
         * A lifted copy of the new slip rises from the middle of the place it
         * was reached and travels on a shallow bow to the slip's place on the
         * panel, read every frame while the wheel turns and the panel grows. A
         * new slip waits unseen in its place; a blank stays in sight until the
         * copy lands on it.
         */
        fly(slip, from) {
            const k = this.scale();
            const home = this.root.getBoundingClientRect();
            if (!slip.classList.contains('tl-cs-pending'))
                slip.classList.add('tl-cs-landing');
            const flyer = slip.cloneNode(true);
            flyer.classList.remove('tl-cs-landing', 'tl-cs-focus', 'tl-cs-pending', 'tl-lit');
            flyer.classList.add('tl-cs-flyer');
            for (const name of ['role', 'data-id', 'aria-label'])
                flyer.removeAttribute(name);
            flyer.style.cssText = `width: ${this.width}px; opacity: 0`;
            const air = element('div', `tl-ui st-ui tl-cs tl-cs-air tl-cs-${this.axis}`);
            air.setAttribute('aria-hidden', 'true');
            air.append(flyer);
            const lift = this.lifted(air);
            if (lift === null)
                this.over.append(air);
            this.flight = {
                el: slip,
                flyer,
                air,
                lift,
                t0: performance.now(),
                sx: (from.left + from.width / 2 - home.left) / k,
                sy: (from.top + from.height / 2 - home.top) / k,
                fw: flyer.offsetWidth,
                fh: flyer.offsetHeight,
            };
            this.kick();
        }
        /** Puts a flying copy in the stage's flight layer, standing where the board stands; none without one. */
        lifted(air) {
            if (typeof this.lifter !== 'function')
                return null;
            const lifted = Reflect.apply(this.lifter, undefined, [air, this.root]);
            return isLifted(lifted) ? lifted : null;
        }
        /** Moves a flight on to a moment; whether it is still under way. */
        flyFrame(now) {
            const flight = this.flight;
            if (flight === null)
                return false;
            const t = clamp((now - flight.t0) / FLY_MS, 0, 1);
            const e = ease(t);
            flight.lift?.align();
            const k = this.scale();
            const home = this.root.getBoundingClientRect();
            const to = flight.el.getBoundingClientRect();
            const dx = (to.left + to.width / 2 - home.left) / k - flight.sx;
            const dy = (to.top + to.height / 2 - home.top) / k - flight.sy;
            const distance = Math.hypot(dx, dy) || 1;
            const side = dy > 0 ? -1 : 1;
            const bow = Math.min(ARC_MAX, distance * ARC) * Math.sin(Math.PI * e);
            const cx = flight.sx + dx * e + side * (-dy / distance) * bow;
            const cy = flight.sy + dy * e + side * (dx / distance) * bow;
            const scale = 0.9 + (to.width / k / (flight.fw || 1) - 0.9) * e;
            const x = fixed(cx - flight.fw / 2);
            const y = fixed(cy - flight.fh / 2);
            flight.flyer.style.transform = `translate(${x}px,${y}px) scale(${scale.toFixed(4)})`;
            flight.flyer.style.opacity = String(Math.min(1, t / FLY_FADE));
            if (t < 1)
                return true;
            this.land(true);
            return false;
        }
        /** Ends a flight: the copy goes and the slip shows where it landed, a blank filled; on a real landing it settles. */
        land(landed) {
            const flight = this.flight;
            if (flight === null)
                return;
            this.flight = null;
            if (flight.lift === null)
                flight.air.remove();
            else
                flight.lift.drop();
            flight.el.classList.remove('tl-cs-landing');
            this.unblank(flight.el, false);
            if (landed)
                this.settled(flight.el.dataset['id'] ?? '', true);
            else
                this.frame();
        }
        /** A conclusion at rest: the answer's seal stamps, and the steps it is built on light for a moment. */
        settled(id, animated) {
            const slip = this.els.get(id);
            if (slip === undefined)
                return;
            const seal = slip.querySelector('.tl-cs-seal');
            if (seal !== null && animated && !TeachPaper.still()) {
                seal.animate([
                    { transform: 'scale(1.7) rotate(-20deg)', opacity: 0 },
                    { transform: 'none', opacity: 1 },
                ], { duration: 480, easing: 'cubic-bezier(.2, 1.5, .4, 1)', fill: 'backwards' });
            }
            this.flash = this.refsOf(id);
            this.frame();
            clearTimeout(this.flashTimer);
            this.flashTimer = setTimeout(() => {
                this.flash = [];
                this.frame();
            }, FLASH_MS);
        }
        // ---------- Commands ----------
        /**
         * The conclusion about to be worked out gets its blank after the others,
         * and the wheel turns to it; the first one brings the panel in. A blank
         * for another conclusion goes; one for a conclusion already reached is
         * not made.
         */
        expect(id, animated) {
            if (!this.items.has(id) || this.order.includes(id))
                return;
            const moving = animated && !TeachPaper.still();
            this.land(true);
            this.drop();
            this.pending = id;
            this.add(id);
            this.show(moving);
            this.applyMasks(false);
            this.measure();
            if (!moving) {
                this.rest();
                return;
            }
            this.grow(id);
            this.kick();
            this.glide(this.last(), MOVE_MS);
        }
        /** The wheel at the last slip at once. */
        rest() {
            this.gliding = null;
            this.p = this.last();
            this.frame();
        }
        /** The push a workflow asks for: none for a conclusion already up; it waits for the landing unless in a hurry. */
        pushed(context) {
            const id = context.ref;
            if (id === '' || this.reached().includes(id))
                return undefined;
            const animated = !context.hurry && !TeachPaper.still();
            const from = animated ? context.from : null;
            this.push(id, from, animated);
            return animated ? util.sleep((from === null ? MOVE_MS : FLY_MS) + AFTER_PUSH_MS) : undefined;
        }
        /**
         * The conclusion joins the board: into its blank where it has one, after
         * the others where not, and the wheel turns to it. From a place on
         * screen it flies there; without, a blank inks in and a new slip grows
         * in its place.
         */
        push(id, from, animated) {
            const blank = id === this.pending;
            if (!this.items.has(id))
                return;
            this.land(true);
            let slip = blank ? this.els.get(id) : undefined;
            if (slip === undefined) {
                this.drop();
                slip = this.add(id);
            }
            this.pending = null;
            this.show(animated);
            this.applyMasks(false);
            this.measure();
            if (!animated) {
                this.unblank(slip, false);
                this.rest();
                this.settled(id, false);
                return;
            }
            if (from !== null)
                this.fly(slip, from);
            else
                this.inkOrGrow(slip, id, blank);
            this.glide(this.last(), MOVE_MS);
        }
        inkOrGrow(slip, id, blank) {
            if (blank)
                this.unblank(slip, true);
            else
                this.grow(id);
            this.kick();
            setTimeout(() => {
                this.settled(id, true);
            }, MOVE_MS);
        }
        /**
         * Shows exactly these conclusions, and the blank of the one being worked
         * out when given, turned to the last, with no motion: going back a
         * scene, skipping one, a new part. A flight under way lands at once.
         * With nothing the panel goes.
         */
        set(ids, pending) {
            this.land(false);
            this.gliding = null;
            this.growing.clear();
            this.grown.clear();
            const shown = [...new Set(ids)].filter((id) => this.items.has(id));
            const blank = pending !== null && this.items.has(pending) && !shown.includes(pending);
            this.pending = blank ? pending : null;
            for (const slip of this.els.values())
                slip.remove();
            this.els.clear();
            this.sizes.clear();
            this.order = [];
            for (const id of shown)
                this.add(id);
            if (this.pending !== null)
                this.add(this.pending);
            this.applyMasks(false);
            this.flash = [];
            this.show(false);
            this.settle();
            this.rest();
        }
        rectAt(id) {
            if (this.order.length === 0)
                return null;
            const slip = this.els.get(id) ?? this.els.get(this.order.at(this.focusIndex()) ?? '');
            return TeachPaper.rect(slip ?? this.view);
        }
        // ---------- The child's hand ----------
        listen() {
            const view = this.view;
            view.addEventListener('pointerdown', (event) => {
                this.down(event);
            });
            view.addEventListener('pointermove', (event) => {
                this.move(event);
            });
            view.addEventListener('pointerup', (event) => {
                this.up(event);
            });
            view.addEventListener('pointercancel', () => {
                this.cancel();
            });
            view.addEventListener('wheel', (event) => {
                this.turn(event);
            }, { passive: false });
            TeachPaper.keyboard(this.root, (event) => {
                this.key(event);
            });
            new ResizeObserver(() => {
                this.measure();
                this.frame();
            }).observe(view);
        }
        /** Along the wheel, a pointer's place. */
        along(event) {
            return this.axis === 'x' ? event.clientX : event.clientY;
        }
        down(event) {
            if (event.button > 0 || this.order.length === 0)
                return;
            this.gliding = null;
            const at = this.along(event);
            this.press = {
                x: event.clientX,
                y: event.clientY,
                at,
                p0: this.p,
                unit: this.unit(),
                drag: false,
                samples: [{ t: performance.now(), v: at }],
            };
            try {
                this.view.setPointerCapture(event.pointerId);
            }
            catch {
                // The pointer is already gone; the press goes on while its moves reach the board.
            }
        }
        /** A list shows every conclusion, so only a wheel turns under the hand. */
        move(event) {
            const press = this.press;
            if (press === null || this.list)
                return;
            const moved = Math.max(Math.abs(event.clientX - press.x), Math.abs(event.clientY - press.y));
            if (!press.drag && moved > DRAG_PX) {
                press.drag = true;
                this.view.classList.add('tl-cs-grab');
            }
            if (!press.drag)
                return;
            event.preventDefault();
            const last = this.last();
            let p = press.p0 - (this.along(event) - press.at) / (press.unit * this.scale());
            if (p < 0)
                p *= RUBBER;
            else if (p > last)
                p = last + (p - last) * RUBBER;
            this.p = p;
            press.samples.push({ t: performance.now(), v: this.along(event) });
            if (press.samples.length > 6)
                press.samples.shift();
            this.frame();
        }
        /** Let go: a press that did not move taps, or rests the wheel where it stopped it; a drag comes to rest on the conclusion its flick carries it to. */
        up(event) {
            const press = this.press;
            if (press === null)
                return;
            this.press = null;
            this.view.classList.remove('tl-cs-grab');
            if (!press.drag) {
                if (!this.tapAt(event.clientX, event.clientY, event))
                    this.glide(Math.round(this.p));
                return;
            }
            const first = press.samples.at(0);
            const latest = press.samples.at(-1);
            let speed = 0;
            if (first !== undefined && latest !== undefined && latest.t > first.t) {
                speed = -(latest.v - first.v) / (latest.t - first.t) / (press.unit * this.scale());
            }
            this.glide(Math.round(this.p + speed * FLICK_MS));
        }
        cancel() {
            if (this.press === null)
                return;
            this.press = null;
            this.view.classList.remove('tl-cs-grab');
            this.glide(Math.round(this.p));
        }
        turn(event) {
            if (this.order.length === 0 || this.list)
                return;
            event.preventDefault();
            let d = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
            if (event.deltaMode === 1)
                d *= 16;
            this.gliding = null;
            this.p = clamp(this.p + d / WHEEL_PX, -0.3, this.last() + 0.3);
            this.frame();
            clearTimeout(this.wheelTimer);
            this.wheelTimer = setTimeout(() => {
                this.glide(Math.round(this.p));
            }, WHEEL_IDLE_MS);
        }
        key(event) {
            const step = ARROWS[event.key];
            if (step !== undefined) {
                event.preventDefault();
                this.glide(this.focusIndex() + step);
                return;
            }
            if ((event.key === 'Enter' || event.key === ' ') && this.order.length > 0) {
                event.preventDefault();
                this.tap(this.order.at(this.focusIndex()) ?? '', null);
            }
        }
        /** Whether a point on screen falls on a slip the child can see. */
        under(id, x, y) {
            const slip = this.els.get(id);
            if (slip === undefined || slip.style.visibility === 'hidden')
                return false;
            if (Number.parseFloat(slip.style.opacity || '1') < 0.15)
                return false;
            const box = slip.getBoundingClientRect();
            return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
        }
        /** A tap goes to the slip under the finger nearest the focus; a slip turned out of sight cannot be tapped. Whether it found one. */
        tapAt(x, y, event) {
            const away = (id) => Math.abs(this.order.indexOf(id) - this.p);
            const hit = this.order
                .filter((id) => this.under(id, x, y))
                .sort((a, b) => away(a) - away(b))
                .at(0);
            if (hit === undefined)
                return false;
            this.tap(hit, event);
            return true;
        }
        /**
         * A tap turns to a conclusion and goes back to where it began. The blank
         * is being worked out now, so a tap on it only turns to it. In a
         * practice a tap only rests the wheel.
         */
        tap(id, event) {
            const slip = this.els.get(id);
            if (slip === undefined)
                return;
            if (!this.lecture) {
                this.glide(Math.round(this.p));
                return;
            }
            this.glide(this.order.indexOf(id));
            if (id === this.pending)
                return;
            TeachPaper.sink(slip, SINK_MS);
            if (event !== null)
                TeachPaper.ripple(this.over, event.clientX, event.clientY);
            this.emit({ name: 'go.origin', ref: id });
        }
    }
    LessonComponents.register('conclusion-stack', {
        interfaces: ['conclude', 'point', 'mask', 'positions'],
        fluid: true,
        create: (host, input, environment) => new ConclusionStack(host, input, environment),
    });
}
