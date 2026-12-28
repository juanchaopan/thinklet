"use strict";
// Contour: a strip of warm paper that draws a few notes as a line of steps.
// Time runs left to right, each note as long as its value; height goes by
// letter, one row per scale step, so a note one letter higher sits one row up
// regardless of sharps or flats. A dashed line marks the row of a reference
// note, and rows carry their letters on the left. Notes drop in one by one
// sounding as they land, a violet line traces through them from left to
// right, and the group plays at its own tempo. Any shape given in `shapes`
// can be laid under the notes as a broad amber ribbon stretched to the same
// length, showing at a glance where the notes follow or leave it.
//
// In a lecture a tap or Enter on a note sounds it on the piano and emits
// point.tap {item: index}; the left and right arrow keys walk the notes. In a
// practice nothing sounds and taps do nothing but the press sound.
//
// Width is fluid: horizontal positions are percentages so resizing needs no
// redraw. `fit(view)` lowers the row height to fit the given height down to
// MIN_ROW_PX.
//
// Inputs: notes [{pitch, len}] (len in crotchets), main (reference pitch),
// shapes {id: {name, steps: [[step, len]...]}}, grid (crotchets per dotted
// vertical line), tempo (seconds per crotchet, default 0.9).
// Interfaces: point, trace, play.
//   point.highlight [index]          lights those notes
//   point.label {index | line: text} writes words over notes, or names the reference row
//   point.clear                      clears highlights and labels
//   trace.draw                       drops notes, traces line, plays group; settles when heard
//   trace.ghost id | null            lays a shape under the notes or removes it
//   play.run                         plays the notes in tempo, lighting each as it sounds
//   play.stop                        stops playback or drawing
// Events: point.tap {item: index} (lectures only).
// State: {drawn, ghost, lit, labels}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const LETTERS = 'CDEFGAB';
    const SEMIS = [0, 2, 4, 5, 7, 9, 11];
    const PITCH = /^([A-Ga-g])(𝄫|𝄪|♯|♭|♮|##|bb|#|b|x)?(-?\d+)$/u;
    const PRETTY = {
        '##': '𝄪',
        x: '𝄪',
        '#': '♯',
        bb: '𝄫',
        b: '♭',
    };
    const ROW_PX = 30;
    const MIN_ROW_PX = 18;
    const BAR_SHARE = 0.46;
    const PAD_PX = 64;
    const DROP_MS = 430;
    const LINE_MS = 720;
    const GHOST_MS = 760;
    const LABEL_MS = 450;
    const SPAN = 1000;
    const DEFAULT_TEMPO = 0.9;
    const FALLBACK_PITCH = { letter: 'C', place: 28, midi: 60 };
    const ARROWS = { ArrowRight: 1, ArrowLeft: -1 };
    const util = LessonComponents.util;
    const { element, shape, text, record } = TeachPaper;
    const accidentalShift = (sign) => {
        switch (sign) {
            case '𝄫':
            case 'bb':
                return -2;
            case '♭':
            case 'b':
                return -1;
            case '♯':
            case '#':
                return 1;
            case '𝄪':
            case '##':
            case 'x':
                return 2;
            default:
                return 0;
        }
    };
    const parsePitch = (value) => {
        const found = PITCH.exec(text(value).trim());
        if (found === null)
            return null;
        const letter = (found.at(1) ?? 'C').toUpperCase();
        const index = LETTERS.indexOf(letter);
        const octave = Number(found.at(3));
        return {
            letter,
            place: octave * 7 + index,
            midi: 12 * (octave + 1) + (SEMIS[index] ?? 0) + accidentalShift(found.at(2) ?? ''),
        };
    };
    /** Formats ASCII accidentals into musical symbols for accessible names. */
    const prettyPitch = (pitch) => {
        const found = PITCH.exec(pitch.trim());
        if (found === null)
            return pitch;
        const sign = found.at(2) ?? '';
        return `${(found.at(1) ?? '').toUpperCase()}${PRETTY[sign] ?? sign}${found.at(3) ?? ''}`;
    };
    const shapesOf = (value) => {
        const out = {};
        for (const [id, raw] of Object.entries(record(value))) {
            const def = record(raw);
            const steps = util.list(def['steps']).map((pair) => {
                const list = util.list(pair);
                return [Number(list.at(0)) || 0, Number(list.at(1)) || 0];
            });
            out[id] = { name: text(def['name']), steps };
        }
        return out;
    };
    const inputOf = (value) => {
        const input = record(value);
        const rawNotes = util.list(input['notes']);
        const firstPitch = parsePitch(record(rawNotes.at(0))['pitch']);
        const main = parsePitch(input['main']) ?? firstPitch ?? FALLBACK_PITCH;
        let at = 0;
        const notes = rawNotes.map((raw) => {
            const item = record(raw);
            const pitch = text(item['pitch']);
            const parsed = parsePitch(pitch) ?? main;
            const len = Number(item['len']) || 0.25;
            const note = {
                pitch,
                midi: parsed.midi,
                step: parsed.place - main.place,
                start: at,
                len,
            };
            at += len;
            return note;
        });
        const shapes = shapesOf(input['shapes']);
        const steps = [
            ...notes.map((n) => n.step),
            ...Object.values(shapes).flatMap((s) => s.steps.map(([step]) => step)),
        ];
        const tempo = Number(input['tempo']);
        const grid = Number(input['grid']);
        return {
            notes,
            main,
            total: at > 0 ? at : 1,
            hi: Math.max(2, ...steps),
            lo: Math.min(-2, ...steps),
            shapes,
            grid: grid > 0 ? grid : 0,
            tempo: tempo > 0 ? tempo : DEFAULT_TEMPO,
        };
    };
    const blank = () => ({ drawn: false, ghost: null, lit: [], labels: {} });
    class Contour extends LessonComponents.Base {
        input;
        lecture;
        root = element('div', 'tl-ct tl-sheet tl-grain');
        keyText = element('span', 'tl-ct-key-text');
        shapeName = element('span', 'tl-ct-shape-name');
        letters = element('div', 'tl-ct-letters');
        plot = element('div', 'tl-ct-plot');
        bars = [];
        traceEl = null;
        ghostEl = null;
        ghostPath = null;
        row = ROW_PX;
        state = blank();
        timers = [];
        voices = [];
        settle = null;
        commands = {
            'point.highlight': (value) => {
                this.state.lit = util.list(value).map(Number);
                this.paint(false);
            },
            'point.label': (value, hurry) => {
                this.state.labels = { ...this.state.labels, ...TeachPaper.words(value) };
                this.paint(false);
                return hurry ? undefined : util.sleep(LABEL_MS);
            },
            'point.clear': () => {
                this.state.lit = [];
                this.state.labels = {};
                this.paint(false);
            },
            'trace.draw': (_value, hurry) => this.draw(hurry),
            'trace.ghost': (value, hurry) => this.ghost(value === undefined ? null : value, hurry),
            'play.run': (_value, hurry) => (hurry || !this.lecture ? undefined : this.playRun()),
            'play.stop': () => {
                this.stop();
            },
        };
        call = TeachPaper.commands('contour', this.commands);
        constructor(holder, input, environment) {
            super();
            this.lecture = environment['mode'] !== 'practice';
            this.input = inputOf(input);
            this.mount(holder);
            this.render();
        }
        fit(view) {
            const given = TeachPaper.view(view);
            const rows = this.input.hi - this.input.lo + 1;
            let row = ROW_PX;
            if (given !== null)
                row = Math.min(row, (given.height - PAD_PX) / rows);
            row = Math.max(MIN_ROW_PX, Math.floor(row));
            if (row === this.row)
                return null;
            this.row = row;
            this.render();
            return null;
        }
        getState() {
            return util.clone(this.state);
        }
        setState(state) {
            const given = record(util.clone(state));
            this.stop();
            const ghost = text(given['ghost']);
            this.state = {
                drawn: given['drawn'] === true,
                ghost: ghost !== '' && Object.hasOwn(this.input.shapes, ghost) ? ghost : null,
                lit: util.list(given['lit']).map(Number),
                labels: TeachPaper.words(given['labels']),
            };
            this.paint(true);
            TeachPaper.hold(this.root);
        }
        stop() {
            for (const bar of this.bars)
                bar.classList.remove('tl-ct-sounding');
            for (const voice of this.voices.splice(0))
                voice.stop();
            for (const timer of this.timers.splice(0))
                clearTimeout(timer);
            this.finish();
        }
        finish() {
            const done = this.settle;
            this.settle = null;
            done?.();
        }
        // ---------- Building & rendering ----------
        mount(holder) {
            const head = element('div', 'tl-ct-head');
            const key = element('span', 'tl-ct-key');
            const keyLine = element('span', 'tl-ct-key-line');
            keyLine.setAttribute('aria-hidden', 'true');
            key.append(keyLine, this.keyText);
            this.shapeName.setAttribute('aria-live', 'polite');
            head.append(key, this.shapeName);
            this.letters.setAttribute('aria-hidden', 'true');
            const body = element('div', 'tl-ct-body');
            body.append(this.letters, this.plot);
            this.root.append(head, body);
            TeachPaper.mount(holder, this.root);
            this.plot.addEventListener('click', (event) => {
                if (!this.lecture)
                    return;
                const target = event.target;
                const bar = target instanceof Element ? target.closest('.tl-ct-note') : null;
                if (bar !== null)
                    this.tap(Number(bar.dataset['i']));
            });
            if (this.lecture) {
                TeachPaper.keyboard(this.root, (event) => {
                    this.onKey(event);
                });
            }
        }
        onKey(event) {
            const target = event.target;
            const current = target instanceof HTMLElement ? target.closest('.tl-ct-note') : null;
            if (current === null)
                return;
            const index = Number(current.dataset['i']);
            const step = ARROWS[event.key];
            if (step !== undefined) {
                event.preventDefault();
                const nextIndex = index + step;
                if (nextIndex < 0 || nextIndex >= this.bars.length)
                    return;
                const next = this.bars.at(nextIndex);
                if (next === undefined)
                    return;
                current.tabIndex = -1;
                next.tabIndex = 0;
                next.focus({ preventScroll: true });
                this.tap(nextIndex);
            }
            else if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                this.tap(index);
            }
        }
        tap(index) {
            const note = this.input.notes.at(index);
            if (note === undefined)
                return;
            this.sound(note, 0, 0.5);
            this.emit({ name: 'point.tap', item: index });
        }
        x(time) {
            return (time / this.input.total) * 100;
        }
        y(step) {
            return (this.input.hi - step + 0.5) * this.row;
        }
        letterAt(step) {
            const place = this.input.main.place + step;
            return LETTERS.charAt(((place % 7) + 7) % 7);
        }
        pathOf(pairs) {
            const sum = pairs.reduce((acc, [, len]) => acc + len, 0) || 1;
            let at = 0;
            return pairs
                .map(([step, len], index) => {
                const x0 = ((at / sum) * SPAN).toFixed(1);
                at += len;
                const x1 = ((at / sum) * SPAN).toFixed(1);
                const y = this.y(step).toFixed(1);
                return `${index > 0 ? ' L' : 'M'}${x0} ${y} L${x1} ${y}`;
            })
                .join('');
        }
        render() {
            const { hi, lo, grid, total, notes } = this.input;
            const height = (hi - lo + 1) * this.row;
            const barH = Math.round(this.row * BAR_SHARE);
            this.root.style.setProperty('--tl-ct-row', `${String(this.row)}px`);
            this.plot.style.height = `${String(height)}px`;
            this.letters.style.height = `${String(height)}px`;
            this.letters.replaceChildren();
            this.plot.replaceChildren();
            for (let s = hi; s >= lo; s--)
                this.addRow(s);
            if (grid > 0) {
                for (let t = grid; t < total - 1e-6; t += grid) {
                    const tick = element('div', 'tl-ct-tick');
                    tick.style.left = `${String(this.x(t))}%`;
                    this.plot.append(tick);
                }
            }
            this.ghostPath = shape('path');
            this.ghostEl = this.svgLayer('tl-ct-draw tl-ct-ghost', height, this.ghostPath);
            this.plot.append(this.ghostEl);
            this.bars = notes.map((note, index) => this.addNote(note, index, barH));
            const tracePath = shape('path', {
                d: this.pathOf(notes.map((n) => [n.step, n.len])),
            });
            this.traceEl = this.svgLayer('tl-ct-draw tl-ct-trace', height, tracePath);
            this.plot.append(this.traceEl);
            this.paint(true);
        }
        addRow(step) {
            const top = (this.input.hi - step) * this.row;
            const mainClass = step === 0 ? ' tl-ct-main' : '';
            const line = element('div', `tl-ct-rowline${mainClass}`);
            line.style.top = `${String(top + this.row / 2)}px`;
            this.plot.append(line);
            const letter = element('span', `tl-ct-letter${mainClass}`, this.letterAt(step));
            letter.style.top = `${String(top)}px`;
            letter.style.height = `${String(this.row)}px`;
            this.letters.append(letter);
        }
        svgLayer(className, height, path) {
            const svg = shape('svg', {
                class: className,
                viewBox: `0 0 ${String(SPAN)} ${String(height)}`,
                preserveAspectRatio: 'none',
                'aria-hidden': 'true',
            });
            svg.append(path);
            return svg;
        }
        addNote(note, index, barH) {
            const button = element('button', 'tl-ct-note');
            button.type = 'button';
            button.tabIndex = this.lecture && index === 0 ? 0 : -1;
            button.dataset['i'] = String(index);
            button.setAttribute('aria-label', prettyPitch(note.pitch));
            button.style.left = `${String(this.x(note.start))}%`;
            button.style.width = `${String(this.x(note.len))}%`;
            button.style.top = `${String(this.y(note.step) - barH / 2)}px`;
            button.style.height = `${String(barH)}px`;
            button.append(element('span', 'tl-ct-bar'), element('span', 'tl-ct-word'));
            this.plot.append(button);
            return button;
        }
        // ---------- Painting & animation ----------
        paint(instant) {
            if (instant)
                this.root.classList.add('tl-still');
            this.bars.forEach((bar, index) => {
                bar.classList.toggle('tl-ct-in', this.state.drawn);
                bar.classList.toggle('tl-ct-lit', this.state.lit.includes(index));
                const word = this.state.labels[String(index)] ?? '';
                const wordEl = bar.querySelector('.tl-ct-word');
                if (wordEl !== null)
                    wordEl.textContent = word;
                bar.classList.toggle('tl-ct-worded', word !== '');
            });
            this.traceEl?.classList.toggle('tl-ct-shown', this.state.drawn);
            const line = this.state.labels['line'] ?? '';
            this.keyText.textContent = line;
            this.root.classList.toggle('tl-ct-has-line', line !== '');
            this.paintGhost();
            if (instant) {
                this.root.getBoundingClientRect();
                this.root.classList.remove('tl-still');
            }
        }
        paintGhost() {
            const activeShape = this.state.ghost === null ? undefined : this.input.shapes[this.state.ghost];
            if (activeShape !== undefined && this.ghostPath !== null) {
                this.ghostPath.setAttribute('d', this.pathOf(activeShape.steps));
            }
            this.ghostEl?.classList.toggle('tl-ct-shown', activeShape !== undefined);
            this.shapeName.textContent = activeShape?.name ?? '';
            this.root.classList.toggle('tl-ct-ghosted', activeShape !== undefined);
        }
        later(ms, run) {
            const id = setTimeout(() => {
                this.timers = this.timers.filter((timer) => timer !== id);
                run();
            }, ms);
            this.timers.push(id);
        }
        sound(note, delay, duration) {
            if (!this.lecture)
                return;
            this.voices.push(Piano.play(note.midi, delay, duration));
        }
        wait(ms) {
            return new Promise((resolve) => {
                this.settle = resolve;
                this.later(ms, () => {
                    this.finish();
                });
            });
        }
        draw(hurry) {
            this.stop();
            if (hurry || TeachPaper.still()) {
                this.state.drawn = true;
                this.paint(true);
                return undefined;
            }
            this.state.drawn = false;
            this.paint(true);
            this.state.drawn = true;
            this.bars.forEach((bar, index) => {
                this.later(index * DROP_MS, () => {
                    bar.classList.add('tl-ct-in');
                    const note = this.input.notes.at(index);
                    if (note !== undefined)
                        this.sound(note, 0.08, 0.4);
                });
            });
            const lineAt = this.bars.length * DROP_MS + 120;
            this.later(lineAt, () => {
                this.traceEl?.classList.add('tl-ct-shown');
            });
            const playAt = lineAt + LINE_MS + 250;
            this.later(playAt, () => {
                this.schedulePlay();
            });
            return this.wait(playAt + this.playMs() + 200);
        }
        playMs() {
            return Math.round(this.input.total * this.input.tempo * 1000) + 350;
        }
        playRun() {
            this.stop();
            this.schedulePlay();
            return this.wait(this.playMs());
        }
        schedulePlay() {
            const tempo = this.input.tempo;
            this.input.notes.forEach((note, index) => {
                this.sound(note, note.start * tempo, Math.max(0.12, note.len * tempo));
                this.later(note.start * tempo * 1000, () => {
                    this.bars.at(index)?.classList.add('tl-ct-sounding');
                });
                this.later((note.start + note.len) * tempo * 1000, () => {
                    this.bars.at(index)?.classList.remove('tl-ct-sounding');
                });
            });
        }
        ghost(value, hurry) {
            const id = text(value);
            this.state.ghost = id !== '' && Object.hasOwn(this.input.shapes, id) ? id : null;
            const quick = hurry || TeachPaper.still();
            if (this.state.ghost !== null && !quick) {
                this.root.classList.add('tl-still');
                this.ghostEl?.classList.remove('tl-ct-shown');
                this.root.getBoundingClientRect();
                this.root.classList.remove('tl-still');
            }
            this.paint(quick);
            return this.state.ghost !== null && !quick ? util.sleep(GHOST_MS) : undefined;
        }
    }
    LessonComponents.register('contour', {
        interfaces: ['point', 'trace', 'play'],
        fluid: true,
        create: (host, input, environment) => new Contour(host, input, environment),
    });
}
