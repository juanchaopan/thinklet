"use strict";
// Beat grid: one bar of rhythm laid out in proportion to time, over a
// wooden ruler marked in beats. Each note or rest stands where it starts on
// a one-line stave, drawn with the score library's own glyphs, with a ribbon
// under it as long as it lasts, so two grids given the same width line up
// beat for beat (a bar and the bar it is rewritten as). Time is counted in
// ticks: a semibreve is W ticks, which every note value down to the
// hemidemisemiquaver and every tuplet divide evenly.
//
// The bar is always shown whole and never scrolls: rows break at beats when
// one row would make some glyph too narrow to read. Given a view lower than
// its own height (fit), it folds its words away (the room for labels, the
// labels, the beat numbers and the caption) and keeps the blocks, the notes
// and the beat lines; the region scales what is left.
//
// In a lecture a tap on a note lights it, plays it for its real length and
// tells which note it was; a tap on the ruler lights that beat; the arrow
// keys walk the notes and Enter plays the one reached. In a practice it
// sounds nothing and a tap does nothing but the press sound.
//
// Inputs: abc (one bar), meter ('?' for one still to find, 'C', '¢', or
// like '6/8'), group (beats in units of the lower number, as [2, 2, 3]),
// tempo (crotchets a minute), playable, caption, compact. Interfaces:
// point, count, meter, set, play.
//   meter.show '7/8' | {sig, group}   lays the bar out in that meter's beats;
//                                      the subdivisions, counts and spotlight
//                                      go
//   meter.subdivide '1/16'            marks every one of a smaller unit on
//                                      the ruler
//   count.run '1/16'                  lights one unit after another across
//                                      the bar, numbering and sounding each;
//                                      settles once the last is counted
//   point.highlight {notes} | list    lights those notes (indices from 0,
//                                      rests counted)
//   point.label {notes, label} | list puts each label over its first note
//   point.spotlight {notes} | list    dims all but the notes from the
//                                      first named to the last; null clears
//   point.clear                       takes every mark away
//   set abc                           crossfades to another bar
//   play.run                          plays the bar with a beat pulse;
//                                      settles when it has played
//   play.stop                         stops it
// Events: point.tap {item: {notes: [i]}} a note tapped, {item: {beat: n}}
// a beat; lectures only.
// State: {abc, meter, sub, counts, labels, hl, spot}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const W = 6720;
    const COMMON = {
        C: '4/4',
        '¢': '2/2',
        'C|': '2/2',
    };
    /** How five, seven, eight, ten and eleven quavers or semiquavers fall into twos and threes. */
    const GROUPS = {
        5: [3, 2],
        7: [2, 2, 3],
        8: [3, 3, 2],
        10: [3, 3, 2, 2],
        11: [3, 3, 3, 2],
    };
    /** Every note value and rest from the breve down, and a dotted crotchet, on a one-line stave, to take the glyphs from. */
    const GLYPH_TUNE = 'X:1\nL:1/64\nK:C clef=none stafflines=1\nV:1 stem=up\nB128 B64 B32 B16 B8 B4 B2 B B24 z128 z64 z32 z16 z8 z4 z2 z|';
    const GLYPH_WIDTH = 1300;
    const PERS = [0.5, 1, 2, 4, 8, 16, 32, 64];
    const DOTS = [
        [0, 1],
        [1, 1.5],
        [2, 1.75],
    ];
    const BLANK_NOTE = {
        d: '',
        rx: 0,
        w: 8,
        stem: null,
        stemX: 0,
        stemW: 0,
        flag: null,
        flagRight: 0,
    };
    const BLANK_REST = { d: '', rx: 0, w: 8 };
    const PLAY = '<path d="M6 3.5v13l11-6.5z"/>';
    const PAUSE = '<path d="M5 4h4v12H5zM11 4h4v12h-4z"/>';
    const ARROWS = { ArrowRight: 1, ArrowLeft: -1 };
    const TAP_FADE_MS = 2000;
    const RIPPLE_MS = 600;
    const METER_MS = 700;
    const SUBDIVIDE_MS = 400;
    const LABEL_MS = 500;
    const COUNT_MS = 520;
    const COUNT_SETTLE_MS = 650;
    const LONGEST_WAIT_MS = 15000;
    const LEAD_S = 0.15;
    const TAP_VELOCITY = 0.75;
    const COUNT_S = 0.22;
    const COUNT_VELOCITY = 0.55;
    const TEMPO = 72;
    const util = LessonComponents.util;
    const { element, text, record } = TeachPaper;
    let glyphs = null;
    const fixed = (n) => n.toFixed(2);
    // ---------- Reading the bar ----------
    /** Whether a number of notes to a semibreve is a plain note value: a breve, or a power of two. */
    const plain = (per) => {
        const log = Math.log2(per);
        return per === 0.5 || (per >= 1 && Math.abs(log - Math.round(log)) < 1e-9);
    };
    /** A written length as a plain note value (notes to a semibreve) and its dots. */
    const shapeOf = (written) => {
        for (const [dots, factor] of DOTS) {
            const base = written / factor;
            const whole = Math.abs(base - Math.round(base)) < 1e-6;
            if (whole && plain(W / base))
                return { per: W / base, dots };
        }
        return { per: W / written, dots: 0 };
    };
    /** A unit as ticks: a number of ticks, or a fraction of a semibreve such as '1/16'; none when unreadable. */
    const ticksOf = (unit) => {
        if (typeof unit === 'number')
            return unit;
        const [top = '', bottom = '1'] = text(unit).split('/');
        const ticks = Math.round((W * Number(top)) / Number(bottom));
        return Number.isFinite(ticks) && ticks > 0 ? ticks : 0;
    };
    /** Reads one bar's notes into tiles: tuplets applied, beams and ties followed, pitches in the key. */
    class Reader {
        key;
        tiles = [];
        at = 0;
        bar = {};
        tuplet = null;
        tuplets = 0;
        beam = null;
        beams = 0;
        constructor(key) {
            this.key = key;
        }
        read(item) {
            if (item.el_type === 'bar')
                this.bar = {};
            if (item.el_type !== 'note')
                return;
            const raw = record(item);
            if (typeof raw['startTriplet'] === 'number') {
                const mult = Number(raw['tripletMultiplier']) || 1;
                this.tuplet = { id: this.tuplets++, p: raw['startTriplet'], mult };
            }
            if (raw['startBeam'] === true)
                this.beam = this.beams++;
            const tile = this.tileOf(item);
            this.tiles.push(tile);
            if (raw['endBeam'] === true)
                this.beam = null;
            if (raw['endTriplet'] === true)
                this.tuplet = null;
            this.at += tile.dur;
        }
        tileOf(item) {
            const pitches = item.rest === undefined ? (item.pitches ?? []) : [];
            return {
                i: this.tiles.length,
                t0: this.at,
                dur: Math.round(item.duration * (this.tuplet?.mult ?? 1) * W),
                ...shapeOf(Math.round(item.duration * W)),
                rest: item.rest !== undefined,
                midi: pitches.map((pitch) => TeachPaper.midiOf(pitch.accidental === undefined
                    ? { pitch: pitch.pitch }
                    : { pitch: pitch.pitch, accidental: pitch.accidental }, this.bar, this.key)),
                tuplet: this.tuplet?.id ?? null,
                tupletP: this.tuplet?.p ?? null,
                beam: this.beam,
                tieNext: pitches.some((pitch) => pitch.startTie !== undefined),
                tiedFrom: this.tiles.at(-1)?.tieNext === true,
            };
        }
        /** The tiles, a beam with fewer than two notes drawn with flags instead. */
        finish() {
            const members = new Map();
            for (const tile of this.tiles) {
                if (tile.beam !== null && !tile.rest) {
                    members.set(tile.beam, (members.get(tile.beam) ?? 0) + 1);
                }
            }
            for (const tile of this.tiles) {
                if (tile.beam !== null && (members.get(tile.beam) ?? 0) < 2)
                    tile.beam = null;
            }
            return this.tiles;
        }
    }
    const parse = (abc) => {
        const tune = ABCJS.parseOnly(abc).at(0);
        if (tune === undefined)
            return [];
        const reader = new Reader(TeachPaper.keyOf(tune));
        for (const item of tune.lines.at(0)?.staff?.at(0)?.voices?.at(0) ?? [])
            reader.read(item);
        return reader.finish();
    };
    /** The beats of a meter, in units of its lower number: compound meters in dotted beats, odd ones in twos and threes. */
    const beatsOf = (num, den, group) => {
        if (group.length > 0)
            return [...group];
        if (num > 3 && num % 3 === 0)
            return Array.from({ length: num / 3 }, () => 3);
        const odd = den >= 8 ? GROUPS[num] : undefined;
        return odd === undefined ? Array.from({ length: num }, () => 1) : [...odd];
    };
    /** A meter given as '6/8', 'C', '¢' or {sig, group}; '?' or anything unreadable is one still to find. */
    const meterOf = (value) => {
        const given = record(value);
        const sig = typeof value === 'string' ? value : text(given['sig']);
        const group = util.list(given['group']).map(Number);
        const [num = Number.NaN, den = Number.NaN] = (COMMON[sig] ?? sig).split('/').map(Number);
        if (!(num > 0 && den > 0))
            return null;
        const unit = W / den;
        const beats = beatsOf(num, den, group);
        const starts = [];
        let at = 0;
        for (const beat of beats) {
            starts.push(at);
            at += beat * unit;
        }
        const top = COMMON[sig] === undefined ? String(num) : null;
        return { sig, beats, starts, unit, total: num * unit, top, bottom: String(den) };
    };
    /** The notes a value names: {notes: [..]}, or a list of those. */
    const notesOf = (value) => util
        .list(value)
        .flatMap((one) => util.list(record(one)['notes']).map(Number));
    // ---------- Glyphs ----------
    /** The paths of a drawn note other than its head and stem: its flag, or its dot. */
    const extras = (g) => [...g.querySelectorAll('path')].filter((one) => !one.classList.contains('abcjs-notehead') && !one.classList.contains('abcjs-stem'));
    /** A stem's path and where it stands against the head's left edge. */
    const stemOf = (stem, left) => {
        if (stem === null)
            return { stem: null, stemX: 0, stemW: 0 };
        const box = stem.getBBox();
        return { stem: stem.getAttribute('d') ?? '', stemX: box.x - left, stemW: box.width };
    };
    /** A flag's path and how far right of the head's left edge it reaches. */
    const flagOf = (flag, left) => {
        if (flag === undefined)
            return { flag: null, flagRight: 0 };
        const box = flag.getBBox();
        return { flag: flag.getAttribute('d') ?? '', flagRight: box.x + box.width - left };
    };
    /** A note value's head with its stem and flag, each kept against the head's left edge. */
    const noteGlyph = (g) => {
        const head = g?.querySelector('.abcjs-notehead') ?? null;
        if (g === undefined || head === null)
            return null;
        const box = head.getBBox();
        return {
            d: head.getAttribute('d') ?? '',
            rx: box.x,
            w: box.width,
            ...stemOf(g.querySelector('.abcjs-stem'), box.x),
            ...flagOf(extras(g).at(0), box.x),
        };
    };
    const restGlyph = (g) => {
        const shape = g?.querySelector('path') ?? null;
        if (shape === null)
            return null;
        const box = shape.getBBox();
        return { d: shape.getAttribute('d') ?? '', rx: box.x, w: box.width };
    };
    const dotGlyph = (g) => {
        const head = g?.querySelector('.abcjs-notehead')?.getBBox();
        const dot = g === undefined ? undefined : extras(g).at(0);
        if (head === undefined || dot === undefined)
            return null;
        const box = dot.getBBox();
        return {
            d: dot.getAttribute('d') ?? '',
            rx: box.x,
            w: box.width,
            dx: box.x - head.x - head.width,
        };
    };
    /** Shapes by note value, leaving out the ones the library drew nothing for. */
    const byValue = (drawn, read) => new Map(PERS.flatMap((per, i) => {
        const shape = read(drawn.at(i));
        return shape === null ? [] : [[per, shape]];
    }));
    /**
     * Glyph shapes from one hidden drawing of every note value and rest (abcjs
     * draws no single glyph for a breve rest, so that one is left out).
     */
    const glyphsOf = () => {
        glyphs ??= TeachPaper.offScreen(GLYPH_TUNE, GLYPH_WIDTH, (box, lineY) => {
            const notes = [...box.querySelectorAll('.abcjs-note')];
            return {
                lineY,
                notes: byValue(notes, noteGlyph),
                rests: byValue([...box.querySelectorAll('.abcjs-rest')], restGlyph),
                dot: dotGlyph(notes.at(PERS.length)),
            };
        });
        return glyphs;
    };
    const noteOf = (per) => {
        const { notes } = glyphsOf();
        return notes.get(per) ?? notes.get(4) ?? BLANK_NOTE;
    };
    const restOf = (per) => {
        const { rests } = glyphsOf();
        return rests.get(per) ?? rests.get(4) ?? BLANK_REST;
    };
    /** A glyph's path placed with its anchor (`from`, in the library's units) at a point, scaled. */
    const path = (d, at, from, k) => `<path class="tl-bg-glyph" d="${d}" transform="translate(${fixed(at[0])} ${fixed(at[1])}) scale(${k.toFixed(3)}) translate(${fixed(-from[0])} ${fixed(-from[1])})"/>`;
    const beamRect = ([x1, x2], y, thick) => `<rect class="tl-bg-beam" x="${fixed(x1)}" y="${fixed(y)}" width="${fixed(Math.max(1, x2 - x1))}" height="${fixed(thick)}"/>`;
    const inputOf = (value) => {
        const input = record(value);
        const tempo = Number(input['tempo']);
        const group = input['group'];
        return {
            abc: text(input['abc']),
            meter: group === undefined ? input['meter'] : { sig: input['meter'], group },
            tempo: tempo > 0 ? tempo : TEMPO,
            playable: input['playable'] === true,
            caption: text(input['caption']),
            compact: input['compact'] === true,
        };
    };
    class BeatGrid extends LessonComponents.Base {
        input;
        lecture;
        swap;
        moveMs;
        root = element('div', 'tl-bg');
        card = element('div', 'tl-bg-card');
        rowsEl = element('div', 'tl-bg-rows');
        overlay = element('div', 'tl-bg-overlay');
        button = element('button', 'tl-bg-play');
        tiles = [];
        meter = null;
        notesEnd = 0;
        rows = [];
        drawn = new Map();
        layoutOf = { rows: [], per: 1, k: 1, gutter: 0 };
        metrics = BeatGrid.metricsOf(1, false, false);
        view = null;
        tight = false;
        ownHeight = 0;
        held = new Set();
        tapLit = null;
        focusAt = null;
        tapTimers = [];
        timers = [];
        voices = [];
        settle = null;
        playing = false;
        frame = 0;
        state;
        commands = {
            'meter.show': (value, hurry) => this.showMeter(value, hurry),
            'meter.subdivide': (value, hurry) => {
                this.state.sub.push(value);
                this.subdivide(value, !hurry);
                return hurry ? undefined : util.sleep(SUBDIVIDE_MS);
            },
            'count.run': (value, hurry) => this.countRun(value, hurry),
            'point.highlight': (value) => {
                this.state.hl = notesOf(value);
                this.highlight(this.state.hl);
            },
            'point.label': (value, hurry) => {
                const labels = util.list(value);
                this.state.labels.push(...labels);
                labels.forEach((one, i) => {
                    this.label(one, hurry ? null : i);
                });
                return hurry ? undefined : util.sleep(LABEL_MS);
            },
            'point.spotlight': (value) => {
                const notes = notesOf(value);
                this.state.spot = notes.length > 0 ? notes : null;
                this.spotlight(this.state.spot, true);
            },
            'point.clear': () => {
                this.clearMarks();
                this.state = { ...this.blank(this.state.abc), meter: this.state.meter };
            },
            set: (value, hurry) => this.setAbc(text(value), hurry),
            'play.run': (_value, hurry) => (hurry ? undefined : this.playRun()),
            'play.stop': () => {
                this.stop();
            },
        };
        call = TeachPaper.commands('beat-grid', this.commands);
        constructor(holder, input, environment) {
            super();
            this.input = inputOf(input);
            this.lecture = environment['mode'] !== 'practice';
            const swap = environment['swap'];
            this.swap =
                typeof swap === 'function'
                    ? swap
                    : (change) => {
                        change();
                    };
            this.moveMs = Number(environment['moveMs']) || 0;
            this.state = this.blank(this.input.abc);
            this.root.classList.toggle('tl-bg-compact', this.input.compact);
            this.card.append(this.rowsEl);
            this.root.append(this.card, this.overlay);
            if (this.input.caption !== '') {
                this.root.append(element('p', 'tl-bg-caption', this.input.caption));
            }
            TeachPaper.mount(holder, this.root);
            this.listen();
            this.load(this.input.abc);
            this.build();
        }
        fit(view) {
            this.view = TeachPaper.view(view);
            const own = this.tight ? this.ownHeight : this.root.offsetHeight;
            const want = this.view !== null && own > this.view.height + 0.5;
            if (want === this.tight)
                return null;
            if (want)
                this.ownHeight = own;
            this.tight = want;
            this.build();
            return null;
        }
        getState() {
            return util.clone(this.state);
        }
        setState(state) {
            // A state is one getState gave, kept by the player; what it leaves out starts blank.
            const given = record(util.clone(state));
            const abc = typeof given['abc'] === 'string' ? given['abc'] : this.input.abc;
            this.stop();
            this.state = { ...this.blank(abc), ...given, abc };
            this.load(abc);
            this.relay();
            TeachPaper.hold(this.root);
        }
        stop() {
            cancelAnimationFrame(this.frame);
            this.playing = false;
            for (const timer of this.timers.splice(0))
                clearTimeout(timer);
            for (const voice of this.voices.splice(0))
                voice.stop();
            this.playIcon();
            for (const row of this.rows)
                row.head.classList.remove('tl-bg-on');
            const dark = this.tiles.filter((tile) => !this.held.has(tile.i) && tile.i !== this.tapLit);
            this.light(dark.map((tile) => tile.i), false);
            this.settled();
        }
        blank(abc) {
            return {
                abc,
                meter: this.input.meter ?? null,
                sub: [],
                counts: [],
                labels: [],
                hl: [],
                spot: null,
            };
        }
        load(abc) {
            this.tiles = parse(abc);
            this.notesEnd = this.tiles.reduce((end, tile) => Math.max(end, tile.t0 + tile.dur), 0);
        }
        /** Whether the grid shows a time signature, read or still to find. */
        signed() {
            return this.state.meter !== null && this.state.meter !== undefined;
        }
        /** How long the grid runs: the notes, or the meter's bar when that is longer. */
        extent() {
            return Math.max(this.notesEnd, this.meter?.total ?? 0);
        }
        secs(ticks) {
            return ((ticks / (W / 4)) * 60) / this.input.tempo;
        }
        /** What waits on the grid (a count, a playing) goes on. */
        settled() {
            const settle = this.settle;
            this.settle = null;
            settle?.();
        }
        // ---------- Commands ----------
        showMeter(value, hurry) {
            this.state.meter = value;
            this.state.sub = [];
            this.state.counts = [];
            this.state.spot = null;
            this.relay();
            return hurry ? undefined : util.sleep(METER_MS);
        }
        setAbc(abc, hurry) {
            if (abc === this.state.abc)
                return undefined;
            const change = () => {
                this.stop();
                this.clearTap();
                this.state = this.blank(abc);
                this.load(abc);
                this.relay();
            };
            if (hurry) {
                change();
                return undefined;
            }
            this.swap(change);
            return util.sleep(this.moveMs);
        }
        countRun(value, hurry) {
            this.stop();
            this.state.counts.push(value);
            this.state.hl = this.tiles.map((tile) => tile.i);
            if (hurry) {
                this.count(value, false);
                return undefined;
            }
            return new Promise((resolve) => {
                this.settle = resolve;
                const steps = this.count(value, true);
                const wait = TeachPaper.still() ? 0 : steps * COUNT_MS;
                this.timers.push(setTimeout(() => {
                    this.settled();
                }, wait + COUNT_SETTLE_MS), setTimeout(() => {
                    this.settled();
                }, LONGEST_WAIT_MS));
            });
        }
        playRun() {
            if (this.play() === 0)
                return undefined;
            return new Promise((resolve) => {
                this.settle = resolve;
            });
        }
        // ---------- Laying out ----------
        /** Lays the grid out at its own size, then folds it when the view is lower than that. */
        relay() {
            this.tight = false;
            this.build();
            if (this.view === null || this.root.offsetHeight <= this.view.height + 0.5)
                return;
            this.ownHeight = this.root.offsetHeight;
            this.tight = true;
            this.build();
        }
        /** Draws every row for the width the grid has, then puts back what its state shows, at once. */
        build() {
            this.stop();
            this.clearTap();
            this.meter = meterOf(this.state.meter);
            this.root.classList.toggle('tl-bg-tight', this.tight);
            this.rowsEl.replaceChildren();
            this.overlay.replaceChildren();
            this.drawn.clear();
            const width = Math.max(140, (this.root.clientWidth || 300) - 20);
            this.layoutOf = this.layout(width);
            this.metrics = BeatGrid.metricsOf(this.layoutOf.k, this.tight, this.input.compact);
            this.rows = this.layoutOf.rows.map(([t0, t1], index) => this.drawRow(t0, t1, index));
            this.placeButton();
            this.restore();
        }
        placeButton() {
            const shown = this.input.playable && this.lecture;
            this.card.classList.toggle('tl-bg-playable', shown);
            if (shown && this.button.parentElement === null)
                this.card.append(this.button);
        }
        /** Puts back the marks the state holds, drawn at once and silently. */
        restore() {
            for (const unit of this.state.sub)
                this.subdivide(unit, false);
            for (const unit of this.state.counts)
                this.count(unit, false);
            this.highlight(this.state.hl);
            for (const one of this.state.labels)
                this.label(one, null);
            this.spotlight(this.state.spot, false);
        }
        /** How wide a tile must be for its glyph to stay readable, in pixels. */
        least(tile, k) {
            const dotted = tile.dots > 0;
            if (tile.rest)
                return (restOf(tile.per).w + (dotted ? 6 : 0)) * k + 10;
            const note = noteOf(tile.per);
            const width = note.w + (dotted ? 5 * tile.dots + 2 : 0);
            const flagged = tile.beam === null && note.flag !== null;
            return flagged ? Math.max(width, note.flagRight + 2) * k + 10 : width * k + 7;
        }
        /** Where rows may break: at beats, at tiles when there is no meter, and where the meter's bar ends. */
        cuts(end) {
            const meter = this.meter;
            const cuts = [0];
            if (meter !== null)
                cuts.push(...meter.starts.slice(1).filter((start) => start < end));
            for (const tile of this.tiles) {
                if (meter === null || tile.t0 >= meter.total)
                    cuts.push(tile.t0);
            }
            if (meter !== null && meter.total < end)
                cuts.push(meter.total);
            const sorted = [...new Set(cuts)].filter((cut) => cut < end).sort((a, b) => a - b);
            return [...sorted, end];
        }
        /**
         * Rows: one when every tile fits its least width across the room;
         * otherwise rows break at beats, and only a single beat too wide for the
         * room shrinks its glyphs.
         */
        layout(width) {
            const end = Math.max(1, this.extent());
            const compact = this.input.compact;
            let k = compact ? 1.1 : width < 480 ? 1.25 : 1.5;
            const gutter = this.signed() ? (compact ? 30 : 40) : 12;
            const room = Math.max(60, width - gutter - 14);
            const need = Math.max(0, ...this.tiles.map((tile) => this.least(tile, k) / tile.dur));
            if (room / end >= need)
                return { rows: [[0, end]], per: room / end, k, gutter };
            const cuts = this.cuts(end);
            const longest = Math.max(...cuts.slice(1).map((cut, i) => cut - (cuts.at(i) ?? 0)));
            let per = need;
            if (longest * per > room) {
                k = Math.max(0.8, k * (room / (longest * per)));
                per = room / longest;
            }
            return { rows: BeatGrid.rowsOf(cuts, per, room), per, k, gutter };
        }
        static rowsOf(cuts, per, room) {
            const rows = [];
            let start = 0;
            cuts.forEach((cut, j) => {
                const before = cuts.at(j - 1) ?? 0;
                if (j > 0 && (cut - start) * per > room + 0.5 && before > start) {
                    rows.push([start, before]);
                    start = before;
                }
            });
            rows.push([start, cuts.at(-1) ?? 0]);
            return rows;
        }
        /** Heights inside a row from the glyph scale; folded, the room for labels over the notes goes. */
        static metricsOf(k, tight, compact) {
            const top = tight ? (compact ? 6 : 8) : compact ? 22 : 28;
            const lineY = top + 20 + 32 * k;
            const ribbonY = lineY + 19 * k;
            const ribbonH = compact ? 9 : 12;
            const rulerY = ribbonY + ribbonH + 8;
            const rulerH = compact ? 24 : 30;
            const beamTop = lineY - 31 * k;
            return { top, lineY, beamTop, ribbonY, ribbonH, rulerY, rulerH, height: rulerY + rulerH + 2 };
        }
        x(row, t) {
            return this.layoutOf.gutter + (t - row.t0) * this.layoutOf.per;
        }
        // ---------- Drawing a row ----------
        /** One row: the ruler and its beats, the stave, the time signature, the tiles, beams, ties, tuplets and barlines. */
        drawRow(t0, t1, index) {
            const M = this.metrics;
            const row = { t0, t1 };
            const width = Math.ceil(this.x(row, t1) + 12);
            const el = element('div', 'tl-bg-row');
            el.style.width = `${String(width)}px`;
            el.style.height = `${fixed(M.height)}px`;
            const ruler = element('div', 'tl-bg-ruler');
            ruler.style.left = `${fixed(this.layoutOf.gutter - 4)}px`;
            ruler.style.width = `${fixed(this.x(row, t1) - this.layoutOf.gutter + 8)}px`;
            ruler.style.top = `${fixed(M.rulerY)}px`;
            ruler.style.height = `${fixed(M.rulerH)}px`;
            const staff = `<line class="tl-bg-staff" x1="${fixed(this.layoutOf.gutter - 6)}" x2="${fixed(this.x(row, t1) + 4)}" y1="${fixed(M.lineY)}" y2="${fixed(M.lineY)}"/>`;
            const markup = [
                this.cells(row),
                staff,
                index === 0 ? this.signature() : '',
                this.tilesIn(row, index),
                this.beams(index),
                this.ties(index),
                this.tuplets(index),
                this.barlines(row),
            ].join('');
            el.append(ruler);
            el.insertAdjacentHTML('beforeend', `<svg width="${String(width)}" height="${fixed(M.height)}" aria-hidden="true">${markup}<g class="tl-bg-marks"></g></svg>`);
            const head = element('div', 'tl-bg-head');
            head.style.top = `${fixed(M.beamTop - 8)}px`;
            head.style.height = `${fixed(M.rulerY + M.rulerH - M.beamTop + 8)}px`;
            el.append(head);
            this.rowsEl.append(el);
            const marks = el.querySelector('.tl-bg-marks') ?? TeachPaper.shape('g');
            return { t0, t1, el, marks, head };
        }
        /** The beat cells on the ruler with their numbers and ticks, and dotted guides up through the stave. */
        cells(row) {
            const meter = this.meter;
            if (meter === null)
                return '';
            const M = this.metrics;
            return meter.starts
                .map((start, i) => {
                const end = start + (meter.beats.at(i) ?? 1) * meter.unit;
                if (end <= row.t0 || start >= row.t1)
                    return '';
                const a = this.x(row, Math.max(start, row.t0));
                const b = this.x(row, Math.min(end, row.t1));
                const odd = i % 2 === 1 ? ' tl-bg-odd' : '';
                const cell = `<rect class="tl-bg-cell${odd}" data-beat="${String(i + 1)}" x="${fixed(a)}" y="${fixed(M.rulerY)}" width="${fixed(b - a)}" height="${fixed(M.rulerH)}"/>`;
                const first = start >= row.t0 ? this.beatStart(a, i) : '';
                return cell + first + this.unitTicks(row, [start, end], meter.unit);
            })
                .join('');
        }
        beatStart(a, i) {
            const M = this.metrics;
            return (`<line class="tl-bg-tick tl-bg-beat" x1="${fixed(a)}" x2="${fixed(a)}" y1="${fixed(M.rulerY)}" y2="${fixed(M.rulerY + M.rulerH)}"/>` +
                `<text class="tl-bg-beatno" x="${fixed(a + 5)}" y="${fixed(M.rulerY + M.rulerH - 7)}">${String(i + 1)}</text>` +
                `<line class="tl-bg-guide" x1="${fixed(a)}" x2="${fixed(a)}" y1="${fixed(M.beamTop - 6)}" y2="${fixed(M.ribbonY + M.ribbonH + 4)}"/>`);
        }
        unitTicks(row, [start, end], unit) {
            const M = this.metrics;
            const ticks = [];
            for (let u = start + unit; u < end - 1; u += unit) {
                if (u <= row.t0 || u >= row.t1)
                    continue;
                const x = this.x(row, u);
                ticks.push(`<line class="tl-bg-tick" x1="${fixed(x)}" x2="${fixed(x)}" y1="${fixed(M.rulerY)}" y2="${fixed(M.rulerY + M.rulerH * 0.35)}"/>`);
            }
            return ticks.join('');
        }
        /** The time signature in the gutter of the first row: two numbers, a common-time sign, or a question mark. */
        signature() {
            if (!this.signed())
                return '';
            const M = this.metrics;
            const size = this.input.compact ? 20 : 15 + 6 * this.layoutOf.k;
            const start = `<text class="tl-bg-sig" text-anchor="middle" x="${fixed(this.layoutOf.gutter / 2 - 2)}"`;
            const meter = this.meter;
            if (meter === null) {
                return `${start} y="${fixed(M.lineY + size * 0.36)}" font-size="${fixed(size * 1.5)}" data-unknown="">?</text>`;
            }
            if (meter.top === null) {
                const sign = meter.sig === 'C' ? 'C' : '¢';
                return `${start} y="${fixed(M.lineY + size * 0.38)}" font-size="${fixed(size * 1.6)}">${sign}</text>`;
            }
            return (`${start} y="${fixed(M.lineY - 3)}" font-size="${fixed(size)}">${meter.top}</text>` +
                `${start} y="${fixed(M.lineY + size * 0.78)}" font-size="${fixed(size)}">${meter.bottom}</text>`);
        }
        /** The tiles in a row: the glyph where a tile starts, its ribbon in every row it covers; time past the meter's bar is marked. */
        tilesIn(row, index) {
            const meter = this.meter;
            const overFrom = meter !== null && meter.total < this.notesEnd ? meter.total : Infinity;
            return this.tiles
                .map((tile) => {
                const end = tile.t0 + tile.dur;
                if (end <= row.t0 || tile.t0 >= row.t1)
                    return '';
                const first = tile.t0 >= row.t0;
                const xa = this.x(row, Math.max(tile.t0, row.t0));
                const xb = this.x(row, Math.min(end, row.t1));
                const kind = `${tile.rest ? ' tl-bg-rest' : ''}${end > overFrom ? ' tl-bg-over' : ''}`;
                const ribbon = this.ribbon([xa, xb], first, end <= row.t1);
                const glyph = first ? this.glyph(tile, xa + 4, index) : '';
                return `<g class="tl-bg-part${kind}" data-i="${String(tile.i)}">${ribbon}${glyph}</g>`;
            })
                .join('');
        }
        ribbon([xa, xb], first, ends) {
            const M = this.metrics;
            const x = xa + (first ? 1 : 0);
            const width = Math.max(3, xb - xa - (ends ? 3 : 0) - (first ? 1 : 0));
            return (`<rect class="tl-bg-ribbon" x="${fixed(x)}" y="${fixed(M.ribbonY)}" width="${fixed(width)}" height="${fixed(M.ribbonH)}" rx="${fixed(first ? M.ribbonH / 2 : 1)}"/>` +
                `<rect class="tl-bg-ribbon-hi" x="${fixed(x + 3)}" y="${fixed(M.ribbonY + 2)}" width="${fixed(Math.max(0, width - 6))}" height="2" rx="1"/>`);
        }
        /** A tile's glyph at its head's left edge: a rest, or a head with its stem, flag and dots. */
        glyph(tile, hx, row) {
            const { lineY, dot } = glyphsOf();
            const M = this.metrics;
            const k = this.layoutOf.k;
            if (tile.rest) {
                const rest = restOf(tile.per);
                this.drawn.set(tile.i, { row, hx, hw: rest.w * k, sx: hx, sw: 0 });
                const shape = path(rest.d, [hx, M.lineY], [rest.rx, lineY], k);
                return shape + this.dots(tile, hx + (rest.w + 3) * k, M.lineY - 4 * k);
            }
            const note = noteOf(tile.per);
            const drawn = { row, hx, hw: note.w * k, sx: hx, sw: 0 };
            this.drawn.set(tile.i, drawn);
            const head = path(note.d, [hx, M.lineY], [note.rx, lineY], k);
            const dx = dot?.dx ?? 2;
            return head + this.stem(tile, note, drawn) + this.dots(tile, hx + (note.w + dx) * k, M.lineY);
        }
        /** A stem and a flag drawn as the library draws them, or a plain stem up to the beam. */
        stem(tile, note, drawn) {
            const { lineY } = glyphsOf();
            const M = this.metrics;
            const k = this.layoutOf.k;
            if (note.stem === null)
                return '';
            if (tile.beam === null) {
                const at = [drawn.hx, M.lineY];
                const flag = note.flag === null ? '' : path(note.flag, at, [note.rx, lineY], k);
                return path(note.stem, at, [note.rx, lineY], k) + flag;
            }
            drawn.sx = drawn.hx + note.stemX * k;
            drawn.sw = Math.max(1.2, note.stemW * k);
            return `<rect class="tl-bg-stem" x="${fixed(drawn.sx)}" y="${fixed(M.beamTop)}" width="${fixed(drawn.sw)}" height="${fixed(M.lineY - M.beamTop - 1)}"/>`;
        }
        dots(tile, x, y) {
            const { lineY, dot } = glyphsOf();
            if (dot === null)
                return '';
            const k = this.layoutOf.k;
            return Array.from({ length: tile.dots }, (_, n) => path(dot.d, [x + n * 5 * k, y], [dot.rx, lineY], k)).join('');
        }
        /** The beams of each group starting in a row: the main beam joins the group, shorter values add beams or stubs. */
        beams(index) {
            const groups = new Map();
            for (const tile of this.tiles) {
                if (tile.beam === null || tile.rest || this.drawn.get(tile.i)?.row !== index)
                    continue;
                groups.set(tile.beam, [...(groups.get(tile.beam) ?? []), tile]);
            }
            return [...groups.values()].map((group) => this.beamGroup(group)).join('');
        }
        beamGroup(group) {
            const k = this.layoutOf.k;
            const levels = group.map((tile) => Math.max(1, Math.log2(tile.per) - 2));
            const stems = group.map((tile) => this.drawn.get(tile.i) ?? { sx: 0, sw: 0 });
            const out = [];
            for (let level = 1; level <= Math.max(...levels); level++) {
                const y = this.metrics.beamTop + (level - 1) * 6 * k;
                group.forEach((_, i) => {
                    const span = this.beamSpan(levels, stems, i, level);
                    if (span !== null)
                        out.push(beamRect(span, y, 3.6 * k));
                });
            }
            return out.join('');
        }
        /** One note's beam at one level: on to the next note, or a stub where it stands alone at that level. */
        beamSpan(levels, stems, i, level) {
            const reaches = (j) => (levels.at(j) ?? 0) >= level && j >= 0;
            const here = stems.at(i);
            const next = stems.at(i + 1);
            const k = this.layoutOf.k;
            if (here === undefined || !reaches(i))
                return null;
            if (next !== undefined && reaches(i + 1))
                return [here.sx, next.sx + next.sw];
            if (stems.length < 2)
                return [here.sx, here.sx + 10 * k];
            if (reaches(i - 1) || level === 1)
                return null;
            return i > 0 ? [here.sx - 8 * k, here.sx + here.sw] : [here.sx, here.sx + 8 * k];
        }
        /** Ties between heads in the same row. */
        ties(index) {
            const k = this.layoutOf.k;
            const y = this.metrics.lineY + 6 * k;
            return this.tiles
                .map((tile, i) => {
                const a = this.drawn.get(tile.i);
                const b = this.drawn.get(i + 1);
                if (!tile.tieNext || a?.row !== index || b?.row !== index)
                    return '';
                const xa = a.hx + a.hw * 0.7;
                const xb = b.hx + b.hw * 0.3;
                return `<path class="tl-bg-tie" d="M${fixed(xa)} ${fixed(y)} Q ${fixed((xa + xb) / 2)} ${fixed(y + 7 * k)} ${fixed(xb)} ${fixed(y)}"/>`;
            })
                .join('');
        }
        /** Tuplets starting in a row: the number alone over one beamed group, otherwise a bracket. */
        tuplets(index) {
            const groups = new Map();
            for (const tile of this.tiles) {
                if (tile.tuplet === null || this.drawn.get(tile.i)?.row !== index)
                    continue;
                groups.set(tile.tuplet, [...(groups.get(tile.tuplet) ?? []), tile]);
            }
            return [...groups.values()].map((group) => this.tuplet(group)).join('');
        }
        tuplet(group) {
            const first = group.at(0);
            const a = this.drawn.get(first?.i ?? -1);
            const z = this.drawn.get(group.at(-1)?.i ?? -1);
            if (first === undefined || a === undefined || z === undefined)
                return '';
            const y = this.metrics.beamTop - 8;
            const xb = z.hx + z.hw;
            const mid = (a.hx + xb) / 2;
            const beamed = group.every((tile) => !tile.rest && tile.beam !== null && tile.beam === first.beam);
            const bracket = beamed
                ? ''
                : `<path class="tl-bg-bracket" d="M${fixed(a.hx)} ${fixed(y + 5)} V ${fixed(y)} H ${fixed(mid - 8)} M ${fixed(mid + 8)} ${fixed(y)} H ${fixed(xb)} V ${fixed(y + 5)}"/>`;
            return `${bracket}<text class="tl-bg-tupno" text-anchor="middle" x="${fixed(mid)}" y="${fixed(y + 5)}">${String(first.tupletP ?? '')}</text>`;
        }
        /** The end of the written bar, the end the meter expects when it is earlier, and a dashed box for time the bar is missing. */
        barlines(row) {
            const M = this.metrics;
            const k = this.layoutOf.k;
            const meter = this.meter;
            const out = [];
            if (this.notesEnd > row.t0 && this.notesEnd <= row.t1) {
                const x = fixed(this.x(row, this.notesEnd) - 1);
                out.push(`<line class="tl-bg-barline" x1="${x}" x2="${x}" y1="${fixed(M.lineY - 13 * k)}" y2="${fixed(M.lineY + 13 * k)}"/>`);
            }
            if (meter === null)
                return out.join('');
            if (meter.total < this.notesEnd && meter.total > row.t0 && meter.total <= row.t1) {
                const x = fixed(this.x(row, meter.total) - 1);
                out.push(`<line class="tl-bg-barline tl-bg-warn" x1="${x}" x2="${x}" y1="${fixed(M.beamTop - 4)}" y2="${fixed(M.rulerY + M.rulerH)}"/>`);
            }
            const a = Math.max(this.notesEnd, row.t0);
            const b = Math.min(meter.total, row.t1);
            if (meter.total > this.notesEnd && b > a) {
                const xa = this.x(row, a);
                out.push(`<rect class="tl-bg-missing" x="${fixed(xa + 2)}" y="${fixed(M.lineY - 16 * k)}" width="${fixed(this.x(row, b) - xa - 4)}" height="${fixed(M.ribbonY + M.ribbonH - M.lineY + 16 * k)}" rx="6"/>`);
            }
            return out.join('');
        }
        // ---------- Lights and marks ----------
        parts(i) {
            return this.root.querySelectorAll(`.tl-bg-part[data-i="${String(i)}"]`);
        }
        light(indices, on) {
            for (const i of indices) {
                for (const part of this.parts(i))
                    part.classList.toggle('tl-bg-lit', on);
            }
        }
        highlight(indices) {
            this.light([...this.held], false);
            this.held = new Set(indices);
            this.light(indices, true);
        }
        /** The stage's scale and where a row stands inside the grid, in the grid's own pixels. */
        origin(row) {
            const host = this.root.getBoundingClientRect();
            const box = row.el.getBoundingClientRect();
            const k = host.width / (this.root.offsetWidth || 1) || 1;
            return { x: (box.left - host.left) / k, y: (box.top - host.top) / k };
        }
        /** Where a tile's glyph sits, in pixels inside the grid. */
        where(i) {
            const drawn = this.drawn.get(i);
            const row = drawn === undefined ? undefined : this.rows.at(drawn.row);
            if (drawn === undefined || row === undefined)
                return null;
            const o = this.origin(row);
            return {
                x: o.x + drawn.hx + drawn.hw / 2,
                top: o.y + this.metrics.top,
                lineY: o.y + this.metrics.lineY,
            };
        }
        /** A label over a tile's first note: the teach paper's letter disc, popping in one after another, or at once (order null). */
        label(value, order) {
            const given = record(value);
            const i = notesOf(given).at(0);
            const place = i === undefined ? null : this.where(i);
            if (place === null)
                return;
            const badge = element('span', 'tl-badge tl-bg-badge', text(given['label']));
            badge.style.left = `${fixed(place.x)}px`;
            badge.style.top = `${fixed(place.top - (this.input.compact ? 10 : 12))}px`;
            if (order !== null) {
                badge.classList.add('tl-pop');
                badge.style.animationDelay = `${String((order % 8) * 70)}ms`;
            }
            this.overlay.append(badge);
        }
        /** Marks every boundary of a smaller unit on the ruler. */
        subdivide(unit, animated) {
            const u = ticksOf(unit);
            if (u === 0)
                return;
            const M = this.metrics;
            const entrance = animated ? ' tl-inked' : '';
            for (const row of this.rows) {
                const ticks = [];
                for (let t = Math.ceil(row.t0 / u) * u; t <= row.t1 && t <= this.extent(); t += u) {
                    const x = fixed(this.x(row, t));
                    ticks.push(`<line class="tl-bg-tick tl-bg-sub${entrance}" x1="${x}" x2="${x}" y1="${fixed(M.rulerY - 3)}" y2="${fixed(M.rulerY + M.rulerH * 0.55)}"/>`);
                }
                row.marks.insertAdjacentHTML('beforeend', ticks.join(''));
            }
        }
        /**
         * Counts how many of a unit fit across the bar: each cell lights on the
         * ruler with its number, in turn, sounding the note over it; at once and
         * silent when not animated or under reduced motion. Returns how many
         * cells there are.
         */
        count(unit, animated) {
            const u = ticksOf(unit);
            if (u === 0 || this.notesEnd === 0)
                return 0;
            const total = Math.floor(this.notesEnd / u + 1e-6);
            this.highlight(this.tiles.map((tile) => tile.i));
            const instant = !animated || TeachPaper.still();
            for (let n = 1; n <= total; n++) {
                if (instant)
                    this.countStep(n, u, false);
                else
                    this.timers.push(setTimeout(() => this.countStep(n, u, true), n * COUNT_MS));
            }
            return total;
        }
        countStep(n, u, animated) {
            const span = [(n - 1) * u, n * u];
            for (const row of this.rows)
                this.countCell(row, n, span, animated);
            const under = this.tileAt(span[0]);
            if (!animated || !this.lecture || under === null)
                return;
            for (const midi of under.midi)
                this.strike(midi, 0, COUNT_S, COUNT_VELOCITY);
        }
        countCell(row, n, [c0, c1], animated) {
            if (c1 <= row.t0 || c0 >= row.t1)
                return;
            const M = this.metrics;
            const a = this.x(row, Math.max(c0, row.t0));
            const b = this.x(row, Math.min(c1, row.t1));
            const inked = animated ? ' tl-inked' : '';
            const cell = `<rect class="tl-bg-unit${inked}" x="${fixed(a + 1)}" y="${fixed(M.rulerY + 2)}" width="${fixed(Math.max(2, b - a - 2))}" height="${fixed(M.rulerH - 4)}" rx="4"/>`;
            const number = c0 >= row.t0
                ? `<text class="tl-bg-countno${animated ? ' tl-pop' : ''}" text-anchor="middle" x="${fixed((a + b) / 2)}" y="${fixed(M.rulerY + M.rulerH / 2 + 6)}">${String(n)}</text>`
                : '';
            row.marks.insertAdjacentHTML('beforeend', cell + number);
        }
        /** The time from the first note named to the end of the last, or none. */
        spanOf(notes) {
            if (notes === null || notes.length === 0)
                return null;
            const from = this.tiles.at(Math.min(...notes));
            const to = this.tiles.at(Math.max(...notes));
            return from === undefined || to === undefined ? null : [from.t0, to.t0 + to.dur];
        }
        /** Dims every tile outside the notes from the first named to the last, with a soft light over them. */
        spotlight(notes, animated) {
            for (const spot of this.overlay.querySelectorAll('.tl-bg-spot'))
                spot.remove();
            for (const dim of this.root.querySelectorAll('.tl-bg-dim'))
                dim.classList.remove('tl-bg-dim');
            const span = this.spanOf(notes);
            if (span === null)
                return;
            for (const tile of this.tiles) {
                if (tile.t0 + tile.dur > span[0] && tile.t0 < span[1])
                    continue;
                for (const part of this.parts(tile.i))
                    part.classList.add('tl-bg-dim');
            }
            for (const row of this.rows)
                this.spotIn(row, span, animated);
        }
        spotIn(row, [ta, tb], animated) {
            if (tb <= row.t0 || ta >= row.t1)
                return;
            const M = this.metrics;
            const o = this.origin(row);
            const a = this.x(row, Math.max(ta, row.t0));
            const z = this.x(row, Math.min(tb, row.t1));
            const spot = element('div', `tl-bg-spot${animated ? ' tl-inked' : ''}`);
            spot.style.left = `${fixed(o.x + a - 6)}px`;
            spot.style.width = `${fixed(z - a + 12)}px`;
            spot.style.top = `${fixed(o.y + M.beamTop - 14)}px`;
            spot.style.height = `${fixed(M.rulerY + M.rulerH - M.beamTop + 20)}px`;
            this.overlay.append(spot);
        }
        /** Takes every mark away: lights, labels, subdivisions, counts and the spotlight. */
        clearMarks() {
            this.stop();
            this.clearTap();
            this.highlight([]);
            this.spotlight(null, false);
            for (const badge of this.overlay.querySelectorAll('.tl-bg-badge'))
                badge.remove();
            for (const row of this.rows)
                row.marks.replaceChildren();
        }
        // ---------- Sound ----------
        /** Every note the grid sounds goes through here, so stop() silences the notes scheduled ahead. */
        strike(midi, at, length, velocity) {
            this.voices.push(Piano.play(midi, at, length, velocity));
        }
        /**
         * Plays the bar at its tempo, in a lecture: notes for their real length
         * (tied notes as one), each lit as it sounds, a light playhead sweeping
         * the rows and, with a meter, a soft low note on every beat. Returns how
         * long it plays, in seconds.
         */
        play() {
            this.stop();
            if (!this.lecture || this.tiles.length === 0)
                return 0;
            this.tiles.forEach((tile, i) => {
                this.playTile(tile, i);
            });
            this.pulse();
            const end = LEAD_S + this.secs(this.extent());
            this.playing = true;
            this.playIcon();
            const started = performance.now() + LEAD_S * 1000;
            const sweep = () => {
                if (!this.playing)
                    return;
                const t = (Math.max(0, (performance.now() - started) / 1000) / this.secs(W)) * W;
                for (const row of this.rows) {
                    const on = t >= row.t0 && t < row.t1;
                    row.head.classList.toggle('tl-bg-on', on);
                    if (on)
                        row.head.style.left = `${fixed(this.x(row, t))}px`;
                }
                if (t < this.extent())
                    this.frame = requestAnimationFrame(sweep);
            };
            this.frame = requestAnimationFrame(sweep);
            this.timers.push(setTimeout(() => {
                this.played();
            }, end * 1000 + 200));
            return end;
        }
        /** How long a note sounds: its own length and the notes tied on to it. */
        heldFor(i) {
            let length = 0;
            for (let j = i; j < this.tiles.length; j++) {
                const tile = this.tiles.at(j);
                length += tile?.dur ?? 0;
                if (tile?.tieNext !== true)
                    break;
            }
            return length;
        }
        playTile(tile, i) {
            const at = LEAD_S + this.secs(tile.t0);
            if (!tile.rest && !tile.tiedFrom) {
                const length = this.secs(this.heldFor(i)) * 0.95;
                for (const midi of tile.midi)
                    this.strike(midi, at, length, TAP_VELOCITY);
            }
            this.timers.push(setTimeout(() => {
                this.light([tile.i], true);
            }, at * 1000), setTimeout(() => {
                if (!this.held.has(tile.i))
                    this.light([tile.i], false);
            }, (at + this.secs(tile.dur)) * 1000 - 30));
        }
        /** A low note on every beat, the first lower and louder, and each beat cell pulsing as it comes. */
        pulse() {
            const meter = this.meter;
            if (meter === null)
                return;
            meter.starts.forEach((start, i) => {
                const at = LEAD_S + this.secs(start);
                this.strike(i === 0 ? 43 : 48, at, 0.18, i === 0 ? 0.42 : 0.3);
                this.timers.push(setTimeout(() => {
                    this.beatPulse(i + 1);
                }, at * 1000));
            });
        }
        beatPulse(beat) {
            for (const cell of this.root.querySelectorAll(`.tl-bg-cell[data-beat="${String(beat)}"]`)) {
                cell.classList.remove('tl-bg-pulse');
                cell.getBoundingClientRect();
                cell.classList.add('tl-bg-pulse');
            }
        }
        /** The bar has played: its last notes ring on as the piano lets them go, and the grid settles. */
        played() {
            this.voices = [];
            this.stop();
        }
        playIcon() {
            this.button.setAttribute('aria-label', this.playing ? '停止' : '播放');
            TeachPaper.drawing(this.button, this.playing ? PAUSE : PLAY, '0 0 20 20');
        }
        // ---------- The child ----------
        listen() {
            this.card.tabIndex = this.lecture ? 0 : -1;
            this.card.setAttribute('role', 'group');
            this.card.setAttribute('aria-label', '节拍格');
            this.playIcon();
            this.button.type = 'button';
            this.button.addEventListener('pointerdown', (event) => {
                event.stopPropagation();
            });
            this.button.addEventListener('click', (event) => {
                event.stopPropagation();
                if (this.playing)
                    this.stop();
                else
                    this.play();
            });
            this.card.addEventListener('pointerdown', (event) => {
                this.press(event);
            });
            TeachPaper.keyboard(this.root, (event) => {
                this.key(event);
            });
        }
        /** Which time a point on the screen falls on, and how far down its row it is. */
        locate(cx, cy) {
            for (const row of this.rows) {
                const box = row.el.getBoundingClientRect();
                if (cy < box.top - 5 || cy > box.bottom + 5)
                    continue;
                const k = box.width / (row.el.offsetWidth || 1) || 1;
                const x = (cx - box.left) / k;
                if (x < this.layoutOf.gutter - 6 || x > this.x(row, row.t1) + 6)
                    return null;
                const t = row.t0 + (x - this.layoutOf.gutter) / this.layoutOf.per;
                return { t: Math.max(row.t0, Math.min(row.t1 - 1, t)), y: (cy - box.top) / k };
            }
            return null;
        }
        tileAt(t) {
            return this.tiles.find((tile) => t >= tile.t0 && t < tile.t0 + tile.dur) ?? null;
        }
        beatAt(t) {
            const meter = this.meter;
            if (meter === null || t >= meter.total)
                return null;
            const beat = meter.starts.filter((start) => t >= start).length;
            return beat === 0 ? null : beat;
        }
        /** A press in a lecture: on the ruler a beat, above it a note, elsewhere nothing. */
        press(event) {
            if (!this.lecture || event.button > 0)
                return;
            const place = this.locate(event.clientX, event.clientY);
            if (place === null) {
                this.clearTap();
                return;
            }
            if (place.y >= this.metrics.rulerY - 4) {
                const beat = this.beatAt(place.t);
                if (beat === null)
                    this.clearTap();
                else
                    this.tapBeat(beat);
                return;
            }
            const tile = place.y >= this.metrics.top - 6 ? this.tileAt(place.t) : null;
            if (tile === null)
                this.clearTap();
            else
                this.tap(tile.i);
        }
        /** The arrow keys walk the notes, playing each; Enter or the space bar plays the note reached; Esc lets go. */
        key(event) {
            if (!this.lecture || this.tiles.length === 0)
                return;
            const step = ARROWS[event.key];
            const play = event.key === 'Enter' || event.key === ' ';
            if (event.key === 'Escape')
                this.clearTap();
            if (step === undefined && !(play && this.focusAt !== null))
                return;
            event.preventDefault();
            const at = this.focusAt ?? -1;
            const last = this.tiles.length - 1;
            const next = step === undefined ? at : Math.max(0, Math.min(last, at + step));
            this.focusAt = next;
            this.tap(next);
        }
        /** A tap lights the note, plays it for its real length and tells which it was; the light fades by itself. */
        tap(i) {
            const tile = this.tiles.at(i);
            if (tile === undefined)
                return;
            this.clearTap();
            this.tapLit = i;
            this.light([i], true);
            const place = this.where(i);
            if (place !== null)
                this.ripple(place.x, place.lineY);
            const length = Math.max(0.25, this.secs(tile.dur));
            for (const midi of tile.midi)
                this.strike(midi, 0, length, TAP_VELOCITY);
            this.emit({ name: 'point.tap', item: { notes: [i] } });
            this.tapTimers.push(setTimeout(() => {
                this.clearTap();
            }, TAP_FADE_MS));
        }
        tapBeat(beat) {
            this.clearTap();
            for (const cell of this.root.querySelectorAll(`.tl-bg-cell[data-beat="${String(beat)}"]`)) {
                cell.classList.add('tl-bg-lit');
            }
            this.emit({ name: 'point.tap', item: { beat } });
            this.tapTimers.push(setTimeout(() => {
                this.clearTap();
            }, TAP_FADE_MS));
        }
        clearTap() {
            for (const timer of this.tapTimers.splice(0))
                clearTimeout(timer);
            if (this.tapLit !== null && !this.held.has(this.tapLit))
                this.light([this.tapLit], false);
            this.tapLit = null;
            for (const cell of this.root.querySelectorAll('.tl-bg-cell.tl-bg-lit')) {
                cell.classList.remove('tl-bg-lit');
            }
        }
        ripple(x, y) {
            const ring = element('div', 'tl-bg-ripple');
            ring.style.left = `${fixed(x)}px`;
            ring.style.top = `${fixed(y)}px`;
            this.overlay.append(ring);
            setTimeout(() => {
                ring.remove();
            }, RIPPLE_MS);
        }
    }
    LessonComponents.register('beat-grid', {
        interfaces: ['point', 'count', 'meter', 'set', 'play'],
        create: (host, input, environment) => new BeatGrid(host, input, environment),
    });
}
