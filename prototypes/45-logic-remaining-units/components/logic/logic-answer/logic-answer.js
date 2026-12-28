"use strict";
// LogicAnswer (logic/logic-answer): structured answering control for single
// choice, unordered multi-select, slot filling, 4x4 calculator keypad entry
// (single or multi-blank) and unordered multi-solution set entry.
// Zero dependency on music/.
//
// Inputs: { shape?, tag?, prompt?, hint?, multi?, options?, parts?, pool?,
// keys?, keypad?, keyboard?, setPoint?, count?, prefix?, joiner? }.
// Interfaces: answer, point, strike, positions.
//   answer.lock / answer.clear / answer.check / answer.reveal / answer.demo / answer.focus
//   strike / strike.mark / strike.clear
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events:
//   { name: 'answer.given', item, value }
//   { name: 'answer.taken', item }
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const MIN_ANS_K = 0.72;
    const MAX_CAPSULE_ENTRIES = 32;
    const FRAC_RE = /^(-?\d+)\/(\d+)$/;
    const KEY_RE = /^[0-9\-/.]$/;
    const INPUT_TAGS = /^(INPUT|TEXTAREA|SELECT)$/;
    const PRESET_EXTRAS = {
        int: [],
        signed: ['-'],
        fraction: ['-', '/'],
        decimal: ['-', '.'],
        full: ['-', '.', '/'],
    };
    const KEY_ARIA = {
        '⌫': '退格',
        '-': '负号',
        '/': '分数线',
        '.': '小数点',
    };
    const util = LessonComponents.util;
    const { element, mathNode, text, record, words, writeMath } = TeachPaper;
    const writeFormattedVal = (target, raw, placeholder = '待填') => {
        if (raw === '') {
            target.append(element('span', 'lg-slot-placeholder', placeholder));
            return;
        }
        const frac = FRAC_RE.exec(raw);
        if (frac !== null) {
            target.append(mathNode(`\\frac{${frac[1]}}{${frac[2]}}`));
            return;
        }
        writeMath(target, raw);
    };
    const dedupeStrings = (items) => {
        const out = [];
        for (const raw of items) {
            const clean = raw.trim();
            if (clean !== '' && !out.includes(clean))
                out.push(clean);
        }
        return out;
    };
    const resolveShape = (rawShape, count, hasJoiner) => {
        if (rawShape === 'slots')
            return 'slots';
        if (rawShape === 'keypad' ||
            rawShape === 'fill' ||
            rawShape === 'multi-fill' ||
            rawShape === 'blanks') {
            return 'keypad';
        }
        if (rawShape === 'set-entry')
            return 'set-entry';
        if (rawShape === 'multi-entry')
            return count === null && !hasJoiner ? 'set-entry' : 'multi-entry';
        return 'chips';
    };
    const parseFragment = (raw) => {
        const p = record(raw);
        const slotObj = record(p['slot']);
        const fieldObj = record(p['field']);
        if (text(slotObj['id']) !== '') {
            const ph = text(slotObj['placeholder']);
            return { slot: { id: text(slotObj['id']), ...(ph !== '' ? { placeholder: ph } : {}) } };
        }
        if (text(fieldObj['id']) !== '') {
            const ph = text(fieldObj['placeholder']);
            return { field: { id: text(fieldObj['id']), ...(ph !== '' ? { placeholder: ph } : {}) } };
        }
        const tex = text(p['tex']);
        return tex !== '' ? { tex } : { text: text(p['text']) };
    };
    const parseOptions = (raw) => util.list(raw).map((o) => {
        const rec = record(o);
        const tex = text(rec['tex']);
        const txt = text(rec['text']);
        return {
            id: text(rec['id']),
            ...(tex !== '' ? { tex } : {}),
            ...(txt !== '' ? { text: txt } : {}),
        };
    });
    const parsePool = (raw) => util.list(raw).map((o) => {
        const rec = record(o);
        const tex = text(rec['tex']);
        const lbl = text(rec['label']);
        return {
            id: text(rec['id']),
            ...(tex !== '' ? { tex } : {}),
            ...(lbl !== '' ? { label: lbl } : {}),
        };
    });
    const parseInput = (raw) => {
        const i = record(raw);
        const rawShape = text(i['shape']);
        const countRaw = i['count'];
        const count = typeof countRaw === 'number' && Number.isInteger(countRaw) && countRaw > 0 ? countRaw : null;
        const shape = resolveShape(rawShape, count, i['joiner'] !== undefined);
        const keypadRaw = text(i['keypad']);
        const keypad = Object.hasOwn(PRESET_EXTRAS, keypadRaw) ? keypadRaw : null;
        return {
            shape,
            tag: text(i['tag']),
            prompt: text(i['prompt']),
            hint: text(i['hint']),
            multi: i['multi'] === true ||
                rawShape === 'multi' ||
                shape === 'multi-entry' ||
                shape === 'set-entry',
            options: parseOptions(i['options']),
            parts: util.list(i['parts']).map(parseFragment),
            pool: parsePool(i['pool']),
            keys: Array.isArray(i['keys']) ? i['keys'].map(text).filter(Boolean) : null,
            keypad,
            keyboard: i['keyboard'] !== false,
            setPoint: i['setPoint'] === true,
            count,
            prefix: text(i['prefix']),
            joiner: text(i['joiner']) || ' 或 ',
        };
    };
    const makeKey = (key, cls, col, row) => ({
        key,
        cls,
        col,
        row,
    });
    const DIGIT_CELLS = ['7', '8', '9', '4', '5', '6', '1', '2', '3'].map((digit, idx) => makeKey(digit, '', String((idx % 3) + 1), String(Math.floor(idx / 3) + 1)));
    const keypadLayout = (extras) => {
        const count = extras.length;
        if (count <= 1) {
            const zero = makeKey('0', '', count === 1 ? '1 / span 2' : '1 / span 3', '4');
            const tail = count === 1 ? [makeKey(extras[0] ?? '-', 'sym', '3', '4')] : [];
            return [
                ...DIGIT_CELLS,
                makeKey('⌫', 'util', '4', '1 / span 2'),
                makeKey('清空', 'util', '4', '3 / span 2'),
                zero,
                ...tail,
            ];
        }
        const base = [
            ...DIGIT_CELLS,
            makeKey('⌫', 'util', '4', '1'),
            makeKey('清空', 'util', '4', '2'),
            makeKey(extras[0] ?? '-', 'sym', '4', '3'),
        ];
        return count === 2
            ? [...base, makeKey('0', '', '1 / span 3', '4'), makeKey(extras[1] ?? '/', 'sym', '4', '4')]
            : [
                ...base,
                makeKey('0', '', '1 / span 2', '4'),
                makeKey(extras[1] ?? '.', 'sym', '3', '4'),
                makeKey(extras[2] ?? '/', 'sym', '4', '4'),
            ];
    };
    const revealListOf = (val) => {
        if (val === undefined)
            return [];
        return Array.isArray(val) ? val : [val];
    };
    const parseRevealedMap = (raw) => {
        const out = {};
        for (const [k, v] of Object.entries(record(raw))) {
            if (Array.isArray(v))
                out[k] = v.map(text);
            else if (v !== null && v !== undefined)
                out[k] = text(v);
        }
        return out;
    };
    const parseBoolMap = (raw) => {
        const out = {};
        for (const [k, v] of Object.entries(record(raw))) {
            if (typeof v === 'boolean')
                out[k] = v;
        }
        return out;
    };
    const applyKeyEdit = (cur, key) => {
        if (key === '⌫')
            return cur.slice(0, -1);
        if (key === '清空')
            return '';
        if (key.length > 1)
            return key;
        return cur.length < 10 ? cur + key : cur;
    };
    const pointKeyOf = (point) => {
        const item = point['item'];
        return item !== null && item !== undefined ? text(item) : '';
    };
    class LogicAnswer extends LessonComponents.Base {
        call;
        input;
        lecture;
        root = element('div', 'lg-ans');
        onKey;
        view = null;
        state;
        constructor(host, rawInput, env) {
            super();
            this.input = parseInput(rawInput);
            this.lecture = env['mode'] === 'lecture';
            this.state = this.blankState();
            this.call = this.buildCommands();
            Sound.pressable(this.root);
            host.append(this.root);
            this.onKey = (ev) => this.handleKey(ev);
            document.addEventListener('keydown', this.onKey);
            this.render(false);
        }
        stop() {
            TeachPaper.onDetach(this.root, () => this.cleanup());
        }
        fit(view) {
            this.view = TeachPaper.view(view);
            TeachPaper.fitScale(this.root, '--lg-ak', this.view, MIN_ANS_K);
            return null;
        }
        getState() {
            return util.clone(this.state);
        }
        setState(raw) {
            const s = record(raw);
            if (Object.keys(s).length === 0)
                return;
            this.state = {
                locked: s['locked'] === true,
                selected: util.list(s['selected']).map(text),
                values: words(s['values']),
                entries: dedupeStrings(util.list(s['entries']).map(text)).slice(0, MAX_CAPSULE_ENTRIES),
                struck: util.list(s['struck']).map(text),
                lit: util.list(s['lit']).map(text),
                spotlight: s['spotlight'] === true,
                checks: parseBoolMap(s['checks']),
                revealed: parseRevealedMap(s['revealed']),
                activeField: text(s['activeField']) || this.firstFieldId(),
            };
            this.render(true);
        }
        cleanup() {
            document.removeEventListener('keydown', this.onKey);
        }
        blankState() {
            return {
                locked: false,
                selected: [],
                values: {},
                entries: [],
                struck: [],
                lit: [],
                spotlight: false,
                checks: {},
                revealed: {},
                activeField: this.firstFieldId(),
            };
        }
        firstFieldId() {
            if (this.input.shape === 'set-entry')
                return 'draft';
            if (this.input.shape === 'multi-entry')
                return '0';
            for (const part of this.input.parts) {
                if (part.slot !== undefined)
                    return part.slot.id;
                if (part.field !== undefined)
                    return part.field.id;
            }
            return '';
        }
        fieldIds() {
            if (this.input.shape === 'set-entry')
                return ['draft'];
            if (this.input.shape === 'multi-entry') {
                return Array.from({ length: this.input.count ?? 2 }, (_, idx) => String(idx));
            }
            return this.input.parts.flatMap((p) => {
                if (p.slot !== undefined)
                    return [p.slot.id];
                if (p.field !== undefined)
                    return [p.field.id];
                return [];
            });
        }
        keypadExtras() {
            if (this.input.keypad !== null)
                return PRESET_EXTRAS[this.input.keypad];
            if (this.input.keys !== null) {
                return ['-', '.', '/'].filter((sym) => this.input.keys?.includes(sym) === true);
            }
            return PRESET_EXTRAS.full;
        }
        buildCommands() {
            return TeachPaper.commands('logic-answer', {
                'answer.lock': (v) => this.setLocked(v !== false),
                'answer.clear': (v) => this.clearAnswer(record(v)),
                'answer.check': (v, _h, right) => this.checkAnswer(record(v), right),
                'answer.reveal': (v) => this.revealAnswer(record(v)),
                'answer.demo': (v) => this.demoAnswer(record(v)),
                'answer.focus': (v) => this.focusField(v),
                strike: (v) => this.markStruck(v),
                'strike.mark': (v) => this.markStruck(v),
                'strike.clear': (v) => this.clearStruck(v),
                'point.highlight': (v) => this.setPointHighlight(util.list(v).map(text), false),
                'point.spotlight': (v) => {
                    const ids = util.list(v).map(text);
                    this.setPointHighlight(ids, ids.length > 0);
                },
                'point.clear': () => this.setPointHighlight([], false),
                'positions.rect': (v) => this.rectOf(v),
            });
        }
        setLocked(locked) {
            this.state.locked = locked;
            this.render(false);
        }
        clearAnswer(point) {
            const item = point['item'];
            if (item !== null && item !== undefined) {
                const key = text(item);
                Reflect.deleteProperty(this.state.values, key);
                Reflect.deleteProperty(this.state.checks, key);
                Reflect.deleteProperty(this.state.revealed, key);
                if (this.fieldIds().includes(key))
                    this.state.activeField = key;
            }
            else {
                this.state.selected = [];
                this.state.entries = [];
                this.state.values = {};
                this.state.checks = {};
                this.state.revealed = {};
                this.state.activeField = this.firstFieldId();
            }
            this.render(false);
        }
        checkAnswer(point, right) {
            const key = pointKeyOf(point);
            if (typeof right === 'boolean')
                this.state.checks[key] = right;
            else
                Reflect.deleteProperty(this.state.checks, key);
            this.render(false);
        }
        revealAnswer(point) {
            const key = pointKeyOf(point);
            const val = point['value'];
            if (Array.isArray(val))
                this.state.revealed[key] = val.map(text);
            else if (val !== null && val !== undefined)
                this.state.revealed[key] = text(val);
            this.render(false);
        }
        demoAnswer(point) {
            const dk = pointKeyOf(point);
            const dv = point['value'];
            if (this.input.shape === 'chips') {
                this.state.selected = (Array.isArray(dv) ? dv.map(text) : [text(dv)]).filter((id) => id !== '' && !this.state.struck.includes(id));
                this.state.checks[dk] = true;
            }
            else if (this.input.shape === 'set-entry') {
                this.state.entries = dedupeStrings(Array.isArray(dv) ? dv.map(text) : [text(dv)]).slice(0, MAX_CAPSULE_ENTRIES);
                Reflect.deleteProperty(this.state.values, 'draft');
                this.state.checks[''] = true;
            }
            else {
                this.demoFields(dk, dv);
            }
            this.render(false);
        }
        demoFields(dk, dv) {
            if (this.input.shape === 'multi-entry' && Array.isArray(dv)) {
                dv.forEach((entry, idx) => {
                    this.state.values[String(idx)] = text(entry);
                });
                this.state.checks[''] = true;
                return;
            }
            if (dv !== null && typeof dv === 'object' && !Array.isArray(dv)) {
                for (const [fk, fv] of Object.entries(record(dv))) {
                    this.state.values[fk] = text(fv);
                    this.state.checks[fk] = true;
                }
                return;
            }
            const targetId = dk || this.firstFieldId();
            this.state.values[targetId] = text(dv);
            this.state.checks[dk || targetId] = true;
        }
        focusField(v) {
            const obj = record(v);
            const id = text(obj['item'] ?? v);
            if (id !== '' && this.fieldIds().includes(id)) {
                this.state.activeField = id;
                this.render(false);
            }
        }
        markStruck(v) {
            const incoming = util.list(v).map(text).filter(Boolean);
            for (const id of incoming) {
                if (!this.state.struck.includes(id))
                    this.state.struck.push(id);
            }
            this.state.selected = this.state.selected.filter((id) => !incoming.includes(id));
            this.render(false);
        }
        clearStruck(v) {
            const ids = util.list(v).map(text).filter(Boolean);
            this.state.struck =
                ids.length === 0 ? [] : this.state.struck.filter((id) => !ids.includes(id));
            this.render(false);
        }
        setPointHighlight(ids, spotlight) {
            this.state.lit = ids;
            this.state.spotlight = spotlight;
            this.render(false);
        }
        rectOf(v) {
            const key = text(v);
            if (key === '')
                return TeachPaper.rect(this.root);
            const selector = '[data-opt],[data-slot],[data-field],[data-pool],[data-capsule]';
            const found = [...this.root.querySelectorAll(selector)].find((n) => n.dataset['opt'] === key ||
                n.dataset['slot'] === key ||
                n.dataset['field'] === key ||
                n.dataset['pool'] === key ||
                n.dataset['capsule'] === key);
            return TeachPaper.rect(found);
        }
        isKeypadShape() {
            return (this.input.shape === 'keypad' ||
                this.input.shape === 'multi-entry' ||
                this.input.shape === 'set-entry');
        }
        isKeyBlocked() {
            if (!this.input.keyboard || this.state.locked || !this.isKeypadShape())
                return true;
            if (this.root.closest('[inert], [aria-hidden="true"], [hidden]') !== null)
                return true;
            return (document.querySelector('[role="dialog"]:not([hidden])') !== null &&
                this.root.closest('[role="dialog"]') === null);
        }
        handleKey(ev) {
            if (!this.root.isConnected) {
                this.cleanup();
                return;
            }
            if (this.isKeyBlocked() || ev.ctrlKey || ev.metaKey || ev.altKey)
                return;
            if (!this.isKeyTargetOurs(ev.target))
                return;
            this.processPhysicalKey(ev);
        }
        isKeyTargetOurs(target) {
            if (!(target instanceof Element))
                return true;
            if (INPUT_TAGS.test(target.tagName) || target.isContentEditable) {
                return false;
            }
            const other = target.closest('.lg-ans');
            return other === null || other === this.root;
        }
        cycleActiveField(reverse) {
            const ids = this.fieldIds();
            if (ids.length <= 1)
                return false;
            const idx = ids.indexOf(this.state.activeField);
            const next = (idx < 0 ? 0 : idx + (reverse ? -1 : 1) + ids.length) % ids.length;
            this.state.activeField = ids[next] ?? this.state.activeField;
            Sound.tap();
            this.render(false);
            return true;
        }
        mappedKeyFor(k) {
            if (k === 'Backspace')
                return '⌫';
            if (k === 'Escape')
                return '清空';
            return KEY_RE.test(k) && this.isAllowedChar(k) ? k : null;
        }
        processPhysicalKey(ev) {
            const k = ev.key;
            if (k === 'ArrowLeft' || k === 'ArrowRight') {
                if (this.cycleActiveField(k === 'ArrowLeft'))
                    ev.preventDefault();
                return;
            }
            if (k === 'Enter' && this.input.shape === 'set-entry') {
                ev.preventDefault();
                this.commitDraftEntry();
                return;
            }
            const mapped = this.mappedKeyFor(k);
            if (mapped !== null) {
                ev.preventDefault();
                Sound.tap();
                this.pressKey(mapped);
            }
        }
        isAllowedChar(ch) {
            return (ch >= '0' && ch <= '9') || this.keypadExtras().includes(ch);
        }
        emitSet(list) {
            const clean = dedupeStrings(list);
            if (clean.length > 0)
                this.emit({ name: 'answer.given', item: null, value: clean });
            else
                this.emit({ name: 'answer.taken', item: null });
        }
        toggleChip(id) {
            if (this.state.locked || this.state.struck.includes(id))
                return;
            if (this.input.multi) {
                const idx = this.state.selected.indexOf(id);
                if (idx >= 0)
                    this.state.selected.splice(idx, 1);
                else
                    this.state.selected.push(id);
                this.render(false);
                if (!this.lecture)
                    this.emitSet(this.state.selected);
                return;
            }
            if (!this.lecture && this.state.selected.length === 1 && this.state.selected[0] === id) {
                this.state.selected = [];
                this.render(false);
                this.emit({ name: 'answer.taken', item: null });
                return;
            }
            this.state.selected = [id];
            this.render(false);
            this.emit({ name: 'answer.given', item: null, value: id });
        }
        pickPool(id) {
            if (this.state.locked || this.state.activeField === '')
                return;
            const fid = this.state.activeField;
            this.state.values[fid] = id;
            if (this.input.setPoint) {
                this.emitSet(this.fieldIds().map((k) => this.state.values[k] ?? ''));
            }
            else {
                this.emit({ name: 'answer.given', item: fid, value: id });
            }
            const next = this.fieldIds().find((k) => !this.state.values[k]);
            if (next !== undefined)
                this.state.activeField = next;
            this.render(false);
        }
        pressKey(key) {
            if (this.state.locked || this.state.activeField === '')
                return;
            const fid = this.state.activeField;
            const cur = applyKeyEdit(this.state.values[fid] ?? '', key);
            if (cur !== '')
                this.state.values[fid] = cur;
            else
                Reflect.deleteProperty(this.state.values, fid);
            if (this.input.shape === 'multi-entry') {
                if (!this.lecture)
                    this.emitSet(this.fieldIds().map((k) => this.state.values[k] ?? ''));
            }
            else if (this.input.shape !== 'set-entry') {
                if (!this.lecture) {
                    this.emit(cur !== ''
                        ? { name: 'answer.given', item: fid, value: cur }
                        : { name: 'answer.taken', item: fid });
                }
            }
            this.render(false);
        }
        commitDraftEntry() {
            if (this.state.locked)
                return;
            const draft = (this.state.values['draft'] ?? '').trim();
            if (draft === '')
                return;
            if (!this.state.entries.includes(draft)) {
                if (this.state.entries.length >= MAX_CAPSULE_ENTRIES)
                    return;
                this.state.entries.push(draft);
            }
            Reflect.deleteProperty(this.state.values, 'draft');
            Sound.tap();
            this.emitSet(this.state.entries);
            this.render(false);
        }
        removeEntry(val) {
            if (this.state.locked)
                return;
            this.state.entries = this.state.entries.filter((item) => item !== val);
            this.emitSet(this.state.entries);
            this.render(false);
        }
        render(instant) {
            const spotOn = this.state.spotlight && this.state.lit.length > 0;
            const nodes = [];
            if (this.input.prompt !== '' || this.input.tag !== '')
                nodes.push(this.buildPrompt());
            if (this.input.hint !== '') {
                const sub = element('div', 'lg-ans-sub');
                TeachPaper.write(sub, this.input.hint);
                nodes.push(sub);
            }
            nodes.push(...this.buildShapeBody(spotOn));
            this.root.replaceChildren(...nodes);
            if (this.view !== null)
                TeachPaper.fitScale(this.root, '--lg-ak', this.view, MIN_ANS_K);
            if (instant)
                TeachPaper.hold(this.root);
        }
        buildPrompt() {
            const box = element('div', 'lg-ans-prompt');
            if (this.input.tag !== '')
                box.append(element('span', 'lg-ans-tag', this.input.tag));
            if (this.input.prompt !== '') {
                const ask = element('span', 'lg-ans-ask');
                TeachPaper.write(ask, this.input.prompt);
                box.append(ask);
            }
            return box;
        }
        buildShapeBody(spotOn) {
            if (this.input.shape === 'chips')
                return this.buildChipsBody(spotOn);
            if (this.input.shape === 'slots')
                return this.buildSlotsBody(spotOn);
            if (this.input.shape === 'set-entry')
                return this.buildSetEntryBody(spotOn);
            return this.buildKeypadBody(spotOn);
        }
        buildChipsBody(spotOn) {
            const revealSet = revealListOf(this.state.revealed['']);
            const graded = '' in this.state.checks;
            const overallRight = this.state.checks[''] === true;
            const grid = element('div', 'lg-chips');
            for (const opt of this.input.options) {
                grid.append(this.buildChipButton(opt, { spotOn, revealSet, graded, overallRight }));
            }
            const out = [grid];
            if (this.input.multi && this.lecture && !this.state.locked) {
                const confirm = element('button', 'lg-set-submit', '确认所选');
                confirm.type = 'button';
                confirm.dataset['confirmSet'] = '1';
                confirm.addEventListener('click', () => this.emitSet(this.state.selected));
                out.push(confirm);
            }
            return out;
        }
        buildChipButton(opt, ctx) {
            const picked = this.state.selected.includes(opt.id);
            const struck = this.state.struck.includes(opt.id);
            const lit = this.state.lit.includes(opt.id);
            const inReveal = ctx.revealSet.includes(opt.id);
            const btn = element('button', 'lg-chip');
            btn.type = 'button';
            btn.dataset['opt'] = opt.id;
            btn.disabled = this.state.locked || struck;
            btn.classList.toggle('struck', struck);
            btn.classList.toggle('lit', lit);
            btn.classList.toggle('dim', ctx.spotOn && !lit);
            const icon = this.applyChipGrade(btn, {
                picked,
                inReveal,
                graded: ctx.graded,
                right: ctx.overallRight,
            });
            const label = element('span', 'lg-chip-label');
            if (opt.tex !== undefined)
                label.append(mathNode(opt.tex));
            else
                TeachPaper.write(label, opt.text ?? opt.id);
            const box = element('span', 'lg-chip-box', icon);
            box.setAttribute('aria-hidden', 'true');
            btn.append(label, box);
            btn.setAttribute('aria-label', label.textContent.trim() || opt.id);
            btn.addEventListener('click', () => this.toggleChip(opt.id));
            return btn;
        }
        applyChipGrade(btn, s) {
            if (s.graded) {
                if (s.picked && (s.right || s.inReveal)) {
                    btn.classList.add('right');
                    return '✓';
                }
                if (s.picked) {
                    btn.classList.add('wrong');
                    return '✕';
                }
                if (s.inReveal) {
                    btn.classList.add('reveal');
                    return '★';
                }
                return '';
            }
            if (s.picked) {
                btn.classList.add('picked');
                return '✓';
            }
            if (s.inReveal) {
                btn.classList.add('reveal');
                return '★';
            }
            return '';
        }
        buildSlotsBody(spotOn) {
            const poolMap = new Map(this.input.pool.map((item) => [item.id, item]));
            const sent = element('div', 'lg-sent');
            for (const p of this.input.parts) {
                if (p.slot !== undefined) {
                    sent.append(this.buildSlotButton(p.slot, poolMap, spotOn));
                }
                else {
                    sent.append(this.buildStaticFragment(p));
                }
            }
            const pool = element('div', 'lg-pool');
            for (const item of this.input.pool)
                pool.append(this.buildPoolButton(item));
            const out = [sent, pool];
            const reveal = this.buildSlotsReveal(poolMap);
            if (reveal !== null)
                out.push(reveal);
            return out;
        }
        createSlotShell(fid, dataKey, ckKey, spotOn) {
            const val = this.state.values[fid] ?? '';
            const lit = this.state.lit.includes(fid);
            const btn = element('button', 'lg-slot');
            btn.type = 'button';
            btn.dataset[dataKey] = fid;
            btn.disabled = this.state.locked;
            btn.classList.toggle('active', this.state.activeField === fid && !this.state.locked);
            btn.classList.toggle('filled', val !== '');
            btn.classList.toggle('lit', lit);
            btn.classList.toggle('dim', spotOn && !lit);
            const ck = ckKey in this.state.checks
                ? this.state.checks[ckKey]
                : '' in this.state.checks
                    ? this.state.checks['']
                    : undefined;
            if (ck !== undefined) {
                btn.classList.add(ck ? 'right' : 'wrong');
            }
            return btn;
        }
        buildSlotButton(slot, poolMap, spotOn) {
            const fid = slot.id;
            const ckKey = this.input.setPoint ? '' : fid;
            const btn = this.createSlotShell(fid, 'slot', ckKey, spotOn);
            this.fillSlotLabel(btn, slot, this.state.values[fid] ?? '', poolMap);
            btn.setAttribute('aria-label', btn.textContent.trim() || fid);
            btn.addEventListener('click', () => this.tapSlot(fid));
            return btn;
        }
        fillSlotLabel(btn, slot, val, poolMap) {
            const matched = val !== '' ? poolMap.get(val) : undefined;
            if (matched === undefined) {
                writeFormattedVal(btn, val, slot.placeholder ?? '点击填入');
                return;
            }
            if (matched.tex !== undefined)
                btn.append(mathNode(matched.tex));
            else
                TeachPaper.write(btn, matched.label ?? matched.id);
        }
        tapSlot(fid) {
            if (this.state.locked)
                return;
            if (this.state.activeField === fid && (this.state.values[fid] ?? '') !== '') {
                Reflect.deleteProperty(this.state.values, fid);
                if (this.input.setPoint) {
                    this.emitSet(this.fieldIds().map((k) => this.state.values[k] ?? ''));
                }
                else {
                    this.emit({ name: 'answer.taken', item: fid });
                }
            }
            this.state.activeField = fid;
            this.render(false);
        }
        buildPoolButton(item) {
            const btn = element('button', 'lg-pool-btn');
            btn.type = 'button';
            btn.dataset['pool'] = item.id;
            btn.disabled = this.state.locked;
            if (item.tex !== undefined)
                btn.append(mathNode(item.tex));
            else
                TeachPaper.write(btn, item.label ?? item.id);
            btn.setAttribute('aria-label', btn.textContent.trim() || item.id);
            btn.addEventListener('click', () => this.pickPool(item.id));
            return btn;
        }
        buildSlotsReveal(poolMap) {
            const keys = Object.keys(this.state.revealed);
            if (keys.length === 0)
                return null;
            const note = element('div', 'lg-reveal-note');
            note.append('参考答案：');
            keys.forEach((k, idx) => {
                if (idx > 0)
                    note.append('；');
                if (k !== '')
                    note.append(`${k} → `);
                const raw = this.state.revealed[k];
                const entries = Array.isArray(raw) ? raw : [raw ?? ''];
                entries.forEach((entry, j) => {
                    if (j > 0)
                        note.append(' 、 ');
                    const item = poolMap.get(entry);
                    if (item !== undefined) {
                        if (item.tex !== undefined)
                            note.append(mathNode(item.tex));
                        else
                            TeachPaper.write(note, item.label ?? item.id);
                    }
                    else {
                        writeFormattedVal(note, entry);
                    }
                });
            });
            return note;
        }
        buildKeypadBody(spotOn) {
            const parts = this.input.shape === 'multi-entry' ? this.multiEntryFragments() : this.input.parts;
            const sent = element('div', 'lg-sent');
            for (const p of parts) {
                if (p.field !== undefined) {
                    sent.append(this.buildFieldButton(p.field.id, p.field.placeholder, spotOn));
                }
                else {
                    sent.append(this.buildStaticFragment(p));
                }
            }
            const out = [sent, this.buildKeypadGrid()];
            if (this.lecture && !this.state.locked) {
                const confirm = element('button', 'lg-set-submit', '确认答案');
                confirm.type = 'button';
                confirm.dataset['confirmKeypad'] = '1';
                const fid = this.state.activeField || this.fieldIds()[0] || '';
                const vals = this.fieldIds().map((k) => (this.state.values[k] ?? '').trim());
                confirm.disabled = vals.every((v) => v === '');
                confirm.addEventListener('click', () => {
                    if (this.input.shape === 'multi-entry') {
                        this.emitSet(this.fieldIds().map((k) => this.state.values[k] ?? ''));
                    }
                    else {
                        const v = (this.state.values[fid] ?? '').trim();
                        if (v !== '')
                            this.emit({ name: 'answer.given', item: fid, value: v });
                    }
                });
                out.push(confirm);
            }
            const reveal = this.buildNumericReveal();
            if (reveal !== null)
                out.push(reveal);
            return out;
        }
        buildSetEntryBody(spotOn) {
            const sent = element('div', 'lg-sent');
            if (this.input.prefix !== '') {
                const pre = element('span', 'lg-sent-text');
                TeachPaper.write(pre, this.input.prefix);
                sent.append(pre);
            }
            sent.append(this.buildFieldButton('draft', '输入一个解', spotOn));
            const addBtn = element('button', 'lg-add-btn', '+ 添加');
            addBtn.type = 'button';
            addBtn.dataset['addEntry'] = '1';
            addBtn.disabled =
                this.state.locked ||
                    (this.state.values['draft'] ?? '').trim() === '' ||
                    this.state.entries.length >= MAX_CAPSULE_ENTRIES;
            addBtn.addEventListener('click', () => this.commitDraftEntry());
            sent.append(addBtn);
            const out = [sent];
            if (this.state.entries.length > 0)
                out.push(this.buildCapsules());
            out.push(this.buildKeypadGrid());
            const reveal = this.buildNumericReveal();
            if (reveal !== null)
                out.push(reveal);
            return out;
        }
        buildCapsules() {
            const wrap = element('div', 'lg-capsules');
            const graded = '' in this.state.checks;
            const right = this.state.checks[''] === true;
            for (const val of this.state.entries) {
                const pill = element('div', 'lg-capsule');
                pill.dataset['capsule'] = val;
                if (graded)
                    pill.classList.add(right ? 'right' : 'wrong');
                const body = element('span', 'lg-cap-val');
                writeFormattedVal(body, val);
                const del = element('button', 'lg-cap-del', '×');
                del.type = 'button';
                del.dataset['removeEntry'] = val;
                del.disabled = this.state.locked;
                del.setAttribute('aria-label', `删除 ${val}`);
                del.addEventListener('click', () => this.removeEntry(val));
                pill.append(body, del);
                wrap.append(pill);
            }
            return wrap;
        }
        multiEntryFragments() {
            const count = this.input.count ?? 2;
            const list = [];
            if (this.input.prefix !== '')
                list.push({ text: this.input.prefix });
            for (let j = 0; j < count; j += 1) {
                if (j > 0)
                    list.push({ text: this.input.joiner });
                list.push({ field: { id: String(j) } });
            }
            return list;
        }
        buildFieldButton(fid, placeholder, spotOn) {
            const ckKey = this.input.shape === 'multi-entry' || this.input.shape === 'set-entry' ? '' : fid;
            const btn = this.createSlotShell(fid, 'field', ckKey, spotOn);
            writeFormattedVal(btn, this.state.values[fid] ?? '', placeholder ?? '待填');
            btn.setAttribute('aria-label', btn.textContent.trim() || fid);
            btn.addEventListener('click', () => {
                if (this.state.locked)
                    return;
                this.state.activeField = fid;
                this.render(false);
            });
            return btn;
        }
        buildStaticFragment(p) {
            const span = element('span', 'lg-sent-text');
            if (p.tex !== undefined)
                span.append(mathNode(p.tex));
            else if (p.text !== undefined)
                TeachPaper.write(span, p.text);
            return span;
        }
        buildKeypadGrid() {
            const pad = element('div', 'lg-keypad');
            pad.setAttribute('role', 'group');
            pad.setAttribute('aria-label', '数字键盘');
            for (const cell of keypadLayout(this.keypadExtras())) {
                const btn = element('button', cell.cls === '' ? 'lg-key' : `lg-key ${cell.cls}`);
                btn.type = 'button';
                btn.dataset['key'] = cell.key;
                btn.disabled = this.state.locked;
                btn.style.gridColumn = cell.col;
                btn.style.gridRow = cell.row;
                btn.textContent = cell.key === '-' ? '−' : cell.key;
                const aria = KEY_ARIA[cell.key];
                if (aria !== undefined)
                    btn.setAttribute('aria-label', aria);
                btn.addEventListener('click', () => this.pressKey(cell.key));
                pad.append(btn);
            }
            return pad;
        }
        buildNumericReveal() {
            const keys = Object.keys(this.state.revealed);
            if (keys.length === 0)
                return null;
            const note = element('div', 'lg-reveal-note');
            note.append('正确答案：');
            keys.forEach((k, idx) => {
                if (idx > 0)
                    note.append('；');
                const rv = this.state.revealed[k];
                if (Array.isArray(rv)) {
                    rv.forEach((item, j) => {
                        if (j > 0)
                            note.append(' 、 ');
                        writeFormattedVal(note, item);
                    });
                }
                else if (rv !== undefined) {
                    if (k !== '')
                        note.append(`${k} = `);
                    writeFormattedVal(note, rv);
                }
            });
            return note;
        }
    }
    LessonComponents.register('logic-answer', {
        interfaces: ['answer', 'point', 'strike', 'positions'],
        fluid: true,
        create: (host, input, env) => new LogicAnswer(host, input, env),
    });
}
