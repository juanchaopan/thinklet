"use strict";
// Teach paper (placed nowhere by itself): the look and shared helpers that
// teach and music tools build from, as the stage glass is for stage controls.
// A tool names "teach-paper" in its manifest's needs and supplies only what
// is specific to itself. Its stylesheet (teach-paper.css, class prefix tl-)
// holds the warm paper surface, ink, accent and wrong colours, cover, and
// theme tokens. Its script sets the global TeachPaper (teach-paper-api.d.ts):
// mounting, command dispatch, view normalisation, keyboard focus ring, inline
// accidental glyphs from the score library, SVG helpers, off-screen stave
// measurement, short staves, pitch/key/ornament tables and playback expansion,
// covers, seals, badges, press/ripple effects, instant state restore, and
// pointer hit testing.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    /** Diatonic letters from C and their semitone offsets above C. */
    const LETTERS = 'CDEFGAB';
    const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
    /**
     * Accidentals by the score library's name: semitone shift and printed sign,
     * ordered to match the five notes drawn in GLYPH_TUNE.
     */
    const ACCIDENTAL_INFO = {
        sharp: [1, '♯'],
        flat: [-1, '♭'],
        natural: [0, '♮'],
        dblsharp: [2, '𝄪'],
        dblflat: [-2, '𝄫'],
    };
    /** Printed accidentals mapped to their semitone shift. */
    const GLYPH_SHIFTS = Object.fromEntries(Object.values(ACCIDENTAL_INFO)
        .filter((entry) => entry !== undefined)
        .map(([shift, sign]) => [sign, shift]));
    /** ASCII and printed accidentals recognised in written note names such as Bb3 or F#2. */
    const NAME_SHIFTS = {
        ...GLYPH_SHIFTS,
        '#': 1,
        b: -1,
    };
    const ACCIDENTAL = /(♯|♭|♮|𝄪|𝄫)/u;
    const HAN_CHAR = /[\u4e00-\u9fff]/;
    const PITCH_NAME = /^([A-Ga-g])(#|b|♯|♭|♮|𝄪|𝄫)?(-?\d)$/u;
    /** Score-library ornament decoration names mapped to their canonical kind. */
    const ORNAMENTS = {
        trill: 'trill',
        turn: 'turn',
        uppermordent: 'upper-mordent',
        pralltriller: 'upper-mordent',
        lowermordent: 'lower-mordent',
        mordent: 'lower-mordent',
    };
    /** Timing constants (in seconds) for ornament and grace-note playback outlines. */
    const FIT_NOTE_S = 0.9;
    const FIT_SHAKE_S = 0.085;
    const FIT_LEAST_S = 0.05;
    const CRUSH_S = 0.06;
    const LEAN_S = 0.45;
    const TURN_STEP_S = 0.14;
    const TURN_END_S = 0.8;
    const TRILL_END_S = 0.7;
    const TRILL_SHAKES = 12;
    /** A tune of the five accidentals on a one-line stave, from which their glyphs are taken. */
    const GLYPH_TUNE = 'X:1\nL:1/4\nK:C clef=none stafflines=1\nV:1 stem=up\n^B _B =B ^^B __B|';
    /** A glyph's size against the text around it, and the band of the stave it is cut from. */
    const GLYPH_EM = 0.034;
    const GLYPH_BAND = 14;
    const SVG = 'http://www.w3.org/2000/svg';
    const SEALS = {
        right: '<path d="M3.5 8.5l3 3L12.5 5"/>',
        wrong: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
    };
    /** Marks that draw, pop or ink themselves in; a state drawn at once takes them off. */
    const ENTRANCES = ['tl-draw', 'tl-pop', 'tl-write', 'tl-inked'];
    const RIPPLE_MS = 600;
    /** How long a cover takes to slide off what it hid. */
    const COVER_MS = 480;
    /** A box off the screen for a tune drawn only to be measured; it is this much wider than the stave. */
    const OFF_SCREEN = 'position: absolute; left: -9999px; top: 0; visibility: hidden';
    const OFF_SCREEN_ROOM = 100;
    const STAFF_OFF_SCREEN = 'position: absolute; left: -9999px; top: 0; width: 700px; visibility: hidden';
    /** The class that shows the keyboard's focus ring on a tool. */
    const KEYBOARD = 'tl-kbd';
    /** What a stave of signs leaves out: the notes and their ledger lines. */
    const NOT_SIGNS = '.abcjs-notehead, .abcjs-ledger, .abcjs-stem, .abcjs-flag';
    const STAVE_LINES = / abcjs-staff | abcjs-top-line /;
    let glyphs = null;
    const util = LessonComponents.util;
    /** Whether the optional score library component (base/abcjs) has been loaded on the page. */
    const hasAbcjs = () => globalThis.ABCJS !== undefined;
    const text = (value) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    const record = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value
        : {};
    const words = (value) => Object.fromEntries(Object.entries(record(value)).map(([key, said]) => [key, text(said)]));
    /** An element with its classes (a space between two) and, given, the words it says. */
    const element = (tag, classes = '', said) => {
        const made = document.createElement(tag);
        made.classList.add(...classes.split(' ').filter(Boolean));
        if (said !== undefined)
            made.append(said);
        return made;
    };
    /** An SVG element with its attributes. */
    const shape = (tag, attributes = {}) => {
        const made = document.createElementNS(SVG, tag);
        for (const [name, value] of Object.entries(attributes))
            made.setAttribute(name, String(value));
        return made;
    };
    const drawing = (into, markup, viewBox) => {
        into.innerHTML = `<svg viewBox="${viewBox}" aria-hidden="true">${markup}</svg>`;
    };
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    /** A tune drawn off the screen at a stave width, read while it is there, then taken away. */
    const offScreen = (abc, width, read) => {
        const box = element('div');
        box.style.cssText = OFF_SCREEN;
        box.style.width = `${String(width + OFF_SCREEN_ROOM)}px`;
        document.body.append(box);
        ABCJS.renderAbc(box, abc, { add_classes: true, staffwidth: width });
        const line = box.querySelector('.abcjs-top-line')?.getBBox();
        const found = read(box, line === undefined ? 0 : line.y + line.height / 2);
        box.remove();
        return found;
    };
    /** The glyph path of one accidental the library drew: the one path of its note without a class. */
    const glyphOf = (note) => {
        const path = [...note.querySelectorAll('path')].find((one) => !one.hasAttribute('class'));
        if (path === undefined)
            return null;
        const box = path.getBBox();
        return { path: path.getAttribute('d') ?? '', x: box.x, width: box.width };
    };
    /**
     * The accidentals as the score library draws them, so a flat in words is
     * the same shape as a flat on a score; drawn once, off the screen.
     */
    const glyphsOf = () => {
        glyphs ??= offScreen(GLYPH_TUNE, 800, (box, line) => {
            const moves = Object.values(GLYPH_SHIFTS);
            const shapes = new Map();
            box.querySelectorAll('.abcjs-note').forEach((note, index) => {
                const glyph = glyphOf(note);
                const move = moves.at(index);
                if (glyph !== null && move !== undefined)
                    shapes.set(move, glyph);
            });
            return { line, shapes };
        });
        return glyphs;
    };
    /** One accidental as a small drawing sized in em, so it follows the words around it. */
    const accidental = (sign) => {
        if (!hasAbcjs())
            return document.createTextNode(sign);
        const { line, shapes } = glyphsOf();
        const glyph = shapes.get(GLYPH_SHIFTS[sign] ?? Number.NaN);
        if (glyph === undefined)
            return document.createTextNode(sign);
        const width = glyph.width + 1;
        const svg = shape('svg', {
            class: 'tl-acc',
            'aria-hidden': 'true',
            viewBox: `${String(glyph.x - 0.5)} ${String(line - GLYPH_BAND)} ${String(width)} ${String(GLYPH_BAND * 2)}`,
        });
        svg.style.width = `${(width * GLYPH_EM).toFixed(3)}em`;
        svg.style.height = `${(GLYPH_BAND * 2 * GLYPH_EM).toFixed(3)}em`;
        svg.style.verticalAlign = `${(0.33 - GLYPH_BAND * GLYPH_EM).toFixed(3)}em`;
        svg.append(shape('path', { d: glyph.path }));
        return svg;
    };
    const writePlain = (into, said) => {
        for (const piece of said.split(ACCIDENTAL)) {
            if (piece === '')
                continue;
            into.append(piece in GLYPH_SHIFTS ? accidental(piece) : document.createTextNode(piece));
        }
    };
    const write = (into, said) => {
        const math = globalThis.LessonKatex;
        if (math !== undefined && said.includes('$')) {
            math.renderRichText(into, said, writePlain);
            return;
        }
        writePlain(into, said);
    };
    const mathNode = (tex) => {
        const math = globalThis.LessonKatex;
        return math === undefined ? document.createTextNode(tex) : math.renderToNode(tex, false);
    };
    const writeMath = (into, content) => {
        if (content === undefined || content === null || content === '')
            return;
        if (typeof content === 'object') {
            const obj = record(content);
            const tex = text(obj['tex']);
            if (tex !== '') {
                into.append(mathNode(tex));
                return;
            }
            const plain = text(obj['text']);
            if (plain !== '')
                write(into, plain);
            return;
        }
        const said = text(content);
        if (said === '')
            return;
        if (said.includes('$') || HAN_CHAR.test(said))
            write(into, said);
        else
            into.append(mathNode(said));
    };
    // ---------- Pitches and ornaments ----------
    /** Key-signature accidentals by uppercase letter, omitting cancellation naturals. */
    const signsOf = (signature) => {
        const key = {};
        for (const sign of util.list(record(signature)['accidentals'])) {
            const { note, acc } = record(sign);
            if (acc !== 'natural')
                key[text(note).toUpperCase()] = text(acc);
        }
        return key;
    };
    const keyOf = (tune) => {
        try {
            return signsOf(tune.getKeySignature());
        }
        catch {
            // A tune without a key signature leaves every letter as it is.
            return {};
        }
    };
    const pitchOf = (pitch, key, bar) => {
        const step = pitch.pitch;
        const degree = ((step % 7) + 7) % 7;
        const letter = LETTERS.charAt(degree);
        const slot = `${letter}${String(step)}`;
        if (bar !== undefined && pitch.accidental !== undefined)
            bar[slot] = pitch.accidental;
        const written = pitch.accidental ?? bar?.[slot] ?? key[letter] ?? '';
        const [shift, sign] = ACCIDENTAL_INFO[written] ?? [0, ''];
        const octave = Math.floor(step / 7);
        const midi = 60 + 12 * octave + (SEMITONES.at(degree) ?? 0) + shift;
        return { step, midi, name: `${letter}${sign}${String(4 + octave)}` };
    };
    const midiOf = (pitch, bar, key) => pitchOf(pitch, key, bar).midi;
    const midiOfName = (name) => {
        const found = PITCH_NAME.exec(name.trim());
        if (found === null)
            return null;
        const [, letter = '', sign = '', octave = ''] = found;
        const degree = LETTERS.indexOf(letter.toUpperCase());
        if (degree < 0)
            return null;
        return 12 * (Number(octave) + 1) + (SEMITONES.at(degree) ?? 0) + (NAME_SHIFTS[sign] ?? 0);
    };
    /** A note's grace notes, each resolved in `key` without modifying bar accidentals. */
    const gracesOf = (item, key) => util.list(record(item)['gracenotes']).map((one) => {
        const grace = record(one);
        const written = grace['accidental'];
        const pitch = {
            pitch: Number(grace['pitch']) || 0,
            ...(typeof written === 'string' ? { accidental: written } : {}),
        };
        return { midi: pitchOf(pitch, key).midi, crushed: grace['acciaccatura'] === true };
    });
    /** A note's recognised ornament decoration name, or null when none is present. */
    const ornamentOf = (item) => util
        .list(record(item)['decoration'])
        .map(text)
        .find((name) => name in ORNAMENTS) ?? null;
    /** Standard-duration outline of an ornament before fitting to a host note's duration. */
    const fitOrnamentOutline = (kind, note) => {
        const main = note.midis.at(0) ?? 0;
        if (kind === 'trill') {
            const shakes = Array.from({ length: TRILL_SHAKES }, (_, i) => [
                i % 2 === 1 ? note.up : main,
                FIT_SHAKE_S,
            ]);
            return [...shakes, [main, TRILL_END_S]];
        }
        if (kind === 'turn') {
            return [
                [note.up, TURN_STEP_S],
                [main, TURN_STEP_S],
                [note.down, TURN_STEP_S],
                [main, TURN_END_S],
            ];
        }
        const neighbour = kind === 'upper-mordent' ? note.up : note.down;
        return [
            [main, FIT_SHAKE_S],
            [neighbour, FIT_SHAKE_S],
            [main, FIT_NOTE_S],
        ];
    };
    /** Standard-duration outline of a note's ornament or grace note, or null for a plain note. */
    const realiseOutline = (note) => {
        const kind = note.ornament === null ? undefined : ORNAMENTS[note.ornament];
        if (kind !== undefined)
            return fitOrnamentOutline(kind, note);
        const grace = note.graces.at(0);
        if (grace === undefined)
            return null;
        const main = note.midis.at(0) ?? 0;
        return grace.crushed
            ? [
                [grace.midi, CRUSH_S],
                [main, FIT_NOTE_S],
            ]
            : [
                [grace.midi, LEAN_S],
                [main, LEAN_S],
            ];
    };
    /** Compresses an outline proportionally when it exceeds the host note, holding the tail to the end. */
    const fitSoundings = (played, length) => {
        const total = played.reduce((sum, [, span]) => sum + span, 0);
        const scale = Math.min(1, length / total);
        const before = played.slice(0, -1).map(([midi, span]) => [midi, span * scale]);
        const used = before.reduce((sum, [, span]) => sum + span, 0);
        const last = played.at(-1);
        return last === undefined
            ? before
            : [...before, [last[0], Math.max(FIT_LEAST_S, length - used)]];
    };
    /** Converts sequential [midi, duration] pairs into timed steps starting at `at`. */
    const sequenceSoundings = (played, at) => {
        let time = at;
        return played.map(([midi, length]) => {
            const step = { midis: [midi], at: time, length };
            time += length;
            return step;
        });
    };
    /** Expands an ornament in regular semiquavers of `beat`, ending on the host chord. */
    const semiquaverOrnament = (kind, note, timing, make) => {
        const { at, length, beat } = timing;
        const unit = Math.min(beat / 4, length / 4);
        const first = note.midis.at(0) ?? 0;
        if (kind === 'trill') {
            const half = unit / 2;
            const shakes = Math.max(0, Math.floor((length - unit) / half));
            const steps = Array.from({ length: shakes }, (_, i) => make([i % 2 === 1 ? note.up : first], at + i * half, half));
            return [...steps, make(note.midis, at + shakes * half, length - shakes * half)];
        }
        if (kind === 'turn') {
            const quarter = length / 4;
            return [note.up, first, note.down]
                .map((midi, i) => make([midi], at + i * quarter, quarter))
                .concat(make(note.midis, at + 3 * quarter, quarter));
        }
        const neighbour = kind === 'upper-mordent' ? note.up : note.down;
        return [
            make([first], at, unit),
            make([neighbour], at + unit, unit),
            make(note.midis, at + 2 * unit, length - 2 * unit),
        ];
    };
    /** Expands a grace note (crushed before `at`, or leaned for half of `length`) or plain note. */
    const semiquaverGrace = (note, timing, make) => {
        const { at, length } = timing;
        const grace = note.graces.at(0);
        if (grace === undefined)
            return [make(note.midis, at, length)];
        if (grace.crushed) {
            return [make([grace.midi], Math.max(0, at - CRUSH_S), CRUSH_S), make(note.midis, at, length)];
        }
        return [make([grace.midi], at, length / 2), make(note.midis, at + length / 2, length / 2)];
    };
    const playSteps = (note, timing) => {
        if (timing.mode === 'semiquaver') {
            const make = (midis, start, span) => ({
                midis,
                at: start,
                length: Math.max(CRUSH_S, span),
            });
            const kind = note.ornament === null ? undefined : ORNAMENTS[note.ornament];
            return kind === undefined
                ? semiquaverGrace(note, timing, make)
                : semiquaverOrnament(kind, note, timing, make);
        }
        const outline = realiseOutline(note);
        if (outline === null) {
            return [{ midis: note.midis, at: timing.at, length: timing.length ?? FIT_NOTE_S }];
        }
        const played = timing.length === null ? outline : fitSoundings(outline, timing.length);
        return sequenceSoundings(played, timing.at);
    };
    // ---------- A short stave ----------
    /** ABC as a whole tune: its header lines with a default length, K: last, then the music. */
    const tuneOf = (abc) => {
        const head = [];
        const body = [];
        let key = 'K:C';
        for (const line of abc.split('\n')) {
            if (line.startsWith('K:'))
                key = line;
            else if (/^[A-Za-z]:/.test(line))
                head.push(line);
            else
                body.push(line);
        }
        if (!head.some((line) => line.startsWith('L:')))
            head.push('L:1/4');
        return ['X:1', ...head, key, ...body].join('\n');
    };
    /** What the library drew of a note, to light while it sounds. */
    const shapesOf = (item) => {
        const drawn = record(record(item)['abselem'])['elemset'];
        return util.list(drawn).filter((one) => one instanceof Element);
    };
    /** One note of a line, its first pitch's neighbours taken in the key. */
    const noteOf = (item, pitches, place, keys) => {
        const first = pitches[0]?.pitch ?? 0;
        return {
            ...place,
            shapes: shapesOf(item),
            midis: pitches.map((pitch) => midiOf(pitch, keys.bar, keys.key)),
            up: pitchOf({ pitch: first + 1 }, keys.key).midi,
            down: pitchOf({ pitch: first - 1 }, keys.key).midi,
            graces: gracesOf(item, keys.key),
            ornament: ornamentOf(item),
        };
    };
    /** The notes of one line of a tune, each with its onset after `from`; returns where the line ends. */
    const lineNotes = (items, from, key, into) => {
        let at = from;
        let bar = {};
        for (const item of items) {
            if (item.el_type === 'bar')
                bar = {};
            if (item.el_type !== 'note')
                continue;
            const pitches = item.rest === undefined ? (item.pitches ?? []) : [];
            if (pitches.length > 0) {
                into.push(noteOf(item, pitches, { at, length: item.duration }, { bar, key }));
            }
            at += item.duration;
        }
        return at;
    };
    /** A tune's notes in order, with their onsets and pitches. */
    const notesOf = (tune) => {
        if (tune === undefined)
            return [];
        const key = keyOf(tune);
        const notes = [];
        let at = 0;
        for (const line of tune.lines) {
            at = lineNotes(line.staff?.at(0)?.voices?.at(0) ?? [], at, key, notes);
        }
        return notes;
    };
    /** How far right anything but the bare stave lines is drawn. */
    const rightOf = (svg) => {
        let right = 0;
        for (const one of svg.querySelectorAll('path, text')) {
            const parent = one.parentElement?.getAttribute('class') ?? '';
            if (STAVE_LINES.test(` ${one.getAttribute('class') ?? ''} ${parent} `))
                continue;
            const box = one.getBBox();
            if (box.width > 0 || box.height > 0)
                right = Math.max(right, box.x + box.width);
        }
        return right;
    };
    const staff = (holder, abc, signs = false) => {
        if (!hasAbcjs())
            return null;
        const box = element('div');
        box.style.cssText = STAFF_OFF_SCREEN;
        document.body.append(box);
        const tunes = ABCJS.renderAbc(box, tuneOf(abc), {
            add_classes: true,
            staffwidth: 560,
            paddingleft: 0,
            paddingright: 0,
            paddingtop: 0,
            paddingbottom: 0,
        });
        const svg = box.querySelector('svg');
        if (svg === null) {
            box.remove();
            return null;
        }
        if (signs)
            for (const note of svg.querySelectorAll(NOT_SIGNS))
                note.remove();
        const all = svg.getBBox();
        const right = rightOf(svg);
        const top = Math.floor(all.y - 4);
        const height = Math.ceil(all.height + 8);
        for (const name of ['width', 'height', 'style'])
            svg.removeAttribute(name);
        svg.setAttribute('aria-hidden', 'true');
        holder.append(svg);
        box.remove();
        return { svg, right, top, height, notes: signs ? [] : notesOf(tunes.at(0)) };
    };
    // ---------- Marks ----------
    /** Starts an element's ink-in again. */
    const inkIn = (target) => {
        target.classList.remove('tl-inked');
        target.getBoundingClientRect();
        target.classList.add('tl-inked');
    };
    const cover = (on, hidden, animated) => {
        const laid = on.querySelector(':scope > .tl-cover');
        if (hidden) {
            if (laid !== null)
                return;
            const made = element('span', 'tl-cover');
            made.setAttribute('aria-hidden', 'true');
            made.append(element('span', 'tl-q', '?'));
            on.append(made);
            on.classList.add('tl-hidden');
            return;
        }
        if (laid === null)
            return;
        on.classList.remove('tl-hidden');
        if (!animated || still()) {
            laid.remove();
            return;
        }
        for (const shown of on.querySelectorAll(':scope > :not(.tl-cover)'))
            inkIn(shown);
        laid.classList.add('tl-off');
        setTimeout(() => {
            laid.remove();
        }, COVER_MS);
    };
    const hold = (host) => {
        host.classList.add('tl-still');
        for (const name of ENTRANCES) {
            for (const entered of host.querySelectorAll(`.${name}`))
                entered.classList.remove(name);
        }
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                host.classList.remove('tl-still');
            });
        });
    };
    /** Puts a mark of a kind on an element's corner in place of the one there, popping in when animated. */
    const corner = (on, kind, made, animated) => {
        on.querySelector(`:scope > .${kind}`)?.remove();
        if (made === null)
            return;
        made.classList.add(kind);
        if (animated)
            made.classList.add('tl-pop');
        made.setAttribute('aria-hidden', 'true');
        on.append(made);
    };
    const seal = (on, mark, animated) => {
        let made = null;
        if (mark !== null) {
            made = element('span', `tl-seal-${mark}`);
            drawing(made, SEALS[mark], '0 0 16 16');
        }
        corner(on, 'tl-seal', made, animated);
    };
    const badge = (on, said, animated) => {
        corner(on, 'tl-badge', said === null ? null : element('span', '', said), animated);
    };
    const sink = (target, milliseconds) => {
        target.classList.add('tl-down');
        setTimeout(() => {
            target.classList.remove('tl-down');
        }, milliseconds);
    };
    const ripple = (layer, x, y) => {
        const box = layer.getBoundingClientRect();
        const ring = element('div', 'tl-ripple');
        ring.style.left = `${x - box.left}px`;
        ring.style.top = `${y - box.top}px`;
        layer.append(ring);
        setTimeout(() => {
            ring.remove();
        }, RIPPLE_MS);
    };
    const nearest = (elements, x, y, reach) => {
        let best = null;
        let distance = Infinity;
        for (const one of elements) {
            const box = one.getBoundingClientRect();
            if (box.width === 0 && box.height === 0)
                continue;
            const across = Math.max(box.left - x, 0, x - box.right);
            const down = Math.max(box.top - y, 0, y - box.bottom);
            const away = Math.hypot(across, down);
            if (away < distance) {
                distance = away;
                best = one;
            }
        }
        return distance <= reach ? best : null;
    };
    const rect = (target) => {
        if (target === null || target === undefined)
            return null;
        const box = target.getBoundingClientRect();
        if (box.width === 0 && box.height === 0)
            return null;
        return { left: box.left, top: box.top, width: box.width, height: box.height };
    };
    const ui = (host) => {
        host.classList.add('tl-ui');
        Sound.pressable(host);
    };
    const mount = (holder, root) => {
        ui(holder);
        holder.append(root);
    };
    const commands = (tool, table) => (name, value, context, right) => {
        const command = table[name];
        if (command === undefined)
            throw new Error(`${tool}: ${name}`);
        return command(value, record(context)['hurry'] === true, right);
    };
    const view = (given) => given !== null && given.width > 0 && given.height > 0 ? { ...given } : null;
    const fitScale = (root, prop, limits, min) => {
        root.style.setProperty(prop, '1');
        const height = root.offsetHeight;
        if (limits !== null && height > limits.height) {
            root.style.setProperty(prop, Math.max(min, limits.height / height).toFixed(3));
        }
    };
    const onDetach = (root, clean) => {
        if (!root.isConnected) {
            clean();
            return;
        }
        queueMicrotask(() => {
            if (!root.isConnected)
                clean();
        });
    };
    const keyboard = (root, onKey) => {
        root.addEventListener('keydown', onKey);
        root.addEventListener('keyup', (event) => {
            if (event.key === 'Tab')
                root.classList.add(KEYBOARD);
        });
        root.addEventListener('pointerdown', () => {
            root.classList.remove(KEYBOARD);
        });
    };
    globalThis.TeachPaper = {
        ui,
        mount,
        commands,
        view,
        fitScale,
        onDetach,
        keyboard,
        element,
        shape,
        drawing,
        write,
        mathNode,
        writeMath,
        offScreen,
        staff,
        signsOf,
        keyOf,
        pitchOf,
        midiOf,
        midiOfName,
        gracesOf,
        ornamentOf,
        playSteps,
        cover,
        still,
        hold,
        seal,
        badge,
        sink,
        ripple,
        nearest,
        rect,
        text,
        record,
        words,
    };
    LessonComponents.register('teach-paper', {});
}
