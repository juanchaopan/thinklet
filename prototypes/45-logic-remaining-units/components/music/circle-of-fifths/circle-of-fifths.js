"use strict";
// Circle of fifths: twelve positions clockwise from C, each a fifth above the
// last. The outer ivory ring holds the major keys, the inner ring their
// relative minors, the wooden bezel the sharp or flat count, and the brass-
// rimmed hub the active key signature on a short stave.
//
// In a lecture a tap on a key or arrow navigation lights it, sounds its tonic
// triad on the piano, updates the hub signature and emits point.tap; tapping
// the hub replays the active key's triad. In a practice nothing sounds, no
// play button shows, and taps do nothing beyond the press sound.
//
// When a view (fit) is smaller than the dial's natural size, the whole dial
// shrinks down to MIN_DIAL. Below that it enters arc mode: the window clips
// just below the hub, fading the bottom edge, and the dial turns so the
// active key sits at 12 o'clock while every key name stays upright.
//
// Inputs: key ('C', 'Eb', 'E♭ major', 'c', 'g#', 'G♯ minor'), span (6 | 7),
// clef ('treble' | 'bass' | 'alto' | 'tenor'), words ({major, minor, none,
// sharps, flats}), playable, compact, caption.
// Interfaces: point, count, mask, set.
//   point.highlight [key] | {keys: [key]} | {pair: key}
//                             lights those keys and shows the first in the hub;
//                             with `pair`, frames that key and its relative
//   point.spotlight [key] | null
//                             dims every other position
//   point.label {key: text}   places a badge beside each named key
//   point.clear               clears marks and masks while keeping the clef
//   count.run {from, to}      walks a fifth a step, adding accidentals and
//                             sounding each triad; settles after the last step
//   mask.hide / mask.reveal what
//                             'major', 'minor', 'counts', 'signature' or keys
//   set.clef name             draws the hub's signature in another clef
// Events: point.tap {item, raw} (lectures only).
// State: {hl, spot, labels, walk, masked, clef}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const LETTERS = 'CDEFGAB';
    const NATURAL = [0, 2, 4, 5, 7, 9, 11];
    const SHARP_ORDER = 'FCGDAEB';
    const FLAT_ORDER = 'BEADGCF';
    const ACC_TEXT = { 1: '♯', [-1]: '♭' };
    const ACC_WORD = { 1: ' sharp', [-1]: ' flat' };
    const ACC_MARK = { 1: '#', [-1]: 'b' };
    const CLEFS = ['treble', 'bass', 'alto', 'tenor'];
    const RINGS = [
        ['major', 124, 164],
        ['minor', 86, 124],
    ];
    const WORDS = {
        major: 'Major keys',
        minor: 'relative minor keys',
        none: 'no sharps or flats',
        sharps: '{n} sharps',
        flats: '{n} flats',
    };
    const PLAY = '<path d="M6 3.5v13l11-6.5z"/>';
    const PAUSE = '<path d="M5 4h4v12H5zM11 4h4v12h-4z"/>';
    /** Radii in dial units (400 across): bezel, ring borders, hub, and label rings. */
    const R = {
        out: 186,
        bezel: 164,
        mid: 124,
        hub: 86,
        major: 144,
        minor: 105,
        count: 175,
    };
    const MIN_DIAL = { normal: 300, compact: 200 };
    const ARC_SHOW = (200 + R.hub + 6) / 400;
    const TAP_FADE_MS = 2000;
    const STEP_MS = 1100;
    const STEP_STILL_MS = 500;
    const SETTLE_MS = 1300;
    const REVEAL_MS = 500;
    const CLEF_MS = 400;
    const PRESS_MS = 200;
    const OFF_SCREEN = 'position:absolute;left:-9999px;top:0;width:400px;visibility:hidden;pointer-events:none';
    const util = LessonComponents.util;
    const { element, shape, text, record } = TeachPaper;
    let dialCounter = 0;
    const sideOf = (s) => s > 0 ? 'sharp' : s < 0 ? 'flat' : 'none';
    const signatureList = (s) => {
        const sym = s >= 0 ? '♯' : '♭';
        const order = s >= 0 ? SHARP_ORDER : FLAT_ORDER;
        return order
            .slice(0, Math.abs(s))
            .split('')
            .map((ch) => `${ch}${sym}`);
    };
    const keyCoords = (s, minor) => {
        const n = Math.abs(s);
        const li = ((minor ? 5 : 0) + (s >= 0 ? 4 : 3) * n) % 7;
        const pc = ((minor ? 9 : 0) + (s >= 0 ? 7 : 5) * n) % 12;
        const acc = ((((pc - (NATURAL[li] ?? 0)) % 12) + 18) % 12) - 6;
        return { li, pc, acc, n };
    };
    /** Builds key metadata for s sharps (s > 0) or -s flats (s < 0). */
    const makeKey = (s, mode) => {
        const minor = mode === 'minor';
        const { li, pc, acc, n } = keyCoords(s, minor);
        const upper = LETTERS.charAt(li);
        const letter = minor ? upper.toLowerCase() : upper;
        const mark = ACC_MARK[acc] ?? '';
        const plain = `${letter}${ACC_TEXT[acc] ?? ''}`;
        const modeWord = minor ? ' minor' : ' major';
        return {
            id: `${letter}${mark}`,
            mode,
            s,
            n,
            side: sideOf(s),
            letter,
            acc,
            pc,
            pos: ((s % 12) + 12) % 12,
            plain,
            name: `${plain}${modeWord}`,
            spoken: `${upper}${ACC_WORD[acc] ?? ''}${modeWord}`,
            abc: `${upper}${mark}${minor ? 'm' : ''}`,
            signature: signatureList(s),
        };
    };
    /** All 30 keys from seven flats to seven sharps, major and minor. */
    const ALL_KEYS = (() => {
        const map = new Map();
        for (const mode of ['major', 'minor']) {
            for (let s = -7; s <= 7; s++) {
                const key = makeKey(s, mode);
                map.set(key.id, key);
            }
        }
        return map;
    })();
    /** Turns written names like 'Eb', 'E♭ major', 'c', 'G♯ minor', 'Cm' into canonical key ids. */
    const parseKeyId = (raw) => {
        const source = raw.trim();
        const suffix = /\s*(major|minor)$/i.exec(source);
        let body = suffix !== null ? source.slice(0, suffix.index) : source;
        let minor = suffix !== null ? suffix[1].toLowerCase() === 'minor' : null;
        if (minor === null && body.length > 1 && body.endsWith('m')) {
            body = body.slice(0, -1);
            minor = true;
        }
        const head = body.charAt(0);
        const isMinor = minor ?? head !== head.toUpperCase();
        const tail = body.slice(1).replace(/♯/g, '#').replace(/♭/g, 'b');
        return `${isMinor ? head.toLowerCase() : head.toUpperCase()}${tail}`;
    };
    const clefOf = (value, fallback) => CLEFS.find((one) => one === value) ?? fallback;
    const inputOf = (value) => {
        const input = record(value);
        const key = text(input['key']) || 'C';
        return {
            key,
            span: input['span'] === 7 ? 7 : 6,
            clef: clefOf(input['clef'], 'treble'),
            words: { ...WORDS, ...TeachPaper.words(input['words']) },
            playable: input['playable'] === true,
            compact: input['compact'] === true,
            caption: text(input['caption']),
        };
    };
    const polar = (radius, degrees) => {
        const radians = (degrees * Math.PI) / 180;
        return { x: 200 + radius * Math.sin(radians), y: 200 - radius * Math.cos(radians) };
    };
    const sectorPath = (r1, r2, a1, a2) => {
        const p1 = polar(r2, a1);
        const p2 = polar(r2, a2);
        const p3 = polar(r1, a2);
        const p4 = polar(r1, a1);
        const pt = (p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
        return `M${pt(p1)} A${r2} ${r2} 0 0 1 ${pt(p2)} L${pt(p3)} A${r1} ${r1} 0 0 0 ${pt(p4)} Z`;
    };
    const ringIconMarkup = (outer) => `<circle cx="10" cy="10" r="9" style="fill:var(--tl-cf-wood-ring)"/>` +
        `<circle cx="10" cy="10" r="7.4" style="fill:${outer ? 'var(--tl-glow)' : 'var(--tl-paper-a)'}"/>` +
        `<circle cx="10" cy="10" r="5.2" style="fill:${outer ? 'var(--tl-paper-b)' : 'var(--tl-glow)'}"/>` +
        `<circle cx="10" cy="10" r="3.2" style="fill:var(--tl-ivory)"/>`;
    const emptyMaskFlags = () => ({
        major: false,
        minor: false,
        counts: false,
        signature: false,
        keys: new Set(),
    });
    const viewTag = (view) => view === null ? '' : `${String(Math.round(view.width))}x${String(Math.round(view.height))}`;
    const isMaskGroup = (value) => value === 'major' || value === 'minor' || value === 'counts' || value === 'signature';
    const nextPosition = (ring, pos, key) => {
        if (key === 'ArrowRight')
            return `${ring}${String((pos + 1) % 12)}`;
        if (key === 'ArrowLeft')
            return `${ring}${String((pos + 11) % 12)}`;
        if (key === 'ArrowUp')
            return `major${String(pos)}`;
        if (key === 'ArrowDown')
            return `minor${String(pos)}`;
        return null;
    };
    const hubScale = (width, height, diameter, textHeight) => {
        let scale = 1.25;
        while (scale > 0.4 &&
            Math.hypot(width * scale, height * scale + textHeight) > 0.86 * diameter) {
            scale -= 0.02;
        }
        return scale;
    };
    const markNewestAccidental = (svg) => {
        const accs = svg.querySelectorAll('.abcjs-key-signature path');
        const last = accs.length > 0 ? accs.item(accs.length - 1) : null;
        if (last !== null)
            last.setAttribute('class', 'tl-cf-new');
    };
    class CircleOfFifths extends LessonComponents.Base {
        input;
        lecture;
        uid;
        root = element('div', 'tl-cf');
        box = element('div', 'tl-sheet tl-cf-case tl-grain');
        win = element('div', 'tl-cf-window');
        legend = element('div', 'tl-cf-legend');
        playBtn = element('button', 'tl-cf-play');
        cellKeys = new Map();
        countAngles = new Map();
        dial = element('div', 'tl-cf-dial');
        spin = element('div', 'tl-cf-spin');
        layer = element('div', 'tl-cf-labels');
        over = element('div', 'tl-cf-over');
        hub = element('div', 'tl-cf-hub');
        stave = element('div', 'tl-cf-stave');
        hubText = element('p', 'tl-cf-hubtext');
        haloLayer = shape('g', { class: 'tl-cf-halos' });
        markLayer = shape('g', { class: 'tl-cf-marks' });
        wedges = new Map();
        labels = new Map();
        counts = new Map();
        uprights = [];
        held = new Set();
        trail = new Set();
        spot = null;
        masked = emptyMaskFlags();
        current;
        newest = false;
        rot = 0;
        u = 1;
        arc = false;
        view = null;
        viewKey = '';
        tapLit = null;
        playing = false;
        timers = [];
        tapTimers = [];
        voices = [];
        settle = null;
        state;
        commands = {
            'point.highlight': (value) => {
                this.state.hl = this.normalizeHighlight(value);
                this.applyHighlight(this.state.hl);
            },
            'point.spotlight': (value) => {
                this.state.spot =
                    value === null || value === undefined ? null : util.list(value).map(text);
                this.applySpotlight(this.state.spot);
            },
            'point.label': (value) => {
                this.state.labels = TeachPaper.words(value);
                this.applyLabels(this.state.labels);
            },
            'point.clear': () => {
                this.setState({ clef: this.state.clef });
            },
            'count.run': (value, hurry) => this.cmdWalk(record(value), hurry),
            'mask.hide': (value) => this.cmdMask(value, true, false),
            'mask.reveal': (value, hurry) => this.cmdMask(value, false, hurry),
            'set.clef': (value, hurry) => this.cmdClef(value, hurry),
        };
        call = TeachPaper.commands('circle-of-fifths', this.commands);
        constructor(holder, input, environment) {
            super();
            this.lecture = environment['mode'] !== 'practice';
            this.uid = `tlcf${String(++dialCounter)}`;
            this.input = inputOf(input);
            this.current = this.resolveKey(this.input.key)?.id ?? null;
            if (this.current !== null)
                this.held.add(this.current);
            this.state = {
                hl: null,
                spot: null,
                labels: {},
                walk: null,
                masked: [],
                clef: this.input.clef,
            };
            this.mount(holder);
            this.build();
        }
        fit(view) {
            const next = TeachPaper.view(view);
            const tag = viewTag(next);
            if (tag === this.viewKey)
                return null;
            this.viewKey = tag;
            this.view = next;
            this.build();
            return null;
        }
        getState() {
            return util.clone(this.state);
        }
        setState(state) {
            const given = record(util.clone(state));
            this.stop();
            this.clearTap();
            const rawWalk = record(given['walk']);
            const walkFrom = text(rawWalk['from']);
            const walkTo = text(rawWalk['to']);
            const rawSpot = given['spot'];
            this.state = {
                hl: given['hl'] === undefined || given['hl'] === null
                    ? null
                    : this.normalizeHighlight(given['hl']),
                spot: Array.isArray(rawSpot) ? rawSpot.map(text) : null,
                labels: TeachPaper.words(given['labels']),
                walk: walkFrom !== '' && walkTo !== '' ? { from: walkFrom, to: walkTo } : null,
                masked: util.list(given['masked']).map(text).filter(Boolean),
                clef: clefOf(given['clef'], this.input.clef),
            };
            this.syncFromState(false);
            TeachPaper.hold(this.root);
        }
        stop() {
            this.timers.forEach((timer) => {
                clearTimeout(timer);
            });
            this.timers = [];
            this.silence();
            this.setPlaying(false);
            this.resolveWalk();
        }
        resolveWalk() {
            const finish = this.settle;
            this.settle = null;
            finish?.();
        }
        resolveKey(id) {
            if (id === null || id === undefined || id === '')
                return null;
            return ALL_KEYS.get(parseKeyId(id)) ?? null;
        }
        requireKey(id) {
            const found = this.resolveKey(id);
            if (found === null)
                throw new Error(`circle-of-fifths: unknown key ${id}`);
            return found;
        }
        onDial(key) {
            return key !== null && key.n <= this.input.span;
        }
        relativeOf(key) {
            return makeKey(key.s, key.mode === 'major' ? 'minor' : 'major');
        }
        /** Keys shown at one ring position, sharp spelling first. */
        keysAt(ring, pos) {
            const found = [];
            for (const key of ALL_KEYS.values()) {
                if (key.mode === ring && key.pos === pos && this.onDial(key))
                    found.push(key);
            }
            return found.sort((a, b) => b.s - a.s);
        }
        countText(key) {
            if (key.n === 0)
                return this.input.words.none;
            const template = key.s > 0 ? this.input.words.sharps : this.input.words.flats;
            return template.replace('{n}', String(key.n));
        }
        chord(key, delay, duration, velocity) {
            if (!this.lecture)
                return;
            let root = 48 + key.pc;
            while (root < 55)
                root += 12;
            const third = key.mode === 'minor' ? 3 : 4;
            for (const [index, interval] of [0, third, 7].entries()) {
                this.voices.push(Piano.play(root + interval, delay + index * 0.035, duration, velocity));
            }
        }
        silence() {
            for (const voice of this.voices.splice(0))
                voice.stop();
        }
        sinkLabel(key) {
            const label = this.labels.get(`${key.mode}${String(key.pos)}`);
            if (label === undefined)
                return;
            label.classList.add('tl-cf-down');
            setTimeout(() => {
                label.classList.remove('tl-cf-down');
            }, PRESS_MS);
        }
        // ---------- Mounting & building ----------
        mount(holder) {
            this.root.classList.toggle('tl-cf-compact', this.input.compact);
            this.box.append(this.win, this.buildLegend());
            this.mountPlayButton();
            this.root.append(this.box);
            if (this.input.caption !== '') {
                this.root.append(element('p', 'tl-cf-caption', this.input.caption));
            }
            TeachPaper.mount(holder, this.root);
            this.box.addEventListener('pointerdown', (event) => {
                const target = event.target;
                if (target instanceof Node && !this.dial.contains(target) && target !== this.playBtn) {
                    this.clearTap();
                }
            });
            if (this.lecture) {
                TeachPaper.keyboard(this.root, (event) => {
                    this.onKey(event);
                });
            }
        }
        mountPlayButton() {
            if (!this.input.playable || !this.lecture)
                return;
            this.playBtn.type = 'button';
            this.playBtn.addEventListener('pointerdown', (event) => {
                event.stopPropagation();
            });
            this.playBtn.addEventListener('click', (event) => {
                event.stopPropagation();
                if (this.playing)
                    this.stop();
                else
                    this.startPlayback();
            });
            this.setPlaying(false);
            this.box.append(this.playBtn);
        }
        buildLegend() {
            this.legend.replaceChildren();
            for (const [outer, label] of [
                [true, this.input.words.major],
                [false, this.input.words.minor],
            ]) {
                const item = element('span');
                TeachPaper.drawing(item, ringIconMarkup(outer), '0 0 20 20');
                item.append(document.createTextNode(label));
                this.legend.append(item);
            }
            return this.legend;
        }
        setPlaying(active) {
            this.playing = active;
            if (!this.input.playable || !this.lecture)
                return;
            TeachPaper.drawing(this.playBtn, active ? PAUSE : PLAY, '0 0 20 20');
            this.playBtn.setAttribute('aria-label', active ? '停止' : '播放');
        }
        dialSize(avail, besides) {
            const maxDial = this.input.compact ? 280 : 460;
            const natural = Math.floor(Math.min(avail, maxDial));
            this.arc = false;
            if (this.view === null)
                return natural;
            const minDial = this.input.compact ? MIN_DIAL.compact : MIN_DIAL.normal;
            const floor = Math.min(natural, minDial);
            const room = this.view.height - besides;
            const whole = Math.floor(Math.min(natural, room));
            if (whole >= floor)
                return whole;
            this.arc = true;
            return Math.floor(Math.min(natural, Math.max(floor, room / ARC_SHOW)));
        }
        applyCaseView() {
            this.box.style.cssText =
                this.view === null
                    ? ''
                    : `box-sizing:border-box;max-width:${String(Math.floor(this.view.width))}px;width:100%;align-self:center`;
        }
        measureDialWidth() {
            const width = this.root.clientWidth;
            const outer = this.view === null ? width || 340 : Math.min(this.view.width, width || this.view.width);
            const avail = Math.max(200, outer - 24);
            const caption = this.root.querySelector('.tl-cf-caption');
            const besides = 24 + this.legend.offsetHeight + 10 + (caption === null ? 0 : caption.offsetHeight + 10);
            return this.dialSize(avail, besides);
        }
        buildDialDom(width) {
            this.cellKeys.clear();
            this.countAngles.clear();
            this.wedges.clear();
            this.labels.clear();
            this.counts.clear();
            this.uprights = [];
            this.dial = element('div', 'tl-cf-dial tl-still');
            this.dial.style.width = `${String(width)}px`;
            this.dial.style.height = `${String(width)}px`;
            this.dial.style.setProperty('--tl-cf-u', this.u.toFixed(4));
            this.spin = element('div', 'tl-cf-spin');
            this.spin.append(element('div', 'tl-cf-bezel'), this.buildSvg(), this.buildLabels());
            this.hub = element('div', 'tl-cf-hub');
            this.stave = element('div', 'tl-cf-stave');
            this.hubText = element('p', 'tl-cf-hubtext');
            this.hub.append(this.stave, this.hubText);
            this.over = element('div', 'tl-cf-over');
            this.dial.append(this.spin, this.hub, this.over);
            this.win.replaceChildren(this.dial);
            this.dial.addEventListener('pointerdown', (event) => {
                this.onPointer(event);
            });
        }
        build() {
            this.stop();
            this.clearTap();
            this.applyCaseView();
            const width = this.measureDialWidth();
            this.u = width / 400;
            this.box.classList.toggle('tl-cf-arc', this.arc);
            this.win.style.height = this.arc ? `${String(Math.round(width * ARC_SHOW))}px` : '';
            this.buildDialDom(width);
            this.syncFromState(true);
            const cur = this.resolveKey(this.current);
            if (this.arc && this.onDial(cur))
                this.rot = this.angleFor(cur);
            this.turn(false);
            const focusId = this.onDial(cur) ? `${cur.mode}${String(cur.pos)}` : 'major0';
            const focusBtn = this.labels.get(focusId);
            if (focusBtn !== undefined && this.lecture)
                focusBtn.tabIndex = 0;
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    this.dial.classList.remove('tl-still');
                });
            });
        }
        buildSvg() {
            const svg = shape('svg', {
                viewBox: '0 0 400 400',
                class: 'tl-cf-svg',
                'aria-hidden': 'true',
            });
            svg.innerHTML =
                `<defs><filter id="${this.uid}-glow" x="-20%" y="-20%" width="140%" height="140%">` +
                    `<feGaussianBlur stdDeviation="3.5"/></filter>` +
                    `<radialGradient id="${this.uid}-shade" cx="50%" cy="38%" r="55%">` +
                    `<stop offset="0" style="stop-color:var(--tl-light)" stop-opacity=".5"/>` +
                    `<stop offset=".7" style="stop-color:var(--tl-light)" stop-opacity="0"/>` +
                    `<stop offset="1" style="stop-color:var(--tl-ink-soft)" stop-opacity=".12"/>` +
                    `</radialGradient></defs>`;
            const wedgeLayer = shape('g', { class: 'tl-cf-wedges' });
            for (const [ring, r1, r2] of RINGS) {
                for (let pos = 0; pos < 12; pos++) {
                    const path = shape('path', {
                        d: sectorPath(r1, r2, pos * 30 - 15, pos * 30 + 15),
                        class: `tl-cf-wedge tl-cf-${ring}`,
                    });
                    wedgeLayer.append(path);
                    this.wedges.set(`${ring}${String(pos)}`, path);
                }
            }
            svg.append(wedgeLayer, shape('circle', {
                cx: 200,
                cy: 200,
                r: R.bezel,
                class: 'tl-cf-shade',
                fill: `url(#${this.uid}-shade)`,
            }), shape('circle', { cx: 200, cy: 200, r: R.bezel, class: 'tl-cf-rim' }), shape('circle', { cx: 200, cy: 200, r: R.mid, class: 'tl-cf-rim' }));
            this.haloLayer = shape('g', { class: 'tl-cf-halos' });
            this.markLayer = shape('g', { class: 'tl-cf-marks' });
            svg.append(this.haloLayer, this.markLayer);
            return svg;
        }
        buildLabels() {
            this.layer = element('div', 'tl-cf-labels');
            for (const ring of ['major', 'minor']) {
                for (let pos = 0; pos < 12; pos++) {
                    this.addKeyButton(ring, pos);
                }
            }
            for (let pos = 0; pos < 12; pos++) {
                const at = polar(R.count, pos * 30);
                const countEl = element('span', 'tl-cf-count tl-cf-up');
                countEl.dataset['pos'] = String(pos);
                countEl.style.left = `${String(at.x / 4)}%`;
                countEl.style.top = `${String(at.y / 4)}%`;
                this.layer.append(countEl);
                this.counts.set(pos, countEl);
            }
            return this.layer;
        }
        addKeyButton(ring, pos) {
            const keys = this.keysAt(ring, pos);
            const at = polar(ring === 'major' ? R.major : R.minor, pos * 30);
            const pairClass = keys.length > 1 ? ' tl-cf-pair' : '';
            const button = element('button', `tl-cf-key tl-cf-up tl-cf-${ring}${pairClass}`);
            button.type = 'button';
            button.tabIndex = -1;
            button.dataset['ring'] = ring;
            button.dataset['pos'] = String(pos);
            button.style.left = `${String(at.x / 4)}%`;
            button.style.top = `${String(at.y / 4)}%`;
            button.append(element('span', 'tl-cf-sr'));
            for (const key of keys) {
                const line = element('span', 'tl-cf-line');
                line.dataset['key'] = key.id;
                // Visual glyph lines are aria-hidden; the sibling .tl-cf-sr holds the spoken name.
                line.setAttribute('aria-hidden', 'true');
                button.append(line);
            }
            this.layer.append(button);
            this.uprights.push(button);
            this.labels.set(`${ring}${String(pos)}`, button);
        }
        // ---------- Rendering state ----------
        /** Reapplies the full component state onto the dial elements. */
        syncFromState(keepDefaultHeld) {
            this.held.clear();
            this.trail.clear();
            this.spot = null;
            this.newest = false;
            this.markLayer.replaceChildren();
            this.masked = emptyMaskFlags();
            this.applyMaskEntries(this.state.masked, true);
            this.applyWalkOrHighlight(keepDefaultHeld);
            if (this.state.spot !== null)
                this.applySpotlight(this.state.spot);
            this.applyLabels(this.state.labels);
            this.writeLabels(false);
            this.refresh();
            this.renderHub(false);
        }
        applyWalkOrHighlight(keepDefaultHeld) {
            if (this.state.walk !== null)
                this.drawWalked(this.state.walk);
            if (this.state.hl !== null)
                this.applyHighlight(this.state.hl);
            if (this.state.walk === null && this.state.hl === null && keepDefaultHeld) {
                const cur = this.resolveKey(this.current ?? this.input.key);
                this.current = cur?.id ?? null;
                if (this.current !== null)
                    this.held.add(this.current);
            }
        }
        writeCell(cell, content, animated) {
            const key = content ?? '?';
            if (this.cellKeys.get(cell) === key)
                return;
            const badge = cell.querySelector(':scope > .tl-cf-badge');
            this.cellKeys.set(cell, key);
            cell.replaceChildren();
            if (content === null) {
                cell.append(element('span', 'tl-cf-q', '?'));
            }
            else {
                const inner = element('span', animated ? 'tl-cf-ink' : '');
                TeachPaper.write(inner, content);
                cell.append(inner);
            }
            if (badge !== null)
                cell.append(badge);
        }
        writeLabels(animated) {
            for (const button of this.labels.values())
                this.writeButtonLabel(button, animated);
            for (let pos = 0; pos < 12; pos++)
                this.writeCountLabel(pos, animated);
        }
        writeButtonLabel(button, animated) {
            const spokenNames = [];
            for (const line of button.querySelectorAll('.tl-cf-line')) {
                const key = this.resolveKey(line.dataset['key']);
                if (key === null)
                    continue;
                const hidden = this.masked[key.mode] || this.masked.keys.has(key.id);
                this.writeCell(line, hidden ? null : key.plain, animated);
                spokenNames.push(hidden ? '调名未知' : key.spoken);
            }
            const sr = button.querySelector('.tl-cf-sr');
            if (sr !== null)
                sr.textContent = spokenNames.join(' 或 ');
        }
        writeCountLabel(pos, animated) {
            const countEl = this.counts.get(pos);
            if (countEl === undefined)
                return;
            const parts = this.keysAt('major', pos).map((key) => `${String(key.n)}${key.s > 0 ? '♯' : key.s < 0 ? '♭' : ''}`);
            this.writeCell(countEl, this.masked.counts ? null : parts.join(' / '), animated);
        }
        angleFor(key) {
            const target = -key.pos * 30;
            return this.rot + ((((target - this.rot) % 360) + 540) % 360) - 180;
        }
        keepTop() {
            const key = this.resolveKey(this.current);
            if (!this.arc || !this.onDial(key))
                return;
            const target = this.angleFor(key);
            if (target === this.rot)
                return;
            this.rot = target;
            this.turn(true);
        }
        turn(animated) {
            if (!animated)
                this.dial.classList.add('tl-still');
            this.spin.style.transform = `rotate(${String(this.rot)}deg)`;
            for (const item of this.uprights) {
                item.style.transform = `translate(-50%, -50%) rotate(${String(-this.rot)}deg)`;
            }
            for (const [pos, countEl] of this.counts) {
                const angle = pos * 30 + this.rot;
                const along = 90 - ((((90 - angle) % 180) + 180) % 180);
                let own = along - this.rot;
                const previous = this.countAngles.get(pos);
                if (previous !== undefined)
                    own += 360 * Math.round((previous - own) / 360);
                this.countAngles.set(pos, own);
                countEl.style.transform = `translate(-50%, -50%) rotate(${String(own)}deg)`;
            }
        }
        activeLitSets() {
            const lit = new Set();
            const chosen = new Set();
            const activeIds = this.tapLit === null ? [...this.held] : [...this.held, this.tapLit];
            for (const id of activeIds) {
                const key = this.resolveKey(id);
                if (!this.onDial(key))
                    continue;
                lit.add(`${key.mode}${String(key.pos)}`);
                chosen.add(key.id);
            }
            return { lit, chosen };
        }
        isCountDimmed(pos) {
            if (this.spot === null)
                return false;
            return !this.spot.has(`major${String(pos)}`) && !this.spot.has(`minor${String(pos)}`);
        }
        paintWedges(lit) {
            for (const [id, wedge] of this.wedges) {
                const on = lit.has(id);
                const dim = this.spot !== null && !this.spot.has(id);
                wedge.classList.toggle('tl-cf-lit', on);
                wedge.classList.toggle('tl-cf-trail', !on && this.trail.has(id));
                wedge.classList.toggle('tl-cf-dim', dim);
                const label = this.labels.get(id);
                label?.classList.toggle('tl-cf-lit', on);
                label?.classList.toggle('tl-cf-dim', dim);
            }
        }
        paintCountsAndLines(chosen) {
            for (let pos = 0; pos < 12; pos++) {
                this.counts.get(pos)?.classList.toggle('tl-cf-dim', this.isCountDimmed(pos));
            }
            for (const line of this.layer.querySelectorAll('.tl-cf-line')) {
                line.classList.toggle('tl-cf-chosen', chosen.has(line.dataset['key'] ?? ''));
            }
        }
        paintHalos(lit) {
            this.haloLayer.replaceChildren();
            for (const id of lit) {
                const ring = id.startsWith('major') ? 'major' : 'minor';
                const pos = Number(id.slice(5));
                const r1 = ring === 'major' ? R.mid : R.hub;
                const r2 = ring === 'major' ? R.bezel : R.mid;
                const d = sectorPath(r1, r2, pos * 30 - 15, pos * 30 + 15);
                this.haloLayer.append(shape('path', { d, class: 'tl-cf-halo tl-cf-soft', filter: `url(#${this.uid}-glow)` }), shape('path', { d, class: 'tl-cf-halo tl-cf-crisp' }));
            }
        }
        refresh() {
            const { lit, chosen } = this.activeLitSets();
            this.paintWedges(lit);
            this.paintCountsAndLines(chosen);
            this.paintHalos(lit);
            this.keepTop();
        }
        hubCountLabel(key) {
            if (this.masked.counts || this.masked.signature || key === null)
                return '';
            return this.countText(key);
        }
        hubAriaLabel(key) {
            if (this.masked.signature)
                return '调号未知';
            return key === null ? '' : this.countText(key);
        }
        hubBounds(svg) {
            const topLine = svg.querySelector('.abcjs-top-line')?.getBBox();
            const clefBox = svg.querySelector('.abcjs-clef')?.getBBox();
            const top = topLine?.y ?? 16;
            const width = Math.ceil((clefBox?.x ?? 0) + (clefBox?.width ?? 24) + 9 + this.input.span * 10 + 6);
            return { top, width };
        }
        fitHubSvg(svg, countLabel, newest) {
            const { top, width } = this.hubBounds(svg);
            const height = 62;
            for (const bar of svg.querySelectorAll('.abcjs-bar'))
                bar.remove();
            const textHeight = countLabel !== '' ? 17 * this.u + 4 : 0;
            const scale = hubScale(width, height, 2 * R.hub * this.u, textHeight);
            svg.setAttribute('viewBox', `0 ${String(top - 16)} ${String(width)} ${String(height)}`);
            svg.setAttribute('width', (width * scale).toFixed(1));
            svg.setAttribute('height', (height * scale).toFixed(1));
            svg.removeAttribute('style');
            svg.setAttribute('aria-hidden', 'true');
            if (newest)
                markNewestAccidental(svg);
        }
        renderHub(newest) {
            const key = this.resolveKey(this.current);
            const countLabel = this.hubCountLabel(key);
            this.hub.setAttribute('aria-label', this.hubAriaLabel(key));
            this.hubText.textContent = countLabel;
            if (this.masked.signature) {
                this.stave.replaceChildren(element('span', 'tl-cf-q', '?'));
                return;
            }
            const box = element('div');
            box.style.cssText = OFF_SCREEN;
            document.body.append(box);
            const abc = `X:1\nL:1/4\n%%stretchlast 1\nK:${key?.abc ?? 'C'} clef=${this.state.clef}\nx4|`;
            ABCJS.renderAbc(box, abc, {
                add_classes: true,
                staffwidth: 300,
                paddingleft: 0,
                paddingright: 0,
                paddingtop: 0,
                paddingbottom: 0,
            });
            const svg = box.querySelector('svg');
            if (svg !== null) {
                this.fitHubSvg(svg, countLabel, newest);
                this.stave.replaceChildren(svg);
            }
            box.remove();
        }
        hubTurn() {
            this.hub.classList.remove('tl-cf-turn');
            this.hub.getBoundingClientRect();
            this.hub.classList.add('tl-cf-turn');
        }
        // ---------- Commands ----------
        normalizeHighlight(value) {
            if (value === null || value === undefined)
                return [];
            if (!Array.isArray(value) && typeof value === 'object') {
                const obj = record(value);
                const pair = text(obj['pair']);
                if (pair !== '')
                    return { pair };
                return util.list(obj['keys']).map(text).filter(Boolean);
            }
            return util.list(value).map(text).filter(Boolean);
        }
        applyPairHighlight(pairId) {
            const key = this.resolveKey(pairId);
            if (!this.onDial(key)) {
                this.refresh();
                return;
            }
            const rel = this.relativeOf(key);
            this.markLayer.append(shape('path', {
                d: sectorPath(R.hub + 2, R.bezel - 2, key.pos * 30 - 14, key.pos * 30 + 14),
                class: 'tl-cf-outline',
            }));
            this.held.add(key.id);
            this.held.add(rel.id);
            this.current = key.id;
            this.newest = false;
            this.refresh();
            this.renderHub(false);
            this.hubTurn();
        }
        applyHighlight(hl) {
            this.markLayer.replaceChildren();
            this.held.clear();
            if (hl === null) {
                this.refresh();
                return;
            }
            if (!Array.isArray(hl) && hl.pair !== undefined) {
                this.applyPairHighlight(hl.pair);
                return;
            }
            const ids = Array.isArray(hl) ? hl : (hl.keys ?? []);
            for (const id of ids) {
                const key = this.resolveKey(id);
                if (key !== null)
                    this.held.add(key.id);
            }
            const first = this.resolveKey(ids[0]);
            if (first !== null) {
                this.current = first.id;
                this.newest = false;
                this.renderHub(false);
                this.hubTurn();
            }
            this.refresh();
        }
        applySpotlight(ids) {
            if (ids === null || ids.length === 0) {
                this.spot = null;
            }
            else {
                this.spot = new Set();
                for (const id of ids) {
                    const key = this.resolveKey(id);
                    if (key !== null)
                        this.spot.add(`${key.mode}${String(key.pos)}`);
                }
            }
            this.refresh();
        }
        applyLabels(map) {
            for (const old of this.layer.querySelectorAll('.tl-cf-badge'))
                old.remove();
            Object.entries(map).forEach(([id, label], index) => {
                const key = this.resolveKey(id);
                if (!this.onDial(key))
                    return;
                const line = this.layer.querySelector(`.tl-cf-line[data-key="${key.id}"]`);
                if (line === null)
                    return;
                const badge = element('span', 'tl-cf-badge', label);
                badge.style.animationDelay = `${String(index * 80)}ms`;
                line.append(badge);
            });
        }
        drawWalked(walk) {
            const fromKey = this.requireKey(walk.from);
            const toKey = this.requireKey(walk.to);
            const dir = toKey.s >= fromKey.s ? 1 : -1;
            this.trail.clear();
            this.markLayer.replaceChildren();
            for (let s = fromKey.s;; s += dir) {
                const step = makeKey(s, fromKey.mode);
                this.trail.add(`${step.mode}${String(step.pos)}`);
                if (s === toKey.s)
                    break;
            }
            this.held.clear();
            this.held.add(toKey.id);
            this.current = toKey.id;
            this.newest = false;
            this.refresh();
            this.renderHub(false);
        }
        cmdWalk(given, hurry) {
            const from = text(given['from']);
            const to = text(given['to']);
            const fromKey = this.requireKey(from);
            const toKey = this.requireKey(to);
            this.state.walk = { from, to };
            this.state.hl = null;
            this.stop();
            this.clearTap();
            if (hurry || fromKey.s === toKey.s) {
                this.drawWalked({ from, to });
                this.hubTurn();
                return undefined;
            }
            return this.runWalk(fromKey, toKey.s > fromKey.s ? 1 : -1, Math.abs(toKey.s - fromKey.s));
        }
        runWalk(fromKey, dir, requestedSteps) {
            const maxSteps = dir > 0 ? this.input.span - fromKey.s : this.input.span + fromKey.s;
            const steps = Math.max(0, Math.min(requestedSteps, maxSteps));
            const every = TeachPaper.still() ? STEP_STILL_MS : STEP_MS;
            this.trail.clear();
            this.markLayer.replaceChildren();
            for (let i = 0; i <= steps; i++) {
                const key = makeKey(fromKey.s + dir * i, fromKey.mode);
                const prev = i > 0 ? makeKey(fromKey.s + dir * (i - 1), fromKey.mode) : null;
                const added = prev !== null && key.n > prev.n;
                this.chord(key, (i * every) / 1000, 0.9, 0.5);
                this.timers.push(setTimeout(() => {
                    this.held.clear();
                    this.held.add(key.id);
                    this.trail.add(`${key.mode}${String(key.pos)}`);
                    this.current = key.id;
                    this.newest = added;
                    this.refresh();
                    this.renderHub(added);
                    this.hubTurn();
                    this.sinkLabel(key);
                }, i * every));
            }
            return new Promise((resolve) => {
                this.settle = resolve;
                this.timers.push(setTimeout(() => {
                    this.voices = [];
                    this.resolveWalk();
                }, steps * every + SETTLE_MS));
            });
        }
        applyMaskEntries(entries, on) {
            for (const entry of entries) {
                if (isMaskGroup(entry)) {
                    this.masked[entry] = on;
                }
                else {
                    const key = this.resolveKey(entry);
                    if (key === null)
                        continue;
                    if (on)
                        this.masked.keys.add(key.id);
                    else
                        this.masked.keys.delete(key.id);
                }
            }
        }
        cmdMask(value, on, hurry) {
            const entries = util.list(value).map(text).filter(Boolean);
            this.state.masked = this.state.masked
                .filter((item) => !entries.includes(item))
                .concat(on ? entries : []);
            this.applyMaskEntries(entries, on);
            this.writeLabels(!on && !hurry);
            this.renderHub(this.newest);
            if (!on)
                this.hubTurn();
            return hurry || on ? undefined : util.sleep(REVEAL_MS);
        }
        cmdClef(value, hurry) {
            const name = text(value);
            const next = CLEFS.find((one) => one === name);
            if (next === undefined)
                throw new Error(`circle-of-fifths: unknown clef ${name}`);
            this.state.clef = next;
            this.renderHub(this.newest);
            this.hubTurn();
            return hurry ? undefined : util.sleep(CLEF_MS);
        }
        startPlayback() {
            if (!this.lecture)
                return;
            this.stop();
            const cur = this.resolveKey(this.current);
            const mode = cur?.mode ?? 'major';
            const target = this.onDial(cur) ? cur : null;
            const startKey = makeKey(0, mode);
            const dir = target === null || target.s >= 0 ? 1 : -1;
            const steps = target === null || target.s === 0 ? this.input.span : target.n;
            this.setPlaying(true);
            void this.runWalk(startKey, dir, steps).then(() => {
                this.setPlaying(false);
            });
        }
        // ---------- Pointer & keyboard interaction ----------
        onPointer(event) {
            const box = this.dial.getBoundingClientRect();
            const dx = event.clientX - box.left - box.width / 2;
            const dy = event.clientY - box.top - box.height / 2;
            const radius = Math.hypot(dx, dy) / this.u;
            if (radius > R.out + 8) {
                this.clearTap();
                return;
            }
            if (!this.lecture) {
                event.preventDefault();
                return;
            }
            if (radius < R.hub) {
                this.tapHub();
                return;
            }
            const ring = radius < R.mid ? 'minor' : 'major';
            const angle = (Math.atan2(dx, -dy) * 180) / Math.PI - this.rot;
            const pos = ((Math.round(angle / 30) % 12) + 12) % 12;
            const id = this.nearestKeyAt(ring, pos, event.clientY);
            if (id !== undefined) {
                event.preventDefault();
                this.tapKey(id);
            }
        }
        nearestKeyAt(ring, pos, clientY) {
            const button = this.labels.get(`${ring}${String(pos)}`);
            if (button === undefined)
                return undefined;
            let best = null;
            let dist = Infinity;
            for (const line of button.querySelectorAll('.tl-cf-line')) {
                const lineBox = line.getBoundingClientRect();
                const d = Math.abs(lineBox.top + lineBox.height / 2 - clientY);
                if (d < dist) {
                    dist = d;
                    best = line;
                }
            }
            return best?.dataset['key'];
        }
        tapFirstLine(button) {
            const id = button.querySelector('.tl-cf-line')?.dataset['key'];
            if (id !== undefined)
                this.tapKey(id);
        }
        onKey(event) {
            const target = event.target;
            const current = target instanceof HTMLElement ? target.closest('.tl-cf-key') : null;
            if (current === null)
                return;
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                this.tapFirstLine(current);
                return;
            }
            if (event.key === 'Escape') {
                this.clearTap();
                return;
            }
            const ring = current.dataset['ring'] === 'minor' ? 'minor' : 'major';
            const nextId = nextPosition(ring, Number(current.dataset['pos']), event.key);
            const next = nextId === null ? undefined : this.labels.get(nextId);
            if (next === undefined)
                return;
            event.preventDefault();
            current.tabIndex = -1;
            next.tabIndex = 0;
            next.focus({ preventScroll: true });
            this.tapFirstLine(next);
        }
        tapKey(id) {
            const key = this.resolveKey(id);
            if (key === null)
                return;
            const rel = this.relativeOf(key);
            this.clearTap();
            this.tapLit = key.id;
            this.sinkLabel(key);
            const point = polar(key.mode === 'major' ? R.major : R.minor, key.pos * 30 + this.rot);
            const box = this.over.getBoundingClientRect();
            TeachPaper.ripple(this.over, box.left + point.x * this.u, box.top + point.y * this.u);
            this.current = key.id;
            this.newest = false;
            this.refresh();
            this.renderHub(false);
            this.hubTurn();
            this.chord(key, 0, 1.2, 0.55);
            const hidden = this.masked[key.mode] || this.masked.keys.has(key.id);
            this.emit({
                name: 'point.tap',
                item: key.id,
                raw: {
                    type: 'keyTap',
                    key: key.id,
                    mode: key.mode,
                    name: key.name,
                    side: key.side,
                    count: key.n,
                    signature: [...key.signature],
                    relative: rel.name,
                    relativeKey: rel.id,
                    hidden,
                },
            });
            this.tapTimers.push(setTimeout(() => {
                this.tapLit = null;
                this.refresh();
            }, TAP_FADE_MS));
        }
        tapHub() {
            this.clearTap();
            const key = this.resolveKey(this.current);
            if (key !== null && !this.masked.signature) {
                this.silence();
                this.chord(key, 0, 1.2, 0.55);
            }
            this.hubTurn();
            this.emit({
                name: 'point.tap',
                item: key?.id ?? null,
                raw: {
                    type: 'hubTap',
                    key: key?.id ?? null,
                    name: key?.name ?? null,
                    hidden: this.masked.signature,
                },
            });
        }
        clearTap() {
            for (const timer of this.tapTimers.splice(0))
                clearTimeout(timer);
            if (this.tapLit !== null) {
                this.tapLit = null;
                this.refresh();
            }
        }
    }
    LessonComponents.register('circle-of-fifths', {
        interfaces: ['point', 'count', 'mask', 'set'],
        create: (host, input, environment) => new CircleOfFifths(host, input, environment),
    });
}
