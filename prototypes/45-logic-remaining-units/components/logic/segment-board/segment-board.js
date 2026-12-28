"use strict";
// SegmentBoard (logic/segment-board): unified 1D segment, polyline, folded-rope,
// and multi-scale tick deduction board. Supports four cohesive modes:
//   - line     : line/ray/segment endpoints & extension arrows, multi-point
//                counting sweep (segment.count), proportional k-ratio division
//                (segment.divide), and multi-position ghosts (segment.ghost)
//   - polyline : multi-segment bent polyline straightening around bend vertices
//                at 60fps (segment.unfold) to reveal midpoints / evenly spaced
//                markers without double-counting corners
//   - ropeFold : 1D folded rope with scissors cut rotating 180deg around the
//                chosen fold end at 60fps (segment.unfold) to show single-layer
//                segments and the double-layer merged segment
//   - ticks    : ruler/stick stamping multiple equal-division tick groups
//                sequentially (segment.overlay) and flashing overlapping ticks
//                for inclusion-exclusion deduplication
//
// Interfaces: segment, point, positions.
//   segment.load / segment.set / segment.count / segment.divide /
//   segment.ghost / segment.unfold / segment.overlay
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events: { name: 'segment.tap', id } (silent in practice mode).
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const VW = 640;
    const VH = 276;
    const MIN_K = 0.65;
    const DEG2RAD = Math.PI / 180;
    const LINE_LEFT = 76;
    const LINE_RIGHT = 564;
    const LINE_Y = 144;
    const RULER_LEFT = 64;
    const RULER_RIGHT = 576;
    const RULER_Y = 140;
    const RULER_H = 30;
    const util = LessonComponents.util;
    const { element, shape, text, record, writeMath } = TeachPaper;
    const { clamp01, easeOut, easeInOut, lerp, arrowDefs } = AnimKit;
    let instanceCounter = 0;

    const buildTone = (stroke, base, fillPct, ink) => ({
        stroke,
        fill: `color-mix(in srgb, ${base} ${fillPct}%, var(--th-sheet-a))`,
        glow: `color-mix(in srgb, ${base} 28%, transparent)`,
        ink,
    });

    const TONE = {
        blue: buildTone('var(--th-accent)', 'var(--th-accent)', 18, 'var(--th-accent-ink)'),
        amber: buildTone('var(--th-alert)', 'var(--th-alert)', 22, 'var(--th-ink-strong)'),
        teal: buildTone('var(--th-wood-a)', 'var(--th-wood-a)', 18, 'var(--th-wood-b)'),
        good: buildTone('var(--th-glass-right)', 'var(--th-glass-right)', 18, 'var(--th-glass-right)'),
        wrong: buildTone('var(--th-wrong)', 'var(--th-wrong)', 15, 'var(--th-wrong)'),
        purple: buildTone(
            'color-mix(in srgb, var(--th-frame-glow-b) 84%, var(--th-accent-ink))',
            'var(--th-frame-glow-b)',
            18,
            'color-mix(in srgb, var(--th-frame-glow-b) 70%, var(--th-ink-strong))',
        ),
        ink: buildTone('var(--th-ink-strong)', 'var(--th-staff)', 14, 'var(--th-ink-strong)'),
    };
    const TONE_CYCLE = ['blue', 'teal', 'amber', 'purple', 'good'];

    const isTone = (s) => Object.hasOwn(TONE, s);
    const toneOf = (raw, fallback = 'blue') => {
        const s = text(raw);
        return isTone(s) ? s : fallback;
    };
    const toneStyle = (raw, fallback = 'blue') => TONE[toneOf(raw, fallback)];
    const numOf = (raw, fallback = 0) => {
        const n = Number(raw);
        return Number.isFinite(n) ? n : fallback;
    };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const f1 = (v) => v.toFixed(1);
    const fmt = (n, decimals = 2) => {
        const clean = Math.abs(n) < 1e-9 ? 0 : n;
        return String(Number(clean.toFixed(decimals)));
    };
    const gcd = (a, b) => {
        let x = Math.abs(Math.round(a));
        let y = Math.abs(Math.round(b));
        while (y !== 0) {
            const t = x % y;
            x = y;
            y = t;
        }
        return x || 1;
    };

    const richKey = (value) => {
        if (value === undefined || value === null || value === '') return '';
        if (typeof value === 'object') {
            const obj = record(value);
            const tex = text(obj['tex']);
            if (tex !== '') return `tex:${tex}`;
            return `text:${text(obj['text'])}`;
        }
        return `str:${text(value)}`;
    };

    const isKind = (s) => s === 'line' || s === 'polyline' || s === 'ropeFold' || s === 'ticks';
    const isLineStyle = (s) => s === 'segment' || s === 'ray-right' || s === 'ray-left' || s === 'line';
    const isSide = (s) => s === 'top' || s === 'bottom';

    /** Draws a smooth symmetric horizontal curly brace between x1 and x2 at baseline y. */
    const curlyBracePath = (x1, x2, y, dirY, depth = 12) => {
        const ax = Math.min(x1, x2);
        const bx = Math.max(x1, x2);
        const dx = bx - ax;
        if (dx < 8) return '';
        const mx = (ax + bx) / 2;
        const d = Math.min(depth, dx * 0.24);
        const h = d * 0.52;
        const ny = dirY < 0 ? -1 : 1;
        return [
            `M ${f1(ax)} ${f1(y)}`,
            `Q ${f1(ax)} ${f1(y + ny * h)} ${f1(ax + dx * 0.14)} ${f1(y + ny * h)}`,
            `L ${f1(mx - dx * 0.08)} ${f1(y + ny * h)}`,
            `Q ${f1(mx)} ${f1(y + ny * h)} ${f1(mx)} ${f1(y + ny * d)}`,
            `Q ${f1(mx)} ${f1(y + ny * h)} ${f1(mx + dx * 0.08)} ${f1(y + ny * h)}`,
            `L ${f1(bx - dx * 0.14)} ${f1(y + ny * h)}`,
            `Q ${f1(bx)} ${f1(y + ny * h)} ${f1(bx)} ${f1(y)}`,
        ].join(' ');
    };

    /** Draws a small crisp triangular arrowhead pointing left (-1) or right (+1). */
    const extArrowPoints = (tipX, y, dir) => {
        const bx = tipX - dir * 10;
        return `${f1(tipX)},${f1(y)} ${f1(bx)},${f1(y - 5)} ${f1(bx)},${f1(y + 5)}`;
    };

    /* ======================== State Parsers ======================== */

    const defaultState = () => ({
        kind: 'line',
        title: '',
        badge: '',
        readout: '',
        readoutTone: 'blue',
        caption: '',
        unit: '',
        // Mode: line
        lineStyle: 'line',
        min: null,
        max: null,
        points: [],
        braces: [],
        countState: null,
        divideState: null,
        ghosts: [],
        probe: null,
        // Mode: polyline
        segments: [],
        vertices: [],
        markers: [],
        straightBraces: [],
        showCornerRing: true,
        staggerUnfold: true,
        unfoldProgress: 0,
        // Mode: ropeFold
        rope: {
            totalLength: 24,
            upperLen: 12,
            lowerLen: 12,
            foldEnd: 'right',
            cutAt: 5,
            showScissors: true,
            pieceLabels: [],
            unfoldProgress: 0,
        },
        // Mode: ticks
        ticks: {
            length: 1,
            barLabel: '',
            groups: [],
            showEndpoints: true,
            showSegments: true,
            dedupe: true,
            overlayProgress: 1,
        },
        // Point interface annotations
        highlighted: [],
        spotlighted: [],
    });

    const parsePoints = (raw) =>
        util.list(raw).map((item, idx) => {
            const p = record(item);
            return {
                id: text(p['id']) || `pt-${idx}`,
                pos: numOf(p['pos'], idx),
                label: p['label'] ?? String.fromCharCode(65 + (idx % 26)),
                tone: toneOf(p['tone'], 'ink'),
                style: text(p['style']) || 'solid',
                below: p['below'] !== false,
            };
        });

    const parseBraces = (raw) =>
        util.list(raw).map((item, idx) => {
            const b = record(item);
            return {
                id: text(b['id']) || `brace-${idx}`,
                from: numOf(b['from'], 0),
                to: numOf(b['to'], 1),
                label: b['label'] ?? '',
                side: isSide(text(b['side'])) ? text(b['side']) : 'top',
                level: Math.max(0, Math.min(1, Math.round(numOf(b['level'], 0)))),
                tone: toneOf(b['tone'], TONE_CYCLE[idx % TONE_CYCLE.length]),
                dashed: b['dashed'] === true,
            };
        });

    const parseGhosts = (raw, offset = 0) =>
        util.list(raw).map((item, idx) => {
            const g = record(item);
            const colorIdx = offset + idx;
            return {
                id: text(g['id']) || `ghost-${colorIdx}`,
                pos: numOf(g['pos'], 0),
                label: g['label'] ?? '',
                tone: toneOf(g['tone'], colorIdx % 2 === 0 ? 'teal' : 'amber'),
                spanFrom: g['spanFrom'] !== undefined && g['spanFrom'] !== null ? numOf(g['spanFrom'], 0) : null,
                spanTo: g['spanTo'] !== undefined && g['spanTo'] !== null ? numOf(g['spanTo'], 0) : null,
                spanLabel: g['spanLabel'] ?? '',
                braceFrom: g['braceFrom'] !== undefined && g['braceFrom'] !== null ? numOf(g['braceFrom'], 0) : null,
                braceTo: g['braceTo'] !== undefined && g['braceTo'] !== null ? numOf(g['braceTo'], 0) : null,
                braceLabel: g['braceLabel'] ?? '',
                side: isSide(text(g['side'])) ? text(g['side']) : (colorIdx % 2 === 0 ? 'top' : 'bottom'),
                level: Math.max(0, Math.min(1, Math.round(numOf(g['level'], 0)))),
                midPos: g['midPos'] !== undefined && g['midPos'] !== null ? numOf(g['midPos'], 0) : null,
                midLabel: g['midLabel'] ?? '',
                revealed: g['revealed'] !== false,
                progress: g['revealed'] === false ? 0 : 1,
                justPopped: false,
            };
        });

    const parsePolylineSegments = (raw) =>
        util.list(raw).map((item, idx) => {
            const s = record(item);
            return {
                id: text(s['id']) || `seg-${idx}`,
                length: Math.max(1, numOf(s['length'], 10)),
                angleDeg: numOf(s['angleDeg'], idx === 0 ? 0 : -45),
                label: s['label'] ?? '',
                tone: toneOf(s['tone'], TONE_CYCLE[idx % TONE_CYCLE.length]),
            };
        });

    const parsePolylineVertices = (raw, segCount) => {
        const list = util.list(raw);
        const count = Math.max(segCount + 1, list.length);
        return Array.from({ length: count }, (_, idx) => {
            const v = record(list[idx]);
            return {
                id: text(v['id']) || `v-${idx}`,
                label: v['label'] ?? String.fromCharCode(65 + (idx % 26)),
                tone: toneOf(v['tone'], idx === 0 || idx === count - 1 ? 'ink' : 'amber'),
            };
        });
    };

    const parsePolylineMarkers = (raw) =>
        util.list(raw).map((item, idx) => {
            const m = record(item);
            return {
                id: text(m['id']) || `mk-${idx}`,
                dist: Math.max(0, numOf(m['dist'], 0)),
                label: m['label'] ?? '',
                tone: toneOf(m['tone'], m['kind'] === 'mid' ? 'good' : 'amber'),
                kind: text(m['kind']) || 'dot',
                side: isSide(text(m['side'])) ? text(m['side']) : 'top',
            };
        });

    const parseStraightBraces = (raw) =>
        util.list(raw).map((item, idx) => {
            const b = record(item);
            return {
                id: text(b['id']) || `sbrace-${idx}`,
                fromDist: Math.max(0, numOf(b['fromDist'], 0)),
                toDist: Math.max(0, numOf(b['toDist'], 10)),
                label: b['label'] ?? '',
                side: isSide(text(b['side'])) ? text(b['side']) : 'bottom',
                level: Math.max(0, Math.min(1, Math.round(numOf(b['level'], 0)))),
                tone: toneOf(b['tone'], TONE_CYCLE[idx % TONE_CYCLE.length]),
            };
        });

    const parseRopeSpec = (raw, prev) => {
        const r = record(raw);
        const totalIn = r['totalLength'] !== undefined ? Math.max(2, numOf(r['totalLength'], prev.totalLength)) : null;
        const lowerLen = r['lowerLen'] !== undefined
            ? Math.max(2, numOf(r['lowerLen'], prev.lowerLen))
            : (totalIn !== null ? totalIn / 2 : prev.lowerLen);
        const upperLen = r['upperLen'] !== undefined
            ? Math.max(2, numOf(r['upperLen'], prev.upperLen))
            : (totalIn !== null ? Math.max(2, totalIn - lowerLen) : prev.upperLen);
        const totalLength = upperLen + lowerLen;
        const foldEnd = text(r['foldEnd']) === 'left' ? 'left' : (text(r['foldEnd']) === 'right' ? 'right' : prev.foldEnd);
        const minOverlap = Math.min(lowerLen, upperLen);
        let cutAt = prev.cutAt;
        if (r['cutAt'] !== undefined) {
            cutAt = numOf(r['cutAt'], prev.cutAt);
        } else if (r['cutFromFold'] !== undefined) {
            const fromFold = numOf(r['cutFromFold'], minOverlap * 0.4);
            cutAt = foldEnd === 'right' ? lowerLen - fromFold : fromFold;
        }
        const loMin = foldEnd === 'right' ? lowerLen - minOverlap + 0.5 : 0.5;
        const hiMax = foldEnd === 'right' ? lowerLen - 0.5 : minOverlap - 0.5;
        cutAt = clamp(cutAt, Math.min(loMin, hiMax), Math.max(loMin, hiMax));
        return {
            totalLength,
            upperLen,
            lowerLen,
            foldEnd,
            cutAt,
            showScissors: r['showScissors'] !== undefined ? r['showScissors'] !== false : prev.showScissors,
            pieceLabels: r['pieceLabels'] !== undefined ? util.list(r['pieceLabels']) : prev.pieceLabels,
            unfoldProgress: r['unfoldProgress'] !== undefined
                ? clamp01(numOf(r['unfoldProgress'], 0))
                : (r['unfolded'] === true ? 1 : 0),
        };
    };

    const parseTickGroups = (raw) =>
        util.list(raw).map((item, idx) => {
            const g = record(item);
            return {
                id: text(g['id']) || `grp-${idx}`,
                divisions: Math.max(2, Math.min(36, Math.round(numOf(g['divisions'], 6)))),
                label: g['label'] ?? `$${Math.round(numOf(g['divisions'], 6))}$等分`,
                tone: toneOf(g['tone'], idx === 0 ? 'blue' : (idx === 1 ? 'teal' : 'purple')),
                showFractions: g['showFractions'] !== false,
            };
        });

    const parseSceneInto = (base, rawInput) => {
        const i = record(rawInput);
        const next = defaultState();
        const kindStr = text(i['kind']);
        next.kind = isKind(kindStr) ? kindStr : (isKind(base.kind) ? base.kind : 'line');
        next.title = i['title'] !== undefined ? text(i['title']) : '';
        next.badge = i['badge'] !== undefined ? text(i['badge']) : '';
        next.readout = i['readout'] !== undefined ? i['readout'] : '';
        next.readoutTone = toneOf(i['readoutTone'], 'blue');
        next.caption = i['caption'] !== undefined ? i['caption'] : '';
        next.unit = i['unit'] !== undefined ? text(i['unit']) : '';

        if (next.kind === 'line') {
            next.lineStyle = isLineStyle(text(i['lineStyle'])) ? text(i['lineStyle']) : 'line';
            next.min = i['min'] !== undefined && i['min'] !== null ? numOf(i['min'], 0) : null;
            next.max = i['max'] !== undefined && i['max'] !== null ? numOf(i['max'], 10) : null;
            next.points = parsePoints(i['points']);
            next.braces = parseBraces(i['braces']);
            next.ghosts = parseGhosts(i['ghosts']);
            if (i['divide'] !== undefined && i['divide'] !== null) {
                next.divideState = buildDivideState(record(i['divide']), next, 1);
            }
            if (i['count'] !== undefined && i['count'] !== null) {
                next.countState = buildCountState(record(i['count']), next, 1);
            }
        } else if (next.kind === 'polyline') {
            next.segments = parsePolylineSegments(i['segments']);
            next.vertices = parsePolylineVertices(i['vertices'], next.segments.length);
            next.markers = parsePolylineMarkers(i['markers']);
            next.straightBraces = parseStraightBraces(i['straightBraces']);
            next.showCornerRing = i['showCornerRing'] !== false;
            next.staggerUnfold = i['stagger'] !== false;
            next.unfoldProgress = i['unfoldProgress'] !== undefined
                ? clamp01(numOf(i['unfoldProgress'], 0))
                : (i['unfolded'] === true ? 1 : 0);
        } else if (next.kind === 'ropeFold') {
            next.rope = parseRopeSpec(i['rope'] !== undefined ? i['rope'] : i, next.rope);
        } else if (next.kind === 'ticks') {
            const tk = i['ticks'] !== undefined ? record(i['ticks']) : i;
            next.ticks = {
                length: Math.max(1, numOf(tk['length'], 1)),
                barLabel: text(tk['barLabel']),
                groups: parseTickGroups(tk['groups']),
                showEndpoints: tk['showEndpoints'] !== false,
                showSegments: tk['showSegments'] !== false,
                dedupe: tk['dedupe'] !== false,
                overlayProgress: tk['overlayProgress'] !== undefined
                    ? clamp01(numOf(tk['overlayProgress'], 1))
                    : (tk['initialEmpty'] === true ? 0 : 1),
            };
        }

        next.highlighted = util.list(i['highlighted']).map(text).filter(Boolean);
        next.spotlighted = util.list(i['spotlighted']).map(text).filter(Boolean);
        return next;
    };

    /* ======================== Helpers for Line Sub-states ======================== */

    const buildCountState = (opts, state, progress = 0) => {
        const pts = state.points.slice().sort((a, b) => a.pos - b.pos);
        const filterIds = util.list(opts['pointIds']).map(text).filter(Boolean);
        const chosen = filterIds.length >= 2
            ? pts.filter((p) => filterIds.includes(p.id))
            : pts;
        const pairs = [];
        if (Array.isArray(opts['pairs'])) {
            for (const raw of opts['pairs']) {
                const pr = record(raw);
                const a = chosen.find((p) => p.id === text(pr['from'])) ?? pts.find((p) => p.id === text(pr['from']));
                const b = chosen.find((p) => p.id === text(pr['to'])) ?? pts.find((p) => p.id === text(pr['to']));
                if (a && b) {
                    pairs.push({
                        id: text(pr['id']) || `pair-${a.id}-${b.id}`,
                        fromId: a.id,
                        toId: b.id,
                        fromPos: a.pos,
                        toPos: b.pos,
                        groupIdx: Math.max(0, Math.round(numOf(pr['groupIdx'], 0))),
                        tone: toneOf(pr['tone'], TONE_CYCLE[pairs.length % TONE_CYCLE.length]),
                        label: pr['label'] ?? `$${text(a.label).replace(/\$/g, '')}${text(b.label).replace(/\$/g, '')}$`,
                    });
                }
            }
        } else {
            for (let i = 0; i < chosen.length; i += 1) {
                const tone = TONE_CYCLE[i % TONE_CYCLE.length];
                for (let j = i + 1; j < chosen.length; j += 1) {
                    const a = chosen[i];
                    const b = chosen[j];
                    const la = text(a.label).replace(/\$/g, '');
                    const lb = text(b.label).replace(/\$/g, '');
                    pairs.push({
                        id: `pair-${a.id}-${b.id}`,
                        fromId: a.id,
                        toId: b.id,
                        fromPos: a.pos,
                        toPos: b.pos,
                        groupIdx: i,
                        groupLabel: la || a.id,
                        tone,
                        label: `$${la}${lb}$`,
                    });
                }
            }
        }
        return {
            pairs,
            progress: clamp01(progress),
            activeIndex: progress >= 1 ? -1 : 0,
        };
    };

    const buildDivideState = (opts, state, progress = 0) => {
        const sorted = state.points.slice().sort((a, b) => a.pos - b.pos);
        const from = opts['from'] !== undefined ? numOf(opts['from'], 0) : (sorted[0]?.pos ?? 0);
        const to = opts['to'] !== undefined ? numOf(opts['to'], 10) : (sorted.at(-1)?.pos ?? from + 10);
        const unitVar = text(opts['unitVar']) || 'k';
        const partsRaw = util.list(opts['parts']);
        const parts = partsRaw.map((item, idx) => {
            const p = record(item);
            const ratio = Math.max(0.1, numOf(p['ratio'], 1));
            return {
                id: text(p['id']) || `part-${idx}`,
                ratio,
                label: p['label'] ?? `$${fmt(ratio, 1)}${unitVar}$`,
                tone: toneOf(p['tone'], TONE_CYCLE[idx % TONE_CYCLE.length]),
            };
        });
        const totalRatio = parts.reduce((sum, p) => sum + p.ratio, 0) || 1;
        const side = isSide(text(opts['side'])) ? text(opts['side']) : 'top';
        const totalBraceRaw = opts['totalBrace'] !== undefined && opts['totalBrace'] !== null ? record(opts['totalBrace']) : null;
        return {
            from,
            to,
            unitVar,
            side,
            totalRatio,
            parts,
            showUnitNotches: opts['showUnitNotches'] !== false,
            totalBrace: totalBraceRaw !== null ? {
                id: text(totalBraceRaw['id']) || 'div-total',
                label: totalBraceRaw['label'] ?? `$${fmt(totalRatio, 1)}${unitVar}$`,
                side: isSide(text(totalBraceRaw['side'])) ? text(totalBraceRaw['side']) : (side === 'top' ? 'bottom' : 'top'),
                level: Math.max(0, Math.min(1, Math.round(numOf(totalBraceRaw['level'], 0)))),
                tone: toneOf(totalBraceRaw['tone'], 'ink'),
            } : null,
            progress: clamp01(progress),
        };
    };

    /* ======================== Mode Renderers ======================== */

    const computeLineDomain = (state) => {
        const xs = [];
        for (const p of state.points) xs.push(p.pos);
        for (const b of state.braces) {
            xs.push(b.from, b.to);
        }
        for (const g of state.ghosts) {
            xs.push(g.pos);
            if (g.spanFrom !== null) xs.push(g.spanFrom);
            if (g.spanTo !== null) xs.push(g.spanTo);
            if (g.braceFrom !== null) xs.push(g.braceFrom);
            if (g.braceTo !== null) xs.push(g.braceTo);
            if (g.midPos !== null) xs.push(g.midPos);
        }
        if (state.divideState !== null) {
            xs.push(state.divideState.from, state.divideState.to);
        }
        if (state.probe !== null) xs.push(state.probe.pos);
        const dataMin = xs.length > 0 ? Math.min(...xs) : 0;
        const dataMax = xs.length > 0 ? Math.max(...xs) : 10;
        let lo = state.min !== null ? Math.min(state.min, dataMin) : dataMin;
        let hi = state.max !== null ? Math.max(state.max, dataMax) : dataMax;
        if (hi - lo < 1e-6) {
            lo -= 5;
            hi += 5;
        }
        const pad = state.min === null && state.max === null ? (hi - lo) * 0.06 : 0;
        return { lo: lo - pad, hi: hi + pad };
    };

    const drawBraceWithChip = (ctx, spec) => {
        const { x1, x2, side, level, label, tone, id, dashed, progress = 1, ghost = false, pop = false } = spec;
        const t = easeOut(clamp01(progress));
        if (t <= 0.02 || Math.abs(x2 - x1) < 8) return;
        const midX = (x1 + x2) / 2;
        const curX1 = lerp(midX, x1, t);
        const curX2 = lerp(midX, x2, t);
        const baseY = side === 'top' ? LINE_Y - 18 - level * 42 : LINE_Y + 34 + level * 40;
        const dirY = side === 'top' ? -1 : 1;
        const d = curlyBracePath(curX1, curX2, baseY, dirY, 12);
        if (d === '') return;
        const st = toneStyle(tone);
        const g = shape('g', { opacity: f1(clamp01(t * 1.35)) });
        const path = shape('path', {
            class: dashed ? 'lg-sb-brace lg-sb-brace-dashed' : 'lg-sb-brace',
            d,
            stroke: st.stroke,
        });
        // Invisible hit area along brace
        const hit = shape('rect', {
            x: Math.min(curX1, curX2),
            y: side === 'top' ? baseY - 22 : baseY - 2,
            width: Math.max(12, Math.abs(curX2 - curX1)),
            height: 24,
            fill: 'transparent',
        });
        g.append(path, hit);
        ctx.fgLayer.append(g);
        let chip = null;
        if (label !== '' && t > 0.35) {
            const chipY = side === 'top' ? baseY - 26 : baseY + 26;
            chip = ctx.addChip({
                id,
                x: midX,
                y: chipY,
                content: label,
                tone,
                variant: 'pill',
                size: level > 0 ? 'sm' : undefined,
                ghost,
                pop,
            });
        }
        ctx.registerTarget(id, g, chip);
    };

    const renderLineScene = (ctx) => {
        const { state } = ctx;
        const { lo, hi } = computeLineDomain(state);
        const mapX = (pos) => LINE_LEFT + ((pos - lo) / (hi - lo)) * (LINE_RIGHT - LINE_LEFT);

        const ptsSorted = state.points.slice().sort((a, b) => a.pos - b.pos);
        const segStart = ptsSorted.length > 0 ? mapX(ptsSorted[0].pos) : LINE_LEFT;
        const segEnd = ptsSorted.length > 0 ? mapX(ptsSorted.at(-1).pos) : LINE_RIGHT;

        // Infinite extension rays / arrows according to lineStyle
        if (state.lineStyle === 'line' || state.lineStyle === 'ray-left') {
            ctx.mainLayer.append(
                shape('line', {
                    class: 'lg-sb-line-ext',
                    x1: segStart,
                    y1: LINE_Y,
                    x2: 28,
                    y2: LINE_Y,
                }),
                shape('polygon', {
                    class: 'lg-sb-ext-arrow',
                    points: extArrowPoints(20, LINE_Y, -1),
                }),
            );
        }
        if (state.lineStyle === 'line' || state.lineStyle === 'ray-right') {
            ctx.mainLayer.append(
                shape('line', {
                    class: 'lg-sb-line-ext',
                    x1: segEnd,
                    y1: LINE_Y,
                    x2: VW - 28,
                    y2: LINE_Y,
                }),
                shape('polygon', {
                    class: 'lg-sb-ext-arrow',
                    points: extArrowPoints(VW - 20, LINE_Y, 1),
                }),
            );
        }

        // Main base segment
        const mainLineX1 = state.lineStyle === 'segment' ? segStart : Math.min(segStart, LINE_LEFT);
        const mainLineX2 = state.lineStyle === 'segment' ? segEnd : Math.max(segEnd, LINE_RIGHT);
        ctx.mainLayer.append(
            shape('line', {
                class: 'lg-sb-line-base',
                x1: mainLineX1,
                y1: LINE_Y,
                x2: mainLineX2,
                y2: LINE_Y,
            }),
        );

        // Divide overlay (proportional k-ratio subdivision)
        if (state.divideState !== null) {
            const dv = state.divideState;
            const totalUnits = dv.totalRatio;
            const span = dv.to - dv.from;
            const nParts = Math.max(1, dv.parts.length);

            // Unit k ticks along segment
            if (dv.showUnitNotches && Number.isInteger(totalUnits) && totalUnits >= 2 && totalUnits <= 24) {
                const tickReveal = clamp01(dv.progress * 1.4);
                const maxTicks = Math.floor(totalUnits * tickReveal);
                for (let u = 1; u < Math.min(totalUnits, maxTicks + 1); u += 1) {
                    const ux = mapX(dv.from + (span * u) / totalUnits);
                    ctx.mainLayer.append(
                        shape('line', {
                            class: 'lg-sb-unit-notch',
                            x1: ux,
                            y1: LINE_Y - 6,
                            x2: ux,
                            y2: LINE_Y + 6,
                        }),
                    );
                }
            }

            let acc = 0;
            dv.parts.forEach((part, idx) => {
                const pStart = (idx / nParts) * 0.78;
                const pDur = Math.max(0.18, 0.78 / nParts);
                const localP = clamp01((dv.progress - pStart) / pDur);
                const aPos = dv.from + (span * acc) / totalUnits;
                const bPos = dv.from + (span * (acc + part.ratio)) / totalUnits;
                acc += part.ratio;
                if (localP <= 0.01) return;
                const x1 = mapX(aPos);
                const x2 = mapX(bPos);
                const curX2 = lerp(x1, x2, easeOut(localP));
                const st = toneStyle(part.tone);
                const g = shape('g', {});
                g.append(
                    shape('line', {
                        class: 'lg-sb-subbar',
                        x1,
                        y1: LINE_Y,
                        x2: curX2,
                        y2: LINE_Y,
                        stroke: st.stroke,
                    }),
                );
                // Division boundary dot between parts
                if (idx > 0 && localP > 0.1) {
                    g.append(
                        shape('circle', {
                            class: 'lg-sb-point-dot',
                            cx: x1,
                            cy: LINE_Y,
                            r: 4.6,
                            fill: st.stroke,
                        }),
                    );
                }
                ctx.underLayer.append(g);
                drawBraceWithChip(ctx, {
                    id: part.id,
                    x1,
                    x2,
                    side: dv.side,
                    level: 0,
                    label: part.label,
                    tone: part.tone,
                    dashed: false,
                    progress: localP,
                });
            });

            if (dv.totalBrace !== null && dv.progress > 0.65) {
                const tbP = clamp01((dv.progress - 0.65) / 0.35);
                drawBraceWithChip(ctx, {
                    id: dv.totalBrace.id,
                    x1: mapX(dv.from),
                    x2: mapX(dv.to),
                    side: dv.totalBrace.side,
                    level: dv.totalBrace.level,
                    label: dv.totalBrace.label,
                    tone: dv.totalBrace.tone,
                    dashed: false,
                    progress: tbP,
                });
            }
        }

        // Multi-point counting sweep arches
        if (state.countState !== null && state.countState.pairs.length > 0) {
            const cs = state.countState;
            const total = cs.pairs.length;
            const exact = cs.progress * total;
            const maxSpan = Math.max(1e-3, hi - lo);

            cs.pairs.forEach((pair, idx) => {
                if (idx > exact) return;
                const segP = clamp01(exact - idx);
                const isActive = cs.progress < 1 && idx === Math.min(total - 1, Math.floor(exact));
                const x1 = mapX(pair.fromPos);
                const x2 = mapX(pair.toPos);
                const spanFrac = Math.abs(pair.toPos - pair.fromPos) / maxSpan;
                const archH = 26 + spanFrac * 78 + pair.groupIdx * 8;
                const ctrlX = (x1 + x2) / 2;
                const ctrlY = LINE_Y - archH * 1.75;
                const st = toneStyle(pair.tone);

                // Partial quadratic Bezier using De Casteljau at t = easeOut(segP)
                const t = easeOut(segP);
                const qx = lerp(x1, ctrlX, t);
                const qy = lerp(LINE_Y, ctrlY, t);
                const rx = lerp(ctrlX, x2, t);
                const ry = lerp(ctrlY, LINE_Y, t);
                const ex = lerp(qx, rx, t);
                const ey = lerp(qy, ry, t);

                const g = shape('g', { opacity: isActive ? '1' : '0.68' });
                g.append(
                    shape('path', {
                        class: isActive ? 'lg-sb-count-arc lg-sb-count-arc-active' : 'lg-sb-count-arc',
                        d: `M ${f1(x1)} ${f1(LINE_Y)} Q ${f1(qx)} ${f1(qy)} ${f1(ex)} ${f1(ey)}`,
                        stroke: st.stroke,
                    }),
                );
                if (isActive) {
                    // Active glowing highlight bar on the main line + sweeping bead
                    g.append(
                        shape('line', {
                            class: 'lg-sb-subbar',
                            x1,
                            y1: LINE_Y,
                            x2: lerp(x1, x2, t),
                            y2: LINE_Y,
                            stroke: st.stroke,
                        }),
                        shape('circle', {
                            class: 'lg-sb-point-dot',
                            cx: ex,
                            cy: ey,
                            r: 4.5,
                            fill: st.stroke,
                        }),
                    );
                    ctx.addChip({
                        id: pair.id,
                        x: ctrlX,
                        y: Math.max(24, LINE_Y - archH * 0.92 - 14),
                        content: pair.label,
                        tone: pair.tone,
                        variant: 'pill',
                        size: 'sm',
                    });
                }
                ctx.underLayer.append(g);
                ctx.registerTarget(pair.id, g, null);
            });
        }

        // Static braces
        for (const b of state.braces) {
            drawBraceWithChip(ctx, {
                id: b.id,
                x1: mapX(b.from),
                x2: mapX(b.to),
                side: b.side,
                level: b.level,
                label: b.label,
                tone: b.tone,
                dashed: b.dashed,
                progress: 1,
            });
        }

        // Multi-position ghost overlays
        for (const gh of state.ghosts) {
            if (!gh.revealed || gh.progress <= 0.02) continue;
            const t = easeOut(gh.progress);
            const gx = mapX(gh.pos);
            const st = toneStyle(gh.tone);
            const g = shape('g', { opacity: f1(clamp01(t * 1.25)) });

            // Optional dashed span highlight along the line
            if (gh.spanFrom !== null && gh.spanTo !== null) {
                const sx1 = mapX(gh.spanFrom);
                const sx2 = mapX(gh.spanTo);
                g.append(
                    shape('line', {
                        class: 'lg-sb-ghost-bar',
                        x1: sx1,
                        y1: LINE_Y,
                        x2: lerp(sx1, sx2, t),
                        y2: LINE_Y,
                        stroke: st.stroke,
                    }),
                );
            }

            // Vertical ghost pin & dashed marker ring
            const pinDir = gh.side === 'top' ? -1 : 1;
            const pinEndY = LINE_Y + pinDir * (22 + gh.level * 12);
            g.append(
                shape('line', {
                    class: 'lg-sb-ghost-pin',
                    x1: gx,
                    y1: LINE_Y,
                    x2: gx,
                    y2: lerp(LINE_Y, pinEndY, t),
                    stroke: st.stroke,
                }),
                shape('circle', {
                    class: 'lg-sb-ghost-dot',
                    cx: gx,
                    cy: LINE_Y,
                    r: 6.2,
                    stroke: st.stroke,
                }),
            );

            // Optional midpoint marker on the ghost case
            if (gh.midPos !== null && t > 0.45) {
                const mx = mapX(gh.midPos);
                g.append(
                    shape('polygon', {
                        points: `${f1(mx)},${f1(LINE_Y - 6)} ${f1(mx + 6)},${f1(LINE_Y)} ${f1(mx)},${f1(LINE_Y + 6)} ${f1(mx - 6)},${f1(LINE_Y)}`,
                        fill: st.stroke,
                        stroke: 'var(--th-sheet-a)',
                        'stroke-width': 1.6,
                    }),
                );
                if (gh.midLabel !== '') {
                    ctx.addChip({
                        id: `${gh.id}-mid`,
                        x: mx,
                        y: LINE_Y + (gh.side === 'top' ? -22 : 22),
                        content: gh.midLabel,
                        tone: gh.tone,
                        variant: 'tag',
                        size: 'sm',
                        ghost: true,
                    });
                }
            }

            ctx.fgLayer.append(g);
            let labelChip = null;
            if (gh.label !== '') {
                labelChip = ctx.addChip({
                    id: gh.id,
                    x: gx,
                    y: LINE_Y + pinDir * (32 + gh.level * 12),
                    content: gh.label,
                    tone: gh.tone,
                    variant: 'pill',
                    ghost: true,
                    pop: gh.justPopped,
                });
            }
            ctx.registerTarget(gh.id, g, labelChip);

            // Optional ghost brace (offset cleanly above/below point label row to avoid overlap)
            if (gh.braceFrom !== null && gh.braceTo !== null) {
                drawBraceWithChip(ctx, {
                    id: `${gh.id}-brace`,
                    x1: mapX(gh.braceFrom),
                    x2: mapX(gh.braceTo),
                    side: gh.side,
                    level: gh.label !== '' ? gh.level + 1 : gh.level,
                    label: gh.braceLabel || gh.spanLabel,
                    tone: gh.tone,
                    dashed: true,
                    progress: t,
                    ghost: true,
                    pop: gh.justPopped,
                });
            }
        }

        // Primary points
        for (const p of state.points) {
            const px = mapX(p.pos);
            const st = toneStyle(p.tone, 'ink');
            const g = shape('g', {});
            if (p.style === 'open') {
                g.append(
                    shape('circle', {
                        class: 'lg-sb-point-open',
                        cx: px,
                        cy: LINE_Y,
                        r: 6,
                        stroke: st.stroke,
                    }),
                );
            } else if (p.style === 'mid') {
                g.append(
                    shape('polygon', {
                        points: `${f1(px)},${f1(LINE_Y - 7)} ${f1(px + 7)},${f1(LINE_Y)} ${f1(px)},${f1(LINE_Y + 7)} ${f1(px - 7)},${f1(LINE_Y)}`,
                        fill: st.stroke,
                        stroke: 'var(--th-sheet-a)',
                        'stroke-width': 2,
                    }),
                );
            } else {
                g.append(
                    shape('circle', {
                        class: 'lg-sb-point-dot',
                        cx: px,
                        cy: LINE_Y,
                        r: 6,
                        fill: st.stroke,
                    }),
                );
            }
            // Larger transparent hit target
            g.append(shape('circle', { cx: px, cy: LINE_Y, r: 14, fill: 'transparent' }));
            ctx.fgLayer.append(g);

            let chip = null;
            if (p.label !== '') {
                chip = ctx.addChip({
                    id: p.id,
                    x: px,
                    y: p.below !== false ? LINE_Y + 21 : LINE_Y - 21,
                    content: p.label,
                    tone: p.tone === 'ink' ? undefined : p.tone,
                    variant: 'plain',
                });
            }
            ctx.registerTarget(p.id, g, chip);
        }

        // Animated moving probe dot (during segment.ghost glide)
        if (state.probe !== null) {
            const prx = mapX(state.probe.pos);
            const st = toneStyle(state.probe.tone, 'amber');
            ctx.fgLayer.append(
                shape('circle', {
                    cx: prx,
                    cy: LINE_Y,
                    r: 11,
                    fill: st.glow,
                }),
                shape('circle', {
                    class: 'lg-sb-point-dot',
                    cx: prx,
                    cy: LINE_Y,
                    r: 6.5,
                    fill: st.stroke,
                }),
            );
        }
    };

    /* ======================== Mode 2: Polyline ======================== */

    const evalPolylinePose = (segments, progress, stagger) => {
        const n = segments.length;
        const pts = [{ x: 0, y: 0 }];
        const angles = [];
        for (let i = 0; i < n; i += 1) {
            const seg = segments[i];
            let localT = progress;
            if (stagger && n > 1) {
                const delay = i * 0.08;
                const span = Math.max(0.25, 1 - (n - 1) * 0.08);
                localT = clamp01((progress - delay) / span);
            }
            const ang = lerp(seg.angleDeg, 0, easeInOut(localT));
            angles.push(ang);
            const prev = pts[i];
            const rad = ang * DEG2RAD;
            pts.push({
                x: prev.x + seg.length * Math.cos(rad),
                y: prev.y + seg.length * Math.sin(rad),
            });
        }
        return { pts, angles };
    };

    const fitPointsToBox = (pts, box) => {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const p of pts) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        }
        const w = Math.max(1e-3, maxX - minX);
        const h = Math.max(1e-3, maxY - minY);
        const sx = box.w / w;
        const sy = h > 1e-2 ? box.h / h : sx;
        const scale = Math.min(sx, sy);
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        return { scale, cx, cy };
    };

    const renderPolylineScene = (ctx) => {
        const { state } = ctx;
        const segs = state.segments;
        if (segs.length === 0) return;
        const p = clamp01(state.unfoldProgress);
        const totalLen = segs.reduce((s, seg) => s + seg.length, 0) || 1;

        const bentPose = evalPolylinePose(segs, 0, state.staggerUnfold);
        const curPose = evalPolylinePose(segs, p, state.staggerUnfold);
        const straightPose = evalPolylinePose(segs, 1, state.staggerUnfold);

        const bentBox = { w: 460, h: 146 };
        const straightBox = { w: 500, h: 146 };
        const fBent = fitPointsToBox(bentPose.pts, bentBox);
        const fCur = fitPointsToBox(curPose.pts, { w: 500, h: 156 });
        const fStraight = fitPointsToBox(straightPose.pts, straightBox);

        // Smooth camera scale clamped to never exceed current bounding box fit
        const blendScale = lerp(fBent.scale, fStraight.scale, easeInOut(p));
        const scale = Math.min(blendScale, fCur.scale);
        const targetCX = VW / 2;
        const targetCY = lerp(138, 146, easeInOut(p));

        const toScreen = (pt) => ({
            x: targetCX + (pt.x - fCur.cx) * scale,
            y: targetCY + (pt.y - fCur.cy) * scale,
        });

        const screenPts = curPose.pts.map(toScreen);

        // Soft bed shadow under polyline
        const polyPath = screenPts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${f1(pt.x)} ${f1(pt.y)}`).join(' ');
        ctx.underLayer.append(shape('path', { class: 'lg-sb-poly-shadow', d: polyPath }));

        // Ghost reference dashed straight baseline fading in near end
        if (p > 0.2 && p < 0.99) {
            ctx.underLayer.append(
                shape('line', {
                    class: 'lg-sb-line-ext',
                    x1: screenPts[0].x,
                    y1: targetCY,
                    x2: screenPts.at(-1).x,
                    y2: targetCY,
                    opacity: f1(clamp01((p - 0.2) / 0.5) * 0.45),
                }),
            );
        }

        // Individual colored segments + mid-segment length chips
        segs.forEach((seg, idx) => {
            const a = screenPts[idx];
            const b = screenPts[idx + 1];
            const st = toneStyle(seg.tone);
            const g = shape('g', {});
            g.append(
                shape('line', {
                    class: 'lg-sb-poly-seg',
                    x1: a.x,
                    y1: a.y,
                    x2: b.x,
                    y2: b.y,
                    stroke: st.stroke,
                }),
                shape('line', {
                    x1: a.x,
                    y1: a.y,
                    x2: b.x,
                    y2: b.y,
                    stroke: 'transparent',
                    'stroke-width': 18,
                }),
            );
            ctx.mainLayer.append(g);

            let chip = null;
            if (seg.label !== '') {
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy) || 1;
                // Offset label along upward/outward normal
                let nx = dy / len;
                let ny = -dx / len;
                if (ny > 0.25) {
                    nx = -nx;
                    ny = -ny;
                }
                const offset = lerp(22, 24, p);
                chip = ctx.addChip({
                    id: seg.id,
                    x: mx + nx * offset,
                    y: my + ny * offset,
                    content: seg.label,
                    tone: seg.tone,
                    variant: 'tag',
                    size: 'sm',
                });
            }
            ctx.registerTarget(seg.id, g, chip);
        });

        // Bend-vertex hinge arcs (visible while bent, flattening smoothly to 0)
        for (let i = 1; i < screenPts.length - 1; i += 1) {
            const v = screenPts[i];
            const prevAng = curPose.angles[i - 1];
            const nextAng = curPose.angles[i];
            const bendDiff = Math.abs(nextAng - prevAng);
            if (bendDiff > 2.5) {
                const r = 18;
                const a1 = (prevAng + 180) * DEG2RAD;
                const a2 = nextAng * DEG2RAD;
                const p1x = v.x + r * Math.cos(a1);
                const p1y = v.y + r * Math.sin(a1);
                const p2x = v.x + r * Math.cos(a2);
                const p2y = v.y + r * Math.sin(a2);
                const cross = Math.cos(a1) * Math.sin(a2) - Math.sin(a1) * Math.cos(a2);
                const sweep = cross >= 0 ? 1 : 0;
                ctx.underLayer.append(
                    shape('path', {
                        class: 'lg-sb-hinge-arc',
                        d: `M ${f1(v.x)} ${f1(v.y)} L ${f1(p1x)} ${f1(p1y)} A ${r} ${r} 0 0 ${sweep} ${f1(p2x)} ${f1(p2y)} Z`,
                        opacity: f1(clamp01(bendDiff / 24)),
                    }),
                );
            }
            if (state.showCornerRing) {
                ctx.fgLayer.append(
                    shape('circle', {
                        class: 'lg-sb-point-ring',
                        cx: v.x,
                        cy: v.y,
                        r: 11.5,
                        stroke: TONE.amber.stroke,
                    }),
                );
            }
        }

        // Arc-length markers (midpoints, street lamps, trees) riding smoothly on segments
        for (const mk of state.markers) {
            const targetDist = clamp(mk.dist, 0, totalLen);
            let acc = 0;
            let segIdx = segs.length - 1;
            let frac = 1;
            for (let i = 0; i < segs.length; i += 1) {
                if (targetDist <= acc + segs[i].length + 1e-6) {
                    segIdx = i;
                    frac = clamp01((targetDist - acc) / segs[i].length);
                    break;
                }
                acc += segs[i].length;
            }
            const a = screenPts[segIdx];
            const b = screenPts[segIdx + 1];
            const mx = lerp(a.x, b.x, frac);
            const my = lerp(a.y, b.y, frac);
            const st = toneStyle(mk.tone, 'amber');
            const g = shape('g', {});

            if (mk.kind === 'lamp') {
                g.append(
                    shape('circle', { class: 'lg-sb-lamp-glow', cx: mx, cy: my, r: 10.5 }),
                    shape('circle', { class: 'lg-sb-lamp-dot', cx: mx, cy: my, r: 5.2, fill: st.stroke }),
                );
            } else if (mk.kind === 'mid') {
                g.append(
                    shape('circle', { cx: mx, cy: my, r: 11, fill: st.glow }),
                    shape('polygon', {
                        points: `${f1(mx)},${f1(my - 7.5)} ${f1(mx + 7.5)},${f1(my)} ${f1(mx)},${f1(my + 7.5)} ${f1(mx - 7.5)},${f1(my)}`,
                        fill: st.stroke,
                        stroke: 'var(--th-sheet-a)',
                        'stroke-width': 2,
                    }),
                );
            } else {
                g.append(
                    shape('circle', { class: 'lg-sb-point-dot', cx: mx, cy: my, r: 5.2, fill: st.stroke }),
                );
            }
            g.append(shape('circle', { cx: mx, cy: my, r: 13, fill: 'transparent' }));
            ctx.fgLayer.append(g);

            let chip = null;
            if (mk.label !== '') {
                const offsetY = mk.side === 'bottom' ? 23 : -24;
                chip = ctx.addChip({
                    id: mk.id,
                    x: mx,
                    y: my + offsetY,
                    content: mk.label,
                    tone: mk.tone,
                    variant: 'pill',
                    size: 'sm',
                });
            }
            ctx.registerTarget(mk.id, g, chip);
        }

        // Vertices
        screenPts.forEach((pt, idx) => {
            const v = state.vertices[idx] ?? { id: `v-${idx}`, label: String.fromCharCode(65 + idx), tone: 'ink' };
            const st = toneStyle(v.tone, 'ink');
            const g = shape('g', {});
            g.append(
                shape('circle', {
                    class: 'lg-sb-point-dot',
                    cx: pt.x,
                    cy: pt.y,
                    r: 6,
                    fill: st.stroke,
                }),
                shape('circle', { cx: pt.x, cy: pt.y, r: 14, fill: 'transparent' }),
            );
            ctx.fgLayer.append(g);

            let chip = null;
            if (v.label !== '') {
                chip = ctx.addChip({
                    id: v.id,
                    x: pt.x,
                    y: pt.y + 21,
                    content: v.label,
                    tone: v.tone === 'ink' ? undefined : v.tone,
                    variant: 'plain',
                });
            }
            ctx.registerTarget(v.id, g, chip);
        });

        // Straightened braces fade in as p approaches 1
        if (p > 0.72 && state.straightBraces.length > 0) {
            const braceT = clamp01((p - 0.72) / 0.28);
            const leftX = screenPts[0].x;
            const rightX = screenPts.at(-1).x;
            const mapDistX = (d) => lerp(leftX, rightX, clamp01(d / totalLen));
            for (const sb of state.straightBraces) {
                drawBraceWithChip(ctx, {
                    id: sb.id,
                    x1: mapDistX(sb.fromDist),
                    x2: mapDistX(sb.toDist),
                    side: sb.side,
                    level: sb.level,
                    label: sb.label,
                    tone: sb.tone,
                    dashed: false,
                    progress: braceT,
                });
            }
        }
    };

    /* ======================== Mode 3: RopeFold ======================== */

    const computeRopePieces = (rope, unit) => {
        const { upperLen, lowerLen, foldEnd, cutAt } = rope;
        const suffix = unit !== '' ? `\\text{ ${unit}}` : '';
        if (foldEnd === 'right') {
            const loOpen = cutAt;
            const foldHalf = lowerLen - cutAt;
            const merged = 2 * foldHalf;
            const hiOpen = Math.max(0, upperLen - foldHalf);
            return {
                pieces: [
                    {
                        id: 'piece-lo-open',
                        len: loOpen,
                        tone: 'blue',
                        kind: 'single',
                        defaultLabel: `$${fmt(loOpen, 1)}${suffix}$`,
                    },
                    {
                        id: 'piece-merged',
                        len: merged,
                        tone: 'amber',
                        kind: 'merged',
                        defaultLabel: `$2\\times${fmt(foldHalf, 1)}=${fmt(merged, 1)}${suffix}$`,
                    },
                    {
                        id: 'piece-hi-open',
                        len: hiOpen,
                        tone: 'teal',
                        kind: 'single',
                        defaultLabel: `$${fmt(hiOpen, 1)}${suffix}$`,
                    },
                ],
                foldHalf,
            };
        }
        // foldEnd === 'left'
        const foldHalf = cutAt;
        const merged = 2 * foldHalf;
        const loOpen = Math.max(0, lowerLen - cutAt);
        const hiOpen = Math.max(0, upperLen - cutAt);
        return {
            pieces: [
                {
                    id: 'piece-hi-open',
                    len: hiOpen,
                    tone: 'teal',
                    kind: 'single',
                    defaultLabel: `$${fmt(hiOpen, 1)}${suffix}$`,
                },
                {
                    id: 'piece-merged',
                    len: merged,
                    tone: 'amber',
                    kind: 'merged',
                    defaultLabel: `$2\\times${fmt(foldHalf, 1)}=${fmt(merged, 1)}${suffix}$`,
                },
                {
                    id: 'piece-lo-open',
                    len: loOpen,
                    tone: 'blue',
                    kind: 'single',
                    defaultLabel: `$${fmt(loOpen, 1)}${suffix}$`,
                },
            ],
            foldHalf,
        };
    };

    const drawScissorsIcon = (layer, x, y, closeT) => {
        const g = shape('g', { transform: `translate(${f1(x)}, ${f1(y)})` });
        const spread = lerp(11, 2.5, easeInOut(closeT));
        // Upper and lower blades crossing at (0, 6)
        g.append(
            shape('line', {
                class: 'lg-sb-scissors-blade',
                x1: -spread * 0.7,
                y1: -10,
                x2: spread * 0.45,
                y2: 14,
            }),
            shape('line', {
                class: 'lg-sb-scissors-blade',
                x1: spread * 0.7,
                y1: -10,
                x2: -spread * 0.45,
                y2: 14,
            }),
            shape('circle', { class: 'lg-sb-scissors-ring', cx: -spread * 0.78, cy: -13, r: 4.8 }),
            shape('circle', { class: 'lg-sb-scissors-ring', cx: spread * 0.78, cy: -13, r: 4.8 }),
            shape('circle', { cx: 0, cy: 1.5, r: 2, fill: 'var(--th-wrong)' }),
        );
        layer.append(g);
    };

    const renderRopeFoldScene = (ctx) => {
        const { state } = ctx;
        const rope = state.rope;
        const p = clamp01(rope.unfoldProgress);
        const cutT = clamp01(p / 0.22);
        const rotT = easeInOut(clamp01((p - 0.22) / 0.78));

        const { upperLen, lowerLen, foldEnd, cutAt } = rope;
        const total = upperLen + lowerLen;
        const foldMax = Math.max(upperLen, lowerLen);
        const hingeX = foldEnd === 'right' ? lowerLen : 0;

        // World bounds: folded vs unfolded
        const foldedMin = foldEnd === 'right' ? Math.min(0, lowerLen - upperLen) : 0;
        const foldedMax = foldEnd === 'right' ? lowerLen : foldMax;
        const unfoldedMin = foldEnd === 'right' ? 0 : -upperLen;
        const unfoldedMax = foldEnd === 'right' ? total : lowerLen;

        // Smooth camera transform from folded view to unfolded view
        const wMin = lerp(foldedMin, unfoldedMin, rotT);
        const wMax = lerp(foldedMax, unfoldedMax, rotT);
        const wSpan = Math.max(1, wMax - wMin);
        const foldedScale = Math.min(340 / Math.max(1, foldedMax - foldedMin), 26);
        const unfoldedScale = 500 / Math.max(1, total);
        const scale = lerp(foldedScale, unfoldedScale, rotT);
        const wMid = (wMin + wMax) / 2;
        const baseY = lerp(146, 152, rotT);
        const halfGap = lerp(17, 0, rotT);

        const toScr = (wx, wyPx) => ({
            x: VW / 2 + (wx - wMid) * scale,
            y: baseY + wyPx,
        });

        // Rotation of an upper-strand world point around hinge (hingeX, 0)
        const theta = (foldEnd === 'right' ? 1 : -1) * rotT * Math.PI;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const rotUpper = (wx) => {
            const dxPx = (wx - hingeX) * scale;
            const dyPx = -halfGap;
            const rxPx = dxPx * cosT - dyPx * sinT;
            const ryPx = dxPx * sinT + dyPx * cosT;
            return {
                x: VW / 2 + (hingeX - wMid) * scale + rxPx,
                y: baseY + ryPx,
            };
        };

        const loY = halfGap;
        const sepWorld = (easeOut(cutT) * 5) / Math.max(1, scale);
        const piecesInfo = computeRopePieces(rope, state.unit);
        const pieces = piecesInfo.pieces;

        const drawStrand = (id, segsList, tone) => {
            const st = toneStyle(tone);
            const g = shape('g', {});
            for (const [a, b] of segsList) {
                g.append(
                    shape('line', { class: 'lg-sb-rope-bed', x1: a.x, y1: a.y, x2: b.x, y2: b.y }),
                    shape('line', { class: 'lg-sb-rope-strand', x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: st.stroke }),
                    shape('line', { class: 'lg-sb-rope-fiber', x1: a.x, y1: a.y, x2: b.x, y2: b.y }),
                    shape('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: 'transparent', 'stroke-width': 18 }),
                );
            }
            ctx.mainLayer.append(g);
            ctx.registerTarget(id, g, null);
        };

        // Compute segment endpoints for lower & upper layers
        if (foldEnd === 'right') {
            const loOpenA = toScr(0, loY);
            const loOpenB = toScr(Math.max(0, cutAt - sepWorld), loY);
            const loFoldA = toScr(Math.min(lowerLen, cutAt + sepWorld), loY);
            const loFoldB = toScr(lowerLen, loY);

            const hiStart = lowerLen - upperLen;
            const hiOpenA = rotUpper(hiStart);
            const hiOpenB = rotUpper(Math.max(hiStart, cutAt - sepWorld));
            const hiFoldA = rotUpper(Math.min(lowerLen, cutAt + sepWorld));
            const hiFoldB = rotUpper(lowerLen);

            drawStrand('piece-lo-open', [[loOpenA, loOpenB]], 'blue');
            drawStrand('piece-merged', [[loFoldA, loFoldB], [hiFoldB, hiFoldA]], 'amber');
            drawStrand('piece-hi-open', [[hiOpenB, hiOpenA]], 'teal');

            // U-bend semicircular loop connecting lower & upper at hingeX while halfGap > 1.5
            if (halfGap > 1.2) {
                const arcR = halfGap;
                const d = `M ${f1(loFoldB.x)} ${f1(loFoldB.y)} A ${f1(arcR)} ${f1(arcR)} 0 0 0 ${f1(hiFoldB.x)} ${f1(hiFoldB.y)}`;
                ctx.mainLayer.append(
                    shape('path', { class: 'lg-sb-rope-bed', d }),
                    shape('path', { class: 'lg-sb-rope-strand', d, stroke: TONE.amber.stroke }),
                );
            } else {
                // Fold crease marker dot at center of merged piece
                ctx.fgLayer.append(
                    shape('circle', {
                        class: 'lg-sb-point-dot',
                        cx: loFoldB.x,
                        cy: loFoldB.y,
                        r: 4.8,
                        fill: TONE.amber.stroke,
                    }),
                );
            }
        } else {
            // foldEnd === 'left'
            const loFoldA = toScr(0, loY);
            const loFoldB = toScr(Math.max(0, cutAt - sepWorld), loY);
            const loOpenA = toScr(Math.min(lowerLen, cutAt + sepWorld), loY);
            const loOpenB = toScr(lowerLen, loY);

            const hiFoldA = rotUpper(0);
            const hiFoldB = rotUpper(Math.max(0, cutAt - sepWorld));
            const hiOpenA = rotUpper(Math.min(upperLen, cutAt + sepWorld));
            const hiOpenB = rotUpper(upperLen);

            drawStrand('piece-lo-open', [[loOpenA, loOpenB]], 'blue');
            drawStrand('piece-merged', [[loFoldA, loFoldB], [hiFoldA, hiFoldB]], 'amber');
            drawStrand('piece-hi-open', [[hiOpenA, hiOpenB]], 'teal');

            if (halfGap > 1.2) {
                const arcR = halfGap;
                const d = `M ${f1(hiFoldA.x)} ${f1(hiFoldA.y)} A ${f1(arcR)} ${f1(arcR)} 0 0 0 ${f1(loFoldA.x)} ${f1(loFoldA.y)}`;
                ctx.mainLayer.append(
                    shape('path', { class: 'lg-sb-rope-bed', d }),
                    shape('path', { class: 'lg-sb-rope-strand', d, stroke: TONE.amber.stroke }),
                );
            } else {
                ctx.fgLayer.append(
                    shape('circle', {
                        class: 'lg-sb-point-dot',
                        cx: loFoldA.x,
                        cy: loFoldA.y,
                        r: 4.8,
                        fill: TONE.amber.stroke,
                    }),
                );
            }
        }

        // Folded-state scissors & cut line (fade out smoothly during unfold)
        if (rope.showScissors && rotT < 0.7) {
            const cutScr = toScr(cutAt, 0);
            const scAlpha = clamp01(1 - rotT / 0.65);
            const scGroup = shape('g', { opacity: f1(scAlpha) });
            scGroup.append(
                shape('line', {
                    class: 'lg-sb-cut-line',
                    x1: cutScr.x,
                    y1: baseY - halfGap - 38,
                    x2: cutScr.x,
                    y2: baseY + halfGap + 28,
                }),
            );
            drawScissorsIcon(scGroup, cutScr.x, baseY - halfGap - 40 + easeOut(cutT) * 14, cutT);
            ctx.fgLayer.append(scGroup);
            ctx.registerTarget('cut-mark', scGroup, null);
        }

        // Folded-state labels (visible before unfolding)
        if (rotT < 0.35) {
            const alpha = 1 - rotT / 0.35;
            const foldScr = toScr(hingeX, 0);
            const foldChip = ctx.addChip({
                id: 'fold-bend',
                x: foldScr.x + (foldEnd === 'right' ? 38 : -38),
                y: baseY,
                content: '折痕',
                tone: 'amber',
                variant: 'tag',
                size: 'sm',
            });
            foldChip.style.opacity = f1(alpha);

            const suffix = state.unit !== '' ? `\\text{ ${state.unit}}` : '';
            const cutX = toScr(cutAt, 0).x;
            const cutLabel = ctx.addChip({
                id: 'cut-label',
                x: cutX,
                y: baseY + halfGap + 42,
                content: `$${fmt(cutAt, 1)}${suffix}$`,
                tone: 'wrong',
                variant: 'pill',
                size: 'sm',
            });
            cutLabel.style.opacity = f1(alpha);

            // Show folded length brace underneath
            if (p < 0.05) {
                const fA = toScr(foldedMin, 0).x;
                const fB = toScr(foldedMax, 0).x;
                drawBraceWithChip(ctx, {
                    id: 'folded-span',
                    x1: fA,
                    x2: fB,
                    side: 'top',
                    level: 1,
                    label: `$${fmt(foldMax, 1)}${suffix}$`,
                    tone: 'blue',
                    dashed: false,
                    progress: 1,
                });
            }
        }

        // Unfolded resulting piece braces (pop in smoothly once rotT > 0.72)
        if (rotT > 0.72) {
            const braceT = clamp01((rotT - 0.72) / 0.28);
            let cursor = unfoldedMin;
            pieces.forEach((pc, idx) => {
                if (pc.len <= 1e-3) return;
                const x1 = toScr(cursor, 0).x;
                const x2 = toScr(cursor + pc.len, 0).x;
                cursor += pc.len;
                const customLabel = rope.pieceLabels[idx];
                const label = customLabel !== undefined && customLabel !== '' ? customLabel : pc.defaultLabel;
                drawBraceWithChip(ctx, {
                    id: pc.id,
                    x1,
                    x2,
                    side: idx === 1 ? 'top' : 'bottom',
                    level: 0,
                    label,
                    tone: pc.tone,
                    dashed: false,
                    progress: braceT,
                    pop: braceT > 0.9 && p < 1,
                });
            });

            // Fold crease chip on top of merged segment center
            const creaseScr = toScr(hingeX, 0);
            ctx.addChip({
                id: 'fold-crease',
                x: creaseScr.x,
                y: baseY + 24,
                content: '折痕',
                tone: 'amber',
                variant: 'plain',
                size: 'sm',
            });
        }
    };

    /* ======================== Mode 4: Ticks ======================== */

    const analyzeTickGroups = (groups) => {
        const buckets = new Map();
        const groupTicks = groups.map((grp, gIdx) => {
            const list = [];
            for (let k = 1; k < grp.divisions; k += 1) {
                const frac = k / grp.divisions;
                const key = Math.round(frac * 1e6);
                const g = gcd(k, grp.divisions);
                const tick = {
                    id: `tick-${grp.id}-${k}`,
                    groupId: grp.id,
                    groupIdx: gIdx,
                    k,
                    divisions: grp.divisions,
                    frac,
                    key,
                    reducedNum: k / g,
                    reducedDen: grp.divisions / g,
                    tone: grp.tone,
                };
                list.push(tick);
                let bucket = buckets.get(key);
                if (!bucket) {
                    bucket = { key, frac, reducedNum: tick.reducedNum, reducedDen: tick.reducedDen, ticks: [] };
                    buckets.set(key, bucket);
                }
                bucket.ticks.push(tick);
            }
            return list;
        });

        const overlaps = [];
        const uniqueFracs = [];
        for (const bucket of buckets.values()) {
            uniqueFracs.push(bucket.frac);
            const distinctGroups = new Set(bucket.ticks.map((t) => t.groupIdx));
            if (distinctGroups.size >= 2) {
                overlaps.push(bucket);
            }
        }
        overlaps.sort((a, b) => a.frac - b.frac);
        uniqueFracs.sort((a, b) => a - b);
        const totalRaw = groupTicks.reduce((sum, list) => sum + list.length, 0);
        const uniqueCount = uniqueFracs.length;
        return {
            groupTicks,
            overlaps,
            uniqueFracs,
            totalRaw,
            overlapCount: totalRaw - uniqueCount,
            overlapPoints: overlaps.length,
            uniqueCount,
            pieceCount: uniqueCount + 1,
        };
    };

    const renderTicksScene = (ctx) => {
        const { state } = ctx;
        const tk = state.ticks;
        const groups = tk.groups;
        const barW = RULER_RIGHT - RULER_LEFT;
        const barTop = RULER_Y - RULER_H / 2;
        const barBot = RULER_Y + RULER_H / 2;
        const mapFrac = (frac) => RULER_LEFT + frac * barW;

        const analysis = analyzeTickGroups(groups);
        const prog = clamp01(tk.overlayProgress);
        const stampEnd = tk.dedupe && analysis.overlaps.length > 0 ? 0.74 : 1;
        const stampPhase = clamp01(prog / stampEnd);
        const dedupePhase = stampEnd < 1 ? clamp01((prog - stampEnd) / (1 - stampEnd)) : 0;

        // Ruler bar body
        ctx.underLayer.append(
            shape('rect', {
                class: 'lg-sb-ruler-body',
                x: RULER_LEFT,
                y: barTop,
                width: barW,
                height: RULER_H,
                rx: 6,
            }),
        );

        // Alternating shaded resulting segments (fade in at end of stamping / deduplication)
        if (tk.showSegments && prog > 0.72 && analysis.uniqueFracs.length > 0) {
            const segAlpha = clamp01((prog - 0.72) / 0.25);
            const stops = [0, ...analysis.uniqueFracs, 1];
            for (let i = 0; i < stops.length - 1; i += 1) {
                const sx1 = mapFrac(stops[i]);
                const sx2 = mapFrac(stops[i + 1]);
                ctx.underLayer.append(
                    shape('rect', {
                        class: i % 2 === 0 ? 'lg-sb-ruler-seg-a' : 'lg-sb-ruler-seg-b',
                        x: sx1,
                        y: barTop + 1,
                        width: Math.max(0, sx2 - sx1),
                        height: RULER_H - 2,
                        opacity: f1(segAlpha),
                    }),
                );
            }
        }

        // Endpoint caps & labels (0 and length)
        if (tk.showEndpoints) {
            ctx.mainLayer.append(
                shape('line', { class: 'lg-sb-tick-end', x1: RULER_LEFT, y1: barTop - 8, x2: RULER_LEFT, y2: barBot + 8 }),
                shape('line', { class: 'lg-sb-tick-end', x1: RULER_RIGHT, y1: barTop - 8, x2: RULER_RIGHT, y2: barBot + 8 }),
            );
            const suffix = state.unit !== '' ? `\\text{ ${state.unit}}` : '';
            ctx.addChip({
                id: 'end-0',
                x: RULER_LEFT - 18,
                y: RULER_Y,
                content: '$0$',
                variant: 'plain',
                size: 'sm',
            });
            ctx.addChip({
                id: 'end-1',
                x: RULER_RIGHT + 26,
                y: RULER_Y,
                content: `$${fmt(tk.length, 1)}${suffix}$`,
                variant: 'plain',
                size: 'sm',
            });
        }

        // Group legend chips in upper-left / lower-left corners
        const gCount = Math.max(1, groups.length);
        const overlapKeySet = new Set(analysis.overlaps.map((o) => o.key));

        groups.forEach((grp, gIdx) => {
            const gStart = gIdx / gCount;
            const gEnd = (gIdx + 1) / gCount;
            const gProg = clamp01((stampPhase - gStart) / (gEnd - gStart));
            if (gProg <= 0.001) return;

            const st = toneStyle(grp.tone);
            const ticks = analysis.groupTicks[gIdx];
            const isTop = gIdx % 2 === 0;
            const legendY = isTop ? 36 : VH - 36;
            const legendX = 112 + Math.floor(gIdx / 2) * 160;
            if (grp.label !== '') {
                ctx.addChip({
                    id: grp.id,
                    x: legendX,
                    y: legendY,
                    content: grp.label,
                    tone: grp.tone,
                    variant: 'tag',
                    size: 'sm',
                });
            }

            const revealedCount = Math.ceil(gProg * ticks.length);
            const dense = ticks.length > 10;

            for (let tIdx = 0; tIdx < revealedCount; tIdx += 1) {
                const tick = ticks[tIdx];
                const tx = mapFrac(tick.frac);
                const localT = clamp01(gProg * ticks.length - tIdx);
                const yA = isTop ? RULER_Y : RULER_Y;
                const yB = isTop ? barTop - 22 : barBot + 22;
                const curYB = lerp(yA, yB, easeOut(localT));

                const g = shape('g', {});
                g.append(
                    shape('line', {
                        class: 'lg-sb-tick-line',
                        x1: tx,
                        y1: yA,
                        x2: tx,
                        y2: curYB,
                        stroke: st.stroke,
                    }),
                    shape('circle', {
                        cx: tx,
                        cy: curYB,
                        r: 3.2,
                        fill: st.stroke,
                    }),
                    shape('rect', {
                        x: tx - 8,
                        y: Math.min(yA, yB) - 4,
                        width: 16,
                        height: Math.abs(yB - yA) + 8,
                        fill: 'transparent',
                    }),
                );
                ctx.mainLayer.append(g);

                let chip = null;
                const isOverlap = overlapKeySet.has(tick.key);
                const showThisLabel = grp.showFractions && localT > 0.6 && (!dense || isOverlap || tIdx % 2 === 0);
                if (showThisLabel && !(isOverlap && dedupePhase > 0.35 && !isTop)) {
                    const labelText = tk.length === 1
                        ? `$\\frac{${tick.k}}{${tick.divisions}}$`
                        : `$${fmt(tick.frac * tk.length, 1)}$`;
                    chip = ctx.addChip({
                        id: tick.id,
                        x: tx,
                        y: isTop ? barTop - 36 : barBot + 36,
                        content: labelText,
                        tone: grp.tone,
                        variant: 'plain',
                        size: 'sm',
                    });
                }
                ctx.registerTarget(tick.id, g, chip);
            }
        });

        // Overlap deduplication flash halos & badges
        if (tk.dedupe && dedupePhase > 0.05 && analysis.overlaps.length > 0) {
            const ovT = easeOut(dedupePhase);
            analysis.overlaps.forEach((ov, idx) => {
                const ox = mapFrac(ov.frac);
                const ovId = `overlap-${ov.reducedNum}-${ov.reducedDen}`;
                const g = shape('g', { opacity: f1(ovT) });
                g.append(
                    shape('rect', {
                        class: 'lg-sb-overlap-halo',
                        x: ox - 8,
                        y: barTop - 10,
                        width: 16,
                        height: RULER_H + 20,
                        rx: 8,
                    }),
                    shape('circle', {
                        class: 'lg-sb-point-dot',
                        cx: ox,
                        cy: RULER_Y,
                        r: 5.5,
                        fill: TONE.amber.stroke,
                    }),
                );
                ctx.fgLayer.append(g);

                let chip = null;
                if (analysis.overlaps.length <= 5 || idx % 2 === 0) {
                    const valStr = tk.length === 1
                        ? `\\frac{${ov.reducedNum}}{${ov.reducedDen}}`
                        : fmt(ov.frac * tk.length, 1);
                    chip = ctx.addChip({
                        id: ovId,
                        x: ox,
                        y: idx % 2 === 0 ? 36 : VH - 36,
                        content: `$${valStr}$`,
                        tone: 'amber',
                        variant: 'pill',
                        size: 'sm',
                        pop: dedupePhase < 0.95,
                    });
                }
                ctx.registerTarget(ovId, g, chip);
            });
        }
    };

    /* ======================== Component Class ======================== */

    class SegmentBoard extends LessonComponents.Base {
        uid;
        practiceMode;
        root;
        headEl;
        headLeftEl;
        titleEl;
        badgeEl;
        readoutEl;
        captionEl;
        svgEl;
        chipsEl;
        bgLayer;
        underLayer;
        mainLayer;
        fgLayer;
        idElements = new Map();
        chipElements = new Map();
        state;
        viewLimits = null;
        rafId = null;
        timers = new Set();
        animResolve = null;
        animToken = 0;
        lastTitle = null;
        lastBadge = null;
        lastReadoutKey = null;
        lastCaptionKey = null;

        constructor(holder, input, env) {
            super();
            this.uid = ++instanceCounter;
            this.practiceMode = record(env)['mode'] === 'practice' || record(input)['mode'] === 'practice';
            this.state = parseSceneInto(defaultState(), input);

            this.root = element('section', 'lg-sb');
            this.root.setAttribute('aria-label', '一维线段与折线动态板');
            this.root.dataset['mode'] = this.practiceMode ? 'practice' : 'lecture';

            this.headEl = element('header', 'lg-sb-head');
            this.headLeftEl = element('div', 'lg-sb-head-left');
            this.titleEl = element('span', 'lg-sb-title');
            this.badgeEl = element('span', 'lg-sb-badge');
            this.readoutEl = element('div', 'lg-sb-readout');
            this.headLeftEl.append(this.titleEl, this.badgeEl);
            this.headEl.append(this.headLeftEl, this.readoutEl);

            const stageEl = element('div', 'lg-sb-stage');
            const canvasEl = element('div', 'lg-sb-canvas');
            this.svgEl = shape('svg', {
                class: 'lg-sb-svg',
                viewBox: `0 0 ${VW} ${VH}`,
                preserveAspectRatio: 'xMidYMid meet',
                role: 'img',
                'aria-label': '一维线段与折线图形',
            });
            this.chipsEl = element('div', 'lg-sb-chips');
            canvasEl.append(this.svgEl, this.chipsEl);
            stageEl.append(canvasEl);

            this.captionEl = element('div', 'lg-sb-caption');
            this.root.append(this.headEl, stageEl, this.captionEl);

            const defsEl = arrowDefs(
                Object.entries(TONE).map(([k, v]) => [this.arrowId(k), v.stroke]),
                { width: 6, height: 6, refX: 7.5, refY: 5 },
            );
            this.bgLayer = shape('g', { class: 'lg-sb-layer-bg' });
            this.underLayer = shape('g', { class: 'lg-sb-layer-under' });
            this.mainLayer = shape('g', { class: 'lg-sb-layer-main' });
            this.fgLayer = shape('g', { class: 'lg-sb-layer-fg' });
            this.svgEl.append(defsEl, this.bgLayer, this.underLayer, this.mainLayer, this.fgLayer);

            this.drawGrid();
            TeachPaper.mount(holder, this.root);
            this.call = this.buildCommands();
            this.render();
        }

        buildCommands() {
            return TeachPaper.commands('segment-board', {
                'segment.load': (v) => this.cmdLoad(v),
                'segment.set': (v) => this.cmdLoad(v),
                'segment.count': (v, hurry) => this.cmdCount(v, hurry),
                'segment.divide': (v, hurry) => this.cmdDivide(v, hurry),
                'segment.ghost': (v, hurry) => this.cmdGhost(v, hurry),
                'segment.unfold': (v, hurry) => this.cmdUnfold(v, hurry),
                'segment.overlay': (v, hurry) => this.cmdOverlay(v, hurry),
                'point.highlight': (v) => this.cmdHighlight(v),
                'point.spotlight': (v) => this.cmdSpotlight(v),
                'point.clear': () => this.cmdClearPoint(),
                'positions.rect': (v) => this.cmdRect(v),
            });
        }

        arrowId(toneKey) {
            return `lg-sb-${this.uid}-arr-${toneKey}`;
        }

        drawGrid() {
            this.bgLayer.replaceChildren();
            for (let x = 32; x < VW; x += 32) {
                this.bgLayer.append(shape('line', { class: 'lg-sb-grid-line', x1: x, y1: 0, x2: x, y2: VH }));
            }
            for (let y = 32; y < VH; y += 32) {
                this.bgLayer.append(shape('line', { class: 'lg-sb-grid-line', x1: 0, y1: y, x2: VW, y2: y }));
            }
        }

        stop() {
            this.animToken += 1;
            delete this.root.dataset['animating'];
            if (this.rafId !== null) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            for (const tid of this.timers) {
                clearTimeout(tid);
            }
            this.timers.clear();
            if (this.animResolve !== null) {
                const done = this.animResolve;
                this.animResolve = null;
                done();
            }
        }

        /** Runs a 60fps domain animation; NEVER skipped for prefers-reduced-motion, only hurry=true. */
        animate(durationMs, hurry, onFrame, onDone) {
            this.stop();
            if (hurry || durationMs <= 0) {
                onFrame(1);
                onDone?.();
                return Promise.resolve();
            }
            const token = this.animToken;
            this.root.dataset['animating'] = 'true';
            return new Promise((resolve) => {
                this.animResolve = resolve;
                const start = performance.now();
                const step = (now) => {
                    if (token !== this.animToken || !this.root.isConnected) {
                        this.rafId = null;
                        delete this.root.dataset['animating'];
                        if (this.animResolve === resolve) this.animResolve = null;
                        resolve();
                        return;
                    }
                    const raw = clamp01((now - start) / durationMs);
                    onFrame(raw);
                    if (raw < 1) {
                        this.rafId = requestAnimationFrame(step);
                        return;
                    }
                    this.rafId = null;
                    delete this.root.dataset['animating'];
                    if (this.animResolve === resolve) this.animResolve = null;
                    onDone?.();
                    resolve();
                };
                this.rafId = requestAnimationFrame(step);
            });
        }

        fit(view) {
            this.viewLimits = TeachPaper.view(view);
            TeachPaper.fitScale(this.root, '--lg-sb-k', this.viewLimits, MIN_K);
            return null;
        }

        getState() {
            return util.clone(this.state);
        }

        setState(snapshot) {
            this.stop();
            const rec = util.clone(record(snapshot));
            const parsed = parseSceneInto(defaultState(), rec);
            if (rec['countState'] !== undefined) parsed.countState = rec['countState'];
            if (rec['divideState'] !== undefined) parsed.divideState = rec['divideState'];
            if (rec['probe'] !== undefined) parsed.probe = rec['probe'];
            this.state = parsed;
            this.render();
        }

        cue(name) {
            if (!this.practiceMode && globalThis.Sound !== undefined) {
                globalThis.Sound.cue(name);
            }
        }

        onTap(id) {
            if (this.practiceMode) return;
            this.cue('tick');
            this.emit({ name: 'segment.tap', id });
        }

        registerTarget(id, svgGroup, chipEl) {
            if (id === '') return;
            if (svgGroup !== null) {
                const bound = this.idElements.get(id) === svgGroup;
                svgGroup.classList.add('lg-sb-item');
                svgGroup.setAttribute('data-id', id);
                if (!bound) svgGroup.addEventListener('click', () => this.onTap(id));
                this.idElements.set(id, svgGroup);
            }
            if (chipEl !== null) {
                const bound = this.chipElements.get(id) === chipEl;
                chipEl.dataset['id'] = id;
                if (!bound) chipEl.addEventListener('click', () => this.onTap(id));
                this.chipElements.set(id, chipEl);
                if (!this.idElements.has(id)) this.idElements.set(id, chipEl);
            }
        }

        addChip(opts) {
            const chip = element('div', 'lg-sb-chip');
            chip.style.left = `${clamp((opts.x / VW) * 100, 7, 93).toFixed(2)}%`;
            chip.style.top = `${clamp((opts.y / VH) * 100, 9, 91).toFixed(2)}%`;
            if (opts.tone !== undefined) chip.dataset['tone'] = opts.tone;
            if (opts.variant !== undefined) chip.dataset['variant'] = opts.variant;
            if (opts.size !== undefined) chip.dataset['size'] = opts.size;
            if (opts.ghost === true) chip.dataset['ghost'] = 'true';
            if (opts.pop === true) chip.dataset['pop'] = 'true';
            writeMath(chip, opts.content);
            this.chipsEl.append(chip);
            if (opts.id !== undefined) this.registerTarget(opts.id, null, chip);
            return chip;
        }

        writeRichEl(el, content) {
            el.replaceChildren();
            if (content !== undefined && content !== null && content !== '') {
                writeMath(el, content);
            }
        }

        syncChrome() {
            const hasTitle = this.state.title !== '';
            const hasBadge = this.state.badge !== '';
            const hasLeft = hasTitle || hasBadge;
            const hasReadout = this.readoutEl.childNodes.length > 0;
            const show = (el, visible) => {
                el.style.display = visible ? '' : 'none';
            };
            show(this.titleEl, hasTitle);
            show(this.badgeEl, hasBadge);
            show(this.headLeftEl, hasLeft);
            show(this.headEl, hasLeft || hasReadout);
            this.headEl.dataset['onlyReadout'] = !hasLeft && hasReadout ? 'true' : 'false';
            show(this.captionEl, this.captionEl.childNodes.length > 0);
        }

        updateChrome() {
            let changed = false;
            if (this.lastTitle !== this.state.title) {
                this.lastTitle = this.state.title;
                this.titleEl.textContent = this.state.title;
                changed = true;
            }
            if (this.lastBadge !== this.state.badge) {
                this.lastBadge = this.state.badge;
                this.badgeEl.textContent = this.state.badge;
                changed = true;
            }
            const rKey = `${this.state.readoutTone}|${richKey(this.state.readout)}`;
            if (this.lastReadoutKey !== rKey) {
                this.lastReadoutKey = rKey;
                this.readoutEl.dataset['tone'] = this.state.readoutTone;
                this.writeRichEl(this.readoutEl, this.state.readout);
                changed = true;
            }
            const cKey = richKey(this.state.caption);
            if (this.lastCaptionKey !== cKey) {
                this.lastCaptionKey = cKey;
                this.writeRichEl(this.captionEl, this.state.caption);
                changed = true;
            }
            return changed;
        }

        syncChromeVisibility() {
            const prevHead = this.headEl.style.display !== 'none';
            const prevCap = this.captionEl.style.display !== 'none';
            if (!this.updateChrome()) return false;
            this.syncChrome();
            return (
                (this.headEl.style.display !== 'none') !== prevHead ||
                (this.captionEl.style.display !== 'none') !== prevCap
            );
        }

        applyPointAnnotations() {
            const hiSet = new Set(this.state.highlighted);
            const spSet = new Set(this.state.spotlighted);
            const hasSpotlight = spSet.size > 0;
            const applyEl = (el, id) => {
                if (hiSet.has(id)) el.setAttribute('data-highlighted', 'true');
                else el.removeAttribute('data-highlighted');
                if (spSet.has(id)) el.setAttribute('data-spotlight', 'true');
                else el.removeAttribute('data-spotlight');
                if (hasSpotlight && !spSet.has(id)) el.setAttribute('data-dimmed', 'true');
                else el.removeAttribute('data-dimmed');
            };
            for (const [id, el] of this.idElements) applyEl(el, id);
            for (const [id, el] of this.chipElements) applyEl(el, id);
        }

        render(animating = false) {
            const chromeResized = this.syncChromeVisibility();
            this.underLayer.replaceChildren();
            this.mainLayer.replaceChildren();
            this.fgLayer.replaceChildren();
            this.chipsEl.replaceChildren();
            this.idElements.clear();
            this.chipElements.clear();

            const ctx = {
                underLayer: this.underLayer,
                mainLayer: this.mainLayer,
                fgLayer: this.fgLayer,
                state: this.state,
                addChip: (opts) => this.addChip(opts),
                registerTarget: (id, svgG, chip) => this.registerTarget(id, svgG, chip),
            };

            if (this.state.kind === 'line') renderLineScene(ctx);
            else if (this.state.kind === 'polyline') renderPolylineScene(ctx);
            else if (this.state.kind === 'ropeFold') renderRopeFoldScene(ctx);
            else renderTicksScene(ctx);

            this.applyPointAnnotations();
            if (this.viewLimits !== null && (!animating || chromeResized)) {
                TeachPaper.fitScale(this.root, '--lg-sb-k', this.viewLimits, MIN_K);
            }
        }

        /* ---------------- Command Handlers ---------------- */

        applyMetaPatch(opts) {
            if (opts['title'] !== undefined) this.state.title = text(opts['title']);
            if (opts['badge'] !== undefined) this.state.badge = text(opts['badge']);
            if (opts['caption'] !== undefined) this.state.caption = opts['caption'];
            if (opts['unit'] !== undefined) this.state.unit = text(opts['unit']);
            if (opts['readout'] !== undefined) this.state.readout = opts['readout'];
            if (opts['readoutTone'] !== undefined) this.state.readoutTone = toneOf(opts['readoutTone'], 'blue');
        }

        cmdLoad(value) {
            this.stop();
            this.state = parseSceneInto(this.state, value);
            this.render();
            this.cue('pop');
        }

        cmdCount(value, hurry) {
            const opts = record(value);
            if (this.state.kind !== 'line' || opts['points'] !== undefined) {
                this.state = parseSceneInto(this.state, { ...opts, kind: 'line' });
            }
            if (opts['readout'] === undefined) this.state.readout = '';
            this.applyMetaPatch(opts);
            this.state.divideState = null;
            this.state.countState = buildCountState(opts, this.state, 0);
            const total = this.state.countState.pairs.length;
            if (total === 0) {
                this.render();
                return Promise.resolve();
            }

            let lastPairIdx = -1;
            this.cue('move');

            return this.animate(
                numOf(opts['duration'], Math.min(3200, Math.max(1100, total * 340))),
                hurry,
                (rawT) => {
                    this.state.countState.progress = rawT;
                    const idx = Math.min(total - 1, Math.floor(rawT * total));
                    if (idx !== lastPairIdx) {
                        lastPairIdx = idx;
                        if (!hurry && rawT < 1) this.cue('tick');
                    }
                    this.render(true);
                },
                () => {
                    this.state.countState.progress = 1;
                    if (opts['finalReadout'] !== undefined) {
                        this.state.readout = opts['finalReadout'];
                        this.state.readoutTone = toneOf(opts['readoutTone'], 'good');
                    }
                    this.render();
                    if (!hurry) this.cue('pop');
                },
            );
        }

        cmdDivide(value, hurry) {
            const opts = record(value);
            if (this.state.kind !== 'line' || opts['points'] !== undefined) {
                this.state = parseSceneInto(this.state, { ...opts, kind: 'line' });
            }
            if (opts['readout'] === undefined) this.state.readout = '';
            this.applyMetaPatch(opts);
            this.state.countState = null;
            this.state.divideState = buildDivideState(opts, this.state, 0);
            const dv = this.state.divideState;
            const nParts = Math.max(1, dv.parts.length);
            let lastTicked = -1;
            this.cue('branch');

            return this.animate(
                numOf(opts['duration'], 1250),
                hurry,
                (rawT) => {
                    dv.progress = rawT;
                    const stepIdx = Math.min(nParts - 1, Math.floor(rawT * nParts));
                    if (stepIdx !== lastTicked && rawT < 0.98) {
                        lastTicked = stepIdx;
                        if (!hurry) this.cue('tick');
                    }
                    this.render(true);
                },
                () => {
                    dv.progress = 1;
                    if (opts['finalReadout'] !== undefined) {
                        this.state.readout = opts['finalReadout'];
                        this.state.readoutTone = toneOf(opts['readoutTone'], 'good');
                    }
                    this.render();
                    if (!hurry) this.cue('pop');
                },
            );
        }

        cmdGhost(value, hurry) {
            const opts = record(value);
            const keepGhosts = opts['keepGhosts'] === true && this.state.kind === 'line';
            const prevGhosts = keepGhosts
                ? this.state.ghosts.map((g) => ({ ...g, revealed: true, progress: 1, justPopped: false }))
                : [];
            if (this.state.kind !== 'line' || opts['points'] !== undefined) {
                this.state = parseSceneInto(this.state, { ...opts, kind: 'line' });
            }
            if (opts['readout'] === undefined) this.state.readout = '';
            this.applyMetaPatch(opts);
            this.state.countState = null;

            const incoming = parseGhosts(opts['ghosts'], prevGhosts.length).map((g) => ({
                ...g,
                revealed: false,
                progress: 0,
                justPopped: false,
            }));
            const seen = new Set(prevGhosts.map((g) => g.id));
            const added = incoming.filter((g) => !seen.has(g.id));
            this.state.ghosts = keepGhosts ? [...prevGhosts, ...added] : incoming;
            const animateList = keepGhosts ? added : incoming;

            const hasMove = opts['fromPos'] !== undefined && opts['toPos'] !== undefined;
            const fromPos = numOf(opts['fromPos'], this.state.points[0]?.pos ?? 0);
            const toPos = numOf(opts['toPos'], animateList.at(-1)?.pos ?? fromPos);
            const probeTone = toneOf(opts['tone'], animateList[0]?.tone ?? 'amber');
            const nAnim = Math.max(1, animateList.length);
            this.cue('move');

            return this.animate(
                numOf(opts['duration'], 1100),
                hurry,
                (rawT) => {
                    if (hasMove && rawT < 0.99) {
                        this.state.probe = {
                            pos: lerp(fromPos, toPos, easeInOut(rawT)),
                            tone: probeTone,
                        };
                    } else {
                        this.state.probe = null;
                    }
                    animateList.forEach((gh, idx) => {
                        const start = (idx / nAnim) * 0.45;
                        const dur = Math.max(0.35, (0.95 - start) / Math.max(1, nAnim - idx));
                        if (!gh.revealed && (rawT >= start || rawT >= 0.99)) {
                            gh.revealed = true;
                            gh.justPopped = !hurry;
                            if (!hurry) this.cue('tick');
                        } else {
                            gh.justPopped = false;
                        }
                        if (gh.revealed) {
                            gh.progress = hurry ? 1 : clamp01((rawT - start) / dur);
                        }
                    });
                    this.render(true);
                },
                () => {
                    this.state.probe = null;
                    for (const gh of this.state.ghosts) {
                        gh.revealed = true;
                        gh.progress = 1;
                        gh.justPopped = false;
                    }
                    if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
                    this.render();
                    if (!hurry) this.cue('pop');
                },
            );
        }

        cmdUnfold(value, hurry) {
            const opts = record(value);
            const requestedKind = text(opts['kind']);
            if (requestedKind === 'polyline' || (opts['segments'] !== undefined && requestedKind !== 'ropeFold')) {
                this.state = parseSceneInto(this.state, { ...opts, kind: 'polyline', unfoldProgress: 0 });
            } else if (
                requestedKind === 'ropeFold' ||
                opts['rope'] !== undefined ||
                opts['cutAt'] !== undefined ||
                opts['foldEnd'] !== undefined
            ) {
                this.state = parseSceneInto(this.state, { ...opts, kind: 'ropeFold', unfoldProgress: 0 });
            }
            if (opts['readout'] === undefined) this.state.readout = '';
            this.applyMetaPatch(opts);

            if (this.state.kind === 'ropeFold') {
                const startP = opts['from'] !== undefined ? clamp01(numOf(opts['from'], 0)) : this.state.rope.unfoldProgress;
                const endP = opts['to'] !== undefined ? clamp01(numOf(opts['to'], 1)) : 1;
                let cutCued = startP >= 0.16;
                this.cue('move');

                return this.animate(
                    numOf(opts['duration'], 1750),
                    hurry,
                    (rawT) => {
                        const cur = lerp(startP, endP, rawT);
                        this.state.rope.unfoldProgress = cur;
                        if (!cutCued && cur >= 0.16) {
                            cutCued = true;
                            if (!hurry) this.cue('split');
                        }
                        this.render(true);
                    },
                    () => {
                        this.state.rope.unfoldProgress = endP;
                        if (opts['finalReadout'] !== undefined) {
                            this.state.readout = opts['finalReadout'];
                            this.state.readoutTone = toneOf(opts['readoutTone'], 'good');
                        }
                        this.render();
                        if (!hurry) this.cue('merge');
                    },
                );
            }

            // Default: polyline unfold
            const startP = opts['from'] !== undefined ? clamp01(numOf(opts['from'], 0)) : this.state.unfoldProgress;
            const endP = opts['to'] !== undefined ? clamp01(numOf(opts['to'], 1)) : 1;
            this.cue('move');

            return this.animate(
                numOf(opts['duration'], 1500),
                hurry,
                (rawT) => {
                    const cur = lerp(startP, endP, rawT);
                    this.state.unfoldProgress = cur;
                    this.render(true);
                },
                () => {
                    this.state.unfoldProgress = endP;
                    if (opts['finalReadout'] !== undefined) {
                        this.state.readout = opts['finalReadout'];
                        this.state.readoutTone = toneOf(opts['readoutTone'], 'good');
                    }
                    this.render();
                    if (!hurry) this.cue('merge');
                },
            );
        }

        cmdOverlay(value, hurry) {
            const opts = record(value);
            if (this.state.kind !== 'ticks' || opts['groups'] !== undefined || opts['length'] !== undefined) {
                this.state = parseSceneInto(this.state, { ...opts, kind: 'ticks', initialEmpty: true });
            }
            if (opts['addGroup'] !== undefined) {
                const extra = parseTickGroups([opts['addGroup']]);
                this.state.ticks.groups = [...this.state.ticks.groups, ...extra];
            }
            if (opts['dedupe'] !== undefined) this.state.ticks.dedupe = opts['dedupe'] !== false;
            if (opts['showSegments'] !== undefined) this.state.ticks.showSegments = opts['showSegments'] !== false;
            if (opts['readout'] === undefined) this.state.readout = '';
            this.applyMetaPatch(opts);

            const tk = this.state.ticks;
            const analysis = analyzeTickGroups(tk.groups);
            const stampEnd = tk.dedupe && analysis.overlaps.length > 0 ? 0.74 : 1;
            let lastStamped = -1;
            let dedupeCued = false;
            this.cue('move');

            return this.animate(
                numOf(opts['duration'], 1800),
                hurry,
                (rawT) => {
                    tk.overlayProgress = rawT;
                    const stampPhase = clamp01(rawT / stampEnd);
                    const totalTicks = Math.max(1, analysis.totalRaw);
                    const stampedNow = Math.floor(stampPhase * totalTicks);
                    if (stampedNow !== lastStamped && rawT < stampEnd) {
                        lastStamped = stampedNow;
                        if (!hurry) this.cue('tick');
                    }
                    if (!dedupeCued && rawT >= stampEnd && stampEnd < 1) {
                        dedupeCued = true;
                        if (!hurry) this.cue('merge');
                    }
                    this.render(true);
                },
                () => {
                    tk.overlayProgress = 1;
                    if (opts['finalReadout'] !== undefined) {
                        this.state.readout = opts['finalReadout'];
                        this.state.readoutTone = toneOf(opts['readoutTone'], 'good');
                    }
                    this.render();
                    if (!hurry) this.cue('pop');
                },
            );
        }

        extractIds(value) {
            if (Array.isArray(value)) return value.map(text).filter(Boolean);
            if (typeof value === 'string') return value !== '' ? [value] : [];
            const rec = record(value);
            return util.list(rec['ids'] ?? rec['id']).map(text).filter(Boolean);
        }

        cmdHighlight(value) {
            const ids = this.extractIds(value);
            this.state.highlighted = ids;
            this.applyPointAnnotations();
            if (ids.length > 0) this.cue('pop');
        }

        cmdSpotlight(value) {
            const ids = this.extractIds(value);
            this.state.spotlighted = ids;
            this.applyPointAnnotations();
            if (ids.length > 0) this.cue('pop');
        }

        cmdClearPoint() {
            this.state.highlighted = [];
            this.state.spotlighted = [];
            this.applyPointAnnotations();
        }

        cmdRect(value) {
            const id = typeof value === 'string' ? value : text(record(value)['id']);
            if (id === '') return TeachPaper.rect(this.root);
            const target = this.idElements.get(id) ?? this.chipElements.get(id) ?? null;
            return TeachPaper.rect(target);
        }
    }

    LessonComponents.register('segment-board', {
        interfaces: ['segment', 'point', 'positions'],
        fluid: true,
        create: (holder, input, env) => new SegmentBoard(holder, input, env),
    });
}
