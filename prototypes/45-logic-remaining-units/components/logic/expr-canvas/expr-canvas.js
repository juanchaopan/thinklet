"use strict";
// ExprCanvas (logic/expr-canvas): notebook-style vertical derivation stack
// (default layout: 'stack') and backward-compatible single-row expression,
// equation and inequality transformation canvas (layout: 'single'), with 60fps
// clone-and-drop physical animations, relation-sign vertical alignment, and
// dual-axis transform sliding with fade-out edges and zero native scrollbars.
// Zero dependency on music/.
//
// Inputs: { title?, badge?, tokens: [{ id, tex, role?, tone? }], history?,
// caption?, mode?, layout?: 'stack' | 'single' }.
// Interfaces: transform, point, positions.
//   transform.load / transform.set   replace tokens, history, header, caption, layout
//   transform.split                  expand one token into multiple tokens
//   transform.pack                   pull common-factor tokens into factored form
//   transform.move                   parabolic arc flight + 3D sign flip
//   transform.merge                  magnetic draw-together of like terms
//   transform.cancel                 collision burst + floating 0 pop
//   transform.distribute             factor clones fly into target terms
//   transform.divide                 coefficient slides beneath numerator (+ flipRel)
//   point.highlight / point.spotlight / point.clear
//   positions.rect                   bounding rect for token id or root
// Events: { name: 'expr.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const MIN_K = 0.62;
    const DRAG_PX = 6;
    const WHEEL_PX = 96;
    const FADE_EPS = 0.5;
    const REL_RE = /^(=|>|<|\\ge|\\geq|\\geqslant|\\le|\\leq|\\leqslant|\\neq|\\ne|\\approx|\\equiv|≥|≤|≠)$/;
    const TEX_REL_CMDS = [
        '\\geqslant',
        '\\leqslant',
        '\\approx',
        '\\equiv',
        '\\geq',
        '\\leq',
        '\\neq',
        '\\ge',
        '\\le',
        '\\ne',
    ];
    const TEX_REL_CHARS = new Set(['=', '>', '<', '≥', '≤', '≠']);
    const ROLES = new Set(['rel', 'eq', 'op']);
    const TONES = new Set(['blue', 'amber', 'teal', 'wrong']);
    let uidSeq = 0;
    const util = LessonComponents.util;
    const { element, mathNode, shape, text, record } = TeachPaper;
    const { clamp01, easeOut, easeInOut, lerp, quad, px, stageScale, measureIn, arrowDefs } = AnimKit;
    const setTex = (target, tex) => {
        target.replaceChildren(mathNode(tex));
        if (target.getAttribute('role') === 'button') {
            target.setAttribute('aria-label', target.textContent.trim() || tex);
        }
    };
    const writeRich = (target, value) => {
        target.replaceChildren();
        if (value !== '')
            TeachPaper.write(target, value);
    };
    const inferRole = (tok) => {
        if (tok.role !== undefined)
            return tok.role;
        return REL_RE.test(tok.tex.trim()) ? 'rel' : '';
    };
    const isRelToken = (tok) => {
        const role = inferRole(tok);
        return role === 'rel' || role === 'eq';
    };
    const parseToken = (raw) => {
        const item = record(raw);
        const roleRaw = text(item['role']);
        const toneRaw = text(item['tone']);
        const tok = { id: text(item['id']), tex: text(item['tex']) };
        if (ROLES.has(roleRaw))
            tok.role = roleRaw;
        if (TONES.has(toneRaw))
            tok.tone = toneRaw;
        return tok;
    };
    const parseTokens = (raw) => util.list(raw).map(parseToken);
    const parseLayout = (raw, fallback) => raw === 'single' || raw === 'stack' ? raw : fallback;
    const joinTokensTex = (tokens) => tokens
        .map((t) => t.tex.trim())
        .filter((s) => s !== '')
        .join(' ');
    const positiveNumber = (value, fallback) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
    const isAsciiLetter = (ch) => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
    const isTopLevel = (st) => st.brace === 0 &&
        st.paren === 0 &&
        st.bracket === 0 &&
        st.lr === 0 &&
        st.env === 0 &&
        !st.absOpen;
    const matchTexRelCmd = (src, idx) => {
        for (const cmd of TEX_REL_CMDS) {
            if (src.startsWith(cmd, idx) && !isAsciiLetter(src[idx + cmd.length] ?? ''))
                return cmd;
        }
        return '';
    };
    // Skips a backslash-escaped symbol (e.g. \{, \}, \|) or a LaTeX command name starting at `idx`.
    const skipTexCommand = (src, idx) => {
        if (idx + 1 < src.length && !isAsciiLetter(src[idx + 1] ?? ''))
            return idx + 2;
        let end = idx + 1;
        while (end < src.length && isAsciiLetter(src[end] ?? ''))
            end++;
        return end;
    };
    // Consumes the delimiter token paired with \left or \right (e.g. |, ., (, ), [, ], \{, \}, \lvert)
    // so that delimiters like \right| are never misread as unpaired top-level symbols.
    const consumePairedDelimiter = (src, idx) => {
        let next = idx;
        while (next < src.length && src[next] === ' ')
            next++;
        if (next >= src.length)
            return next;
        return src[next] === '\\' ? skipTexCommand(src, next) : next + 1;
    };
    const isCmdAt = (src, idx, cmd) => src.startsWith(cmd, idx) && !isAsciiLetter(src[idx + cmd.length] ?? '');
    const advanceDepthCmd = (src, idx, st) => {
        if (isCmdAt(src, idx, '\\left')) {
            st.lr++;
            return consumePairedDelimiter(src, idx + 5);
        }
        if (isCmdAt(src, idx, '\\right')) {
            st.lr = Math.max(0, st.lr - 1);
            return consumePairedDelimiter(src, idx + 6);
        }
        if (src.startsWith('\\begin{', idx)) {
            st.env++;
            return idx + 7;
        }
        if (src.startsWith('\\end{', idx)) {
            st.env = Math.max(0, st.env - 1);
            return idx + 5;
        }
        return null;
    };
    const advanceTexCommand = (src, idx, st) => {
        const depthNext = advanceDepthCmd(src, idx, st);
        if (depthNext !== null)
            return depthNext;
        if (isTopLevel(st)) {
            const cmd = matchTexRelCmd(src, idx);
            if (cmd !== '') {
                st.matches.push({ start: idx, end: idx + cmd.length, rel: cmd });
                return idx + cmd.length;
            }
        }
        return skipTexCommand(src, idx);
    };
    const updateDelimiters = (ch, st) => {
        if (ch === '{') {
            st.brace++;
            return true;
        }
        if (ch === '}') {
            st.brace = Math.max(0, st.brace - 1);
            return true;
        }
        if (ch === '(') {
            st.paren++;
            return true;
        }
        if (ch === ')') {
            st.paren = Math.max(0, st.paren - 1);
            return true;
        }
        if (ch === '[') {
            st.bracket++;
            return true;
        }
        if (ch === ']') {
            st.bracket = Math.max(0, st.bracket - 1);
            return true;
        }
        return false;
    };
    const hasNoDelims = (st) => st.brace === 0 && st.paren === 0 && st.bracket === 0 && st.lr === 0 && st.env === 0;
    const stepRelationScan = (src, idx, st) => {
        const ch = src[idx] ?? '';
        if (ch === '\\')
            return advanceTexCommand(src, idx, st);
        if (updateDelimiters(ch, st))
            return idx + 1;
        if (ch === '|' && hasNoDelims(st))
            st.absOpen = !st.absOpen;
        else if (isTopLevel(st) && TEX_REL_CHARS.has(ch)) {
            st.matches.push({ start: idx, end: idx + 1, rel: ch });
        }
        return idx + 1;
    };
    // Splits a KaTeX string on its single top-level relation operator (=, >, <, \ge, \le, \neq, etc.).
    // Returns null for pure expressions (0 relations) or compound chains (2+ relations) so they stay centered.
    const splitTexRelation = (rawTex) => {
        const src = rawTex.trim();
        if (src === '')
            return null;
        const st = {
            brace: 0,
            paren: 0,
            bracket: 0,
            lr: 0,
            env: 0,
            absOpen: false,
            matches: [],
        };
        for (let i = 0; i < src.length;)
            i = stepRelationScan(src, i, st);
        if (st.matches.length !== 1)
            return null;
        const m = st.matches[0];
        const lhs = src.slice(0, m.start).trim();
        const rhs = src.slice(m.end).trim();
        if (rhs === '' || (lhs === '' && m.rel !== '='))
            return null;
        return { lhs, rel: m.rel, rhs };
    };
    const splitTokensRelation = (tokens) => {
        const relIndices = [];
        tokens.forEach((tok, idx) => {
            if (isRelToken(tok))
                relIndices.push(idx);
        });
        if (relIndices.length !== 1)
            return null;
        const idx = relIndices[0];
        return {
            lhs: tokens.slice(0, idx),
            rel: tokens[idx],
            rhs: tokens.slice(idx + 1),
        };
    };
    const arcPath = (start, ctrl, end, stroke) => shape('path', {
        d: `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
        fill: 'none',
        stroke,
        'stroke-width': '2.4',
        'stroke-dasharray': '5 4',
        opacity: '0.85',
    });
    const strokeForTone = (tone) => {
        if (tone === 'amber')
            return 'var(--th-alert)';
        if (tone === 'teal')
            return 'var(--th-wood-a)';
        return 'var(--th-accent)';
    };
    const readTokenBoxes = (container, stage, selector, idAttr = 'id') => {
        const scale = stageScale(stage);
        const map = new Map();
        for (const el of container.querySelectorAll(selector)) {
            const id = el.dataset[idAttr] ?? '';
            if (id === '')
                continue;
            const box = measureIn(el, scale);
            map.set(id, {
                id,
                x: box.cx,
                y: box.cy,
                w: box.w,
                h: box.h,
                tex: el.dataset['tex'] ?? '',
                tone: el.dataset['tone'] ?? '',
                role: el.dataset['role'] ?? '',
            });
        }
        return map;
    };
    const makeFlyerNode = (dst, extraClass = '') => {
        const cls = extraClass !== '' ? `lg-ec-tok lg-ec-fly ${extraClass}` : 'lg-ec-tok lg-ec-fly';
        const node = element('div', cls);
        if (dst.role !== '')
            node.dataset['role'] = dst.role;
        if (dst.tone !== '')
            node.dataset['tone'] = dst.tone;
        setTex(node, dst.tex);
        node.style.left = px(dst.x);
        node.style.top = px(dst.y);
        node.style.opacity = '0';
        node.style.transform = 'translate(-50%, -50%) scale(0.84)';
        return node;
    };
    const spawnSourceClone = (fx, src, toneOverride, extraClass = '') => {
        const cls = extraClass !== '' ? `lg-ec-tok lg-ec-fly ${extraClass}` : 'lg-ec-tok lg-ec-fly';
        const node = element('div', cls);
        if (src.role !== '')
            node.dataset['role'] = src.role;
        const tone = toneOverride ?? src.tone;
        if (tone !== '')
            node.dataset['tone'] = tone;
        setTex(node, src.tex);
        node.style.left = px(src.x);
        node.style.top = px(src.y);
        node.style.opacity = '1';
        node.style.transform = 'translate(-50%, -50%)';
        fx.append(node);
        return node;
    };
    const positionCenter = (el, pt) => {
        el.style.left = px(pt.x);
        el.style.top = px(pt.y);
    };
    const findRowToken = (stage, id) => {
        if (id === '')
            return null;
        for (const el of stage.querySelectorAll('.lg-ec-row > .lg-ec-tok')) {
            if (el.dataset['id'] === id)
                return el;
        }
        return null;
    };
    const newTargetSlots = (nextTokens, fromMap, toMap) => nextTokens
        .map((t) => (fromMap.has(t.id) ? undefined : toMap.get(t.id)))
        .filter((p) => p !== undefined);
    const revealArrivals = (nodes, raw, windowSpec) => {
        const au = easeOut(clamp01((raw - windowSpec.start) / windowSpec.span));
        const scale = lerp(windowSpec.fromScale, 1, au).toFixed(3);
        for (const node of nodes) {
            node.style.opacity = String(au);
            node.style.transform = `translate(-50%, -50%) scale(${scale})`;
        }
    };
    const applyGlides = (glides, u) => {
        const fadeOut = clamp01(1 - clamp01((u - 0.45) / 0.45));
        const fadeIn = easeOut(clamp01((u - 0.42) / 0.5));
        for (const g of glides) {
            if (g.absolute) {
                g.el.style.left = px(g.src.x + g.dx * u);
                g.el.style.top = px(g.src.y + g.dy * u);
            }
            else {
                g.el.style.transform = `translate(${px(g.dx * u)},${px(g.dy * u)})`;
            }
            if (g.morphNode !== null) {
                g.el.style.opacity = String(fadeOut);
                g.morphNode.style.left = px(g.src.x + g.dx * u);
                g.morphNode.style.top = px(g.src.y + g.dy * u);
                g.morphNode.style.opacity = String(fadeIn);
            }
        }
    };
    const stepPullMovers = (movers, u, scale, opacity) => {
        for (const m of movers) {
            if (m.absolute) {
                m.el.style.left = px(m.src.x + m.dx * u);
                m.el.style.top = px(m.src.y + m.dy * u);
                m.el.style.transform = `translate(-50%, -50%) scale(${scale})`;
            }
            else {
                m.el.style.transform = `translate(${px(m.dx * u)},${px(m.dy * u)}) scale(${scale})`;
            }
            m.el.style.opacity = opacity;
        }
    };
    const resolveRelId = (flipRaw, tokens) => {
        if (typeof flipRaw === 'string')
            return flipRaw;
        const explicit = text(record(flipRaw)['id']);
        if (explicit !== '')
            return explicit;
        return tokens.find(isRelToken)?.id ?? '';
    };
    const placeQuad = (node, curve, u) => {
        node.style.left = px(quad(curve.from.x, curve.ctrl.x, curve.to.x, u));
        node.style.top = px(quad(curve.from.y, curve.ctrl.y, curve.to.y, u));
    };
    const pickDragAxis = (delta, can) => {
        if (Math.max(delta.adx, delta.ady) <= DRAG_PX)
            return null;
        if (can.x && can.y)
            return delta.adx >= delta.ady ? 'x' : 'y';
        if (can.x && delta.adx >= delta.ady * 0.6)
            return 'x';
        if (can.y && delta.ady >= delta.adx * 0.6)
            return 'y';
        return null;
    };
    // Dual-axis transform-sliding controller using clip + dynamic CSS mask-image
    // fade edges + pointer drag + wheel (zero native scrollbars).
    class Slide2D {
        vframe;
        vtrack;
        hframe;
        htrack;
        x = 0;
        y = 0;
        press = null;
        swiped = false;
        constructor(vframe, vtrack, hframe, htrack) {
            this.vframe = vframe;
            this.vtrack = vtrack;
            this.hframe = hframe;
            this.htrack = htrack;
            vtrack.classList.add('lg-ec-still');
            htrack.classList.add('lg-ec-still');
            vframe.addEventListener('pointerdown', (ev) => this.onDown(ev));
            vframe.addEventListener('pointermove', (ev) => this.onMove(ev));
            vframe.addEventListener('pointerup', () => this.onUp());
            vframe.addEventListener('pointercancel', () => this.onUp());
            vframe.addEventListener('click', (ev) => {
                if (!this.swiped)
                    return;
                ev.stopPropagation();
                ev.preventDefault();
            }, true);
            vframe.addEventListener('wheel', (ev) => this.onWheel(ev), { passive: false });
        }
        roomX() {
            const contentW = Math.max(this.htrack.offsetWidth, this.htrack.scrollWidth);
            return Math.min(0, this.hframe.clientWidth - contentW);
        }
        roomY() {
            const contentH = Math.max(this.vtrack.offsetHeight, this.vtrack.scrollHeight);
            return Math.min(0, this.vframe.clientHeight - contentH);
        }
        updatePanClasses() {
            const canX = this.roomX() < -FADE_EPS;
            const canY = this.roomY() < -FADE_EPS;
            this.vframe.classList.toggle('lg-ec-pan-x', canX && !canY);
            this.vframe.classList.toggle('lg-ec-pan-y', !canX && canY);
            this.vframe.classList.toggle('lg-ec-pan-xy', canX && canY);
        }
        moveX(offset, animated) {
            const least = this.roomX();
            this.x = Math.max(least, Math.min(0, offset));
            this.htrack.classList.toggle('lg-ec-still', !animated || TeachPaper.still());
            this.htrack.style.transform =
                Math.abs(this.x) < 0.1 ? '' : `translateX(${this.x.toFixed(1)}px)`;
            this.hframe.classList.toggle('lg-ec-cut-left', this.x < -FADE_EPS);
            this.hframe.classList.toggle('lg-ec-cut-right', this.x > least + FADE_EPS);
            this.updatePanClasses();
        }
        moveY(offset, animated) {
            const least = this.roomY();
            this.y = Math.max(least, Math.min(0, offset));
            this.vtrack.classList.toggle('lg-ec-still', !animated || TeachPaper.still());
            this.vtrack.style.transform =
                Math.abs(this.y) < 0.1 ? '' : `translateY(${this.y.toFixed(1)}px)`;
            this.vframe.classList.toggle('lg-ec-cut-top', this.y < -FADE_EPS);
            this.vframe.classList.toggle('lg-ec-cut-bottom', this.y > least + FADE_EPS);
            this.updatePanClasses();
        }
        sync(animated = false) {
            this.moveX(this.x, animated);
            this.moveY(this.y, animated);
        }
        focusBottom(animated) {
            const least = this.roomY();
            this.moveY(least < 0 ? least : 0, animated);
        }
        focusElementX(el, animated) {
            const least = this.roomX();
            if (least >= 0) {
                this.moveX(0, animated);
                return;
            }
            if (el === null) {
                this.moveX(least / 2, animated);
                return;
            }
            const trackRect = this.htrack.getBoundingClientRect();
            const elRect = el.getBoundingClientRect();
            const contentW = Math.max(this.htrack.offsetWidth, this.htrack.scrollWidth);
            const sx = contentW > 0 && trackRect.width > 0 ? trackRect.width / contentW : 1;
            const centerInTrack = (elRect.left - trackRect.left + elRect.width / 2) / sx;
            this.moveX(this.hframe.clientWidth / 2 - centerInTrack, animated);
        }
        onDown(ev) {
            if (ev.button > 0)
                return;
            this.swiped = false;
            this.press = {
                fromX: ev.clientX,
                fromY: ev.clientY,
                startX: this.x,
                startY: this.y,
                id: ev.pointerId,
                axis: null,
            };
        }
        lockDragAxis(p, dx, dy) {
            const axis = pickDragAxis({ adx: Math.abs(dx), ady: Math.abs(dy) }, { x: this.roomX() < -FADE_EPS, y: this.roomY() < -FADE_EPS });
            if (axis === null)
                return false;
            p.axis = axis;
            this.swiped = true;
            this.vframe.classList.add('lg-ec-dragging');
            try {
                this.vframe.setPointerCapture(p.id);
            }
            catch {
                // Synthetic or already-released pointers do not support capture; keep dragging cleanly.
            }
            return true;
        }
        onMove(ev) {
            const p = this.press;
            if (p === null)
                return;
            const dx = ev.clientX - p.fromX;
            const dy = ev.clientY - p.fromY;
            if (p.axis === null && !this.lockDragAxis(p, dx, dy))
                return;
            ev.preventDefault();
            if (p.axis === 'x')
                this.moveX(p.startX + dx, false);
            else
                this.moveY(p.startY + dy, false);
        }
        onUp() {
            if (this.press !== null) {
                this.press = null;
                this.vframe.classList.remove('lg-ec-dragging');
            }
            window.setTimeout(() => {
                this.swiped = false;
            }, 0);
        }
        wheelStep(delta) {
            return Math.sign(delta) * Math.min(Math.abs(delta), WHEEL_PX);
        }
        wheelDelta(ev, canX, canY) {
            const scale = ev.deltaMode === 1 ? 16 : 1;
            const dx = ev.deltaX * scale;
            const dy = ev.deltaY * scale;
            if (canX && (ev.shiftKey || Math.abs(dx) > Math.abs(dy))) {
                const delta = ev.shiftKey && Math.abs(dx) < 0.5 ? dy : dx;
                return Math.abs(delta) >= 0.1 ? { axis: 'x', delta } : null;
            }
            return canY && Math.abs(dy) >= 0.1 ? { axis: 'y', delta: dy } : null;
        }
        onWheel(ev) {
            const move = this.wheelDelta(ev, this.roomX() < -FADE_EPS, this.roomY() < -FADE_EPS);
            if (move === null)
                return;
            ev.preventDefault();
            const step = this.wheelStep(move.delta);
            if (move.axis === 'x')
                this.moveX(this.x - step, true);
            else
                this.moveY(this.y - step, true);
        }
    }
    const buildRelFlip = (prep, flipRaw, tokens, skip) => {
        if (!flipRaw)
            return null;
        const relId = resolveRelId(flipRaw, tokens);
        const relSrc = prep.measured.map.get(relId);
        if (relSrc === undefined)
            return null;
        const absolute = prep.mode === 'stack';
        const relEl = absolute
            ? spawnSourceClone(prep.fx, relSrc, undefined, 'lg-ec-fly-glide')
            : findRowToken(prep.measured.stage, relId);
        if (relEl === null)
            return null;
        skip.add(relId);
        const relDst = prep.toMap.get(relId) ?? relSrc;
        const spec = record(flipRaw);
        const badge = element('div', 'lg-ec-fly-badge');
        writeRich(badge, text(spec['badge']) || '除负数变号');
        badge.style.left = px(relSrc.x);
        badge.style.top = px(relSrc.y - 30);
        badge.style.opacity = '0';
        prep.fx.append(badge);
        return {
            el: relEl,
            absolute,
            badge,
            src: relSrc,
            dst: relDst,
            toTex: text(spec['toTex']) || relDst.tex,
            toTone: relDst.tone || 'amber',
            swapped: false,
        };
    };
    class ExprCanvas extends LessonComponents.Base {
        uid = `ec${++uidSeq}`;
        root = element('div', 'lg-ec');
        practiceMode;
        dispatch;
        state;
        view = null;
        slide2d = null;
        resizeObs = null;
        raf = 0;
        settleTimer = 0;
        animResolve = null;
        pendingCommit = null;
        constructor(host, input, env) {
            super();
            const given = record(input);
            this.practiceMode = env['mode'] === 'practice' || given['mode'] === 'practice';
            this.state = {
                title: text(given['title']),
                badge: text(given['badge']),
                tokens: parseTokens(given['tokens']),
                history: util.list(given['history']).map(text),
                caption: text(given['caption']),
                highlighted: [],
                spotlight: null,
                layout: parseLayout(given['layout'], 'stack'),
            };
            this.dispatch = this.buildCommands();
            this.root.addEventListener('click', (ev) => this.onClick(ev));
            this.root.addEventListener('keydown', (ev) => this.onKeyDown(ev));
            host.append(this.root);
            if (typeof ResizeObserver !== 'undefined') {
                this.resizeObs = new ResizeObserver(() => {
                    if (!this.root.isConnected) {
                        this.resizeObs?.disconnect();
                        return;
                    }
                    if (this.slide2d === null)
                        return;
                    this.updateVerticalCapacity();
                    this.slide2d.sync(false);
                });
                this.resizeObs.observe(this.root);
            }
            this.render();
        }
        call(name, value, context, extra) {
            return this.dispatch(name, value, context, extra);
        }
        stop() {
            this.cancelAnim(true);
            this.render();
            TeachPaper.onDetach(this.root, () => this.resizeObs?.disconnect());
        }
        fit(view) {
            this.view = TeachPaper.view(view);
            this.applyFit();
            if (this.slide2d !== null)
                this.focusAfterStep(false);
            return null;
        }
        getState() {
            return util.clone(this.state);
        }
        setState(raw) {
            this.cancelAnim(false);
            const s = record(raw);
            if (Object.keys(s).length > 0) {
                this.state = {
                    title: text(s['title']),
                    badge: text(s['badge']),
                    tokens: parseTokens(s['tokens']),
                    history: util.list(s['history']).map(text),
                    caption: text(s['caption']),
                    highlighted: util.list(s['highlighted']).map(text),
                    spotlight: Array.isArray(s['spotlight']) ? s['spotlight'].map(text) : null,
                    layout: parseLayout(s['layout'], this.state.layout),
                };
            }
            this.render();
        }
        buildCommands() {
            return TeachPaper.commands('expr-canvas', {
                'transform.load': (v) => this.loadTransform(v),
                'transform.set': (v) => this.loadTransform(v),
                'transform.split': (v, hurry) => this.animateSplit(record(v), hurry),
                'transform.pack': (v, hurry) => this.animatePack(record(v), hurry),
                'transform.move': (v, hurry) => this.animateMove(record(v), hurry),
                'transform.merge': (v, hurry) => this.animateMerge(record(v), hurry),
                'transform.cancel': (v, hurry) => this.animateCancel(record(v), hurry),
                'transform.distribute': (v, hurry) => this.animateDistribute(record(v), hurry),
                'transform.divide': (v, hurry) => this.animateDivide(record(v), hurry),
                'point.highlight': (v) => this.setHighlight(v),
                'point.spotlight': (v) => this.setSpotlight(v),
                'point.clear': () => this.clearPoint(),
                'positions.rect': (v) => this.rectOf(v),
            });
        }
        cue(kind, hurry) {
            if (!hurry && !this.practiceMode)
                Sound.cue(kind);
        }
        onClick(ev) {
            if (!(ev.target instanceof Element))
                return;
            const tok = ev.target.closest('.lg-ec-tok');
            if (tok === null || !this.root.contains(tok) || tok.classList.contains('lg-ec-ghost'))
                return;
            if (tok.closest('.lg-ec-line-hist') !== null)
                return;
            const id = tok.dataset['id'] ?? '';
            if (id === '')
                return;
            this.cue('pop', false);
            this.emit({ name: 'expr.tap', id });
        }
        onKeyDown(ev) {
            if (ev.key !== 'Enter' && ev.key !== ' ')
                return;
            if (!(ev.target instanceof Element))
                return;
            const tok = ev.target.closest('.lg-ec-tok');
            if (tok === null || !this.root.contains(tok) || tok.closest('.lg-ec-line-hist') !== null) {
                return;
            }
            ev.preventDefault();
            tok.click();
        }
        cancelAnim(commitPending = true) {
            if (this.raf !== 0)
                cancelAnimationFrame(this.raf);
            this.raf = 0;
            if (this.settleTimer !== 0)
                window.clearTimeout(this.settleTimer);
            this.settleTimer = 0;
            const commit = this.pendingCommit;
            this.pendingCommit = null;
            if (commitPending && commit !== null)
                commit();
            this.root.querySelector('.lg-ec-stage')?.classList.remove('lg-ec-animating');
            const resolve = this.animResolve;
            this.animResolve = null;
            resolve?.();
        }
        measureChromeHeight(gap) {
            let extra = 0;
            for (const sel of ['.lg-ec-head', '.lg-ec-caption']) {
                const el = this.root.querySelector(sel);
                if (el !== null && el.offsetHeight > 0)
                    extra += el.offsetHeight + gap;
            }
            return extra;
        }
        updateVerticalCapacity() {
            if (this.state.layout !== 'stack' || this.view === null || this.view.height <= 0) {
                this.root.style.removeProperty('--lg-ec-vmax');
                return;
            }
            const cs = getComputedStyle(this.root);
            const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
            const gap = parseFloat(cs.rowGap || cs.gap) || 0;
            const chrome = padY + 6 + this.measureChromeHeight(gap);
            const vmax = Math.max(88, Math.floor(this.view.height - chrome));
            this.root.style.setProperty('--lg-ec-vmax', `${vmax}px`);
        }
        applyFit() {
            TeachPaper.fitScale(this.root, '--lg-ec-k', this.view, MIN_K);
            this.updateVerticalCapacity();
        }
        focusAfterStep(animated) {
            if (this.slide2d === null)
                return;
            this.slide2d.focusBottom(animated);
            this.focusHorizontal(animated);
        }
        focusHorizontal(animated) {
            if (this.slide2d === null)
                return;
            const active = this.root.querySelector('.lg-ec-line-active');
            if (active === null) {
                this.slide2d.focusElementX(null, animated);
                return;
            }
            const target = active.querySelector('.lg-ec-tok.lg-ec-spot-on, .lg-ec-tok.lg-ec-lit') ??
                active.querySelector('.lg-ec-rel') ??
                active;
            this.slide2d.focusElementX(target, animated);
        }
        loadTransform(raw) {
            this.cancelAnim(false);
            const v = record(raw);
            if (v['title'] !== undefined)
                this.state.title = text(v['title']);
            if (v['badge'] !== undefined)
                this.state.badge = text(v['badge']);
            if (v['tokens'] !== undefined)
                this.state.tokens = parseTokens(v['tokens']);
            if (v['history'] !== undefined)
                this.state.history = util.list(v['history']).map(text);
            if (v['caption'] !== undefined)
                this.state.caption = text(v['caption']);
            if (v['layout'] !== undefined) {
                this.state.layout = parseLayout(v['layout'], this.state.layout);
            }
            this.state.highlighted =
                v['highlighted'] !== undefined ? util.list(v['highlighted']).map(text) : [];
            this.state.spotlight =
                v['spotlight'] !== undefined ? util.list(v['spotlight']).map(text) : null;
            this.render();
        }
        applyPointClassesInPlace() {
            const active = this.root.querySelector('.lg-ec-line-active, .lg-ec-row');
            if (active === null)
                return false;
            const spot = this.state.spotlight;
            active.classList.toggle('lg-ec-spot', spot !== null && spot.length > 0);
            for (const el of active.querySelectorAll('.lg-ec-tok[data-id]')) {
                const id = el.dataset['id'] ?? '';
                el.classList.toggle('lg-ec-lit', this.state.highlighted.includes(id));
                el.classList.toggle('lg-ec-spot-on', spot?.includes(id) === true);
            }
            return true;
        }
        setHighlight(v) {
            this.cancelAnim();
            this.state.highlighted = util.list(v).map(text);
            if (!this.applyPointClassesInPlace())
                this.render();
            else
                this.focusHorizontal(true);
        }
        setSpotlight(v) {
            this.cancelAnim();
            const list = util.list(v).map(text);
            this.state.spotlight = list.length > 0 ? list : null;
            if (!this.applyPointClassesInPlace())
                this.render();
            else
                this.focusHorizontal(true);
        }
        clearPoint() {
            this.cancelAnim();
            this.state.highlighted = [];
            this.state.spotlight = null;
            if (!this.applyPointClassesInPlace())
                this.render();
            else
                this.focusHorizontal(true);
        }
        rectOf(v) {
            const id = text(v);
            if (id === '')
                return TeachPaper.rect(this.root);
            const found = [...this.root.querySelectorAll('[data-id]')].find((el) => el.dataset['id'] === id);
            return TeachPaper.rect(found);
        }
        render() {
            const s = this.state;
            this.root.dataset['layout'] = s.layout;
            this.slide2d = null;
            const children = [];
            if (s.title !== '' || s.badge !== '')
                children.push(this.buildHeader());
            if (s.layout === 'single') {
                children.push(...this.buildSingleSurface());
            }
            else {
                children.push(this.buildStackStage());
            }
            if (s.caption !== '') {
                const cap = element('div', 'lg-ec-caption');
                writeRich(cap, s.caption);
                children.push(cap);
            }
            this.root.replaceChildren(...children);
            this.applyFit();
            if (s.layout === 'stack')
                this.focusAfterStep(false);
        }
        buildSingleSurface() {
            const history = element('div', 'lg-ec-history');
            this.state.history.forEach((h, i) => history.append(this.buildHistoryChip(h, i + 1, false)));
            const stage = element('div', 'lg-ec-stage');
            const row = element('div', 'lg-ec-row');
            this.fillRow(row, this.state.tokens);
            const fx = element('div', 'lg-ec-fx');
            fx.append(shape('svg', { class: 'lg-ec-svg', 'aria-hidden': 'true' }));
            stage.append(row, fx);
            return [history, stage];
        }
        buildStackStage() {
            const s = this.state;
            const stage = element('div', 'lg-ec-stage');
            const vframe = element('div', 'lg-ec-vframe');
            const vtrack = element('div', 'lg-ec-vtrack');
            const hframe = element('div', 'lg-ec-hframe');
            const htrack = element('div', 'lg-ec-htrack');
            const stack = element('div', 'lg-ec-stack');
            const histSplits = s.history.map((h) => splitTexRelation(h));
            const activeSplit = splitTokensRelation(s.tokens);
            const aligned = activeSplit !== null || histSplits.some((sp) => sp !== null);
            stack.classList.toggle('lg-ec-aligned', aligned);
            stack.classList.toggle('lg-ec-multi', s.history.length > 0);
            s.history.forEach((h, idx) => {
                stack.append(this.buildHistoryLine(h, histSplits[idx] ?? null, idx + 1));
            });
            stack.append(this.buildActiveStackLine(s.tokens, activeSplit, s.history.length + 1));
            const fx = element('div', 'lg-ec-fx');
            fx.append(shape('svg', { class: 'lg-ec-svg', 'aria-hidden': 'true' }));
            stack.append(fx);
            htrack.append(stack);
            hframe.append(htrack);
            vtrack.append(hframe);
            vframe.append(vtrack);
            stage.append(vframe);
            this.slide2d = new Slide2D(vframe, vtrack, hframe, htrack);
            return stage;
        }
        buildHistoryLine(tex, split, step) {
            const line = element('div', 'lg-ec-line lg-ec-line-hist');
            line.append(element('i', 'lg-ec-step', `#${step}`));
            if (split !== null) {
                line.classList.add('is-aligned');
                const lhs = element('div', 'lg-ec-lhs');
                if (split.lhs !== '') {
                    const cell = element('span', 'lg-ec-hist-cell');
                    setTex(cell, split.lhs);
                    lhs.append(cell);
                }
                const rel = element('div', 'lg-ec-rel');
                const relCell = element('span', 'lg-ec-hist-cell lg-ec-hist-rel');
                setTex(relCell, split.rel);
                rel.append(relCell);
                const rhs = element('div', 'lg-ec-rhs');
                const rhsCell = element('span', 'lg-ec-hist-cell');
                setTex(rhsCell, split.rhs);
                rhs.append(rhsCell);
                line.append(lhs, rel, rhs);
            }
            else {
                const center = element('div', 'lg-ec-center');
                const cell = element('span', 'lg-ec-hist-cell');
                setTex(cell, tex);
                center.append(cell);
                line.append(center);
            }
            return line;
        }
        buildActiveStackLine(tokens, split, step) {
            const line = element('div', 'lg-ec-line lg-ec-line-active');
            const spot = this.state.spotlight;
            line.classList.toggle('lg-ec-spot', spot !== null && spot.length > 0);
            line.append(element('i', 'lg-ec-step', `#${step}`));
            if (split !== null) {
                line.classList.add('is-aligned');
                const lhs = element('div', 'lg-ec-lhs');
                for (const tok of split.lhs)
                    lhs.append(this.buildTokenEl(tok));
                const rel = element('div', 'lg-ec-rel');
                rel.append(this.buildTokenEl(split.rel));
                const rhs = element('div', 'lg-ec-rhs');
                for (const tok of split.rhs)
                    rhs.append(this.buildTokenEl(tok));
                line.append(lhs, rel, rhs);
            }
            else {
                const center = element('div', 'lg-ec-center');
                for (const tok of tokens)
                    center.append(this.buildTokenEl(tok));
                line.append(center);
            }
            return line;
        }
        buildHeader() {
            const head = element('div', 'lg-ec-head');
            const title = element('div', 'lg-ec-title');
            if (this.state.title !== '') {
                const dot = element('i', 'lg-ec-dot');
                dot.setAttribute('aria-hidden', 'true');
                title.append(dot);
                TeachPaper.write(title, this.state.title);
            }
            head.append(title);
            if (this.state.badge !== '') {
                const badge = element('div', 'lg-ec-badge');
                writeRich(badge, this.state.badge);
                head.append(badge);
            }
            return head;
        }
        buildHistoryChip(tex, step, fresh) {
            const chip = element('div', fresh ? 'lg-ec-hchip lg-ec-hchip-new' : 'lg-ec-hchip');
            chip.append(element('i', 'lg-ec-hstep', `#${step}`), mathNode(tex));
            return chip;
        }
        fillRow(row, tokens) {
            const spot = this.state.spotlight;
            row.classList.toggle('lg-ec-spot', spot !== null && spot.length > 0);
            row.replaceChildren(...tokens.map((tok) => this.buildTokenEl(tok)));
        }
        buildTokenEl(tok) {
            const el = element('div', 'lg-ec-tok tl-hit');
            if (this.state.highlighted.includes(tok.id))
                el.classList.add('lg-ec-lit');
            if (this.state.spotlight?.includes(tok.id) === true)
                el.classList.add('lg-ec-spot-on');
            el.tabIndex = 0;
            el.setAttribute('role', 'button');
            el.dataset['id'] = tok.id;
            el.dataset['tex'] = tok.tex;
            const role = inferRole(tok);
            if (role !== '')
                el.dataset['role'] = role;
            if (tok.tone !== undefined)
                el.dataset['tone'] = tok.tone;
            setTex(el, tok.tex);
            return el;
        }
        pushHistoryLive(historyTex) {
            if (historyTex === '' || this.state.layout === 'stack')
                return;
            this.state.history.push(historyTex);
            const box = this.root.querySelector('.lg-ec-history');
            box?.append(this.buildHistoryChip(historyTex, this.state.history.length, true));
        }
        updateCaptionLive(caption) {
            if (caption === undefined)
                return;
            const said = text(caption);
            this.state.caption = said;
            const existing = this.root.querySelector('.lg-ec-caption');
            if (existing !== null) {
                writeRich(existing, said);
            }
            else if (said !== '') {
                const cap = element('div', 'lg-ec-caption');
                writeRich(cap, said);
                this.root.append(cap);
            }
            this.updateVerticalCapacity();
        }
        commitTokensInPlace(nextTokens, caption) {
            this.state.tokens = util.clone([...nextTokens]);
            if (caption !== undefined)
                this.updateCaptionLive(caption);
            const stage = this.root.querySelector('.lg-ec-stage');
            if (stage === null) {
                this.render();
                return;
            }
            const row = stage.querySelector('.lg-ec-row');
            const fx = stage.querySelector('.lg-ec-fx');
            if (row !== null)
                this.fillRow(row, this.state.tokens);
            if (fx !== null) {
                fx.replaceChildren(shape('svg', { class: 'lg-ec-svg', 'aria-hidden': 'true' }));
            }
            stage.classList.remove('lg-ec-animating');
            this.applyFit();
        }
        commitStackAnim(prep, caption) {
            if (prep.histTex !== '')
                this.state.history.push(prep.histTex);
            this.state.tokens = util.clone([...prep.nextTokens]);
            if (caption !== undefined)
                this.updateCaptionLive(caption);
            prep.prevLine.classList.remove('lg-ec-line-prev');
            prep.activeLine.classList.remove('lg-ec-line-waiting');
            prep.fx.replaceChildren(shape('svg', { class: 'lg-ec-svg', 'aria-hidden': 'true' }));
            prep.stage.classList.remove('lg-ec-animating');
            this.applyFit();
            this.focusAfterStep(false);
        }
        commitAnim(prep, v) {
            if (prep.mode === 'stack')
                this.commitStackAnim(prep, v['caption']);
            else
                this.commitTokensInPlace(prep.nextTokens, v['caption']);
        }
        measureStage() {
            const stage = this.root.querySelector('.lg-ec-stage');
            if (stage === null)
                return null;
            return {
                stage,
                w: stage.offsetWidth,
                h: stage.offsetHeight,
                map: readTokenBoxes(stage, stage, '.lg-ec-row > .lg-ec-tok'),
            };
        }
        // Mirrors .lg-ec-stage flex centering and computed padding for 0px target coordinate accuracy (single mode).
        measureTarget(stage, nextTokens) {
            const cs = getComputedStyle(stage);
            const wrap = element('div');
            wrap.style.cssText =
                'position:absolute;inset:0;box-sizing:border-box;display:flex;align-items:center;' +
                    'justify-content:center;visibility:hidden;pointer-events:none;z-index:-1;' +
                    `padding:${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft};`;
            const probe = element('div', 'lg-ec-row');
            this.fillRow(probe, nextTokens);
            wrap.append(probe);
            stage.append(wrap);
            const map = readTokenBoxes(probe, stage, '.lg-ec-tok');
            wrap.remove();
            return map;
        }
        makeMorphNode(prep, src, dst, extraClass) {
            const changed = src.tex !== dst.tex || src.tone !== dst.tone || src.role !== dst.role;
            if (!changed)
                return null;
            const morphNode = makeFlyerNode(dst, extraClass);
            positionCenter(morphNode, src);
            morphNode.style.transform = 'translate(-50%, -50%)';
            prep.fx.append(morphNode);
            return morphNode;
        }
        collectGlides(prep, skip) {
            const glides = [];
            if (prep.mode === 'stack') {
                for (const [id, src] of prep.measured.map.entries()) {
                    const dst = prep.toMap.get(id);
                    if (skip.has(id) || dst === undefined)
                        continue;
                    const clone = spawnSourceClone(prep.fx, src, undefined, 'lg-ec-fly-glide');
                    const morphNode = this.makeMorphNode(prep, src, dst, 'lg-ec-fly-glide');
                    glides.push({
                        el: clone,
                        absolute: true,
                        src,
                        dx: dst.x - src.x,
                        dy: dst.y - src.y,
                        morphNode,
                    });
                }
                return glides;
            }
            for (const el of prep.measured.stage.querySelectorAll('.lg-ec-row > .lg-ec-tok')) {
                const id = el.dataset['id'] ?? '';
                const src = prep.measured.map.get(id);
                const dst = prep.toMap.get(id);
                if (skip.has(id) || src === undefined || dst === undefined)
                    continue;
                const morphNode = this.makeMorphNode(prep, src, dst, '');
                glides.push({ el, absolute: false, src, dx: dst.x - src.x, dy: dst.y - src.y, morphNode });
            }
            return glides;
        }
        applyImmediate(v, nextTokens) {
            const explicitHist = text(v['historyTex']);
            const hist = this.state.layout === 'stack'
                ? explicitHist || joinTokensTex(this.state.tokens)
                : explicitHist;
            if (hist !== '')
                this.state.history.push(hist);
            if (nextTokens !== null)
                this.state.tokens = nextTokens;
            if (v['caption'] !== undefined)
                this.state.caption = text(v['caption']);
            this.render();
        }
        queryStackDom() {
            const stage = this.root.querySelector('.lg-ec-stage');
            if (stage === null)
                return null;
            const stack = stage.querySelector('.lg-ec-stack');
            if (stack === null)
                return null;
            const prevLine = stack.querySelector('.lg-ec-line-active');
            const fx = stack.querySelector('.lg-ec-fx');
            const svg = fx?.querySelector('.lg-ec-svg') ?? null;
            if (prevLine === null || fx === null || svg === null)
                return null;
            return { stage, stack, prevLine, fx, svg };
        }
        freezePrevLine(prevLine) {
            prevLine.classList.remove('lg-ec-line-active', 'lg-ec-spot');
            prevLine.classList.add('lg-ec-line-hist', 'lg-ec-line-prev');
            for (const tokEl of prevLine.querySelectorAll('.lg-ec-tok')) {
                const tid = tokEl.dataset['id'] ?? '';
                if (tid !== '')
                    tokEl.dataset['srcId'] = tid;
                delete tokEl.dataset['id'];
                tokEl.removeAttribute('tabindex');
                tokEl.removeAttribute('role');
                tokEl.removeAttribute('aria-label');
                tokEl.classList.remove('tl-hit', 'lg-ec-lit', 'lg-ec-spot-on');
            }
        }
        ensureStackDom() {
            const existing = this.queryStackDom();
            if (existing !== null)
                return existing;
            this.render();
            return this.queryStackDom();
        }
        beginStackAnim(v, hurry) {
            const nextTokens = v['nextTokens'] !== undefined ? parseTokens(v['nextTokens']) : null;
            if (hurry || nextTokens === null || this.state.tokens.length === 0) {
                this.applyImmediate(v, nextTokens);
                return null;
            }
            const dom = this.ensureStackDom();
            if (dom === null) {
                this.applyImmediate(v, nextTokens);
                return null;
            }
            const histTex = text(v['historyTex']) || joinTokensTex(this.state.tokens);
            this.freezePrevLine(dom.prevLine);
            const nextSplit = splitTokensRelation(nextTokens);
            if (nextSplit !== null)
                dom.stack.classList.add('lg-ec-aligned');
            dom.stack.classList.add('lg-ec-multi');
            const stepNum = dom.stack.querySelectorAll('.lg-ec-line').length + 1;
            const activeLine = this.buildActiveStackLine(nextTokens, nextSplit, stepNum);
            activeLine.classList.add('lg-ec-line-waiting');
            dom.stack.insertBefore(activeLine, dom.fx);
            dom.stage.classList.add('lg-ec-animating');
            this.updateVerticalCapacity();
            this.focusAfterStep(true);
            const fromMap = readTokenBoxes(dom.prevLine, dom.stack, '.lg-ec-tok[data-src-id]', 'srcId');
            const toMap = readTokenBoxes(activeLine, dom.stack, '.lg-ec-tok[data-id]', 'id');
            return {
                mode: 'stack',
                stage: dom.stage,
                stack: dom.stack,
                prevLine: dom.prevLine,
                activeLine,
                histTex,
                measured: {
                    stage: dom.stack,
                    w: dom.stack.offsetWidth,
                    h: dom.stack.offsetHeight,
                    map: fromMap,
                },
                nextTokens,
                toMap,
                fx: dom.fx,
                svg: dom.svg,
            };
        }
        beginAnim(v, hurry) {
            this.cancelAnim();
            if (this.state.layout === 'stack')
                return this.beginStackAnim(v, hurry);
            const nextTokens = v['nextTokens'] !== undefined ? parseTokens(v['nextTokens']) : null;
            const measured = this.measureStage();
            if (hurry || measured === null || nextTokens === null) {
                this.applyImmediate(v, nextTokens);
                return null;
            }
            const toMap = this.measureTarget(measured.stage, nextTokens);
            measured.stage.classList.add('lg-ec-animating');
            const fx = measured.stage.querySelector('.lg-ec-fx');
            const svg = fx?.querySelector('.lg-ec-svg') ?? null;
            if (fx === null || svg === null) {
                this.commitTokensInPlace(nextTokens, v['caption']);
                return null;
            }
            return { mode: 'single', measured, nextTokens, toMap, fx, svg };
        }
        finishFallback(prep, v) {
            if (prep.mode === 'single')
                this.pushHistoryLive(text(v['historyTex']));
            this.commitAnim(prep, v);
            return Promise.resolve();
        }
        startTransition(prep, v, cueKind) {
            if (prep.mode === 'single')
                this.pushHistoryLive(text(v['historyTex']));
            this.updateCaptionLive(v['caption']);
            this.cue(cueKind, false);
        }
        runFrames(timing, onFrame, onCommit) {
            const start = performance.now();
            this.pendingCommit = onCommit;
            return new Promise((resolve) => {
                this.animResolve = resolve;
                const step = (now) => {
                    if (this.animResolve !== resolve)
                        return;
                    const elapsed = now - start;
                    const raw = clamp01(elapsed / timing.dur);
                    onFrame(raw, elapsed);
                    if (raw < 1) {
                        this.raf = requestAnimationFrame(step);
                        return;
                    }
                    this.raf = 0;
                    this.pendingCommit = null;
                    onCommit();
                    this.settleTimer = window.setTimeout(() => {
                        this.settleTimer = 0;
                        if (this.animResolve !== resolve)
                            return;
                        this.animResolve = null;
                        resolve();
                    }, timing.pause);
                };
                this.raf = requestAnimationFrame(step);
            });
        }
        appendArrivals(prep, exclude) {
            const nodes = [];
            for (const dst of newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap)) {
                if (exclude?.has(dst.id) === true)
                    continue;
                const node = makeFlyerNode(dst);
                prep.fx.append(node);
                nodes.push(node);
            }
            return nodes;
        }
        collectRemoved(prep, skip) {
            if (prep.mode === 'stack')
                return [];
            const removed = [];
            for (const el of prep.measured.stage.querySelectorAll('.lg-ec-row > .lg-ec-tok')) {
                const id = el.dataset['id'] ?? '';
                if (skip.has(id) || prep.toMap.has(id))
                    continue;
                skip.add(id);
                removed.push(el);
            }
            return removed;
        }
        // Expands one token along curved arcs into multiple pieces (e.g. 100a -> 99a + a).
        animateSplit(v, hurry) {
            const prep = this.beginAnim(v, hurry);
            if (prep === null)
                return Promise.resolve();
            const srcId = text(v['id']);
            const src = prep.measured.map.get(srcId);
            if (src === undefined)
                return this.finishFallback(prep, v);
            if (prep.mode === 'single') {
                findRowToken(prep.measured.stage, srcId)?.classList.add('lg-ec-ghost');
            }
            const halo = element('div', 'lg-ec-halo');
            positionCenter(halo, src);
            prep.fx.append(halo);
            const flyers = this.buildSplitFlyers(prep, srcId, src, util.list(v['toIds']).map(text));
            const glides = this.collectGlides(prep, new Set([srcId]));
            this.startTransition(prep, v, 'split');
            const dur = positiveNumber(v['duration'], 1350);
            return this.runFrames({ dur, pause: 260 }, (raw, elapsed) => {
                const u = easeInOut(raw);
                const hu = easeOut(clamp01(elapsed / Math.min(dur, 650)));
                halo.style.opacity = String(Math.max(0, 1 - hu));
                halo.style.transform = `translate(-50%, -50%) scale(${lerp(0.6, 2.5, hu).toFixed(2)})`;
                prep.svg.style.opacity = String(1 - clamp01((raw - 0.72) / 0.24));
                for (const fl of flyers) {
                    fl.node.style.left = px(quad(src.x, fl.cx, fl.dst.x, u));
                    fl.node.style.top = px(quad(src.y, fl.cy, fl.dst.y, u));
                    fl.node.style.opacity = String(Math.min(1, u * 2.2));
                    fl.node.style.transform = `translate(-50%, -50%) scale(${lerp(0.62, 1, easeOut(u)).toFixed(3)})`;
                }
                applyGlides(glides, u);
            }, () => this.commitAnim(prep, v));
        }
        buildSplitFlyers(prep, srcId, src, explicit) {
            const targetIds = explicit.length > 0
                ? explicit
                : prep.nextTokens
                    .map((t) => t.id)
                    .filter((id) => !prep.measured.map.has(id) || id === srcId);
            const flyers = [];
            targetIds.forEach((tid, idx) => {
                const dst = prep.toMap.get(tid);
                if (dst === undefined)
                    return;
                const ctrl = prep.mode === 'stack'
                    ? {
                        x: (src.x + dst.x) / 2 + (idx % 2 === 0 ? -10 : 10),
                        y: (src.y + dst.y) / 2 - 12 - (idx % 2) * 10,
                    }
                    : {
                        x: (src.x + dst.x) / 2,
                        y: Math.max(14, Math.min(src.y, dst.y) - 28 - (idx % 2) * 18),
                    };
                prep.svg.append(arcPath(src, ctrl, dst, 'var(--th-accent)'));
                const node = makeFlyerNode(dst);
                prep.fx.append(node);
                flyers.push({ node, dst, cx: ctrl.x, cy: ctrl.y });
            });
            return flyers;
        }
        // Pulls common-factor tokens together and blossoms the factored token below/in place.
        animatePack(v, hurry) {
            const prep = this.beginAnim(v, hurry);
            if (prep === null)
                return Promise.resolve();
            const ids = util.list(v['ids']).map(text);
            const pts = ids
                .map((id) => prep.measured.map.get(id))
                .filter((p) => p !== undefined);
            if (pts.length === 0)
                return this.finishFallback(prep, v);
            const targetPt = this.packTarget(prep, text(v['toId']), pts);
            const skip = new Set();
            const flyers = this.buildPackFlyers(prep, {
                ids,
                targetPt,
                tone: text(v['tone']) || 'teal',
                skip,
            });
            const fadeOuts = this.collectRemoved(prep, skip);
            const halo = element('div', 'lg-ec-halo');
            positionCenter(halo, targetPt);
            halo.style.opacity = '0';
            prep.fx.append(halo);
            const arrivals = this.appendArrivals(prep);
            const glides = this.collectGlides(prep, skip);
            this.startTransition(prep, v, 'move');
            let mergedCue = false;
            return this.runFrames({ dur: positiveNumber(v['duration'], 1450), pause: 260 }, (raw) => {
                this.stepPackFlyers(flyers, targetPt, raw);
                for (const el of fadeOuts)
                    el.style.opacity = String(1 - clamp01(raw / 0.45));
                prep.svg.style.opacity = String(1 - clamp01((raw - 0.56) / 0.28));
                applyGlides(glides, easeInOut(raw));
                if (raw > 0.52) {
                    if (!mergedCue) {
                        mergedCue = true;
                        this.cue('merge', false);
                    }
                    const hu = easeOut(clamp01((raw - 0.52) / 0.42));
                    halo.style.opacity = String(Math.sin(hu * Math.PI));
                    halo.style.transform = `translate(-50%, -50%) scale(${lerp(0.5, 2.3, hu).toFixed(2)})`;
                    revealArrivals(arrivals, raw, { start: 0.54, span: 0.4, fromScale: 0.76 });
                }
            }, () => this.commitAnim(prep, v));
        }
        stepPackFlyers(flyers, targetPt, raw) {
            const flyU = easeInOut(clamp01(raw / 0.68));
            const scale = lerp(1, 0.72, flyU).toFixed(3);
            const op = String(1 - clamp01((raw - 0.48) / 0.24));
            for (const fl of flyers) {
                fl.node.style.left = px(quad(fl.dst.x, fl.cx, targetPt.x, flyU));
                fl.node.style.top = px(quad(fl.dst.y, fl.cy, targetPt.y, flyU));
                fl.node.style.transform = `translate(-50%, -50%) scale(${scale})`;
                fl.node.style.opacity = op;
            }
        }
        packTarget(prep, toId, pts) {
            const explicit = prep.toMap.get(toId);
            if (explicit !== undefined)
                return explicit;
            const firstNew = newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap).at(0);
            if (firstNew !== undefined)
                return firstNew;
            return {
                x: pts.reduce((a, b) => a + b.x, 0) / pts.length,
                y: pts.reduce((a, b) => a + b.y, 0) / pts.length,
            };
        }
        buildPackFlyers(prep, opts) {
            const flyers = [];
            opts.ids.forEach((id, idx) => {
                const orig = prep.measured.map.get(id);
                if (orig === undefined)
                    return;
                opts.skip.add(id);
                if (prep.mode === 'single') {
                    findRowToken(prep.measured.stage, id)?.classList.add('lg-ec-ghost');
                }
                const ctrl = prep.mode === 'stack'
                    ? {
                        x: (orig.x + opts.targetPt.x) / 2,
                        y: (orig.y + opts.targetPt.y) / 2 - 14 - idx * 6,
                    }
                    : {
                        x: (orig.x + opts.targetPt.x) / 2,
                        y: Math.max(14, Math.min(orig.y, opts.targetPt.y) - 36 - idx * 10),
                    };
                prep.svg.append(arcPath(orig, ctrl, opts.targetPt, 'var(--th-wood-a)'));
                const node = element('div', 'lg-ec-tok lg-ec-fly');
                node.dataset['tone'] = opts.tone;
                setTex(node, orig.tex);
                prep.fx.append(node);
                flyers.push({ node, dst: orig, cx: ctrl.x, cy: ctrl.y });
            });
            return flyers;
        }
        // Parabolic arc flight + 3D sign flip across the relation token.
        animateMove(v, hurry) {
            const prep = this.beginAnim(v, hurry);
            if (prep === null)
                return Promise.resolve();
            const skip = new Set();
            const movedTargets = new Set();
            const flyers = this.buildMoveFlyers(prep, util.list(v['fly']), skip, movedTargets);
            const arrivals = this.appendArrivals(prep, movedTargets);
            const glides = this.collectGlides(prep, skip);
            this.startTransition(prep, v, 'move');
            return this.runFrames({ dur: positiveNumber(v['duration'], 1650), pause: 240 }, (raw) => {
                const u = easeInOut(clamp01(raw / 0.86));
                prep.svg.style.opacity = String(1 - clamp01((raw - 0.74) / 0.24));
                for (const fl of flyers)
                    this.stepMoveFlyer(fl, raw, u);
                applyGlides(glides, u);
                if (arrivals.length > 0) {
                    revealArrivals(arrivals, raw, { start: 0.45, span: 0.42, fromScale: 0.82 });
                }
            }, () => this.commitAnim(prep, v));
        }
        buildMoveFlyers(prep, flySpecs, skip, movedTargets) {
            const markers = {
                amber: `${this.uid}-arr-a`,
                blue: `${this.uid}-arr-b`,
                teal: `${this.uid}-arr-t`,
            };
            prep.svg.append(arrowDefs([
                [markers.amber, 'var(--th-alert)'],
                [markers.blue, 'var(--th-accent)'],
                [markers.teal, 'var(--th-wood-a)'],
            ]));
            const flyers = [];
            flySpecs.forEach((rawSpec, idx) => {
                const fl = this.createMoveFlyer(prep, record(rawSpec), {
                    idx,
                    markers,
                    skip,
                    movedTargets,
                });
                if (fl !== null)
                    flyers.push(fl);
            });
            return flyers;
        }
        createMoveFlyer(prep, f, opts) {
            const id = text(f['id']);
            const toId = text(f['toId']) || id;
            opts.skip.add(id);
            const orig = prep.measured.map.get(id);
            const dest = prep.toMap.get(toId);
            if (orig === undefined || dest === undefined)
                return null;
            opts.movedTargets.add(toId);
            if (prep.mode === 'single') {
                findRowToken(prep.measured.stage, id)?.classList.add('lg-ec-ghost');
            }
            const tone = text(f['tone']);
            const up = f['arc'] !== undefined ? f['arc'] === 'up' : opts.idx % 2 === 0;
            const ctrl = this.appendMoveArc(prep, orig, dest, { up, tone, markers: opts.markers });
            const node = this.spawnFlyToken(prep.fx, dest, tone, orig.tex);
            const badgeText = text(f['badge']);
            return {
                node,
                badgeEl: badgeText !== '' ? this.makeFlyBadge(prep.fx, badgeText) : null,
                orig,
                dest,
                cx: ctrl.x,
                cy: ctrl.y,
                flip: f['flip'] !== false,
                toTex: f['toTex'] !== undefined ? text(f['toTex']) : dest.tex,
                flipped: false,
            };
        }
        spawnFlyToken(fx, dest, tone, tex) {
            const node = element('div', 'lg-ec-tok lg-ec-fly');
            if (dest.role !== '')
                node.dataset['role'] = dest.role;
            node.dataset['tone'] = dest.tone || tone || 'amber';
            setTex(node, tex);
            fx.append(node);
            return node;
        }
        appendMoveArc(prep, orig, dest, opts) {
            const topLift = prep.mode === 'stack' ? 34 : 62;
            const bottomLift = prep.mode === 'stack' ? 26 : 62;
            const edgePad = prep.mode === 'stack' ? 12 : 16;
            const ctrl = {
                x: (orig.x + dest.x) / 2,
                y: opts.up
                    ? Math.max(edgePad, Math.min(orig.y, dest.y) - topLift)
                    : Math.min(prep.measured.h - edgePad, Math.max(orig.y, dest.y) + bottomLift),
            };
            const path = arcPath(orig, ctrl, dest, strokeForTone(opts.tone));
            const markerId = opts.tone === 'amber'
                ? opts.markers.amber
                : opts.tone === 'teal'
                    ? opts.markers.teal
                    : opts.markers.blue;
            path.setAttribute('marker-end', `url(#${markerId})`);
            prep.svg.append(path);
            return ctrl;
        }
        makeFlyBadge(fx, badgeText) {
            const el = element('div', 'lg-ec-fly-badge');
            writeRich(el, badgeText);
            el.style.opacity = '0';
            fx.append(el);
            return el;
        }
        stepMoveFlyer(fl, raw, u) {
            const x = quad(fl.orig.x, fl.cx, fl.dest.x, u);
            const y = quad(fl.orig.y, fl.cy, fl.dest.y, u);
            const sx = fl.flip ? Math.max(0.1, Math.abs(Math.cos(u * Math.PI))) : 1;
            const sc = 1 + 0.1 * Math.sin(u * Math.PI);
            if (u >= 0.5 && !fl.flipped) {
                fl.flipped = true;
                setTex(fl.node, fl.toTex);
            }
            fl.node.style.left = px(x);
            fl.node.style.top = px(y);
            fl.node.style.transform = `translate(-50%, -50%) scale(${(sx * sc).toFixed(3)},${sc.toFixed(3)})`;
            if (fl.badgeEl !== null) {
                const bIn = easeOut(clamp01((raw - 0.4) / 0.14));
                const bOut = 1 - clamp01((raw - 0.76) / 0.22);
                fl.badgeEl.style.left = px(x);
                fl.badgeEl.style.top = px(y - 30 - (1 - bOut) * 8);
                fl.badgeEl.style.opacity = String(Math.min(bIn, bOut));
            }
        }
        // Magnetic draw-together of like terms + smooth emergence of merged tokens.
        animateMerge(v, hurry) {
            const prep = this.beginAnim(v, hurry);
            if (prep === null)
                return Promise.resolve();
            const skip = new Set();
            const movers = this.buildMergeMovers(prep, util.list(v['groups']), skip);
            const arrivals = this.appendArrivals(prep);
            const glides = this.collectGlides(prep, skip);
            this.startTransition(prep, v, 'merge');
            return this.runFrames({ dur: positiveNumber(v['duration'], 1400), pause: 240 }, (raw) => {
                const pullU = easeInOut(clamp01(raw / 0.68));
                const op = String(1 - clamp01((raw - 0.42) / 0.26));
                stepPullMovers(movers, pullU, lerp(1, 0.72, pullU).toFixed(3), op);
                applyGlides(glides, easeInOut(raw));
                revealArrivals(arrivals, raw, { start: 0.48, span: 0.46, fromScale: 0.72 });
            }, () => this.commitAnim(prep, v));
        }
        buildMergeMovers(prep, groups, skip) {
            const newTargets = newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap);
            const movers = [];
            groups.forEach((rawGroup, gIdx) => {
                const g = record(rawGroup);
                const ids = util.list(g['ids']).map(text);
                const pts = ids
                    .map((id) => prep.measured.map.get(id))
                    .filter((p) => p !== undefined);
                if (pts.length === 0)
                    return;
                const dst = prep.toMap.get(text(g['toId'])) ?? newTargets.at(gIdx);
                const center = {
                    x: dst?.x ?? pts.reduce((a, b) => a + b.x, 0) / pts.length,
                    y: dst?.y ?? pts.reduce((a, b) => a + b.y, 0) / pts.length,
                };
                this.pushMovers(prep, ids, center, { tone: text(g['tone']) || 'blue', skip, out: movers });
            });
            return movers;
        }
        pushMovers(prep, ids, center, opts) {
            for (const id of ids) {
                opts.skip.add(id);
                const pt = prep.measured.map.get(id);
                if (pt === undefined)
                    continue;
                if (prep.mode === 'stack') {
                    const clone = spawnSourceClone(prep.fx, pt, opts.tone);
                    opts.out.push({
                        el: clone,
                        absolute: true,
                        src: pt,
                        dx: center.x - pt.x,
                        dy: center.y - pt.y,
                    });
                    continue;
                }
                const el = findRowToken(prep.measured.stage, id);
                if (el !== null) {
                    el.dataset['tone'] = opts.tone;
                    opts.out.push({
                        el,
                        absolute: false,
                        src: pt,
                        dx: center.x - pt.x,
                        dy: center.y - pt.y,
                    });
                }
            }
        }
        // Opposite terms collide with burst ring + floating zero pop + seamless closing glide.
        animateCancel(v, hurry) {
            const prep = this.beginAnim(v, hurry);
            if (prep === null)
                return Promise.resolve();
            const skip = new Set();
            const movers = [];
            const bursts = this.buildCancelPairs(prep, util.list(v['pairs']), text(v['badge']) || '0', {
                skip,
                movers,
            });
            const arrivals = this.appendArrivals(prep);
            const glides = this.collectGlides(prep, skip);
            this.startTransition(prep, v, 'cancel');
            return this.runFrames({ dur: positiveNumber(v['duration'], 1500), pause: 240 }, (raw) => {
                const hitU = easeInOut(clamp01(raw / 0.56));
                const op = String(1 - clamp01((raw - 0.4) / 0.2));
                stepPullMovers(movers, hitU, lerp(1, 0.52, hitU).toFixed(3), op);
                applyGlides(glides, easeInOut(clamp01((raw - 0.28) / 0.72)));
                if (arrivals.length > 0) {
                    revealArrivals(arrivals, raw, { start: 0.5, span: 0.44, fromScale: 0.8 });
                }
                if (raw > 0.4)
                    this.stepCancelBursts(bursts, raw);
            }, () => this.commitAnim(prep, v));
        }
        buildCancelPairs(prep, pairs, badge, out) {
            const bursts = [];
            const firstDst = prep.toMap.values().next().value;
            for (const rawPair of pairs) {
                const [idA = '', idB = ''] = util.list(rawPair).map(text);
                const a = prep.measured.map.get(idA);
                const b = prep.measured.map.get(idB);
                if (a === undefined || b === undefined)
                    continue;
                const baseMidY = (a.y + b.y) / 2;
                const midY = prep.mode === 'stack' && firstDst !== undefined
                    ? lerp(baseMidY, firstDst.y, 0.52)
                    : baseMidY;
                const mid = { x: (a.x + b.x) / 2, y: midY };
                this.pushMovers(prep, [idA, idB], mid, { tone: 'wrong', skip: out.skip, out: out.movers });
                const ring = element('div', 'lg-ec-burst');
                positionCenter(ring, mid);
                ring.style.opacity = '0';
                const pop = element('div', 'lg-ec-zero-pop');
                writeRich(pop, badge);
                positionCenter(pop, mid);
                pop.style.opacity = '0';
                prep.fx.append(ring, pop);
                bursts.push({ ring, pop, my: mid.y });
            }
            return bursts;
        }
        stepCancelBursts(bursts, raw) {
            const bu = easeOut(clamp01((raw - 0.4) / 0.56));
            for (const b of bursts) {
                b.ring.style.opacity = String(Math.max(0, 1 - bu));
                b.ring.style.transform = `translate(-50%, -50%) scale(${lerp(0.45, 3, bu).toFixed(2)})`;
                b.pop.style.opacity = String(Math.sin(bu * Math.PI));
                b.pop.style.top = px(b.my - 28 * bu);
            }
        }
        // Factor clones fly along arcs into each target term while targets morph into expanded products.
        animateDistribute(v, hurry) {
            const prep = this.beginAnim(v, hurry);
            if (prep === null)
                return Promise.resolve();
            const src = prep.measured.map.get(text(v['factorId']));
            if (src === undefined)
                return this.finishFallback(prep, v);
            const targetIds = util.list(v['targets']).map(text);
            const skip = new Set();
            const usedNew = new Set();
            const morphPairs = this.buildDistributeMorphs(prep, targetIds, skip, usedNew);
            const flyers = this.buildDistributeFlyers(prep, src, targetIds, morphPairs);
            const fadeOuts = this.collectRemoved(prep, skip);
            const arrivals = this.appendArrivals(prep, usedNew);
            const glides = this.collectGlides(prep, skip);
            const duration = positiveNumber(v['duration'], 1550);
            this.startTransition(prep, v, 'move');
            return this.runFrames({ dur: duration, pause: 240 }, (raw) => {
                const flyU = easeInOut(clamp01(raw / 0.56));
                const glideU = easeInOut(clamp01((raw - 0.28) / 0.68));
                for (const fl of flyers) {
                    placeQuad(fl.node, { from: src, ctrl: { x: fl.cx, y: fl.cy }, to: fl.dst }, flyU);
                    fl.node.style.transform = `translate(-50%, -50%) scale(${lerp(0.92, 0.72, flyU).toFixed(2)})`;
                    fl.node.style.opacity = String(Math.min(1, raw * 6) * (1 - clamp01((raw - 0.46) / 0.16)));
                }
                prep.svg.style.opacity = String(1 - clamp01((raw - 0.48) / 0.22));
                const oldFade = 1 - clamp01((raw - 0.36) / 0.24);
                for (const el of fadeOuts) {
                    el.style.opacity = String(oldFade);
                    el.style.transform = `scale(${lerp(1, 0.72, 1 - oldFade).toFixed(3)})`;
                }
                this.stepMorphPairs(morphPairs, raw, glideU);
                applyGlides(glides, glideU);
                revealArrivals(arrivals, raw, { start: 0.52, span: 0.44, fromScale: 0.8 });
            }, () => this.commitAnim(prep, v));
        }
        buildDistributeFlyers(prep, src, targetIds, morphPairs) {
            const flyers = [];
            targetIds.forEach((tid, i) => {
                const srcDst = prep.measured.map.get(tid);
                if (srcDst === undefined)
                    return;
                const paired = morphPairs.find((mp) => mp.tid === tid);
                const dst = prep.mode === 'stack' && paired !== undefined
                    ? { x: lerp(srcDst.x, paired.dst.x, 0.65), y: lerp(srcDst.y, paired.dst.y, 0.65) }
                    : srcDst;
                const ctrl = prep.mode === 'stack'
                    ? { x: (src.x + dst.x) / 2, y: Math.max(12, src.y - 24 - i * 12) }
                    : { x: (src.x + dst.x) / 2, y: Math.max(14, src.y - 44 - i * 22) };
                prep.svg.append(arcPath(src, ctrl, dst, 'var(--th-accent)'));
                const node = element('div', 'lg-ec-tok lg-ec-fly');
                node.dataset['tone'] = i % 2 === 0 ? 'blue' : 'amber';
                setTex(node, src.tex);
                prep.fx.append(node);
                flyers.push({ node, dst, cx: ctrl.x, cy: ctrl.y });
            });
            return flyers;
        }
        buildDistributeMorphs(prep, targetIds, skip, usedNew) {
            const newTargets = newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap);
            const pairs = [];
            targetIds.forEach((tid, idx) => {
                const srcTok = prep.measured.map.get(tid);
                const dstTok = newTargets.at(idx);
                if (srcTok === undefined || dstTok === undefined || prep.toMap.has(tid))
                    return;
                const absolute = prep.mode === 'stack';
                const el = absolute
                    ? spawnSourceClone(prep.fx, srcTok, undefined, 'lg-ec-fly-glide')
                    : findRowToken(prep.measured.stage, tid);
                if (el === null)
                    return;
                skip.add(tid);
                usedNew.add(dstTok.id);
                const node = makeFlyerNode(dstTok);
                positionCenter(node, srcTok);
                node.style.transform = 'translate(-50%, -50%)';
                prep.fx.append(node);
                pairs.push({
                    tid,
                    el,
                    absolute,
                    src: srcTok,
                    dst: dstTok,
                    dx: dstTok.x - srcTok.x,
                    dy: dstTok.y - srcTok.y,
                    node,
                });
            });
            return pairs;
        }
        stepMorphPairs(pairs, raw, glideU) {
            const morphOut = 1 - clamp01((raw - 0.46) / 0.24);
            const morphIn = easeOut(clamp01((raw - 0.46) / 0.32));
            for (const mp of pairs) {
                if (mp.absolute) {
                    mp.el.style.left = px(mp.src.x + mp.dx * glideU);
                    mp.el.style.top = px(mp.src.y + mp.dy * glideU);
                }
                else {
                    mp.el.style.transform = `translate(${px(mp.dx * glideU)},${px(mp.dy * glideU)})`;
                }
                mp.el.style.opacity = String(morphOut);
                mp.node.style.left = px(mp.src.x + mp.dx * glideU);
                mp.node.style.top = px(mp.src.y + mp.dy * glideU);
                mp.node.style.opacity = String(morphIn);
                mp.node.style.transform = `translate(-50%, -50%) scale(${lerp(0.92, 1, morphIn).toFixed(3)})`;
            }
        }
        stepDivideNum(liveNum, num, fracDst, opts) {
            if (liveNum === null)
                return;
            const ndx = (fracDst.x - num.x) * opts.slideU;
            const ndy = (fracDst.y - num.y) * opts.slideU;
            if (opts.absolute) {
                liveNum.style.left = px(num.x + ndx);
                liveNum.style.top = px(num.y + ndy);
            }
            else {
                liveNum.style.transform = `translate(${px(ndx)},${px(ndy)})`;
            }
            liveNum.style.opacity = String(1 - clamp01((opts.raw - 0.5) / 0.24));
        }
        divideCtrl(prep, src, num, dst) {
            return {
                x: (src.x + dst.x) / 2,
                y: prep.mode === 'stack'
                    ? lerp(src.y, dst.y, 0.72) + 18
                    : Math.min(prep.measured.h - 14, Math.max(src.y, num.y) + 56),
            };
        }
        // Coefficient slides beneath numerator into fraction (+ optional inequality sign flip).
        animateDivide(v, hurry) {
            const prep = this.beginAnim(v, hurry);
            if (prep === null)
                return Promise.resolve();
            const coeffId = text(v['coeffId']);
            const numId = text(v['numId']);
            const src = prep.measured.map.get(coeffId);
            const num = prep.measured.map.get(numId);
            if (src === undefined || num === undefined)
                return this.finishFallback(prep, v);
            const numAbsolute = prep.mode === 'stack';
            if (!numAbsolute)
                findRowToken(prep.measured.stage, coeffId)?.classList.add('lg-ec-ghost');
            const liveNum = numAbsolute
                ? spawnSourceClone(prep.fx, num, undefined, 'lg-ec-fly-glide')
                : findRowToken(prep.measured.stage, numId);
            const arrivals = this.appendArrivals(prep);
            const fracDst = newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap).at(0) ?? num;
            const dst = { x: fracDst.x, y: fracDst.y + 20 };
            const ctrl = this.divideCtrl(prep, src, num, dst);
            prep.svg.append(arcPath(src, ctrl, dst, 'var(--th-wood-a)'));
            const flyer = element('div', 'lg-ec-tok lg-ec-fly');
            flyer.dataset['tone'] = v['flipRel'] ? 'amber' : 'teal';
            setTex(flyer, src.tex);
            prep.fx.append(flyer);
            const skip = new Set([coeffId, numId]);
            const relFlip = buildRelFlip(prep, v['flipRel'], this.state.tokens, skip);
            const glides = this.collectGlides(prep, skip);
            this.startTransition(prep, v, 'move');
            return this.runFrames({ dur: positiveNumber(v['duration'], 1550), pause: 240 }, (raw) => {
                const slideU = easeInOut(clamp01(raw / 0.64));
                const glideU = easeInOut(clamp01(raw / 0.88));
                placeQuad(flyer, { from: src, ctrl, to: dst }, slideU);
                flyer.style.transform = `translate(-50%, -50%) scale(${lerp(1, 0.8, slideU).toFixed(2)})`;
                flyer.style.opacity = String(1 - clamp01((raw - 0.54) / 0.24));
                prep.svg.style.opacity = String(1 - clamp01((raw - 0.56) / 0.24));
                this.stepDivideNum(liveNum, num, fracDst, { absolute: numAbsolute, slideU, raw });
                applyGlides(glides, glideU);
                if (relFlip !== null)
                    this.stepRelFlip(relFlip, raw, glideU);
                revealArrivals(arrivals, raw, { start: 0.54, span: 0.42, fromScale: 0.84 });
            }, () => this.commitAnim(prep, v));
        }
        stepRelFlip(rel, raw, glideU) {
            const rdx = (rel.dst.x - rel.src.x) * glideU;
            const rdy = (rel.dst.y - rel.src.y) * glideU;
            const scaleExpr = (sx, sc) => rel.absolute
                ? `translate(-50%, -50%) scale(${(sx * sc).toFixed(3)},${sc.toFixed(3)})`
                : `translate(${px(rdx)},${px(rdy)}) scale(${(sx * sc).toFixed(3)},${sc.toFixed(3)})`;
            if (rel.absolute) {
                rel.el.style.left = px(rel.src.x + rdx);
                rel.el.style.top = px(rel.src.y + rdy);
            }
            if (raw <= 0.28) {
                rel.el.style.transform = rel.absolute
                    ? 'translate(-50%, -50%)'
                    : `translate(${px(rdx)},${px(rdy)})`;
                return;
            }
            const fu = clamp01((raw - 0.28) / 0.44);
            const sx = Math.max(0.08, Math.abs(Math.cos(fu * Math.PI)));
            const sc = 1 + 0.14 * Math.sin(fu * Math.PI);
            rel.el.style.transform = scaleExpr(sx, sc);
            const bIn = easeOut(clamp01((raw - 0.3) / 0.14));
            const bOut = 1 - clamp01((raw - 0.76) / 0.22);
            rel.badge.style.left = px(rel.src.x + rdx);
            rel.badge.style.top = px(rel.src.y + rdy - 30 - (1 - bOut) * 6);
            rel.badge.style.opacity = String(Math.min(bIn, bOut));
            if (fu >= 0.5 && !rel.swapped) {
                rel.swapped = true;
                if (rel.toTone !== '')
                    rel.el.dataset['tone'] = rel.toTone;
                if (rel.toTex !== '')
                    setTex(rel.el, rel.toTex);
                this.cue('pop', false);
            }
        }
    }
    LessonComponents.register('expr-canvas', {
        interfaces: ['transform', 'point', 'positions'],
        fluid: true,
        create: (host, input, env) => new ExprCanvas(host, input, env),
    });
}
