"use strict";
// PlaceBlocks (logic/place-blocks): visual block board for number slicing,
// 60fps curved Bezier regrouping, chunk bundling and low/high bound clamping.
// Zero dependency on music/.
//
// Inputs: { mode?, title?, badge?, source?, blocks?, cutAfter?, cutLabel?,
// bound?, caption?, kept?, dismissed? }.
// Interfaces: blocks, point, positions.
//   blocks.load      initialize board (mode: 'blocks' | 'bound')
//   blocks.slice     animated cut transition revealing chunks + dashed cut line
//   blocks.group     60fps curved peel-and-fly regrouping into labeled buckets
//   blocks.bundle    60fps curved bundling of matching chunks into one block
//   blocks.bound     progressive reveal of low bound, high bound and lock verdict
//   blocks.check     mark block IDs kept (green check) or dismissed (red strike)
//   point.highlight / point.spotlight / point.clear
//   positions.rect   bounding rect of any block/bound id or board root
// Events: { name: 'blocks.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const MIN_K = 0.68;
    const BLOCK_TONES = new Set(['blue', 'amber', 'teal', 'good', 'wrong']);
    const util = LessonComponents.util;
    const { element, shape, text, record, writeMath } = TeachPaper;
    const { clamp01, easeInOut, lerp, quad, px, stageScale, measureIn } = AnimKit;
    const toneOf = (raw) => {
        const s = text(raw);
        return BLOCK_TONES.has(s) ? s : undefined;
    };
    const labelOfItem = (item) => {
        if (item === undefined)
            return '';
        if (typeof item === 'string')
            return item;
        return item.text ?? item.tex ?? '';
    };
    const parseRich = (raw) => {
        if (typeof raw === 'string' || typeof raw === 'number')
            return String(raw);
        const obj = record(raw);
        const tex = text(obj['tex']);
        if (tex !== '')
            return { tex };
        const txt = text(obj['text']);
        return txt !== '' ? { text: txt } : '';
    };
    const parseBlock = (raw) => {
        const b = record(raw);
        const item = { id: text(b['id']) };
        const tex = text(b['tex']);
        const txt = text(b['text']);
        const tag = text(b['tag']);
        const op = text(b['op']);
        const tone = toneOf(b['tone']);
        if (tex !== '')
            item.tex = tex;
        if (txt !== '')
            item.text = txt;
        if (tag !== '')
            item.tag = tag;
        if (op !== '')
            item.op = op;
        if (tone !== undefined)
            item.tone = tone;
        if (b['compact'] === true)
            item.compact = true;
        if (b['hidden'] === true)
            item.hidden = true;
        return item;
    };
    const parseSource = (raw) => {
        if (raw === undefined || raw === null || raw === '')
            return null;
        if (typeof raw === 'string' || typeof raw === 'number')
            return String(raw);
        const obj = record(raw);
        const src = {};
        const label = text(obj['label']);
        const tex = text(obj['tex']);
        const txt = text(obj['text']);
        if (label !== '')
            src.label = label;
        if (tex !== '')
            src.tex = tex;
        if (txt !== '')
            src.text = txt;
        if (Array.isArray(obj['chips'])) {
            src.chips = obj['chips'].map((rawChip) => {
                const c = record(rawChip);
                const chip = {};
                if (text(c['tex']) !== '')
                    chip.tex = text(c['tex']);
                if (text(c['text']) !== '')
                    chip.text = text(c['text']);
                const tone = toneOf(c['tone']);
                if (tone !== undefined)
                    chip.tone = tone;
                return chip;
            });
        }
        return src;
    };
    const normCuts = (cutAfter) => {
        if (cutAfter === undefined || cutAfter === null || cutAfter === false)
            return [];
        return util
            .list(cutAfter)
            .map(Number)
            .filter((n) => !Number.isNaN(n) && n >= 0);
    };
    const parseBound = (raw) => {
        const b = record(raw);
        return {
            low: parseRich(b['low']),
            target: parseRich(b['target']),
            high: parseRich(b['high']),
            lowNote: text(b['lowNote']),
            highNote: text(b['highNote']),
            targetNote: text(b['targetNote']),
            verdict: parseRich(b['verdict']),
            showLow: b['showLow'] === true,
            showHigh: b['showHigh'] === true,
            showVerdict: b['showVerdict'] === true,
        };
    };
    const buildState = (raw) => {
        const i = record(raw);
        const hasBound = i['bound'] !== undefined && i['bound'] !== null;
        const mode = i['mode'] === 'bound' || (i['mode'] !== 'blocks' && hasBound) ? 'bound' : 'blocks';
        return {
            mode,
            title: text(i['title']),
            badge: text(i['badge']),
            source: parseSource(i['source']),
            blocks: util.list(i['blocks']).map(parseBlock),
            cutAfter: normCuts(i['cutAfter']),
            cutLabel: text(i['cutLabel']) || '切开',
            bound: hasBound ? parseBound(i['bound']) : null,
            caption: text(i['caption']),
            kept: util.list(i['kept']).map(text),
            dismissed: util.list(i['dismissed']).map(text),
            highlighted: util.list(i['highlighted']).map(text),
            spotlighted: util.list(i['spotlighted']).map(text),
        };
    };
    const parseGroupSpec = (raw) => {
        const g = record(raw);
        return {
            id: text(g['id']),
            from: util.list(g['from']).map(text),
            tex: text(g['tex']) || undefined,
            text: text(g['text']) || undefined,
            tag: text(g['tag']) || undefined,
            tone: toneOf(g['tone']),
            op: text(g['op']) || undefined,
            compact: g['compact'] === true,
        };
    };
    const toneStroke = (tone) => {
        if (tone === 'amber')
            return 'var(--th-alert)';
        if (tone === 'teal')
            return 'var(--th-wood-a)';
        if (tone === 'good')
            return 'var(--th-glass-right)';
        if (tone === 'wrong')
            return 'var(--th-wrong)';
        return 'var(--th-accent)';
    };
    const stepGroupFlight = (fl, raw) => {
        const local = clamp01((raw - fl.stagger) / (1 - fl.stagger));
        if (local < 0.18) {
            const p = easeInOut(local / 0.18);
            fl.node.style.left = px(fl.sx);
            fl.node.style.top = px(fl.sy + (fl.arcLift < 0 ? -8 : 8) * p);
            fl.node.style.transform = `translate(-50%, -50%) scale(${lerp(1, 1.08, p).toFixed(3)})`;
            fl.node.style.opacity = '1';
            return;
        }
        const t = easeInOut((local - 0.18) / 0.82);
        const x = quad(fl.sx, fl.cx, fl.tx, t);
        const y = quad(fl.sy, fl.cy, fl.ty, t);
        const op = local > 0.78 ? Math.max(0, 1 - (local - 0.78) / 0.22) : 1;
        fl.node.style.left = px(x);
        fl.node.style.top = px(y);
        fl.node.style.transform = `translate(-50%, -50%) scale(${lerp(1.08, 0.78, t).toFixed(3)})`;
        fl.node.style.opacity = String(op);
    };
    const groupToBlock = (g) => ({
        id: g.id,
        ...(g.tex !== undefined ? { tex: g.tex } : {}),
        ...(g.text !== undefined ? { text: g.text } : {}),
        ...(g.tag !== undefined ? { tag: g.tag } : {}),
        ...(g.tone !== undefined ? { tone: g.tone } : {}),
        ...(g.op !== undefined ? { op: g.op } : {}),
        ...(g.compact ? { compact: true } : {}),
        hidden: false,
    });
    const patchBoundSpec = (b, v) => {
        const richFields = ['low', 'target', 'high', 'verdict'];
        for (const key of richFields) {
            if (v[key] !== undefined)
                b[key] = parseRich(v[key]);
        }
        const noteFields = ['lowNote', 'highNote', 'targetNote'];
        for (const key of noteFields) {
            if (v[key] !== undefined)
                b[key] = text(v[key]);
        }
        const flagFields = ['showLow', 'showHigh', 'showVerdict'];
        for (const key of flagFields) {
            if (v[key] !== undefined)
                b[key] = v[key] === true;
        }
    };
    const replaceBundledBlocks = (blocks, ids, result) => {
        const next = [];
        let inserted = false;
        for (const b of blocks) {
            if (!ids.includes(b.id)) {
                next.push(b);
            }
            else if (!inserted) {
                inserted = true;
                next.push({ ...result, hidden: false });
            }
        }
        if (!inserted)
            next.push({ ...result, hidden: false });
        return next;
    };
    const mergeUnique = (list, additions) => {
        const out = [...list];
        for (const id of additions) {
            if (!out.includes(id))
                out.push(id);
        }
        return out;
    };
    class PlaceBlocks extends LessonComponents.Base {
        root = element('div', 'lg-pb');
        quiet;
        dispatch;
        state;
        view = null;
        raf = 0;
        timers = [];
        animResolve = null;
        pendingCommit = null;
        constructor(host, input, env) {
            super();
            this.quiet = env['mode'] === 'practice';
            this.state = buildState(input);
            this.dispatch = this.buildCommands();
            Sound.pressable(this.root);
            host.append(this.root);
            this.root.addEventListener('click', (ev) => this.emitTap(ev.target));
            this.root.addEventListener('keydown', (ev) => {
                if (ev.key !== 'Enter' && ev.key !== ' ')
                    return;
                if (this.emitTap(ev.target))
                    ev.preventDefault();
            });
            this.render({ noAnim: true });
        }
        stop() {
            this.cancelAnim(true);
            this.render({ noAnim: true });
        }
        call(name, value, context, extra) {
            return this.dispatch(name, value, context, extra);
        }
        fit(view) {
            this.view = TeachPaper.view(view);
            TeachPaper.fitScale(this.root, '--lg-pb-k', this.view, MIN_K);
            return null;
        }
        getState() {
            return util.clone(this.state);
        }
        setState(next) {
            this.cancelAnim(false);
            if (next !== null && typeof next === 'object') {
                this.state = buildState(next);
                this.render({ noAnim: true });
            }
        }
        cue(kind, hurry = false) {
            if (!hurry && !this.quiet)
                Sound.cue(kind);
        }
        buildCommands() {
            return TeachPaper.commands('place-blocks', {
                'blocks.load': (v) => this.loadBoard(v),
                'blocks.slice': (v, hurry) => this.runSlice(record(v), hurry),
                'blocks.group': (v, hurry) => this.runGroup(record(v), hurry),
                'blocks.bundle': (v, hurry) => this.runBundle(record(v), hurry),
                'blocks.bound': (v, hurry) => this.runBound(record(v), hurry),
                'blocks.check': (v, hurry) => this.runCheck(record(v), hurry),
                'point.highlight': (v) => this.applyPoint(util.list(v).map(text), []),
                'point.spotlight': (v) => this.applyPoint([], util.list(v).map(text)),
                'point.clear': () => this.applyPoint([], []),
                'positions.rect': (v) => this.rectOf(v),
            });
        }
        emitTap(target) {
            if (!(target instanceof Element))
                return false;
            const hit = target.closest('[data-tap-id]');
            if (hit === null || !this.root.contains(hit))
                return false;
            const id = hit.dataset['tapId'] ?? '';
            if (id === '')
                return false;
            this.emit({ name: 'blocks.tap', id });
            return true;
        }
        schedule(fn, ms) {
            const id = window.setTimeout(() => {
                this.timers = this.timers.filter((t) => t !== id);
                fn();
            }, ms);
            this.timers.push(id);
        }
        waitSettle(ms) {
            return new Promise((resolve) => {
                this.animResolve = resolve;
                this.schedule(() => {
                    if (this.animResolve !== resolve)
                        return;
                    this.animResolve = null;
                    resolve();
                }, ms);
            });
        }
        cancelAnim(commitPending = true) {
            if (this.raf !== 0)
                cancelAnimationFrame(this.raf);
            this.raf = 0;
            for (const id of this.timers)
                window.clearTimeout(id);
            this.timers = [];
            const commit = this.pendingCommit;
            this.pendingCommit = null;
            if (commitPending && commit !== null)
                commit();
            this.root.querySelector('.lg-pb-fx')?.replaceChildren();
            const resolve = this.animResolve;
            this.animResolve = null;
            resolve?.();
        }
        findById(id) {
            for (const node of this.root.querySelectorAll('[data-id]')) {
                if (node.dataset['id'] === id)
                    return node;
            }
            return null;
        }
        rectOf(v) {
            const id = text(v);
            return TeachPaper.rect(id === '' ? this.root : this.findById(id));
        }
        loadBoard(v) {
            this.cancelAnim(false);
            this.state = buildState(v);
            this.render({ noAnim: true });
        }
        applyPoint(highlighted, spotlighted) {
            this.cancelAnim();
            this.state.highlighted = highlighted;
            this.state.spotlighted = spotlighted;
            this.render({ noAnim: true });
        }
        runCheck(v, hurry) {
            this.cancelAnim();
            const s = this.state;
            if (v['clear'] === true) {
                s.kept = [];
                s.dismissed = [];
            }
            const keepIds = util.list(v['keep']).map(text);
            const dropIds = util.list(v['dismiss']).map(text);
            s.dismissed = mergeUnique(s.dismissed.filter((x) => !keepIds.includes(x)), dropIds);
            s.kept = mergeUnique(s.kept.filter((x) => !dropIds.includes(x)), keepIds);
            if (v['caption'] !== undefined)
                s.caption = text(v['caption']);
            if (keepIds.length > 0 || dropIds.length > 0) {
                this.cue(dropIds.length > 0 && keepIds.length === 0 ? 'cancel' : 'pop', hurry);
            }
            this.render({ noAnim: hurry });
        }
        render(opts) {
            const noAnim = opts.noAnim === true;
            const s = this.state;
            this.root.classList.toggle('lg-pb-has-spot', s.spotlighted.length > 0);
            const children = [];
            if (s.title !== '' || s.badge !== '')
                children.push(this.buildHeader());
            if (s.source !== null && s.source !== '')
                children.push(this.buildSource(s.source));
            const stage = element('div', 'lg-pb-stage');
            stage.append(s.mode === 'bound' ? this.buildBound(noAnim, opts) : this.buildBlocks(noAnim, opts));
            const fx = element('div', 'lg-pb-fx');
            fx.setAttribute('aria-hidden', 'true');
            stage.append(fx);
            children.push(stage);
            if (s.caption !== '') {
                const cap = element('div', 'lg-pb-caption');
                TeachPaper.write(cap, s.caption);
                children.push(cap);
            }
            this.root.replaceChildren(...children);
            if (this.view !== null)
                TeachPaper.fitScale(this.root, '--lg-pb-k', this.view, MIN_K);
        }
        buildHeader() {
            const head = element('div', 'lg-pb-head');
            head.append(element('div', 'lg-pb-title', this.state.title));
            if (this.state.badge !== '')
                head.append(element('div', 'lg-pb-badge', this.state.badge));
            return head;
        }
        buildSource(source) {
            const box = element('div', 'lg-pb-source');
            box.dataset['id'] = 'source';
            if (typeof source === 'object' && source.label !== undefined && source.label !== '') {
                box.append(element('div', 'lg-pb-source-label', source.label));
            }
            if (typeof source === 'object' && source.chips !== undefined && source.chips.length > 0) {
                const strip = element('div', 'lg-pb-source-chips');
                for (const ch of source.chips) {
                    const chip = element('span', 'lg-pb-chip');
                    if (ch.tone !== undefined)
                        chip.dataset['tone'] = ch.tone;
                    writeMath(chip, ch);
                    strip.append(chip);
                }
                box.append(strip);
            }
            else {
                const val = element('div', 'lg-pb-source-val');
                writeMath(val, source);
                box.append(val);
            }
            return box;
        }
        buildBlocks(noAnim, opts) {
            const s = this.state;
            const visible = s.blocks.filter((b) => b.hidden !== true);
            const row = element('div', 'lg-pb-row');
            visible.forEach((b, idx) => {
                if (idx > 0 && b.op !== undefined) {
                    const op = element('div', 'lg-pb-op');
                    writeMath(op, b.op);
                    row.append(op);
                }
                row.append(this.buildBlockCard(b, idx, noAnim, opts));
                if (s.cutAfter.includes(idx) && idx < visible.length - 1) {
                    row.append(this.buildCutDivider(!noAnim && opts.sliceAnim === true));
                }
            });
            return row;
        }
        buildBlockCard(b, idx, noAnim, opts) {
            const card = element('div', 'lg-pb-block');
            this.decorateBlockState(card, b, idx, { noAnim, opts });
            card.dataset['id'] = b.id;
            card.dataset['tapId'] = b.id;
            if (b.tone !== undefined)
                card.dataset['tone'] = b.tone;
            if (b.compact === true)
                card.dataset['compact'] = 'true';
            card.setAttribute('role', 'button');
            card.tabIndex = 0;
            const val = element('div', 'lg-pb-val');
            writeMath(val, b);
            card.append(val);
            if (b.tag !== undefined) {
                const tag = element('div', 'lg-pb-tag');
                TeachPaper.write(tag, b.tag);
                card.append(tag);
            }
            else if (b.text === undefined) {
                card.setAttribute('aria-label', val.textContent.trim() || labelOfItem(b) || b.id);
            }
            return card;
        }
        decorateBlockState(card, b, idx, render) {
            const s = this.state;
            const isKeep = s.kept.includes(b.id);
            const isDismiss = s.dismissed.includes(b.id);
            card.classList.toggle('lg-pb-keep', isKeep);
            card.classList.toggle('lg-pb-dismiss', isDismiss);
            card.classList.toggle('lg-pb-lit', s.highlighted.includes(b.id));
            card.classList.toggle('lg-pb-spot', s.spotlighted.includes(b.id));
            if (!render.noAnim)
                this.applyBlockAnim(card, b.id, idx, render.opts);
            this.appendStatusMark(card, isKeep, isDismiss);
        }
        appendStatusMark(card, isKeep, isDismiss) {
            if (!isKeep && !isDismiss)
                return;
            const mark = element('div', `lg-pb-mark ${isKeep ? 'lg-pb-mark-keep' : 'lg-pb-mark-dismiss'}`, isKeep ? '✓' : '✕');
            mark.setAttribute('aria-hidden', 'true');
            card.append(mark);
        }
        applyBlockAnim(card, id, idx, opts) {
            if (opts.bundleInId === id) {
                card.classList.add('lg-pb-anim-bundle-in');
            }
            else if (opts.revealedIds?.includes(id) === true) {
                card.classList.add('lg-pb-anim-reveal');
            }
            else if (opts.sliceAnim === true && this.state.cutAfter.length > 0) {
                const firstCut = this.state.cutAfter[0] ?? 0;
                card.classList.add(idx <= firstCut ? 'lg-pb-anim-split-l' : 'lg-pb-anim-split-r');
            }
        }
        buildCutDivider(animate) {
            const cut = element('div', animate ? 'lg-pb-cut lg-pb-anim-cut' : 'lg-pb-cut');
            cut.setAttribute('aria-hidden', 'true');
            if (this.state.cutLabel !== '')
                cut.append(element('div', 'lg-pb-cut-tag', this.state.cutLabel));
            cut.append(element('div', 'lg-pb-cut-line'));
            return cut;
        }
        buildBound(noAnim, opts) {
            const b = this.state.bound ?? parseBound({});
            const clamp = element('div', 'lg-pb-clamp');
            const row = element('div', 'lg-pb-bound-row');
            row.append(this.buildBoundCard({
                id: 'low',
                cls: 'lg-pb-bcard-low',
                role: '下界（估小）',
                val: b.low,
                note: b.lowNote,
                shown: b.showLow,
                anim: !noAnim && opts.newLow === true ? 'lg-pb-anim-slide-l' : '',
            }), this.buildIneq(b.showLow), this.buildBoundCard({
                id: 'target',
                cls: 'lg-pb-bcard-target',
                role: '目标',
                val: b.target,
                note: b.targetNote,
                shown: true,
                anim: '',
            }), this.buildIneq(b.showHigh), this.buildBoundCard({
                id: 'high',
                cls: 'lg-pb-bcard-high',
                role: '上界（估大）',
                val: b.high,
                note: b.highNote,
                shown: b.showHigh,
                anim: !noAnim && opts.newHigh === true ? 'lg-pb-anim-slide-r' : '',
            }));
            clamp.append(row, this.buildCaliper(b));
            if (b.showVerdict && labelOfItem(b.verdict) !== '') {
                clamp.append(this.buildVerdict(b.verdict, !noAnim && opts.newVerdict === true));
            }
            return clamp;
        }
        buildIneq(active) {
            const el = element('div', active ? 'lg-pb-ineq lg-pb-ineq-on' : 'lg-pb-ineq', '<');
            el.setAttribute('aria-hidden', 'true');
            return el;
        }
        buildBoundCard(spec) {
            const s = this.state;
            const card = element('div', `lg-pb-bcard ${spec.cls}`);
            if (!spec.shown)
                card.classList.add('lg-pb-bcard-hidden');
            if (s.highlighted.includes(spec.id))
                card.classList.add('lg-pb-lit');
            if (s.spotlighted.includes(spec.id))
                card.classList.add('lg-pb-spot');
            if (spec.anim !== '')
                card.classList.add(spec.anim);
            card.dataset['id'] = spec.id;
            card.dataset['tapId'] = spec.id;
            card.setAttribute('role', 'button');
            card.tabIndex = 0;
            card.append(element('div', 'lg-pb-brole', spec.role));
            const val = element('div', 'lg-pb-bval');
            if (spec.shown)
                writeMath(val, spec.val);
            else
                val.append('?');
            card.append(val);
            if (spec.shown && spec.note !== '') {
                const note = element('div', 'lg-pb-bnote');
                TeachPaper.write(note, spec.note);
                card.append(note);
            }
            return card;
        }
        buildCaliper(b) {
            const cal = element('div', 'lg-pb-caliper');
            if (b.showLow)
                cal.classList.add('lg-pb-cal-low');
            if (b.showHigh)
                cal.classList.add('lg-pb-cal-high');
            cal.setAttribute('aria-hidden', 'true');
            const rail = element('div', 'lg-pb-caliper-rail');
            rail.append(element('div', 'lg-pb-caliper-fill'));
            cal.append(rail, element('div', 'lg-pb-caliper-jaw lg-pb-caliper-jaw-l'), element('div', 'lg-pb-caliper-dot'), element('div', 'lg-pb-caliper-jaw lg-pb-caliper-jaw-r'));
            return cal;
        }
        buildVerdict(verdict, animate) {
            const pill = element('div', 'lg-pb-verdict');
            if (this.state.highlighted.includes('verdict'))
                pill.classList.add('lg-pb-lit');
            if (this.state.spotlighted.includes('verdict'))
                pill.classList.add('lg-pb-spot');
            if (animate)
                pill.classList.add('lg-pb-anim-verdict');
            pill.dataset['id'] = 'verdict';
            pill.dataset['tapId'] = 'verdict';
            pill.setAttribute('role', 'button');
            pill.tabIndex = 0;
            const icon = element('div', 'lg-pb-verdict-icon', '✓');
            icon.setAttribute('aria-hidden', 'true');
            const body = element('div', 'lg-pb-verdict-text');
            writeMath(body, verdict);
            pill.append(icon, body);
            return pill;
        }
        runSlice(v, hurry) {
            this.cancelAnim();
            const s = this.state;
            s.mode = 'blocks';
            const revealedIds = this.applySliceBlocks(v);
            if (v['cutAfter'] !== undefined)
                s.cutAfter = normCuts(v['cutAfter']);
            if (v['cutLabel'] !== undefined)
                s.cutLabel = text(v['cutLabel']);
            if (v['caption'] !== undefined)
                s.caption = text(v['caption']);
            this.cue('split', hurry);
            this.render({ noAnim: hurry, sliceAnim: !hurry, revealedIds });
            return hurry ? Promise.resolve() : this.waitSettle(480);
        }
        applySliceBlocks(v) {
            const revealed = [];
            if (v['blocks'] !== undefined) {
                this.state.blocks = util.list(v['blocks']).map(parseBlock);
                for (const b of this.state.blocks) {
                    if (b.hidden !== true)
                        revealed.push(b.id);
                }
            }
            if (v['reveal'] === undefined)
                return revealed;
            const rev = util.list(v['reveal']).map(text);
            for (const b of this.state.blocks) {
                if (!rev.includes(b.id))
                    continue;
                if (b.hidden === true)
                    revealed.push(b.id);
                b.hidden = false;
            }
            return revealed;
        }
        runGroup(v, hurry) {
            this.cancelAnim();
            const groups = util.list(v['groups']).map(parseGroupSpec);
            if (groups.length === 0)
                return Promise.resolve();
            const oldStage = this.root.querySelector('.lg-pb-stage');
            const sources = !hurry && oldStage !== null && this.state.mode === 'blocks'
                ? this.measureGroupSources(oldStage, groups)
                : [];
            this.commitGroupState(this.deriveGroupSource(v, groups), groups.map(groupToBlock), v);
            this.render({ noAnim: true });
            const dur = typeof v['duration'] === 'number' && v['duration'] > 0 ? v['duration'] : 840;
            return this.launchGroupFlight(groups, sources, dur);
        }
        launchGroupFlight(groups, sources, dur) {
            const stage = this.root.querySelector('.lg-pb-stage');
            const fx = stage?.querySelector('.lg-pb-fx') ?? null;
            if (sources.length === 0 || stage === null || fx === null)
                return Promise.resolve();
            return this.animateGroupFlight(stage, fx, { groups, sources, dur });
        }
        commitGroupState(source, blocks, v) {
            const s = this.state;
            s.mode = 'blocks';
            s.source = source;
            s.blocks = blocks;
            s.cutAfter = v['cutAfter'] !== undefined ? normCuts(v['cutAfter']) : [];
            if (v['cutLabel'] !== undefined)
                s.cutLabel = text(v['cutLabel']);
            if (v['caption'] !== undefined)
                s.caption = text(v['caption']);
            s.kept = [];
            s.dismissed = [];
            s.highlighted = [];
            s.spotlighted = [];
        }
        deriveGroupSource(v, groups) {
            if (v['source'] !== undefined)
                return parseSource(v['source']);
            const prevVisible = this.state.blocks.filter((b) => b.hidden !== true);
            if (v['keepSourceChips'] === false || prevVisible.length < 2) {
                return util.clone(this.state.source);
            }
            const fromTone = new Map();
            for (const g of groups) {
                for (const fid of g.from)
                    fromTone.set(fid, g.tone);
            }
            const cur = this.state.source;
            const label = typeof cur === 'object' && cur?.label ? cur.label : '原数';
            return {
                label,
                chips: prevVisible.map((b) => {
                    const tone = fromTone.get(b.id) ?? b.tone;
                    return {
                        ...(b.tex !== undefined ? { tex: b.tex } : {}),
                        ...(b.text !== undefined ? { text: b.text } : {}),
                        ...(tone !== undefined ? { tone } : {}),
                    };
                }),
            };
        }
        measureGroupSources(stage, groups) {
            const scale = stageScale(stage);
            const sources = [];
            groups.forEach((g, gIdx) => {
                g.from.forEach((fid, orderIdx) => {
                    const el = this.findById(fid);
                    if (el === null)
                        return;
                    const box = measureIn(el, scale);
                    const cloneEl = el.cloneNode(true);
                    cloneEl.removeAttribute('data-id');
                    cloneEl.removeAttribute('data-tap-id');
                    cloneEl.classList.add('lg-pb-fly');
                    if (g.tone !== undefined)
                        cloneEl.dataset['tone'] = g.tone;
                    sources.push({
                        gIdx,
                        gId: g.id,
                        tone: g.tone ?? '',
                        orderIdx,
                        cloneEl,
                        sx: box.cx,
                        sy: box.cy,
                        w: box.w,
                        h: box.h,
                    });
                });
            });
            return sources;
        }
        animateGroupFlight(stage, fx, opts) {
            const scale = stageScale(stage);
            const destEls = [...stage.querySelectorAll('.lg-pb-row > *')];
            for (const child of destEls) {
                child.style.transition = 'none';
                child.style.opacity = '0';
                child.style.transform = 'scale(0.92)';
            }
            const destById = new Map();
            for (const g of opts.groups) {
                const box = measureIn(this.findById(g.id), scale);
                if (box !== null)
                    destById.set(g.id, { cx: box.cx, cy: box.cy });
            }
            const svg = shape('svg', { class: 'lg-pb-fx-svg', 'aria-hidden': 'true' });
            svg.style.opacity = '0';
            fx.replaceChildren(svg);
            const ghosts = [];
            const flyers = [];
            for (const src of opts.sources) {
                const dst = destById.get(src.gId);
                if (dst === undefined)
                    continue;
                // Separate alternating group arcs vertically so streams never collide in mid-air.
                const arcLift = src.gIdx % 2 === 0 ? -36 : 32;
                const cx = (src.sx + dst.cx) / 2;
                const cy = (src.sy + dst.cy) / 2 + arcLift;
                svg.append(shape('path', {
                    d: `M ${src.sx.toFixed(1)} ${src.sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${dst.cx.toFixed(1)} ${dst.cy.toFixed(1)}`,
                    fill: 'none',
                    stroke: toneStroke(src.tone),
                    'stroke-width': '2.2',
                    'stroke-dasharray': '5 4',
                    opacity: '0.58',
                }));
                ghosts.push(this.appendGhost(fx, src));
                flyers.push(this.appendGroupFlyer(fx, src, { cx, cy, tx: dst.cx, ty: dst.cy, arcLift }));
            }
            this.cue('move');
            return this.runGroupFrames(fx, svg, { ghosts, flyers, destEls, dur: opts.dur });
        }
        appendGhost(fx, src) {
            const ghost = element('div', 'lg-pb-ghost');
            if (src.tone !== '')
                ghost.dataset['tone'] = src.tone;
            ghost.style.left = px(src.sx);
            ghost.style.top = px(src.sy);
            ghost.style.width = px(src.w);
            ghost.style.height = px(src.h);
            fx.append(ghost);
            return ghost;
        }
        appendGroupFlyer(fx, src, curve) {
            const node = src.cloneEl;
            node.style.width = px(src.w);
            node.style.left = px(src.sx);
            node.style.top = px(src.sy);
            node.style.transform = 'translate(-50%, -50%) scale(1)';
            node.style.opacity = '1';
            fx.append(node);
            return {
                node,
                sx: src.sx,
                sy: src.sy,
                ...curve,
                stagger: Math.min(0.12, src.orderIdx * 0.035),
            };
        }
        runGroupFrames(fx, svg, anim) {
            const t0 = performance.now();
            return new Promise((done) => {
                this.animResolve = done;
                const tick = (ts) => {
                    if (this.animResolve !== done)
                        return;
                    const progress = Math.min(1, (ts - t0) / anim.dur);
                    this.paintGroupFrame(svg, anim, progress);
                    if (progress < 1) {
                        this.raf = requestAnimationFrame(tick);
                    }
                    else {
                        this.finishGroupFlight(fx, anim.destEls, done);
                    }
                };
                this.raf = requestAnimationFrame(tick);
            });
        }
        paintGroupFrame(svg, anim, raw) {
            const svgOp = raw < 0.16 ? raw / 0.16 : raw > 0.78 ? (1 - raw) / 0.22 : 1;
            svg.style.opacity = String(clamp01(svgOp));
            const ghostOp = raw > 0.65 ? Math.max(0, 1 - (raw - 0.65) / 0.35) : 1;
            for (const g of anim.ghosts)
                g.style.opacity = String(ghostOp);
            for (const fl of anim.flyers)
                stepGroupFlight(fl, raw);
            const landU = raw > 0.68 ? easeInOut((raw - 0.68) / 0.32) : 0;
            const destSc = lerp(0.92, 1, landU).toFixed(3);
            for (const child of anim.destEls) {
                child.style.opacity = String(landU);
                child.style.transform = `scale(${destSc})`;
            }
        }
        finishGroupFlight(fx, destEls, resolve) {
            this.raf = 0;
            fx.replaceChildren();
            for (const child of destEls) {
                child.style.transition = '';
                child.style.opacity = '';
                child.style.transform = '';
            }
            this.cue('merge');
            this.animResolve = null;
            resolve();
        }
        runBundle(v, hurry) {
            this.cancelAnim();
            const ids = util.list(v['ids']).map(text);
            const result = v['result'] !== undefined ? parseBlock(v['result']) : null;
            const applyEnd = (animatePop) => this.commitBundle(ids, result, v, animatePop);
            const fx = this.readyBundleFx(hurry, ids, result);
            if (fx === null) {
                applyEnd(false);
                return Promise.resolve();
            }
            const sources = this.measureBundleSources(fx.stage, ids);
            if (sources.length === 0) {
                applyEnd(true);
                return Promise.resolve();
            }
            for (const src of sources)
                src.el.classList.add('lg-pb-bundling');
            this.pendingCommit = () => applyEnd(false);
            this.cue('move');
            const dur = typeof v['duration'] === 'number' && v['duration'] > 0 ? v['duration'] : 620;
            return this.animateBundleFlight(fx.layer, sources, dur, applyEnd);
        }
        readyBundleFx(hurry, ids, result) {
            if (hurry || this.state.mode !== 'blocks' || ids.length === 0 || result === null)
                return null;
            const stage = this.root.querySelector('.lg-pb-stage');
            const layer = stage?.querySelector('.lg-pb-fx') ?? null;
            return stage !== null && layer !== null ? { stage, layer } : null;
        }
        measureBundleSources(stage, ids) {
            const scale = stageScale(stage);
            const sources = [];
            for (const id of ids) {
                const el = this.findById(id);
                if (el === null)
                    continue;
                const box = measureIn(el, scale);
                sources.push({
                    el,
                    cx: box.cx,
                    cy: box.cy,
                    w: box.w,
                });
            }
            return sources;
        }
        commitBundle(ids, result, v, animatePop) {
            const s = this.state;
            if (result !== null)
                s.blocks = replaceBundledBlocks(s.blocks, ids, result);
            s.cutAfter = v['cutAfter'] !== undefined ? normCuts(v['cutAfter']) : [];
            if (v['caption'] !== undefined)
                s.caption = text(v['caption']);
            s.kept = s.kept.filter((id) => !ids.includes(id));
            s.dismissed = s.dismissed.filter((id) => !ids.includes(id));
            s.highlighted = [];
            s.spotlighted = [];
            this.render({ noAnim: !animatePop, bundleInId: animatePop ? (result?.id ?? null) : null });
        }
        animateBundleFlight(fx, sources, dur, applyEnd) {
            const midX = sources.reduce((a, b) => a + b.cx, 0) / sources.length;
            const midY = sources.reduce((a, b) => a + b.cy, 0) / sources.length;
            return new Promise((resolve) => {
                this.animResolve = resolve;
                this.schedule(() => {
                    if (this.animResolve !== resolve)
                        return;
                    const svg = shape('svg', { class: 'lg-pb-fx-svg', 'aria-hidden': 'true' });
                    fx.replaceChildren(svg);
                    const flyers = sources.map((src) => this.spawnBundleFlyer(fx, svg, src, { midX, midY }));
                    const burst = element('div', 'lg-pb-burst');
                    burst.style.left = px(midX);
                    burst.style.top = px(midY);
                    burst.style.opacity = '0';
                    burst.style.transform = 'translate(-50%, -50%) scale(0.4)';
                    fx.append(burst);
                    this.stepBundleFrames({ flyers, burst, midX, midY, dur }, applyEnd, resolve);
                }, 220);
            });
        }
        spawnBundleFlyer(fx, svg, src, mid) {
            src.el.style.opacity = '0.12';
            svg.append(shape('path', {
                d: `M ${src.cx.toFixed(1)} ${src.cy.toFixed(1)} Q ${((src.cx + mid.midX) / 2).toFixed(1)} ${(Math.min(src.cy, mid.midY) - 24).toFixed(1)} ${mid.midX.toFixed(1)} ${mid.midY.toFixed(1)}`,
                fill: 'none',
                stroke: 'var(--th-accent)',
                'stroke-width': '2.5',
                'stroke-dasharray': '5 4',
                opacity: '0.78',
            }));
            const node = src.el.cloneNode(true);
            node.removeAttribute('data-id');
            node.removeAttribute('data-tap-id');
            node.classList.remove('lg-pb-bundling');
            node.classList.add('lg-pb-fly');
            node.style.opacity = '1';
            node.style.width = px(src.w);
            node.style.left = px(src.cx);
            node.style.top = px(src.cy);
            node.style.transform = 'translate(-50%, -50%)';
            fx.append(node);
            return { node, sx: src.cx, sy: src.cy };
        }
        stepBundleFrames(anim, applyEnd, resolve) {
            const start = performance.now();
            const step = (now) => {
                if (this.animResolve !== resolve)
                    return;
                const raw = Math.min(1, (now - start) / anim.dur);
                const u = easeInOut(raw);
                for (const fl of anim.flyers) {
                    fl.node.style.left = px(lerp(fl.sx, anim.midX, u));
                    fl.node.style.top = px(lerp(fl.sy, anim.midY, u) - Math.sin(u * Math.PI) * 18);
                    fl.node.style.transform = `translate(-50%, -50%) scale(${lerp(1, 0.72, u).toFixed(2)})`;
                    fl.node.style.opacity = String(Math.max(0.1, 1 - Math.max(0, (u - 0.72) / 0.28)));
                }
                if (raw > 0.65) {
                    const bu = (raw - 0.65) / 0.35;
                    anim.burst.style.opacity = String((1 - bu) * 0.9);
                    anim.burst.style.transform = `translate(-50%, -50%) scale(${lerp(0.5, 2.5, bu).toFixed(2)})`;
                }
                if (raw < 1) {
                    this.raf = requestAnimationFrame(step);
                    return;
                }
                this.raf = 0;
                this.pendingCommit = null;
                this.cue('merge');
                applyEnd(true);
                this.schedule(() => {
                    if (this.animResolve !== resolve)
                        return;
                    this.animResolve = null;
                    resolve();
                }, 340);
            };
            this.raf = requestAnimationFrame(step);
        }
        runBound(v, hurry) {
            this.cancelAnim();
            const s = this.state;
            s.mode = 'bound';
            s.bound ??= parseBound({});
            const b = s.bound;
            const prev = { low: b.showLow, high: b.showHigh, verdict: b.showVerdict };
            patchBoundSpec(b, v);
            if (v['caption'] !== undefined)
                s.caption = text(v['caption']);
            const shown = {
                newLow: !prev.low && b.showLow,
                newHigh: !prev.high && b.showHigh,
                newVerdict: !prev.verdict && b.showVerdict,
            };
            if (!hurry)
                this.cueBound(shown);
            this.render({ noAnim: hurry, ...shown });
            return hurry ? Promise.resolve() : this.waitSettle(420);
        }
        cueBound(shown) {
            if (shown.newVerdict)
                this.cue('pop');
            else if (shown.newLow || shown.newHigh)
                this.cue('branch');
        }
    }
    LessonComponents.register('place-blocks', {
        interfaces: ['blocks', 'point', 'positions'],
        fluid: true,
        create: (host, input, env) => new PlaceBlocks(host, input, env),
    });
}
