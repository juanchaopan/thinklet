"use strict";
// Scale ladder: one scale drawn as a wooden ladder on warm paper, its rungs
// spaced by semitone so tones and semitones show as distance. Degree numerals
// sit on the left, technical names on the right, or chord columns in their
// place when `chords` is given: one wooden rod per triad with ink dots on
// every rung holding a note of that chord (the root's dot largest) and its
// Roman numeral under it.
//
// In a lecture a tap on a rung lights it, presses it, plays its pitch on the
// piano and emits point.tap {item: degree}; the up and down arrow keys walk
// the rungs and Enter or Space plays the one reached. In a practice nothing
// sounds, no play button shows and a tap does nothing but the press sound.
//
// Given a view (fit), chord columns narrow first, then numerals drop, then
// the left margin and ladder shrink to keep cards readable. A ladder taller
// than its view shrinks down to MIN_SHRINK of its height; still too tall, it
// slides up and down inside its window (StageGlass.slide), keeping what is in
// play centred and snapping a drag to the nearest rung.
//
// Inputs: tonic ('C', 'Eb', 'F#', 'G♯', 'B♭'), scale ('major' |
// 'natural minor' | 'harmonic minor' | 'melodic minor'), from, to (degrees,
// default 1..8), chords (root degrees whose triads stand as columns), words
// ({root, third, fifth} for voiced chords), mask ({name | numeral |
// technical: [degrees] | 'all'}), playable, compact, caption.
// Interfaces: point, count, mask, set, play, chord.
//   point.highlight [degree]            lights those rungs; beams and voicing go
//   point.spotlight [degree] | null     dims every other rung
//   point.label {degree: text}          puts a badge on those rungs' cards
//   point.steps true | false            marks T, S or T+S between rungs
//   point.clear                         clears marks, keeping key, masks and stood columns
//   count.run {from, to}                counts degrees rung by rung, settling after the last
//   mask.hide / mask.reveal {part: ...} hides or reveals name, numeral or technical labels
//   set.key {tonic, scale}              slides rungs to the new key or form
//   play.run {direction?}?              plays the scale (melodic minor up then down)
//   play.stop                           stops playback or running animations
//   chord.stand [degree]                stands chord columns one by one, sounding each triad
//   chord.match [degree] | {at, chords} lays beams from rungs across columns
//   chord.bass {chord, at} | null       voices a chord with rung `at` as bass (a, b, c)
//   chord.play [degree]                 plays chords in turn, lighting each column
// Events: point.tap {item: degree} (lectures only).
// State: {key, masked, hl, spot, labels, steps, count, stood, match, bass}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const LETTERS = 'CDEFGAB';
    const NATURAL = [0, 2, 4, 5, 7, 9, 11];
    const PATTERNS = {
        major: [0, 2, 4, 5, 7, 9, 11],
        'natural minor': [0, 2, 3, 5, 7, 8, 10],
        'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
        'melodic minor': [0, 2, 3, 5, 7, 9, 11],
    };
    const FORMS = ['major', 'natural minor', 'harmonic minor', 'melodic minor'];
    const PARTS = ['name', 'numeral', 'technical'];
    const TECHNICAL = [
        'Tonic',
        'Supertonic',
        'Mediant',
        'Subdominant',
        'Dominant',
        'Submediant',
    ];
    const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
    const ROLES = {
        0: 'root',
        2: 'third',
        4: 'fifth',
    };
    const INVERSION = { root: 'a', third: 'b', fifth: 'c' };
    const ACC_SHIFT = {
        '#': 1,
        '♯': 1,
        b: -1,
        '♭': -1,
        '𝄪': 2,
        x: 2,
        '𝄫': -2,
    };
    const ACC_TEXT = {
        2: '𝄪',
        1: '♯',
        [-1]: '♭',
        [-2]: '𝄫',
    };
    const STEP_MARK = { 1: 'S', 2: 'T', 3: 'T+S' };
    const PLAY = '<path d="M6 3.5v13l11-6.5z"/>';
    const PAUSE = '<path d="M5 4h4v12H5zM11 4h4v12h-4z"/>';
    const WORDS = { root: 'R', third: '3', fifth: '5' };
    const TAP_FADE_MS = 2000;
    const PRESS_MS = 220;
    const RIPPLE_MS = 600;
    const MOVE_MS = 600;
    const LABEL_MS = 400;
    const STEPS_MS = 900;
    const REVEAL_MS = 500;
    const MATCH_MS = 500;
    const BASS_MS = 600;
    const COUNT_MS = 520;
    const COUNT_STILL_MS = 150;
    const SETTLE_MS = 600;
    const GUARD_MS = 20000;
    const MIN_SHRINK = 0.75;
    const RISE_MS = 450;
    const NOTE_MS = 420;
    const NOTE_STILL_MS = 150;
    const TOGETHER_S = 1.3;
    const CHORD_S = 1.15;
    const FOOT = 30;
    const COL_MIN = 26;
    const COL_LEAST = 20;
    const LAD_LEAST = 72;
    const util = LessonComponents.util;
    const { element, shape, text, record } = TeachPaper;
    /** A degree's place in the seven-letter octave, 0 for the tonic. */
    const stepOf = (degree) => (((degree - 1) % 7) + 7) % 7;
    const formOf = (value, fallback) => FORMS.find((form) => form === value) ?? fallback;
    const parseTonic = (tonic) => {
        const trimmed = tonic.trim();
        const index = LETTERS.indexOf(trimmed.charAt(0).toUpperCase());
        let acc = 0;
        for (const ch of trimmed.slice(1))
            acc += ACC_SHIFT[ch] ?? 0;
        return { letter: Math.max(0, index), acc };
    };
    /** A tonic MIDI pitch between G3 (55) and F#4 (66) so degrees up to 10 stay in the piano's sampled range. */
    const tonicMidiOf = (tonic) => {
        const parsed = parseTonic(tonic);
        const pc = ((((NATURAL[parsed.letter] ?? 0) + parsed.acc) % 12) + 12) % 12;
        let midi = 48 + pc;
        while (midi < 55)
            midi += 12;
        return midi;
    };
    const technicalOf = (kk, pattern) => {
        if (kk < 6)
            return TECHNICAL[kk] ?? '';
        return 12 - (pattern[6] ?? 11) === 1 ? 'Leading note' : 'Subtonic';
    };
    /** Full details for one scale degree in a key and form. */
    const degreeOf = (tonic, scale, d, descending) => {
        const parsed = parseTonic(tonic);
        const pattern = scale === 'melodic minor' && descending ? PATTERNS['natural minor'] : PATTERNS[scale];
        const baseMidi = tonicMidiOf(tonic);
        const k = d - 1;
        const j = parsed.letter + k;
        const li = ((j % 7) + 7) % 7;
        const letterMidi = baseMidi - parsed.acc - NATURAL[parsed.letter] + NATURAL[li] + 12 * Math.floor(j / 7);
        const kk = ((k % 7) + 7) % 7;
        const midi = baseMidi + pattern[kk] + 12 * Math.floor(k / 7);
        const acc = midi - letterMidi;
        const letter = LETTERS.charAt(li);
        return {
            d,
            letter,
            acc,
            midi,
            semis: midi - baseMidi,
            technical: technicalOf(kk, pattern),
            numeral: ROMAN[kk],
            plain: `${letter}${ACC_TEXT[acc] ?? ''}`,
        };
    };
    /** Narrows chord columns, drops numerals, then shrinks margin and ladder until chord columns fit. */
    const fitColumns = (width, cols, full, count) => {
        const share = (least) => Math.max(least, Math.min(full, Math.floor((width - (cols.stepsW + cols.numW + cols.ladW + 14)) / count)));
        const fits = () => width - (cols.stepsW + cols.numW + cols.ladW + 14) >= count * cols.colW;
        cols.colW = share(COL_MIN);
        if (!fits()) {
            cols.numW = 0;
            cols.colW = share(COL_MIN);
        }
        if (!fits()) {
            cols.stepsW = 12;
            cols.colW = share(COL_LEAST);
        }
        if (!fits()) {
            cols.ladW = Math.max(LAD_LEAST, width - cols.stepsW - cols.numW - 14 - count * COL_LEAST);
            cols.colW = share(COL_LEAST);
        }
    };
    /** Computes horizontal column widths for the ladder and optional chord columns. */
    const widthsOf = (width, compact, narrow, count) => {
        const full = compact ? 28 : narrow ? 34 : 42;
        if (compact) {
            const ladW = Math.max(40, Math.min(90, width - 30 - (count > 0 ? 14 + count * full : 0)));
            return { stepsW: 30, numW: 0, ladW, colW: full, techW: 0 };
        }
        const cols = {
            stepsW: 44,
            numW: narrow ? 36 : 44,
            ladW: narrow ? 96 : 128,
            colW: full,
            techW: 0,
        };
        if (count > 0)
            fitColumns(width, cols, full, count);
        else
            cols.techW = Math.max(80, Math.min(170, width - cols.stepsW - cols.numW - cols.ladW - 8));
        return cols;
    };
    const sizeMetrics = (compact, narrow) => {
        if (compact)
            return { unit: 20, cardH: 17, nameSize: 15 };
        if (narrow)
            return { unit: 24, cardH: 20, nameSize: 18 };
        return { unit: 28, cardH: 24, nameSize: 20 };
    };
    const railPositions = (compact, stepsW, ladX, ladW) => {
        const railW = 9;
        if (compact) {
            const inset = Math.round(ladW * 0.14);
            return {
                railL: stepsW + inset,
                railR: stepsW + ladW - inset - railW,
                cardW: Math.min(50, ladW - 8),
            };
        }
        const railL = ladX + 12;
        const railR = ladX + ladW - 12 - railW;
        return { railL, railR, cardW: railR - railL - 12 };
    };
    const layoutOf = (width, compact, chords) => {
        const narrow = !compact && width < 440;
        const { unit, cardH, nameSize } = sizeMetrics(compact, narrow);
        const { stepsW, numW, ladW, colW, techW } = widthsOf(width, compact, narrow, chords);
        const ladX = stepsW + numW;
        const { railL, railR, cardW } = railPositions(compact, stepsW, ladX, ladW);
        const hasChords = chords > 0;
        const colsW = chords * colW;
        const techExtra = techW > 0 ? techW + 8 : 0;
        const chordExtra = hasChords ? 10 + colsW + 4 : 0;
        return {
            unit,
            cardH,
            nameSize,
            margin: 12,
            railW: 9,
            narrow,
            colW,
            stepsW,
            numW,
            ladW,
            techW,
            ladX,
            railL,
            railR,
            cardW,
            colX: ladX + ladW + (hasChords ? 10 : 0),
            colsW,
            foot: hasChords ? FOOT : 0,
            total: ladX + ladW + techExtra + chordExtra,
            cardX: ladX + ladW / 2,
            techX: ladX + ladW + 8,
            room: 0,
        };
    };
    const crossingOf = (value) => {
        const given = Array.isArray(value) ? null : record(value);
        const at = (Array.isArray(value) ? value : util.list(given?.['at']))
            .map(Number)
            .filter((n) => Number.isFinite(n));
        if (at.length === 0)
            return null;
        const rawChords = given?.['chords'];
        const chords = rawChords === undefined || rawChords === null
            ? null
            : util
                .list(rawChords)
                .map(Number)
                .filter((n) => Number.isFinite(n));
        return { at, chords };
    };
    const inputOf = (value) => {
        const input = record(value);
        const from = Math.max(1, Math.round(Number(input['from']) || 1));
        const to = Math.max(from, Math.round(Number(input['to']) || 8));
        const mask = input['mask'];
        return {
            tonic: text(input['tonic']) || 'C',
            scale: formOf(input['scale'], 'major'),
            from,
            to,
            chords: util
                .list(input['chords'])
                .map(Number)
                .filter((n) => Number.isInteger(n) && n > 0),
            words: { ...WORDS, ...TeachPaper.words(input['words']) },
            mask: typeof mask === 'object' && mask !== null && !Array.isArray(mask) ? record(mask) : null,
            playable: input['playable'] === true,
            compact: input['compact'] === true,
            caption: text(input['caption']),
        };
    };
    const emptyMasks = () => ({ name: [], numeral: [], technical: [] });
    const sameSize = (a, b) => {
        if (a === null || b === null)
            return a === b;
        return (Math.round(a.width) === Math.round(b.width) && Math.round(a.height) === Math.round(b.height));
    };
    const styleRoleTag = (tag, low, visible, delayMs) => {
        if (tag === undefined)
            return;
        tag.hidden = !visible;
        tag.classList.toggle('tl-sl-low', low);
        tag.style.animation = delayMs === null ? 'none' : '';
        tag.style.animationDelay = delayMs === null ? '' : `${String(delayMs)}ms`;
    };
    class ScaleLadder extends LessonComponents.Base {
        input;
        lecture;
        root = element('div', 'tl-sl');
        box = element('div', 'tl-sl-case tl-grain');
        win = element('div', 'tl-sl-window');
        frame = element('div', 'tl-sl-frame');
        overlay = element('div', 'tl-sl-overlay');
        braces = shape('svg', { 'aria-hidden': 'true' });
        playBtn = element('button', 'tl-sl-play');
        slide = StageGlass.slide(this.win, this.frame, 'y', false);
        cellKeys = new Map();
        rails = [];
        rungs = new Map();
        cols = new Map();
        info = new Map();
        span = { lo: 0, hi: 12 };
        layout = layoutOf(300, false, 0);
        view = null;
        descending = false;
        playing = false;
        tapLit = null;
        pressed = null;
        interest = [];
        timers = [];
        tapTimers = [];
        moveTimer;
        voices = [];
        settle = null;
        run = 0;
        state;
        commands = {
            'point.highlight': (value) => this.cmdHighlight(value),
            'point.spotlight': (value) => this.cmdSpotlight(value),
            'point.label': (value, hurry) => this.cmdLabel(value, hurry),
            'point.steps': (value, hurry) => this.cmdSteps(Boolean(value), hurry),
            'point.clear': () => {
                this.setState({
                    key: this.state.key,
                    masked: this.state.masked,
                    stood: this.state.stood,
                });
            },
            'count.run': (value, hurry) => this.cmdCount(value, hurry),
            'mask.hide': (value) => {
                this.hideMask(record(value));
            },
            'mask.reveal': (value, hurry) => {
                this.revealMask(record(value), !hurry);
                return hurry ? undefined : util.sleep(REVEAL_MS);
            },
            'set.key': (value, hurry) => this.cmdKey(record(value), hurry),
            'play.run': (value, hurry) => (hurry ? undefined : this.cmdPlay(record(value))),
            'play.stop': () => {
                this.stop();
            },
            'chord.stand': (value, hurry) => this.cmdStand(value, hurry),
            'chord.match': (value, hurry) => this.cmdMatch(value, hurry),
            'chord.bass': (value, hurry) => this.cmdBass(value, hurry),
            'chord.play': (value, hurry) => (hurry ? undefined : this.cmdPlayChords(value)),
        };
        constructor(holder, input, environment) {
            super();
            this.lecture = environment['mode'] !== 'practice';
            this.input = inputOf(input);
            this.state = this.blank();
            if (this.input.mask !== null)
                this.applyMaskInput(this.input.mask);
            this.mount(holder);
            this.listen();
            this.draw();
        }
        call = TeachPaper.commands('scale-ladder', this.commands);
        fit(view) {
            const next = TeachPaper.view(view);
            if (sameSize(next, this.view))
                return null;
            this.view = next;
            this.draw();
            return null;
        }
        getState() {
            return util.clone(this.state);
        }
        setState(state) {
            const given = record(util.clone(state));
            this.stop();
            this.clearTap();
            clearTimeout(this.moveTimer);
            this.descending = false;
            this.state = this.parseState(given);
            this.interest = [];
            this.drawAllMarks(false);
            TeachPaper.hold(this.root);
        }
        stop() {
            this.run++;
            for (const timer of this.timers.splice(0))
                clearTimeout(timer);
            for (const voice of this.voices.splice(0))
                voice.stop();
            this.playing = false;
            this.playIcon();
            for (const [d, rung] of this.rungs) {
                rung.button.classList.remove('tl-sl-down');
                if (!this.isHeld(d) && d !== this.tapLit)
                    rung.button.classList.remove('tl-sl-lit');
            }
            for (const col of this.cols.values()) {
                col.rod.classList.remove('tl-sl-sound');
                col.head.classList.remove('tl-sl-sound');
            }
            this.settled();
        }
        blank() {
            return {
                key: { tonic: this.input.tonic, scale: this.input.scale },
                masked: emptyMasks(),
                hl: [],
                spot: null,
                labels: {},
                steps: false,
                count: null,
                stood: [],
                match: null,
                bass: null,
            };
        }
        parseState(given) {
            const base = this.blank();
            const rawKey = record(given['key']);
            const rawMask = record(given['masked']);
            const masked = emptyMasks();
            for (const part of PARTS)
                masked[part] = util.list(rawMask[part]).map(Number);
            const rawCount = given['count'];
            const count = typeof rawCount === 'object' && rawCount !== null
                ? { from: Number(record(rawCount)['from']), to: Number(record(rawCount)['to']) }
                : null;
            const rawBass = given['bass'];
            const bass = typeof rawBass === 'object' && rawBass !== null && record(rawBass)['chord'] !== undefined
                ? { chord: Number(record(rawBass)['chord']), at: Number(record(rawBass)['at']) }
                : null;
            const rawSpot = given['spot'];
            return {
                key: {
                    tonic: text(rawKey['tonic']) || base.key.tonic,
                    scale: formOf(rawKey['scale'], base.key.scale),
                },
                masked,
                hl: util.list(given['hl']).map(Number),
                spot: Array.isArray(rawSpot) ? rawSpot.map(Number) : null,
                labels: TeachPaper.words(given['labels']),
                steps: given['steps'] === true,
                count,
                stood: util.list(given['stood']).map(Number),
                match: given['match'] === undefined ? null : crossingOf(given['match']),
                bass,
            };
        }
        range() {
            const list = [];
            for (let d = this.input.from; d <= this.input.to; d++)
                list.push(d);
            return list;
        }
        chordRungs(degree) {
            const root = stepOf(degree);
            const members = new Set([root, stepOf(degree + 2), stepOf(degree + 4)]);
            const all = this.range().filter((r) => members.has(stepOf(r)));
            return { all, roots: all.filter((r) => stepOf(r) === root) };
        }
        roleOf(degree, rung) {
            return ROLES[stepOf(rung - degree + 1)] ?? null;
        }
        isHeld(d) {
            return this.state.hl.includes(d);
        }
        isMasked(part, d) {
            return this.state.masked[part].includes(d);
        }
        settled() {
            const settle = this.settle;
            this.settle = null;
            settle?.();
        }
        note(midi, delay, duration, velocity) {
            if (!this.lecture)
                return;
            this.voices.push(Piano.play(midi, delay, duration, velocity));
        }
        // ---------- Mounting & listeners ----------
        mount(holder) {
            const playable = this.input.playable && this.lecture;
            this.root.classList.toggle('tl-sl-compact', this.input.compact);
            this.root.classList.toggle('tl-sl-playable', playable);
            this.overlay.append(this.braces);
            this.win.append(this.frame);
            this.box.append(this.win);
            if (playable) {
                this.playBtn.type = 'button';
                this.playBtn.addEventListener('pointerdown', (event) => event.stopPropagation());
                this.playBtn.addEventListener('click', (event) => {
                    event.stopPropagation();
                    if (this.playing)
                        this.stop();
                    else
                        void this.cmdPlay({});
                });
                this.playIcon();
                this.box.append(this.playBtn);
            }
            this.root.append(this.box);
            if (this.input.caption !== '') {
                this.root.append(element('p', 'tl-sl-caption', this.input.caption));
            }
            TeachPaper.mount(holder, this.root);
        }
        listen() {
            if (this.lecture) {
                TeachPaper.keyboard(this.root, (event) => {
                    this.onKey(event);
                });
            }
            this.box.addEventListener('pointerdown', (event) => {
                if (event.button > 0)
                    return;
                if (this.slide.room() < 0)
                    this.pressed = event;
                else
                    this.onPointer(event);
            });
            this.box.addEventListener('pointerup', () => {
                this.onPointerUp();
            });
            this.box.addEventListener('pointercancel', () => {
                this.pressed = null;
            });
        }
        onPointerUp() {
            const down = this.pressed;
            this.pressed = null;
            if (this.slide.dragged)
                this.slide.moveTo(-this.rest(-this.slide.offset), true);
            else if (down !== null)
                this.onPointer(down);
        }
        playIcon() {
            if (!this.input.playable || !this.lecture)
                return;
            TeachPaper.drawing(this.playBtn, this.playing ? PAUSE : PLAY, '0 0 20 20');
            this.playBtn.setAttribute('aria-label', this.playing ? '停止' : '播放');
        }
        // ---------- Drawing ----------
        /** Draws the ladder, its rungs and optional chord columns for the current room, then restores state. */
        draw() {
            this.stop();
            this.clearTap();
            this.applyCaseSize();
            const outer = this.view === null
                ? this.root.clientWidth || 300
                : Math.min(this.view.width, this.root.clientWidth || this.view.width);
            const width = Math.max(70, outer - (this.input.compact ? 8 : 24));
            this.layout = layoutOf(width, this.input.compact, this.input.chords.length);
            this.root.classList.toggle('tl-sl-narrow', this.layout.narrow);
            if (this.view !== null)
                this.shrink(this.layout, this.view.height);
            this.rebuildFrame();
            this.drawAllMarks(false);
            if (this.interest.length > 0)
                this.follow(this.interest, false);
        }
        applyCaseSize() {
            const style = this.box.style;
            if (this.view === null) {
                style.boxSizing = '';
                style.maxWidth = '';
                style.width = '';
                style.alignSelf = '';
                return;
            }
            style.boxSizing = 'border-box';
            style.maxWidth = `${String(Math.floor(this.view.width))}px`;
            style.width = '100%';
            style.alignSelf = 'center';
        }
        shrink(L, viewHeight) {
            const style = getComputedStyle(this.box);
            const caption = this.root.querySelector('.tl-sl-caption');
            const pad = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
            const room = viewHeight - pad - (caption === null ? 0 : caption.offsetHeight + 10);
            const span = this.semisSpan();
            const need = 2 * L.margin + L.cardH + span * L.unit + L.foot;
            if (need > room && need > 2 * L.margin + L.foot) {
                const k = Math.max(MIN_SHRINK, (room - 2 * L.margin - L.foot) / (need - 2 * L.margin - L.foot));
                L.unit *= k;
                L.cardH = Math.round(L.cardH * k);
                L.nameSize = Math.round(L.nameSize * k);
            }
            L.room = Math.max(L.cardH * 3, Math.floor(room));
        }
        semisSpan() {
            const { tonic, scale } = this.state.key;
            const values = this.range().map((d) => degreeOf(tonic, scale, d, this.descending).semis);
            return Math.max(...values) - Math.min(...values);
        }
        rebuildFrame() {
            const L = this.layout;
            this.frame.replaceChildren();
            this.cellKeys.clear();
            this.rungs.clear();
            this.cols.clear();
            this.frame.style.width = `${String(L.total)}px`;
            this.frame.style.setProperty('--tl-sl-name-size', `${String(L.nameSize)}px`);
            this.rails = [L.railL, L.railR].map((x) => {
                const rail = element('div', 'tl-sl-rail');
                rail.style.left = `${String(x)}px`;
                this.frame.append(rail);
                return rail;
            });
            for (const d of this.range())
                this.addRung(d);
            this.buildColumns();
            this.braces.replaceChildren();
            this.overlay.replaceChildren(this.braces);
            this.frame.append(this.overlay);
            const first = this.rungs.get(this.input.from);
            if (first !== undefined && this.lecture)
                first.button.tabIndex = 0;
        }
        addRung(d) {
            const L = this.layout;
            const button = element('button', 'tl-sl-rung');
            button.type = 'button';
            button.tabIndex = -1;
            button.dataset['degree'] = String(d);
            button.style.height = `${String(L.cardH)}px`;
            button.append(element('span', 'tl-sl-sr', `第 ${String(d)} 级 `));
            const dowel = element('span', 'tl-sl-dowel');
            dowel.style.left = `${String(L.railL)}px`;
            dowel.style.width = `${String(L.railR + L.railW - L.railL)}px`;
            const card = element('span', 'tl-sl-card');
            card.style.left = `${String(L.cardX)}px`;
            card.style.width = `${String(L.cardW)}px`;
            let num = null;
            if (L.numW > 0) {
                num = element('span', 'tl-sl-num');
                num.style.left = `${String(L.stepsW)}px`;
                num.style.width = `${String(L.numW - 4)}px`;
                button.append(num, ' ');
            }
            button.append(dowel, card);
            let tech = null;
            if (L.techW > 0) {
                tech = element('span', 'tl-sl-tech');
                tech.style.left = `${String(L.techX)}px`;
                tech.style.width = `${String(L.techW)}px`;
                button.append(' ', tech);
            }
            this.frame.append(button);
            this.rungs.set(d, { button, card, num, tech });
        }
        buildColumns() {
            const L = this.layout;
            this.input.chords.forEach((d, index) => {
                const x = L.colX + L.colW * (index + 0.5);
                const chord = this.chordRungs(d);
                const rod = element('div', 'tl-sl-col tl-sl-off');
                rod.style.left = `${String(x)}px`;
                rod.setAttribute('aria-hidden', 'true');
                const head = element('div', 'tl-sl-colhead tl-sl-off', ROMAN[stepOf(d)] ?? '');
                head.style.left = `${String(x)}px`;
                head.setAttribute('aria-hidden', 'true');
                this.frame.append(rod, head);
                const dots = new Map();
                const roles = new Map();
                for (const r of chord.all) {
                    const { dot, tag } = this.makeColumnDot(d, r, x, chord.roots.includes(r));
                    dots.set(r, dot);
                    roles.set(r, tag);
                }
                this.cols.set(d, { rod, head, dots, roles });
            });
        }
        makeColumnDot(chordDegree, rung, x, isRoot) {
            const dot = element('div', `tl-sl-dot tl-sl-off${isRoot ? ' tl-sl-root' : ''}`);
            dot.style.left = `${String(x)}px`;
            dot.setAttribute('aria-hidden', 'true');
            const role = this.roleOf(chordDegree, rung);
            const tag = element('div', 'tl-sl-role', role === null ? '' : this.input.words[role]);
            tag.hidden = true;
            tag.style.left = `${String(x + 11)}px`;
            tag.setAttribute('aria-hidden', 'true');
            this.frame.append(dot, tag);
            return { dot, tag };
        }
        /** Places every rung at its semitone height and writes its visible or masked names. */
        place(animated) {
            const L = this.layout;
            const { tonic, scale } = this.state.key;
            let lo = Infinity;
            let hi = -Infinity;
            this.info.clear();
            for (const d of this.range()) {
                const g = degreeOf(tonic, scale, d, this.descending);
                this.info.set(d, g);
                lo = Math.min(lo, g.semis);
                hi = Math.max(hi, g.semis);
            }
            this.span = { lo, hi };
            const body = 2 * L.margin + L.cardH + (hi - lo) * L.unit;
            const height = body + L.foot;
            this.frame.style.height = `${String(height)}px`;
            for (const rail of this.rails) {
                rail.style.top = `${String(L.margin - 4)}px`;
                rail.style.height = `${String(body - 2 * L.margin + 8)}px`;
            }
            for (const d of this.range())
                this.placeRung(d, animated);
            this.placeColumns();
            const sliding = this.view !== null && height > L.room + 1;
            this.box.classList.toggle('tl-sl-sliding', sliding);
            this.win.style.height = sliding ? `${String(L.room)}px` : '';
            this.slide.moveTo(sliding ? this.slide.offset : 0, false);
            if (sliding && this.interest.length > 0)
                this.follow(this.interest, animated);
        }
        placeRung(d, animated) {
            const g = this.info.get(d);
            const rung = this.rungs.get(d);
            if (g === undefined || rung === undefined)
                return;
            rung.button.style.top = `${String(this.yOf(d) - this.layout.cardH / 2)}px`;
            rung.button.classList.toggle('tl-sl-tonic', stepOf(d) === 0);
            this.writeCard(rung.card, this.isMasked('name', d) ? null : g, animated);
            if (rung.num !== null) {
                this.writeText(rung.num, this.isMasked('numeral', d) ? null : g.numeral, animated);
            }
            if (rung.tech !== null) {
                this.writeText(rung.tech, this.isMasked('technical', d) ? null : g.technical, animated);
            }
        }
        writeCard(card, g, animated) {
            const key = g === null ? '?' : g.plain;
            if (this.cellKeys.get(card) === key)
                return;
            this.cellKeys.set(card, key);
            card.classList.toggle('tl-sl-masked', g === null);
            card.replaceChildren();
            if (g === null) {
                const q = element('span', 'tl-sl-q', '?');
                q.setAttribute('aria-hidden', 'true');
                card.append(q, element('span', 'tl-sl-sr', '音名未知'));
                return;
            }
            const wrap = element('span', animated ? 'tl-sl-ink' : '');
            const name = element('span', 'tl-sl-name');
            TeachPaper.write(name, g.plain);
            const sign = ACC_TEXT[g.acc];
            if (sign !== undefined)
                name.append(element('span', 'tl-sl-sr', sign));
            wrap.append(name);
            card.append(wrap);
        }
        writeText(cell, value, animated) {
            const key = value ?? '?';
            if (this.cellKeys.get(cell) === key)
                return;
            this.cellKeys.set(cell, key);
            cell.replaceChildren();
            if (value === null) {
                const q = element('span', 'tl-sl-q', '?');
                q.setAttribute('aria-hidden', 'true');
                cell.append(q);
                return;
            }
            cell.append(element('span', animated ? 'tl-sl-ink' : '', value));
        }
        yOf(d) {
            const L = this.layout;
            const g = this.info.get(d);
            const semis = g === undefined ? 0 : g.semis;
            return L.margin + L.cardH / 2 + (this.span.hi - semis) * L.unit;
        }
        placeColumns() {
            const L = this.layout;
            const top = L.margin + L.cardH / 2 - 8;
            const bottom = L.margin + L.cardH / 2 + (this.span.hi - this.span.lo) * L.unit + 8;
            for (const col of this.cols.values()) {
                col.rod.style.top = `${String(top)}px`;
                col.rod.style.height = `${String(bottom - top)}px`;
                col.head.style.top = `${String(bottom + L.cardH / 2 + 4)}px`;
                for (const [r, dot] of col.dots) {
                    const y = `${String(this.yOf(r))}px`;
                    dot.style.top = y;
                    const tag = col.roles.get(r);
                    if (tag !== undefined)
                        tag.style.top = y;
                }
            }
        }
        drawAllMarks(animated) {
            for (const mark of this.frame.querySelectorAll('.tl-sl-mark'))
                mark.remove();
            for (const spot of this.overlay.querySelectorAll('.tl-sl-spot'))
                spot.remove();
            for (const rung of this.rungs.values()) {
                rung.button.classList.remove('tl-sl-lit', 'tl-sl-dim');
            }
            this.braces.replaceChildren();
            this.place(false);
            for (const d of this.cols.keys())
                this.columnShown(d, this.state.stood.includes(d), false);
            if (this.state.steps)
                this.drawSteps(animated);
            if (Object.keys(this.state.labels).length > 0)
                this.drawLabels(this.state.labels, animated);
            if (this.state.count !== null) {
                this.drawCounted(this.state.count.from, this.state.count.to);
            }
            else if (this.state.match !== null) {
                this.lit(this.state.match.at);
            }
            else if (this.state.hl.length > 0) {
                this.lit(this.state.hl);
            }
            this.drawCross(false);
            this.drawVoice(false);
            this.drawSpotlight(this.state.spot);
        }
        // ---------- Sliding ----------
        rest(offset) {
            const mid = offset + this.win.clientHeight / 2;
            let best = offset;
            let distance = Infinity;
            for (const d of this.range()) {
                const y = this.yOf(d);
                const away = Math.abs(y - mid);
                if (away < distance) {
                    distance = away;
                    best = y - this.win.clientHeight / 2;
                }
            }
            return best;
        }
        follow(degrees, animated) {
            const valid = degrees.filter((d) => this.rungs.has(d));
            if (valid.length === 0)
                return;
            this.interest = [...valid];
            if (this.slide.room() >= 0)
                return;
            const ys = valid.map((d) => this.yOf(d));
            const half = this.layout.cardH;
            const top = Math.min(...ys) - half;
            const bottom = Math.max(...ys) + half;
            const room = this.win.clientHeight;
            const start = bottom - top <= room ? (top + bottom) / 2 - room / 2 : top;
            this.slide.moveTo(-start, animated);
        }
        // ---------- Pointer & keyboard ----------
        onPointer(event) {
            this.root.classList.remove('tl-kbd');
            const rect = this.frame.getBoundingClientRect();
            const x = event.clientX - rect.left;
            const y = event.clientY - rect.top;
            const L = this.layout;
            const reach = L.unit / 2 + L.cardH / 2;
            const top = this.yOf(this.input.to) - reach;
            const bottom = this.yOf(this.input.from) + reach;
            if (x < -8 || x > L.total + 8 || y < top || y > bottom) {
                this.clearTap();
                return;
            }
            if (!this.lecture)
                return;
            let best = this.input.from;
            let dist = Infinity;
            for (const d of this.range()) {
                const away = Math.abs(this.yOf(d) - y);
                if (away < dist) {
                    dist = away;
                    best = d;
                }
            }
            this.tap(best);
        }
        onKey(event) {
            const target = event.target;
            const current = target instanceof HTMLElement ? target.closest('.tl-sl-rung') : null;
            if (current === null)
                return;
            const d = Number(current.dataset['degree']);
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                const next = d + (event.key === 'ArrowUp' ? 1 : -1);
                const targetRung = this.rungs.get(next);
                if (targetRung === undefined)
                    return;
                current.tabIndex = -1;
                targetRung.button.tabIndex = 0;
                targetRung.button.focus({ preventScroll: true });
                this.follow([next], true);
                this.tap(next);
            }
            else if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                this.tap(d);
            }
            else if (event.key === 'Escape') {
                this.clearTap();
            }
        }
        tap(d) {
            const g = this.info.get(d);
            if (g === undefined)
                return;
            this.clearTap();
            this.tapLit = d;
            this.press(d, PRESS_MS);
            this.lit([d]);
            this.ripple(d);
            this.note(g.midi, 0, 1.1);
            this.emit({ name: 'point.tap', item: d });
            this.tapTimers.push(setTimeout(() => {
                if (this.tapLit === d && !this.isHeld(d))
                    this.unlit([d]);
                if (this.tapLit === d)
                    this.tapLit = null;
            }, TAP_FADE_MS));
        }
        clearTap() {
            for (const timer of this.tapTimers.splice(0))
                clearTimeout(timer);
            if (this.tapLit !== null && !this.isHeld(this.tapLit))
                this.unlit([this.tapLit]);
            this.tapLit = null;
        }
        press(d, ms) {
            const rung = this.rungs.get(d);
            if (rung === undefined)
                return;
            rung.button.classList.add('tl-sl-down');
            setTimeout(() => rung.button.classList.remove('tl-sl-down'), ms);
        }
        lit(degrees) {
            for (const d of degrees)
                this.rungs.get(d)?.button.classList.add('tl-sl-lit');
        }
        unlit(degrees) {
            for (const d of degrees)
                this.rungs.get(d)?.button.classList.remove('tl-sl-lit');
        }
        ripple(d) {
            const ring = element('div', 'tl-ripple');
            ring.style.left = `${String(this.layout.cardX)}px`;
            ring.style.top = `${String(this.yOf(d))}px`;
            this.overlay.append(ring);
            setTimeout(() => {
                ring.remove();
            }, RIPPLE_MS);
        }
        // ---------- Commands ----------
        cmdHighlight(value) {
            const prev = this.state.hl;
            this.state.hl = util.list(value).map(Number);
            this.state.match = null;
            this.state.bass = null;
            this.unlit(prev);
            this.drawCross(false);
            this.drawVoice(false);
            this.lit(this.state.hl);
            this.follow(this.state.hl, true);
        }
        cmdSpotlight(value) {
            const list = value === null || value === undefined ? [] : util.list(value).map(Number);
            this.state.spot = list.length > 0 ? list : null;
            this.drawSpotlight(this.state.spot);
        }
        drawSpotlight(degrees) {
            for (const old of this.overlay.querySelectorAll('.tl-sl-spot'))
                old.remove();
            for (const rung of this.rungs.values())
                rung.button.classList.remove('tl-sl-dim');
            if (degrees === null || degrees.length === 0)
                return;
            for (const [d, rung] of this.rungs) {
                if (!degrees.includes(d))
                    rung.button.classList.add('tl-sl-dim');
            }
            const ys = degrees.map((d) => this.yOf(d));
            const L = this.layout;
            const top = Math.min(...ys) - L.cardH * 1.4;
            const bottom = Math.max(...ys) + L.cardH * 1.4;
            const spot = element('div', 'tl-sl-spot');
            spot.style.left = `${String(L.ladX - 20)}px`;
            spot.style.width = `${String(L.ladW + 40)}px`;
            spot.style.top = `${String(top)}px`;
            spot.style.height = `${String(bottom - top)}px`;
            this.overlay.append(spot);
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    spot.classList.add('tl-sl-on');
                });
            });
            this.follow(degrees, true);
        }
        cmdLabel(value, hurry) {
            const labels = TeachPaper.words(value);
            this.state.labels = { ...this.state.labels, ...labels };
            this.drawLabels(labels, !hurry);
            return hurry ? undefined : util.sleep(LABEL_MS);
        }
        drawLabels(labels, animated) {
            const L = this.layout;
            Object.entries(labels).forEach(([key, word], index) => {
                const rung = this.rungs.get(Number(key));
                if (rung === undefined)
                    return;
                rung.button.querySelector('.tl-sl-badge')?.remove();
                const badge = element('span', 'tl-sl-badge tl-sl-mark', word);
                badge.setAttribute('aria-hidden', 'true');
                badge.style.left = `${String(L.cardX - L.cardW / 2)}px`;
                if (animated)
                    badge.style.animationDelay = `${String(index * 80)}ms`;
                else
                    badge.style.animation = 'none';
                rung.button.append(badge);
            });
        }
        cmdSteps(on, hurry) {
            this.state.steps = on;
            this.clearSteps();
            if (on)
                this.drawSteps(!hurry);
            return hurry ? undefined : util.sleep(STEPS_MS);
        }
        clearSteps() {
            for (const el of this.overlay.querySelectorAll('.tl-sl-step'))
                el.remove();
            this.braces.replaceChildren();
        }
        drawSteps(animated) {
            const ds = this.range();
            for (let i = 1; i < ds.length; i++) {
                this.addStep(ds[i - 1], ds[i], i - 1, animated);
            }
        }
        addStep(a, b, index, animated) {
            const ya = this.yOf(a);
            const yb = this.yOf(b);
            const semis = (this.info.get(b)?.semis ?? 0) - (this.info.get(a)?.semis ?? 0);
            const x = this.layout.stepsW - 4;
            const delay = index * 90;
            const brace = shape('path', {
                class: 'tl-sl-brace tl-sl-mark',
                d: `M${String(x + 3)} ${String(ya - 2)} H ${String(x)} V ${String(yb + 2)} H ${String(x + 3)}`,
            });
            this.braces.append(brace);
            brace.style.setProperty('--tl-sl-len', `${String(Math.ceil(brace.getTotalLength()))}px`);
            if (animated) {
                brace.style.animationDelay = `${String(delay)}ms`;
            }
            else {
                brace.style.animation = 'none';
                brace.style.strokeDashoffset = '0';
            }
            const tag = element('div', 'tl-sl-step tl-sl-mark', STEP_MARK[semis] ?? String(semis));
            tag.setAttribute('aria-hidden', 'true');
            tag.style.left = `${String((x - 2) / 2)}px`;
            tag.style.top = `${String((ya + yb) / 2)}px`;
            if (animated)
                tag.style.animationDelay = `${String(delay + 200)}ms`;
            else
                tag.style.animation = 'none';
            this.overlay.append(tag);
        }
        cmdCount(value, hurry) {
            const given = record(value);
            const from = Number(given['from']);
            const to = Number(given['to']);
            this.stop();
            this.state.count = { from, to };
            this.state.hl = [from, to];
            if (hurry || from === to) {
                this.drawCounted(from, to);
                return undefined;
            }
            return this.animateCount(from, to);
        }
        animateCount(from, to) {
            for (const el of this.frame.querySelectorAll('.tl-sl-count'))
                el.remove();
            this.unlit(this.range());
            const dir = to >= from ? 1 : -1;
            const total = Math.abs(to - from) + 1;
            const gap = TeachPaper.still() ? COUNT_STILL_MS : COUNT_MS;
            return new Promise((resolve) => {
                this.settle = resolve;
                for (let n = 1; n <= total; n++) {
                    const d = from + dir * (n - 1);
                    const ends = n === total ? { from, to } : null;
                    this.timers.push(setTimeout(() => {
                        this.countStep(d, n, ends);
                    }, (n - 1) * gap));
                }
                this.timers.push(setTimeout(() => this.settled(), (total - 1) * gap + SETTLE_MS), setTimeout(() => this.settled(), GUARD_MS));
            });
        }
        countStep(d, n, ends) {
            const g = this.info.get(d);
            this.unlit(this.range().filter((k) => k !== d));
            this.lit([d]);
            this.press(d, 160);
            this.follow([d], true);
            if (g !== undefined)
                this.note(g.midi, 0, 0.5, 0.65);
            this.appendCount(d, n, false);
            if (ends !== null)
                this.lit([ends.from, ends.to]);
        }
        drawCounted(from, to) {
            for (const el of this.frame.querySelectorAll('.tl-sl-count'))
                el.remove();
            const dir = to >= from ? 1 : -1;
            const total = Math.abs(to - from) + 1;
            for (let n = 1; n <= total; n++)
                this.appendCount(from + dir * (n - 1), n, true);
            this.unlit(this.range());
            this.lit([from, to]);
        }
        appendCount(d, n, still) {
            const rung = this.rungs.get(d);
            if (rung === undefined)
                return;
            const L = this.layout;
            const badge = element('span', 'tl-sl-count tl-sl-mark', String(n));
            badge.setAttribute('aria-hidden', 'true');
            badge.style.left = `${String(L.railR + L.railW + 10)}px`;
            if (still)
                badge.style.animation = 'none';
            rung.button.append(badge);
        }
        degreesOf(value) {
            return value === 'all' ? this.range() : util.list(value).map(Number);
        }
        applyMaskInput(value) {
            for (const part of PARTS) {
                if (value[part] === undefined)
                    continue;
                const ds = this.degreesOf(value[part]);
                this.state.masked[part] = [...new Set([...this.state.masked[part], ...ds])];
            }
        }
        hideMask(value) {
            this.applyMaskInput(value);
            this.place(false);
        }
        revealMask(value, animated) {
            for (const part of PARTS) {
                if (value[part] === undefined)
                    continue;
                const revealed = new Set(this.degreesOf(value[part]));
                this.state.masked[part] = this.state.masked[part].filter((d) => !revealed.has(d));
            }
            this.place(animated);
        }
        cmdKey(value, hurry) {
            const tonic = text(value['tonic']) || this.state.key.tonic;
            const scale = formOf(value['scale'], this.state.key.scale);
            this.state.key = { tonic, scale };
            this.descending = false;
            if (hurry) {
                this.place(false);
                this.drawCross(false);
                return undefined;
            }
            this.move();
            return util.sleep(MOVE_MS + 300);
        }
        move() {
            this.clearTap();
            this.clearSteps();
            for (const el of this.overlay.querySelectorAll('.tl-sl-spot, .tl-sl-beam'))
                el.remove();
            this.place(true);
            clearTimeout(this.moveTimer);
            this.moveTimer = setTimeout(() => {
                if (this.state.steps)
                    this.drawSteps(true);
                if (this.state.spot !== null)
                    this.drawSpotlight(this.state.spot);
                this.drawCross(false);
            }, MOVE_MS);
        }
        // ---------- Playing the scale ----------
        cmdPlay(options) {
            this.stop();
            if (!this.lecture)
                return undefined;
            const melodic = this.state.key.scale === 'melodic minor';
            const direction = text(options['direction']) || (melodic ? 'updown' : 'up');
            const up = this.range();
            const down = [...up].reverse();
            const halves = [];
            if (direction === 'up' || direction === 'updown')
                halves.push({ list: up, desc: false });
            if (direction === 'down' || direction === 'updown') {
                halves.push({ list: direction === 'updown' ? down.slice(1) : down, desc: true });
            }
            this.playing = true;
            this.playIcon();
            return new Promise((resolve) => {
                this.settle = resolve;
                const totalMs = this.scheduleScale(halves, melodic);
                this.timers.push(setTimeout(() => {
                    this.voices = [];
                    this.stop();
                }, totalMs + 150), setTimeout(() => this.stop(), GUARD_MS));
            });
        }
        scheduleScale(halves, melodic) {
            let at = 0;
            let shownDesc = this.descending;
            const gap = MOVE_MS / 1000;
            for (const half of halves) {
                if (melodic && shownDesc !== half.desc) {
                    const targetDesc = half.desc;
                    this.timers.push(setTimeout(() => {
                        this.descending = targetDesc;
                        this.move();
                    }, at * 1000));
                    shownDesc = half.desc;
                    at += gap;
                }
                at = this.scheduleHalf(half.list, half.desc, at);
            }
            return at * 1000;
        }
        scheduleHalf(list, desc, start) {
            let at = start;
            const { tonic, scale } = this.state.key;
            list.forEach((d, index) => {
                const g = degreeOf(tonic, scale, d, desc);
                const dur = index === list.length - 1 ? 0.9 : 0.42;
                this.note(g.midi, at, dur * 0.95, 0.75);
                this.timers.push(setTimeout(() => {
                    this.press(d, Math.max(120, dur * 1000 - 60));
                    this.lit([d]);
                    this.follow([d], true);
                    this.timers.push(setTimeout(() => {
                        if (!this.isHeld(d))
                            this.unlit([d]);
                    }, Math.max(120, dur * 1000 - 40)));
                }, at * 1000));
                at += dur;
            });
            return at;
        }
        // ---------- Chord columns ----------
        columnShown(d, on, animated) {
            const col = this.cols.get(d);
            if (col === undefined)
                return;
            const parts = [col.rod, col.head, ...col.dots.values()];
            for (const el of parts) {
                if (!animated)
                    el.style.transition = 'none';
                el.classList.toggle('tl-sl-off', !on);
                el.classList.remove('tl-sl-come');
            }
            if (!animated) {
                requestAnimationFrame(() => {
                    for (const el of parts)
                        el.style.transition = '';
                });
            }
        }
        cmdStand(value, hurry) {
            const ds = util.list(value).map(Number);
            for (const d of ds) {
                if (!this.state.stood.includes(d))
                    this.state.stood.push(d);
            }
            if (hurry) {
                for (const d of ds)
                    this.columnShown(d, true, false);
                return undefined;
            }
            return this.standQueue(ds, 0, this.run);
        }
        standQueue(ds, index, run) {
            const d = ds.at(index);
            if (d === undefined || this.run !== run)
                return Promise.resolve();
            return this.standOne(d).then(() => this.standQueue(ds, index + 1, run));
        }
        standOne(d) {
            const col = this.cols.get(d);
            if (col === undefined)
                return Promise.resolve();
            const gap = TeachPaper.still() ? NOTE_STILL_MS : NOTE_MS;
            const rise = TeachPaper.still() ? 0 : RISE_MS;
            col.rod.classList.remove('tl-sl-off');
            col.head.classList.remove('tl-sl-off');
            const tones = [d, d + 2, d + 4];
            const litRungs = [];
            return new Promise((resolve) => {
                this.settle = resolve;
                tones.forEach((tone, index) => {
                    this.timers.push(setTimeout(() => {
                        this.standTone(col, tone, litRungs);
                    }, rise + index * gap));
                });
                this.timers.push(setTimeout(() => {
                    this.standTogether(col, tones, litRungs);
                }, rise + 3 * gap), setTimeout(() => this.settled(), GUARD_MS));
            });
        }
        standTone(col, tone, litRungs) {
            const matching = [...col.dots.keys()].filter((r) => stepOf(r) === stepOf(tone));
            for (const r of matching) {
                const dot = col.dots.get(r);
                dot?.classList.remove('tl-sl-off');
                dot?.classList.add('tl-sl-come');
            }
            if (matching.length > 0) {
                litRungs.push(...matching);
                this.lit(matching);
                const first = matching.at(0);
                if (first !== undefined)
                    this.press(first, 200);
                this.follow(matching, true);
            }
            const g = degreeOf(this.state.key.tonic, this.state.key.scale, tone, false);
            this.note(g.midi, 0, 0.6, 0.7);
        }
        standTogether(col, tones, litRungs) {
            for (const tone of tones) {
                const g = degreeOf(this.state.key.tonic, this.state.key.scale, tone, false);
                this.note(g.midi, 0, TOGETHER_S, 0.55);
            }
            col.rod.classList.add('tl-sl-sound');
            this.timers.push(setTimeout(() => {
                col.rod.classList.remove('tl-sl-sound');
                this.unlit(litRungs.filter((r) => !this.isHeld(r)));
                this.settled();
            }, TOGETHER_S * 1000));
        }
        cmdMatch(value, hurry) {
            const prev = this.state.hl;
            this.state.match = crossingOf(value);
            this.state.hl = this.state.match === null ? [] : [...this.state.match.at];
            this.unlit(prev);
            this.lit(this.state.hl);
            this.follow(this.state.hl, !hurry);
            this.drawCross(!hurry);
            return hurry ? undefined : util.sleep(MATCH_MS);
        }
        matchingColumns() {
            const cross = this.state.match;
            if (cross === null)
                return [];
            if (cross.chords !== null)
                return cross.chords;
            return this.input.chords.filter((d) => {
                const col = this.cols.get(d);
                return col !== undefined && cross.at.every((r) => col.dots.has(r));
            });
        }
        drawCross(animated) {
            for (const beam of this.overlay.querySelectorAll('.tl-sl-beam'))
                beam.remove();
            const cross = this.state.match;
            const litCols = new Set(this.matchingColumns());
            for (const [d, col] of this.cols) {
                const on = cross !== null && litCols.has(d);
                const dim = cross !== null && !on;
                col.rod.classList.toggle('tl-sl-lit', on);
                col.head.classList.toggle('tl-sl-lit', on);
                col.rod.classList.toggle('tl-sl-dim', dim);
                col.head.classList.toggle('tl-sl-dim', dim);
                for (const [r, dot] of col.dots) {
                    dot.classList.toggle('tl-sl-dim', dim);
                    dot.classList.toggle('tl-sl-hit', cross?.at.includes(r) === true);
                }
            }
            if (cross === null)
                return;
            const L = this.layout;
            const left = L.cardX + L.cardW / 2 + 2;
            cross.at.forEach((r, index) => {
                if (!this.rungs.has(r))
                    return;
                const beam = element('div', 'tl-sl-beam');
                beam.style.left = `${String(left)}px`;
                beam.style.width = `${String(L.colX + L.colsW - left)}px`;
                beam.style.top = `${String(this.yOf(r))}px`;
                if (animated)
                    beam.style.animationDelay = `${String(index * 120)}ms`;
                else
                    beam.style.animation = 'none';
                this.overlay.append(beam);
            });
        }
        cmdBass(value, hurry) {
            const given = record(value);
            const chord = Number(given['chord']);
            const at = Number(given['at']);
            this.state.bass = Number.isFinite(chord) && chord > 0 ? { chord, at } : null;
            this.drawVoice(!hurry);
            return hurry ? undefined : util.sleep(BASS_MS);
        }
        drawVoice(animated) {
            const bass = this.state.bass;
            for (const [d, col] of this.cols) {
                this.voiceColumn(d, col, bass !== null && bass.chord === d ? bass.at : null, animated);
            }
        }
        voiceColumn(d, col, bassAt, animated) {
            const bassRole = bassAt === null ? null : this.roleOf(d, bassAt);
            col.head.textContent = `${ROMAN[stepOf(d)]}${bassRole === null ? '' : INVERSION[bassRole]}`;
            const bassStep = bassAt === null ? -1 : stepOf(bassAt);
            let index = 0;
            for (const [r, dot] of col.dots) {
                const low = bassStep >= 0 && stepOf(r) === bassStep;
                dot.classList.toggle('tl-sl-low', low);
                const delayMs = animated && bassAt !== null ? index * 90 : null;
                styleRoleTag(col.roles.get(r), low, bassAt !== null, delayMs);
                index++;
            }
        }
        cmdPlayChords(value) {
            this.stop();
            if (!this.lecture)
                return undefined;
            const ds = util.list(value).map(Number);
            const stepMs = CHORD_S * 1000;
            return new Promise((resolve) => {
                this.settle = resolve;
                ds.forEach((d, index) => {
                    this.timers.push(setTimeout(() => {
                        const prev = index > 0 ? ds.at(index - 1) : undefined;
                        if (prev !== undefined)
                            this.lightChord(prev, false);
                        this.lightChord(d, true);
                        for (const tone of [d, d + 2, d + 4]) {
                            const g = degreeOf(this.state.key.tonic, this.state.key.scale, tone, false);
                            this.note(g.midi, 0, CHORD_S * 0.95, 0.6);
                        }
                    }, index * stepMs));
                });
                this.timers.push(setTimeout(() => {
                    const last = ds.at(-1);
                    if (last !== undefined)
                        this.lightChord(last, false);
                    this.settled();
                }, ds.length * stepMs + 100), setTimeout(() => this.stop(), GUARD_MS));
            });
        }
        lightChord(d, on) {
            const col = this.cols.get(d);
            if (col !== undefined) {
                col.rod.classList.toggle('tl-sl-sound', on);
                col.head.classList.toggle('tl-sl-sound', on);
            }
            const rungs = this.chordRungs(d).all;
            if (on)
                this.lit(rungs);
            else
                this.unlit(rungs.filter((r) => !this.isHeld(r)));
        }
    }
    LessonComponents.register('scale-ladder', {
        interfaces: ['point', 'count', 'mask', 'set', 'play', 'chord'],
        create: (host, input, environment) => new ScaleLadder(host, input, environment),
    });
}
