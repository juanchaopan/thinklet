"use strict";
// ScaleArea (logic/scale-area): dynamic geometry-scaling & area-ratio board
// supporting three unified interactive modes:
//   - scale   : 1D length stretch (x k) -> 2D square-grid area expansion (1:k -> 1:k^2),
//               supporting map shrink (1:N), precision-part enlargement (N:1), and exact
//               rectangular grid tiling (rows x cols) for GCD square-cut problems
//   - overlap : two shapes (rect/circle) smoothly sliding into an overlapping bridge x
//               with toggleable overlap-fraction vs (1 - nonOverlap) complement labels
//   - split   : equal-height triangle subdivision (dropping dashed altitude h + base m:n)
//               and general polygon/rectangle cross-cut regions for area comparison
// Zero dependency on music/.
//
// Interfaces: area, point, positions.
//   area.load / area.set / area.stretch / area.overlap / area.cut
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events: { name: 'area.tap', id } (audio cues silent in practice mode).
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const VW = 640;
    const VH = 290;
    const MIN_K = 0.65;
    const util = LessonComponents.util;
    const { element, shape, text, record, writeMath } = TeachPaper;
    const { clamp01, easeOut, easeInOut, lerp, arrowDefs } = AnimKit;
    let instanceCounter = 0;

    const buildTone = (stroke, base, fillPct, ink) => ({
        stroke,
        fill: `color-mix(in srgb, ${base} ${fillPct}%, var(--th-sheet-a))`,
        fillStrong: `color-mix(in srgb, ${base} ${Math.min(fillPct + 12, 42)}%, var(--th-sheet-a))`,
        ink,
    });

    const TONE = {
        blue: buildTone('var(--th-accent)', 'var(--th-accent)', 18, 'var(--th-accent-ink)'),
        amber: buildTone('var(--th-alert)', 'var(--th-alert)', 22, 'var(--th-ink-strong)'),
        teal: buildTone('var(--th-wood-a)', 'var(--th-wood-a)', 18, 'var(--th-wood-b)'),
        good: buildTone('var(--th-glass-right)', 'var(--th-glass-right)', 18, 'var(--th-glass-right)'),
        wrong: buildTone('var(--th-wrong)', 'var(--th-wrong)', 15, 'var(--th-wrong)'),
        ink: buildTone('var(--th-ink-strong)', 'var(--th-staff)', 13, 'var(--th-ink-strong)'),
    };

    const TONE_CYCLE = ['blue', 'teal', 'amber', 'good'];

    const isTone = (s) => Object.hasOwn(TONE, s);
    const toneOf = (raw, fallback = 'blue') => {
        const s = text(raw);
        return isTone(s) ? s : fallback;
    };
    const numOf = (raw, fallback = 0) => {
        const n = Number(raw);
        return Number.isFinite(n) ? n : fallback;
    };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const f1 = (v) => v.toFixed(1);
    const fmt = (n, decimals = 1) => String(Number(n.toFixed(decimals)));

    /** Stable cache key for comparing rich text / KaTeX objects across frames. */
    const richKey = (value) => {
        if (value === undefined || value === null || value === '')
            return '';
        if (typeof value === 'object') {
            const obj = record(value);
            const tex = text(obj['tex']);
            if (tex !== '')
                return `tex:${tex}`;
            return `text:${text(obj['text'])}`;
        }
        return `str:${text(value)}`;
    };

    const isKind = (s) => s === 'scale' || s === 'overlap' || s === 'split';

    /** Smooth curly dimension brace between p1 and p2 offset along normal vector. */
    const curlyBracePath = (p1, p2, normal, depth = 11) => {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.hypot(dx, dy);
        if (len < 8)
            return '';
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        const nx = normal.x;
        const ny = normal.y;
        const half = depth * 0.52;
        const q1x = lerp(p1.x, mx, 0.25) + nx * half;
        const q1y = lerp(p1.y, my, 0.25) + ny * half;
        const c1x = lerp(p1.x, mx, 0.72) + nx * half;
        const c1y = lerp(p1.y, my, 0.72) + ny * half;
        const tipX = mx + nx * depth;
        const tipY = my + ny * depth;
        const c2x = lerp(mx, p2.x, 0.28) + nx * half;
        const c2y = lerp(my, p2.y, 0.28) + ny * half;
        const q2x = lerp(mx, p2.x, 0.75) + nx * half;
        const q2y = lerp(my, p2.y, 0.75) + ny * half;
        return [
            `M ${f1(p1.x)} ${f1(p1.y)}`,
            `Q ${f1(q1x)} ${f1(q1y)} ${f1(c1x)} ${f1(c1y)}`,
            `Q ${f1(mx + nx * half * 0.9)} ${f1(my + ny * half * 0.9)} ${f1(tipX)} ${f1(tipY)}`,
            `Q ${f1(mx + nx * half * 0.9)} ${f1(my + ny * half * 0.9)} ${f1(c2x)} ${f1(c2y)}`,
            `Q ${f1(q2x)} ${f1(q2y)} ${f1(p2.x)} ${f1(p2.y)}`,
        ].join(' ');
    };

    /** Computes area-weighted geometric centroid of a simple polygon. */
    const polygonCentroid = (pts) => {
        if (pts.length === 0)
            return { x: VW / 2, y: VH / 2 };
        if (pts.length <= 2) {
            return {
                x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
                y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
            };
        }
        let area2 = 0;
        let cx = 0;
        let cy = 0;
        for (let i = 0; i < pts.length; i += 1) {
            const a = pts[i];
            const b = pts[(i + 1) % pts.length];
            const cross = a.x * b.y - b.x * a.y;
            area2 += cross;
            cx += (a.x + b.x) * cross;
            cy += (a.y + b.y) * cross;
        }
        if (Math.abs(area2) < 1e-4) {
            return {
                x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
                y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
            };
        }
        return { x: cx / (3 * area2), y: cy / (3 * area2) };
    };

    /* ==================== State Normalization ==================== */

    const defaultState = () => ({
        kind: 'scale',
        title: '',
        badge: '',
        readout: '',
        readoutTone: 'blue',
        caption: '',
        highlighted: [],
        spotlighted: [],

        // Mode 1: scale (factor 1D->2D or rectangular rows x cols grid)
        scaleLayout: 'factor', // 'factor' | 'grid'
        direction: 'shrink', // 'shrink' (1:N map) | 'enlarge' (N:1 part)
        factor: 3,
        gridK: 3,
        ratioLabel: '$1 : 3$',
        fromLabel: '图上',
        toLabel: '实际',
        unitEdgeLabel: '$1\\text{ cm}$',
        scaledEdgeLabel: '$3\\text{ cm}$',
        unitAreaLabel: '$1\\text{ cm}^2$',
        scaledAreaLabel: '$9\\text{ cm}^2$',
        unitTone: 'blue',
        scaledTone: 'teal',
        rows: 3,
        cols: 5,
        widthLabel: '$35\\text{ cm}$',
        heightLabel: '$21\\text{ cm}$',
        tileLabel: '$7\\text{ cm}$',
        gridTotalLabel: '$5 \\times 3 = 15$',
        highlightTile: true,
        stretchProgress: 0,

        // Mode 2: overlap (two sliding shapes forming overlap bridge x)
        shapeA: {
            id: 'shapeA',
            shape: 'rect',
            w: 220,
            h: 118,
            label: '甲',
            fractionLabel: '$\\frac{2}{7}$',
            nonOverlapLabel: '$1-\\frac{2}{7}=\\frac{5}{7}$',
            tone: 'blue',
        },
        shapeB: {
            id: 'shapeB',
            shape: 'rect',
            w: 192,
            h: 118,
            label: '乙',
            fractionLabel: '$\\frac{2}{5}$',
            nonOverlapLabel: '$1-\\frac{2}{5}=\\frac{3}{5}$',
            tone: 'teal',
        },
        overlapId: 'overlap',
        overlapRatio: 0.36,
        overlapLabel: '$x$',
        overlapTone: 'amber',
        labelMode: 'fraction', // 'fraction' | 'complement' | 'both'
        overlapProgress: 0,

        // Mode 3: split (equal-height triangle OR polygon cross-cut regions)
        splitLayout: 'triangle', // 'triangle' | 'regions'
        apexRatio: 0.38,
        apexLabel: 'A',
        baseLeftLabel: 'B',
        baseRightLabel: 'C',
        altitudeLabel: '$h$',
        baseSplits: [
            { id: 'tri-1', weight: 3, baseLabel: '$3$', areaLabel: '$S_1$', tone: 'blue' },
            { id: 'tri-2', weight: 4, baseLabel: '$4$', areaLabel: '$S_2$', tone: 'teal' },
        ],
        aspect: 1.72,
        regions: [],
        cutLines: [],
        vertices: [],
        splitBraces: [],
        cutProgress: 0,
    });

    const parseShapeSpec = (raw, fallback) => {
        const obj = record(raw);
        const shapeKind = text(obj['shape']) === 'circle' ? 'circle' : 'rect';
        return {
            id: text(obj['id']) || fallback.id,
            shape: shapeKind,
            w: clamp(numOf(obj['w'], fallback.w), 96, 260),
            h: clamp(numOf(obj['h'], fallback.h), 86, 152),
            label: obj['label'] !== undefined ? obj['label'] : fallback.label,
            fractionLabel: obj['fractionLabel'] !== undefined ? obj['fractionLabel'] : fallback.fractionLabel,
            nonOverlapLabel: obj['nonOverlapLabel'] !== undefined ? obj['nonOverlapLabel'] : fallback.nonOverlapLabel,
            tone: toneOf(obj['tone'], fallback.tone),
        };
    };

    const parseBaseSplits = (raw) => {
        const list = util.list(raw);
        if (list.length === 0)
            return defaultState().baseSplits;
        return list.map((item, idx) => {
            const s = record(item);
            return {
                id: text(s['id']) || `tri-${idx + 1}`,
                weight: Math.max(0.2, numOf(s['weight'], 1)),
                baseLabel: s['baseLabel'] ?? `$${fmt(numOf(s['weight'], 1), 0)}$`,
                areaLabel: s['areaLabel'] ?? `$S_${idx + 1}$`,
                divLabel: text(s['divLabel']),
                tone: toneOf(s['tone'], TONE_CYCLE[idx % TONE_CYCLE.length]),
            };
        });
    };

    const parsePoints = (raw) =>
        util
            .list(raw)
            .map((pt) => {
                if (Array.isArray(pt) && pt.length >= 2)
                    return { x: numOf(pt[0], 0), y: numOf(pt[1], 0) };
                const p = record(pt);
                return { x: numOf(p['x'], 0), y: numOf(p['y'], 0) };
            })
            .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

    const parseRegions = (raw) =>
        util.list(raw).map((item, idx) => {
            const r = record(item);
            return {
                id: text(r['id']) || `reg-${idx + 1}`,
                points: parsePoints(r['points']),
                label: r['label'] ?? '',
                subLabel: r['subLabel'] ?? '',
                tone: toneOf(r['tone'], TONE_CYCLE[idx % TONE_CYCLE.length]),
                revealed: r['revealed'] !== false,
            };
        });

    const parseCutLines = (raw) =>
        util.list(raw).map((item, idx) => {
            const l = record(item);
            return {
                id: text(l['id']) || `cut-${idx + 1}`,
                x1: numOf(l['x1'], 0),
                y1: numOf(l['y1'], 0),
                x2: numOf(l['x2'], 100),
                y2: numOf(l['y2'], 100),
                dashed: l['dashed'] === true,
                tone: toneOf(l['tone'], 'ink'),
            };
        });

    const parseVertices = (raw) =>
        util.list(raw).map((item, idx) => {
            const v = record(item);
            return {
                id: text(v['id']) || `v-${idx + 1}`,
                x: numOf(v['x'], 0),
                y: numOf(v['y'], 0),
                label: text(v['label']),
                dx: numOf(v['dx'], 0),
                dy: numOf(v['dy'], -12),
            };
        });

    const parseSplitBraces = (raw) =>
        util.list(raw).map((item, idx) => {
            const b = record(item);
            const side = text(b['side']);
            return {
                id: text(b['id']) || `brace-${idx + 1}`,
                side: side === 'top' || side === 'bottom' || side === 'left' || side === 'right' ? side : 'top',
                start: numOf(b['start'], 0),
                end: numOf(b['end'], 100),
                label: b['label'] ?? '',
                tone: toneOf(b['tone'], 'blue'),
            };
        });

    const parseSceneInto = (prev, rawInput) => {
        const inp = record(rawInput);
        const base = defaultState();
        const kindRaw = text(inp['kind']);
        const kind = isKind(kindRaw) ? kindRaw : prev.kind;
        const next = {
            ...base,
            kind,
            title: inp['title'] !== undefined ? text(inp['title']) : '',
            badge: inp['badge'] !== undefined ? text(inp['badge']) : '',
            readout: inp['readout'] !== undefined ? inp['readout'] : '',
            readoutTone: toneOf(inp['readoutTone'], 'blue'),
            caption: inp['caption'] !== undefined ? inp['caption'] : '',
            highlighted: util.list(inp['highlighted']).map(text).filter(Boolean),
            spotlighted: util.list(inp['spotlighted']).map(text).filter(Boolean),
        };

        if (kind === 'scale') {
            const hasGridDims = inp['rows'] !== undefined || inp['cols'] !== undefined || text(inp['layout']) === 'grid';
            next.scaleLayout = hasGridDims && text(inp['layout']) !== 'factor' ? 'grid' : 'factor';
            next.direction = text(inp['direction']) === 'enlarge' ? 'enlarge' : 'shrink';
            const factor = Math.max(1.5, numOf(inp['factor'], 3));
            next.factor = factor;
            next.gridK = clamp(Math.round(numOf(inp['gridK'], factor)), 2, 6);
            const isEnlarge = next.direction === 'enlarge';
            next.ratioLabel =
                inp['ratioLabel'] !== undefined
                    ? inp['ratioLabel']
                    : isEnlarge
                        ? `$${fmt(factor, 0)} : 1$`
                        : `$1 : ${fmt(factor, 0)}$`;
            next.fromLabel = inp['fromLabel'] !== undefined ? text(inp['fromLabel']) : isEnlarge ? '实物' : '图上';
            next.toLabel = inp['toLabel'] !== undefined ? text(inp['toLabel']) : isEnlarge ? '图纸' : '实际';
            next.unitEdgeLabel = inp['unitEdgeLabel'] ?? (isEnlarge ? '$1\\text{ mm}$' : '$1\\text{ cm}$');
            next.scaledEdgeLabel =
                inp['scaledEdgeLabel'] ??
                (isEnlarge ? `$${fmt(factor, 0)}\\text{ mm}$` : `$${fmt(factor, 0)}\\text{ cm}$`);
            next.unitAreaLabel = inp['unitAreaLabel'] ?? (isEnlarge ? '$1\\text{ mm}^2$' : '$1\\text{ cm}^2$');
            const sq = factor * factor;
            next.scaledAreaLabel =
                inp['scaledAreaLabel'] ??
                (isEnlarge ? `$${fmt(sq, 0)}\\text{ mm}^2$` : `$${fmt(sq, 0)}\\text{ cm}^2$`);
            next.unitTone = toneOf(inp['unitTone'], 'blue');
            next.scaledTone = toneOf(inp['scaledTone'], isEnlarge ? 'amber' : 'teal');
            next.rows = clamp(Math.round(numOf(inp['rows'], 3)), 1, 8);
            next.cols = clamp(Math.round(numOf(inp['cols'], 5)), 1, 10);
            next.widthLabel = inp['widthLabel'] ?? `$${next.cols}$`;
            next.heightLabel = inp['heightLabel'] ?? `$${next.rows}$`;
            next.tileLabel = inp['tileLabel'] ?? '$1 \\times 1$';
            next.gridTotalLabel = inp['gridTotalLabel'] ?? `$${next.cols} \\times ${next.rows} = ${next.cols * next.rows}$`;
            next.highlightTile = inp['highlightTile'] !== false;
            next.stretchProgress = clamp01(numOf(inp['stretchProgress'], inp['stretched'] === true ? 1 : 0));
        }
        else if (kind === 'overlap') {
            next.shapeA = parseShapeSpec(inp['shapeA'], base.shapeA);
            next.shapeB = parseShapeSpec(inp['shapeB'], base.shapeB);
            next.overlapId = text(inp['overlapId']) || 'overlap';
            next.overlapRatio = clamp(numOf(inp['overlapRatio'], 0.36), 0.14, 0.72);
            next.overlapLabel = inp['overlapLabel'] !== undefined ? inp['overlapLabel'] : '$x$';
            next.overlapTone = toneOf(inp['overlapTone'], 'amber');
            const lm = text(inp['labelMode']);
            next.labelMode = lm === 'complement' || lm === 'both' ? lm : 'fraction';
            next.overlapProgress = clamp01(numOf(inp['overlapProgress'], inp['overlapped'] === true ? 1 : 0));
        }
        else {
            const hasRegions = util.list(inp['regions']).length > 0 || text(inp['layout']) === 'regions';
            next.splitLayout = hasRegions && text(inp['layout']) !== 'triangle' ? 'regions' : 'triangle';
            next.apexRatio = clamp(numOf(inp['apexRatio'], 0.38), -0.18, 1.18);
            next.apexLabel = inp['apexLabel'] !== undefined ? text(inp['apexLabel']) : 'A';
            next.baseLeftLabel = inp['baseLeftLabel'] !== undefined ? text(inp['baseLeftLabel']) : 'B';
            next.baseRightLabel = inp['baseRightLabel'] !== undefined ? text(inp['baseRightLabel']) : 'C';
            next.altitudeLabel = inp['altitudeLabel'] !== undefined ? inp['altitudeLabel'] : '$h$';
            next.baseSplits = parseBaseSplits(inp['baseSplits']);
            next.aspect = clamp(numOf(inp['aspect'], 1.72), 0.7, 2.5);
            next.regions = parseRegions(inp['regions']);
            next.cutLines = parseCutLines(inp['cutLines']);
            next.vertices = parseVertices(inp['vertices']);
            next.splitBraces = parseSplitBraces(inp['braces']);
            next.cutProgress = clamp01(numOf(inp['cutProgress'], inp['cut'] === true ? 1 : 0));
        }

        return next;
    };

    /* ==================== Mode 1 Renderer: Scale & GCD Grid ==================== */

    const renderFactorScale = (ctx) => {
        const { ghostLayer, mainLayer, fgLayer, state, arrowId, addChip, registerTarget } = ctx;
        const k = state.gridK;
        const maxSide = 152;
        const cell = maxSide / k;
        const cy = 154;
        const rx = 368;
        const ry = cy - maxSide / 2;
        const lx = 104;
        const uLeft = lx - cell / 2;
        const uTop = cy - cell / 2;

        const uTone = TONE[state.unitTone];
        const sTone = TONE[state.scaledTone];
        const t = clamp01(state.stretchProgress);
        const p1 = easeOut(clamp01(t / 0.42));
        const p2 = easeOut(clamp01((t - 0.42) / 0.44));
        const p3 = easeOut(clamp01((t - 0.86) / 0.14));

        // Ghost target k x k bounding outline so student sees the target footprint
        ghostLayer.append(shape('rect', {
            class: 'lg-sa-ghost-frame',
            x: f1(rx),
            y: f1(ry),
            width: f1(maxSide),
            height: f1(maxSide),
            rx: 6,
            ry: 6,
        }));

        // Left reference 1x1 unit square
        const unitG = shape('g', {});
        unitG.append(shape('rect', {
            class: 'lg-sa-unit-cell',
            x: f1(uLeft),
            y: f1(uTop),
            width: f1(cell),
            height: f1(cell),
            rx: 4,
            ry: 4,
            fill: uTone.fillStrong,
            stroke: uTone.stroke,
        }));
        mainLayer.append(unitG);
        registerTarget('unit', unitG, null);

        // Left unit edge brace & area label
        const uBraceD = curlyBracePath(
            { x: uLeft, y: uTop - 7 },
            { x: uLeft + cell, y: uTop - 7 },
            { x: 0, y: -1 },
            9
        );
        if (uBraceD !== '') {
            fgLayer.append(shape('path', { class: 'lg-sa-brace-path', d: uBraceD, stroke: uTone.stroke }));
        }
        addChip({
            id: 'unit-edge',
            x: lx,
            y: Math.max(24, uTop - 28),
            content: state.unitEdgeLabel,
            tone: state.unitTone,
            variant: 'tag',
        });
        addChip({
            id: 'unit-area',
            x: lx,
            y: Math.min(264, uTop + cell + 26),
            content: state.unitAreaLabel,
            tone: state.unitTone,
            variant: 'pill',
        });
        if (state.fromLabel !== '') {
            const fromLbl = shape('text', {
                class: 'lg-sa-svg-sublabel',
                x: f1(lx),
                y: f1(Math.min(282, uTop + cell + 50)),
                'text-anchor': 'middle',
            });
            fromLbl.textContent = state.fromLabel;
            fgLayer.append(fromLbl);
        }

        // Middle scale arrow bridge
        const arrX1 = Math.max(lx + cell / 2 + 24, 174);
        const arrX2 = rx - 24;
        const arrG = shape('g', {});
        arrG.append(shape('line', {
            class: 'lg-sa-arrow-line',
            x1: f1(arrX1),
            y1: f1(cy),
            x2: f1(arrX2),
            y2: f1(cy),
            stroke: sTone.stroke,
            'marker-end': `url(#${arrowId(state.scaledTone)})`,
        }));
        mainLayer.append(arrG);
        registerTarget('ratio', arrG, null);

        const midX = (arrX1 + arrX2) / 2;
        addChip({
            id: 'ratio',
            x: midX,
            y: cy - 26,
            content: state.ratioLabel,
            tone: state.scaledTone,
            variant: 'pill',
        });

        if (p1 > 0.15) {
            const curFactor = lerp(1, state.factor, p1);
            const curAreaFactor = lerp(1, state.factor * state.factor, p2 > 0 ? p2 : 0);
            const dimBadge =
                p2 > 0.08
                    ? `$\\times ${fmt(curAreaFactor, 0)}$`
                    : `$\\times ${fmt(curFactor, 1)}$`;
            addChip({
                id: 'ratio-area',
                x: midX,
                y: cy + 28,
                content: dimBadge,
                tone: p2 > 0.7 ? 'good' : 'amber',
                variant: 'tag',
                pop: p3 > 0.5,
            });
        }

        // Right expanding grid: 1D horizontal stretch (p1) -> 2D vertical tiling (p2)
        const curW = lerp(cell, maxSide, p1);
        const curH = lerp(cell, maxSide, p2);
        const gridG = shape('g', {});

        // Draw individual tiled unit cells inside [rx, rx+curW] x [ry, ry+curH]
        for (let r = 0; r < k; r += 1) {
            const cyTop = ry + r * cell;
            if (cyTop >= ry + curH - 0.5)
                continue;
            const ch = Math.min(cell, ry + curH - cyTop);
            for (let c = 0; c < k; c += 1) {
                const cxLeft = rx + c * cell;
                if (cxLeft >= rx + curW - 0.5)
                    continue;
                const cw = Math.min(cell, rx + curW - cxLeft);
                const isOrigin = r === 0 && c === 0;
                const fill = isOrigin ? uTone.fillStrong : sTone.fill;
                const stroke = isOrigin ? uTone.stroke : sTone.stroke;
                const cellRect = shape('rect', {
                    class: 'lg-sa-grid-cell',
                    x: f1(cxLeft),
                    y: f1(cyTop),
                    width: f1(cw),
                    height: f1(ch),
                    fill,
                    stroke,
                });
                gridG.append(cellRect);
            }
        }

        // Crisp outer boundary around currently expanded footprint
        gridG.append(shape('rect', {
            class: 'lg-sa-grid-outer',
            x: f1(rx),
            y: f1(ry),
            width: f1(curW),
            height: f1(curH),
            rx: 4,
            ry: 4,
            stroke: sTone.stroke,
        }));
        mainLayer.append(gridG);
        registerTarget('scaled', gridG, null);

        // Top horizontal growing brace
        const topBraceD = curlyBracePath(
            { x: rx, y: ry - 7 },
            { x: rx + curW, y: ry - 7 },
            { x: 0, y: -1 },
            10
        );
        if (topBraceD !== '') {
            fgLayer.append(shape('path', { class: 'lg-sa-brace-path', d: topBraceD, stroke: sTone.stroke }));
        }
        addChip({
            id: 'scaled-edge-x',
            x: rx + curW / 2,
            y: Math.max(24, ry - 30),
            content:
                p1 <= 0.02
                    ? state.unitEdgeLabel
                    : p1 > 0.85
                        ? state.scaledEdgeLabel
                        : `$\\times ${fmt(lerp(1, state.factor, p1), 1)}$`,
            tone: state.scaledTone,
            variant: 'tag',
        });

        // Right vertical growing brace (visible once vertical expansion begins or already at 1)
        if (p2 > 0.04) {
            const sideBraceD = curlyBracePath(
                { x: rx + curW + 8, y: ry },
                { x: rx + curW + 8, y: ry + curH },
                { x: 1, y: 0 },
                10
            );
            if (sideBraceD !== '') {
                fgLayer.append(shape('path', { class: 'lg-sa-brace-path', d: sideBraceD, stroke: sTone.stroke }));
            }
            addChip({
                id: 'scaled-edge-y',
                x: Math.min(606, rx + curW + 46),
                y: ry + curH / 2,
                content: p2 > 0.85 ? state.scaledEdgeLabel : `$\\times ${fmt(lerp(1, state.factor, p2), 1)}$`,
                tone: state.scaledTone,
                variant: 'tag',
            });
        }

        // Bottom target area readout chip once expansion progresses
        if (p2 > 0.6) {
            addChip({
                id: 'scaled-area',
                x: rx + maxSide / 2,
                y: Math.min(266, ry + maxSide + 28),
                content: state.scaledAreaLabel,
                tone: p3 > 0.3 ? 'good' : state.scaledTone,
                variant: 'pill',
                pop: p3 > 0.4,
            });
        }
        if (state.toLabel !== '') {
            const toLbl = shape('text', {
                class: 'lg-sa-svg-sublabel',
                x: f1(rx + maxSide / 2),
                y: f1(ry + maxSide + (p2 > 0.6 ? 51 : 22)),
                'text-anchor': 'middle',
            });
            toLbl.textContent = state.toLabel;
            fgLayer.append(toLbl);
        }
    };

    const renderGridScale = (ctx) => {
        const { mainLayer, fgLayer, state, addChip, registerTarget } = ctx;
        const cols = state.cols;
        const rows = state.rows;
        const cell = Math.min(372 / cols, 162 / rows);
        const bw = cols * cell;
        const bh = rows * cell;
        const cx = 342;
        const cy = 152;
        const bx = cx - bw / 2;
        const by = cy - bh / 2;

        const baseTone = TONE[state.unitTone];
        const tileTone = TONE[state.scaledTone];
        const t = clamp01(state.stretchProgress);
        const pCols = easeOut(clamp01(t / 0.42));
        const pRows = easeOut(clamp01((t - 0.40) / 0.42));
        const pDone = easeOut(clamp01((t - 0.82) / 0.18));

        // Base cardboard rectangle
        const boardG = shape('g', {});
        boardG.append(shape('rect', {
            class: 'lg-sa-unit-cell',
            x: f1(bx),
            y: f1(by),
            width: f1(bw),
            height: f1(bh),
            rx: 5,
            ry: 5,
            fill: baseTone.fill,
            stroke: baseTone.stroke,
        }));
        mainLayer.append(boardG);
        registerTarget('board', boardG, null);

        // Staggered square tiles illuminated once horizontal cuts begin
        if (pRows > 0.05) {
            const totalCells = rows * cols;
            for (let r = 0; r < rows; r += 1) {
                for (let c = 0; c < cols; c += 1) {
                    const idx = r * cols + c;
                    const delay = (idx / Math.max(1, totalCells)) * 0.55;
                    const cellAlpha = clamp01((pRows - delay) / 0.45);
                    if (cellAlpha <= 0.02)
                        continue;
                    const isUnit = state.highlightTile && r === 0 && c === 0;
                    const fillTone = isUnit ? TONE.amber : tileTone;
                    const tileG = shape('g', {});
                    tileG.append(shape('rect', {
                        class: 'lg-sa-grid-cell',
                        x: f1(bx + c * cell + 1),
                        y: f1(by + r * cell + 1),
                        width: f1(Math.max(2, cell - 2)),
                        height: f1(Math.max(2, cell - 2)),
                        rx: 3,
                        ry: 3,
                        fill: isUnit ? fillTone.fillStrong : fillTone.fill,
                        stroke: fillTone.stroke,
                        opacity: cellAlpha.toFixed(2),
                    }));
                    mainLayer.append(tileG);
                    if (isUnit)
                        registerTarget('unit-tile', tileG, null);
                }
            }
        }

        // Animated vertical cut lines (cols - 1)
        if (pCols > 0.01) {
            for (let c = 1; c < cols; c += 1) {
                const frac = cols > 2 ? ((c - 1) / (cols - 1)) * 0.35 : 0;
                const lp = clamp01((pCols - frac) / 0.65);
                if (lp <= 0)
                    continue;
                const x = bx + c * cell;
                fgLayer.append(shape('line', {
                    class: 'lg-sa-cut-line',
                    x1: f1(x),
                    y1: f1(by),
                    x2: f1(x),
                    y2: f1(lerp(by, by + bh, lp)),
                    stroke: tileTone.stroke,
                    'stroke-dasharray': lp < 0.98 ? '5 4' : 'none',
                }));
            }
        }

        // Animated horizontal cut lines (rows - 1)
        if (pRows > 0.01) {
            for (let r = 1; r < rows; r += 1) {
                const frac = rows > 2 ? ((r - 1) / (rows - 1)) * 0.35 : 0;
                const lp = clamp01((pRows - frac) / 0.65);
                if (lp <= 0)
                    continue;
                const y = by + r * cell;
                fgLayer.append(shape('line', {
                    class: 'lg-sa-cut-line',
                    x1: f1(bx),
                    y1: f1(y),
                    x2: f1(lerp(bx, bx + bw, lp)),
                    y2: f1(y),
                    stroke: tileTone.stroke,
                    'stroke-dasharray': lp < 0.98 ? '5 4' : 'none',
                }));
            }
        }

        // Outer top and left dimension braces
        const topD = curlyBracePath(
            { x: bx, y: by - 8 },
            { x: bx + bw, y: by - 8 },
            { x: 0, y: -1 },
            11
        );
        const leftD = curlyBracePath(
            { x: bx - 8, y: by },
            { x: bx - 8, y: by + bh },
            { x: -1, y: 0 },
            11
        );
        if (topD !== '')
            fgLayer.append(shape('path', { class: 'lg-sa-brace-path', d: topD, stroke: baseTone.stroke }));
        if (leftD !== '')
            fgLayer.append(shape('path', { class: 'lg-sa-brace-path', d: leftD, stroke: baseTone.stroke }));

        addChip({
            id: 'dim-w',
            x: cx,
            y: Math.max(24, by - 32),
            content: state.widthLabel,
            tone: state.unitTone,
            variant: 'tag',
        });
        addChip({
            id: 'dim-h',
            x: Math.max(58, bx - 54),
            y: cy,
            content: state.heightLabel,
            tone: state.unitTone,
            variant: 'tag',
        });

        // Canonical unit-square side chip on cell (0,0)
        if (state.highlightTile && pRows > 0.35) {
            addChip({
                id: 'unit-tile',
                x: bx + cell / 2,
                y: by + cell / 2,
                content: state.tileLabel,
                tone: 'amber',
                variant: 'tag',
                pop: pDone > 0.2,
            });
        }

        // Bottom count chip once tiling completes
        if (pRows > 0.72) {
            addChip({
                id: 'grid-total',
                x: cx,
                y: Math.min(266, by + bh + 28),
                content: state.gridTotalLabel,
                tone: 'good',
                variant: 'pill',
                pop: pDone > 0.3,
            });
        }
    };

    /* ==================== Mode 2 Renderer: Overlap Bridge ==================== */

    const makeSvgShape = (spec, left, cy, attrs) => {
        if (spec.shape === 'circle') {
            const r = Math.min(spec.w, spec.h) / 2;
            return shape('circle', {
                ...attrs,
                cx: f1(left + r),
                cy: f1(cy),
                r: f1(r),
            });
        }
        return shape('rect', {
            ...attrs,
            x: f1(left),
            y: f1(cy - spec.h / 2),
            width: f1(spec.w),
            height: f1(spec.h),
            rx: 12,
            ry: 12,
        });
    };

    const renderOverlapScene = (ctx) => {
        const { defs, ghostLayer, mainLayer, fgLayer, state, uid, addChip, registerTarget } = ctx;
        const a = state.shapeA;
        const b = state.shapeB;
        const cy = 152;
        const wA = a.shape === 'circle' ? Math.min(a.w, a.h) : a.w;
        const hA = a.shape === 'circle' ? wA : a.h;
        const wB = b.shape === 'circle' ? Math.min(b.w, b.h) : b.w;
        const hB = b.shape === 'circle' ? wB : b.h;

        const targetOv = clamp(state.overlapRatio, 0.14, 0.72) * Math.min(wA, wB);
        const endSpan = wA + wB - targetOv;
        const aEnd = VW / 2 - endSpan / 2;
        const bEnd = aEnd + wA - targetOv;

        const startGap = 38;
        const startSpan = wA + wB + startGap;
        const aStart = Math.max(26, VW / 2 - startSpan / 2);
        const bStart = Math.min(VW - 26 - wB, aStart + wA + startGap);

        const p = easeInOut(clamp01(state.overlapProgress));
        const aLeft = lerp(aStart, aEnd, p);
        const bLeft = lerp(bStart, bEnd, p);

        const toneA = TONE[a.tone];
        const toneB = TONE[b.tone];
        const toneOv = TONE[state.overlapTone];

        // Subtle horizontal slide guide rail
        ghostLayer.append(shape('line', {
            class: 'lg-sa-guide',
            x1: 32,
            y1: f1(cy),
            x2: VW - 32,
            y2: f1(cy),
        }));

        // Shape A
        const gA = shape('g', {});
        gA.append(makeSvgShape(a, aLeft, cy, {
            class: 'lg-sa-shape-body',
            fill: toneA.fill,
            stroke: toneA.stroke,
        }));
        mainLayer.append(gA);
        registerTarget(a.id, gA, null);

        // Shape B
        const gB = shape('g', {});
        gB.append(makeSvgShape(b, bLeft, cy, {
            class: 'lg-sa-shape-body',
            fill: toneB.fill,
            stroke: toneB.stroke,
        }));
        mainLayer.append(gB);
        registerTarget(b.id, gB, null);

        // Exact geometric intersection bridge
        const ix1 = Math.max(aLeft, bLeft);
        const ix2 = Math.min(aLeft + wA, bLeft + wB);
        const iy1 = Math.max(cy - hA / 2, cy - hB / 2);
        const iy2 = Math.min(cy + hA / 2, cy + hB / 2);
        const interW = ix2 - ix1;
        const interH = iy2 - iy1;
        const hasOverlap = interW > 2 && interH > 2;

        if (hasOverlap) {
            const ovG = shape('g', {});
            const hatchId = `lg-sa-${uid}-hatch`;
            if (a.shape === 'rect' && b.shape === 'rect') {
                ovG.append(shape('rect', {
                    class: 'lg-sa-overlap-fill lg-sa-overlap-pulse',
                    x: f1(ix1),
                    y: f1(iy1),
                    width: f1(interW),
                    height: f1(interH),
                    rx: 6,
                    ry: 6,
                    fill: toneOv.fillStrong,
                }));
                ovG.append(shape('rect', {
                    x: f1(ix1 + 1),
                    y: f1(iy1 + 1),
                    width: f1(Math.max(1, interW - 2)),
                    height: f1(Math.max(1, interH - 2)),
                    rx: 5,
                    ry: 5,
                    fill: `url(#${hatchId})`,
                    'pointer-events': 'none',
                }));
            }
            else {
                // Exact intersection via clipPath when circles are involved
                const clipId = `lg-sa-${uid}-clip-a`;
                const prevClip = defs.querySelector(`#${clipId}`);
                if (prevClip !== null)
                    prevClip.remove();
                const clip = shape('clipPath', { id: clipId });
                clip.append(makeSvgShape(a, aLeft, cy, {}));
                defs.append(clip);

                const clipped = shape('g', { 'clip-path': `url(#${clipId})` });
                clipped.append(makeSvgShape(b, bLeft, cy, {
                    class: 'lg-sa-overlap-fill lg-sa-overlap-pulse',
                    fill: toneOv.fillStrong,
                }));
                clipped.append(makeSvgShape(b, bLeft, cy, {
                    fill: `url(#${hatchId})`,
                    'pointer-events': 'none',
                }));
                ovG.append(clipped);
            }
            mainLayer.append(ovG);
            registerTarget(state.overlapId, ovG, null);

            if (interW >= 24) {
                addChip({
                    id: state.overlapId,
                    x: (ix1 + ix2) / 2,
                    y: (iy1 + iy2) / 2,
                    content: state.overlapLabel,
                    tone: state.overlapTone,
                    variant: 'pill',
                    pop: p > 0.92,
                });
            }
        }

        // Exposed wing centers (guaranteed clear of overlap bridge)
        const leftWingEnd = hasOverlap ? ix1 : aLeft + wA;
        const rightWingStart = hasOverlap ? ix2 : bLeft;
        const leftWingCx = (aLeft + leftWingEnd) / 2;
        const rightWingCx = (rightWingStart + bLeft + wB) / 2;
        const topY = cy - Math.max(hA, hB) / 2 - 26;
        const botY = cy + Math.max(hA, hB) / 2 + 28;

        // Top shape titles
        addChip({
            id: `${a.id}-title`,
            x: Math.min(leftWingCx, VW / 2 - 78),
            y: Math.max(24, topY),
            content: a.label,
            tone: a.tone,
            variant: 'tag',
        });
        addChip({
            id: `${b.id}-title`,
            x: Math.max(rightWingCx, VW / 2 + 78),
            y: Math.max(24, topY),
            content: b.label,
            tone: b.tone,
            variant: 'tag',
        });

        // Wing complement labels (1 - nonOverlap) vs overlap fraction labels
        const showComplement = state.labelMode === 'complement' || state.labelMode === 'both';
        const showFraction = state.labelMode === 'fraction' || state.labelMode === 'both';

        if (showComplement) {
            if (leftWingEnd - aLeft >= 48 && a.nonOverlapLabel !== '') {
                addChip({
                    id: `${a.id}-non`,
                    x: leftWingCx,
                    y: cy,
                    content: a.nonOverlapLabel,
                    tone: a.tone,
                    variant: 'tag',
                });
            }
            if (bLeft + wB - rightWingStart >= 48 && b.nonOverlapLabel !== '') {
                addChip({
                    id: `${b.id}-non`,
                    x: rightWingCx,
                    y: cy,
                    content: b.nonOverlapLabel,
                    tone: b.tone,
                    variant: 'tag',
                });
            }
            // Subtle bottom braces spanning each exposed non-overlapping wing
            if (hasOverlap && leftWingEnd - aLeft > 24) {
                const bL = curlyBracePath(
                    { x: aLeft, y: cy + hA / 2 + 7 },
                    { x: leftWingEnd, y: cy + hA / 2 + 7 },
                    { x: 0, y: 1 },
                    9
                );
                if (bL !== '')
                    fgLayer.append(shape('path', { class: 'lg-sa-brace-path', d: bL, stroke: toneA.stroke }));
            }
            if (hasOverlap && bLeft + wB - rightWingStart > 24) {
                const bR = curlyBracePath(
                    { x: rightWingStart, y: cy + hB / 2 + 7 },
                    { x: bLeft + wB, y: cy + hB / 2 + 7 },
                    { x: 0, y: 1 },
                    9
                );
                if (bR !== '')
                    fgLayer.append(shape('path', { class: 'lg-sa-brace-path', d: bR, stroke: toneB.stroke }));
            }
        }

        if (showFraction && hasOverlap && interW >= 22) {
            if (a.fractionLabel !== '') {
                addChip({
                    id: `${a.id}-frac`,
                    x: Math.min(leftWingCx + 10, VW / 2 - 96),
                    y: Math.min(266, botY),
                    content: a.fractionLabel,
                    tone: a.tone,
                    variant: 'pill',
                });
            }
            if (b.fractionLabel !== '') {
                addChip({
                    id: `${b.id}-frac`,
                    x: Math.max(rightWingCx - 10, VW / 2 + 96),
                    y: Math.min(266, botY),
                    content: b.fractionLabel,
                    tone: b.tone,
                    variant: 'pill',
                });
            }
        }
    };

    /* ==================== Mode 3 Renderer: Split & Cross-Cut ==================== */

    const renderTriangleSplit = (ctx) => {
        const { ghostLayer, mainLayer, fgLayer, state, addChip, registerTarget } = ctx;
        const bx1 = 104;
        const bx2 = 536;
        const baseW = bx2 - bx1;
        const by = 220;
        const ay = 46;
        const ax = bx1 + state.apexRatio * baseW;

        const t = clamp01(state.cutProgress);
        const pAlt = easeOut(clamp01(t / 0.36));
        const pCut = easeOut(clamp01((t - 0.24) / 0.42));
        const pFill = easeOut(clamp01((t - 0.56) / 0.44));

        const totalWeight = state.baseSplits.reduce((s, item) => s + item.weight, 0) || 1;
        const segs = [];
        let acc = 0;
        for (let i = 0; i < state.baseSplits.length; i += 1) {
            const sp = state.baseSplits[i];
            const xL = bx1 + (acc / totalWeight) * baseW;
            acc += sp.weight;
            const xR = bx1 + (acc / totalWeight) * baseW;
            segs.push({ ...sp, xL, xR });
        }

        // If apex projects outside [bx1, bx2], draw dashed base extension
        if (ax < bx1) {
            ghostLayer.append(shape('line', { class: 'lg-sa-guide', x1: f1(ax), y1: f1(by), x2: f1(bx1), y2: f1(by) }));
        }
        else if (ax > bx2) {
            ghostLayer.append(shape('line', { class: 'lg-sa-guide', x1: f1(bx2), y1: f1(by), x2: f1(ax), y2: f1(by) }));
        }

        // Illuminated sub-triangle polygons
        for (let i = 0; i < segs.length; i += 1) {
            const seg = segs[i];
            const tone = TONE[seg.tone];
            const pts = `${f1(ax)},${f1(ay)} ${f1(seg.xL)},${f1(by)} ${f1(seg.xR)},${f1(by)}`;
            const triG = shape('g', {});
            triG.append(shape('polygon', {
                class: 'lg-sa-poly-region',
                points: pts,
                fill: tone.fill,
                stroke: tone.stroke,
                opacity: (0.14 + 0.86 * pFill).toFixed(2),
            }));
            mainLayer.append(triG);
            registerTarget(seg.id, triG, null);

            // Area ratio chip inside sub-triangle centroid
            if (pFill > 0.3) {
                const cx = (ax + seg.xL + seg.xR) / 3;
                const cy = (ay + by + by) / 3 + 10;
                addChip({
                    id: seg.id,
                    x: cx,
                    y: cy,
                    content: seg.areaLabel,
                    tone: seg.tone,
                    variant: 'pill',
                    pop: pFill > 0.88,
                });
            }

            // Bottom base curly brace per split segment
            const braceD = curlyBracePath(
                { x: seg.xL + 2, y: by + 8 },
                { x: seg.xR - 2, y: by + 8 },
                { x: 0, y: 1 },
                10
            );
            if (braceD !== '') {
                fgLayer.append(shape('path', {
                    class: 'lg-sa-brace-path',
                    d: braceD,
                    stroke: tone.stroke,
                    opacity: (0.28 + 0.72 * pCut).toFixed(2),
                }));
            }
            if (pCut > 0.25) {
                addChip({
                    id: `${seg.id}-base`,
                    x: (seg.xL + seg.xR) / 2,
                    y: Math.min(268, by + 34),
                    content: seg.baseLabel,
                    tone: seg.tone,
                    variant: 'tag',
                });
            }
        }

        // Outer triangle contour
        fgLayer.append(shape('polygon', {
            class: 'lg-sa-poly-outline',
            points: `${f1(ax)},${f1(ay)} ${f1(bx1)},${f1(by)} ${f1(bx2)},${f1(by)}`,
        }));

        // Animated internal dividing cevians from apex A to base split points
        if (pCut > 0.01) {
            for (let i = 0; i < segs.length - 1; i += 1) {
                const divX = segs[i].xR;
                fgLayer.append(shape('line', {
                    class: 'lg-sa-cevian',
                    x1: f1(ax),
                    y1: f1(ay),
                    x2: f1(lerp(ax, divX, pCut)),
                    y2: f1(lerp(ay, by, pCut)),
                }));
                if (pCut > 0.9) {
                    fgLayer.append(shape('circle', {
                        class: 'lg-sa-vertex-dot',
                        cx: f1(divX),
                        cy: f1(by),
                        r: 4,
                    }));
                    const dName = segs[i].divLabel || (segs.length === 2 ? 'D' : `D${i + 1}`);
                    const lbl = shape('text', {
                        class: 'lg-sa-svg-sublabel',
                        x: f1(divX),
                        y: f1(by - 8),
                        'text-anchor': 'middle',
                    });
                    lbl.textContent = dName;
                    fgLayer.append(lbl);
                }
            }
        }

        // Animated dashed shared altitude ruler h dropping from apex A to base
        if (pAlt > 0.01) {
            const altEndY = lerp(ay, by, pAlt);
            const altG = shape('g', {});
            altG.append(shape('line', {
                class: 'lg-sa-altitude',
                x1: f1(ax),
                y1: f1(ay),
                x2: f1(ax),
                y2: f1(altEndY),
            }));
            if (pAlt > 0.88) {
                const sq = 11;
                const dir = ax > (bx1 + bx2) / 2 ? -1 : 1;
                altG.append(shape('path', {
                    class: 'lg-sa-right-angle',
                    d: `M ${f1(ax)} ${f1(by - sq)} L ${f1(ax + dir * sq)} ${f1(by - sq)} L ${f1(ax + dir * sq)} ${f1(by)}`,
                }));
            }
            fgLayer.append(altG);
            registerTarget('altitude', altG, null);

            if (pAlt > 0.55) {
                const sideDir = ax > (bx1 + bx2) / 2 ? 22 : -22;
                addChip({
                    id: 'altitude',
                    x: clamp(ax + sideDir, 44, VW - 44),
                    y: (ay + by) / 2 - 4,
                    content: state.altitudeLabel,
                    tone: 'wrong',
                    variant: 'tag',
                    pop: pAlt > 0.9,
                });
            }
        }

        // Main triangle vertex dots & labels (A, B, C)
        const verts = [
            { x: ax, y: ay, label: state.apexLabel, dx: 0, dy: -12 },
            { x: bx1, y: by, label: state.baseLeftLabel, dx: -14, dy: 6 },
            { x: bx2, y: by, label: state.baseRightLabel, dx: 14, dy: 6 },
        ];
        for (const v of verts) {
            fgLayer.append(shape('circle', { class: 'lg-sa-vertex-dot', cx: f1(v.x), cy: f1(v.y), r: 4.2 }));
            if (v.label !== '') {
                const txt = shape('text', {
                    class: 'lg-sa-svg-label',
                    x: f1(v.x + v.dx),
                    y: f1(v.y + v.dy),
                    'text-anchor': 'middle',
                });
                txt.textContent = v.label;
                fgLayer.append(txt);
            }
        }
    };

    const renderRegionsSplit = (ctx) => {
        const { mainLayer, fgLayer, state, addChip, registerTarget } = ctx;
        // Detect whether coordinates are normalized (<= 100) or raw SVG viewBox units
        let maxCoord = 0;
        for (const r of state.regions) {
            for (const p of r.points)
                maxCoord = Math.max(maxCoord, p.x, p.y);
        }
        for (const l of state.cutLines)
            maxCoord = Math.max(maxCoord, l.x1, l.y1, l.x2, l.y2);
        const normalized = maxCoord <= 105;

        const maxH = 186;
        const maxW = 420;
        const boxW = Math.min(maxW, maxH * state.aspect);
        const boxH = boxW / state.aspect;
        const x0 = (VW - boxW) / 2;
        const y0 = (VH - boxH) / 2 + 4;

        const mapPt = (pt) =>
            normalized
                ? { x: x0 + (pt.x / 100) * boxW, y: y0 + (pt.y / 100) * boxH }
                : { x: pt.x, y: pt.y };

        const t = clamp01(state.cutProgress);
        const pLines = easeOut(clamp01(t / 0.48));
        const pReg = easeOut(clamp01((t - 0.36) / 0.64));

        // Draw polygon regions
        for (let i = 0; i < state.regions.length; i += 1) {
            const reg = state.regions[i];
            if (reg.points.length < 3)
                continue;
            const mapped = reg.points.map(mapPt);
            const tone = TONE[reg.tone];
            const ptsStr = mapped.map((p) => `${f1(p.x)},${f1(p.y)}`).join(' ');
            const stagger = state.regions.length > 1 ? (i / state.regions.length) * 0.35 : 0;
            const revealAlpha = reg.revealed ? clamp01((pReg - stagger) / 0.65) : 0;

            const regG = shape('g', {});
            regG.append(shape('polygon', {
                class: 'lg-sa-poly-region',
                points: ptsStr,
                fill: reg.revealed ? tone.fill : 'color-mix(in srgb, var(--th-sheet-a) 90%, transparent)',
                stroke: tone.stroke,
                opacity: reg.revealed ? (0.18 + 0.82 * revealAlpha).toFixed(2) : '0.45',
            }));
            mainLayer.append(regG);
            registerTarget(reg.id, regG, null);

            if (reg.revealed && revealAlpha > 0.35 && reg.label !== '') {
                const center = polygonCentroid(mapped);
                addChip({
                    id: reg.id,
                    x: center.x,
                    y: center.y,
                    content: reg.label,
                    tone: reg.tone,
                    variant: 'pill',
                    pop: revealAlpha > 0.88,
                });
            }
        }

        // Draw animated internal cross-cut lines
        if (pLines > 0.01) {
            for (const ln of state.cutLines) {
                const p1 = mapPt({ x: ln.x1, y: ln.y1 });
                const p2 = mapPt({ x: ln.x2, y: ln.y2 });
                const tone = TONE[ln.tone];
                fgLayer.append(shape('line', {
                    class: 'lg-sa-cut-line',
                    x1: f1(p1.x),
                    y1: f1(p1.y),
                    x2: f1(lerp(p1.x, p2.x, pLines)),
                    y2: f1(lerp(p1.y, p2.y, pLines)),
                    stroke: tone.stroke,
                    'stroke-dasharray': ln.dashed ? '6 4' : 'none',
                }));
            }
        }

        // Optional outer dimension braces (in normalized 0..100 coordinates)
        for (const br of state.splitBraces) {
            const tone = TONE[br.tone];
            let p1;
            let p2;
            let normal;
            let lx;
            let ly;
            if (br.side === 'top') {
                p1 = mapPt({ x: br.start, y: 0 });
                p2 = mapPt({ x: br.end, y: 0 });
                p1.y -= 7;
                p2.y -= 7;
                normal = { x: 0, y: -1 };
                lx = (p1.x + p2.x) / 2;
                ly = Math.max(22, p1.y - 21);
            }
            else if (br.side === 'bottom') {
                p1 = mapPt({ x: br.start, y: 100 });
                p2 = mapPt({ x: br.end, y: 100 });
                p1.y += 7;
                p2.y += 7;
                normal = { x: 0, y: 1 };
                lx = (p1.x + p2.x) / 2;
                ly = Math.min(268, p1.y + 22);
            }
            else if (br.side === 'left') {
                p1 = mapPt({ x: 0, y: br.start });
                p2 = mapPt({ x: 0, y: br.end });
                p1.x -= 8;
                p2.x -= 8;
                normal = { x: -1, y: 0 };
                lx = Math.max(46, p1.x - 32);
                ly = (p1.y + p2.y) / 2;
            }
            else {
                p1 = mapPt({ x: 100, y: br.start });
                p2 = mapPt({ x: 100, y: br.end });
                p1.x += 8;
                p2.x += 8;
                normal = { x: 1, y: 0 };
                lx = Math.min(VW - 46, p1.x + 32);
                ly = (p1.y + p2.y) / 2;
            }
            const d = curlyBracePath(p1, p2, normal, 9);
            if (d !== '')
                fgLayer.append(shape('path', { class: 'lg-sa-brace-path', d, stroke: tone.stroke }));
            if (br.label !== '') {
                addChip({
                    id: br.id,
                    x: lx,
                    y: ly,
                    content: br.label,
                    tone: br.tone,
                    variant: 'tag',
                });
            }
        }

        // Optional vertices
        for (const v of state.vertices) {
            const p = mapPt({ x: v.x, y: v.y });
            fgLayer.append(shape('circle', { class: 'lg-sa-vertex-dot', cx: f1(p.x), cy: f1(p.y), r: 3.6 }));
            if (v.label !== '') {
                const lbl = shape('text', {
                    class: 'lg-sa-svg-label',
                    x: f1(p.x + v.dx),
                    y: f1(p.y + v.dy),
                    'text-anchor': 'middle',
                });
                lbl.textContent = v.label;
                fgLayer.append(lbl);
            }
        }
    };

    /* ==================== Component Class ==================== */

    class ScaleArea extends LessonComponents.Base {
        uid;
        envQuiet;
        inputQuiet;
        root;
        headEl;
        headLeftEl;
        titleEl;
        badgeEl;
        readoutEl;
        stageEl;
        canvasEl;
        svgEl;
        defsEl;
        bgLayer;
        ghostLayer;
        mainLayer;
        fgLayer;
        chipsEl;
        captionEl;
        state;
        viewLimits = null;
        idElements = new Map();
        chipElements = new Map();
        rafId = null;
        animToken = 0;
        animResolve = null;
        lastTitle = '';
        lastBadge = '';
        lastReadoutKey = '';
        lastCaptionKey = '';
        call;

        constructor(holder, input, env) {
            super();
            this.uid = ++instanceCounter;
            this.envQuiet = record(env)['mode'] === 'practice';
            this.inputQuiet = record(input)['mode'] === 'practice';
            this.state = parseSceneInto(defaultState(), input);

            this.root = element('div', 'lg-sa');
            this.root.dataset['mode'] = this.isQuiet() ? 'practice' : 'lecture';
            this.headEl = element('div', 'lg-sa-head');
            this.headLeftEl = element('div', 'lg-sa-head-left');
            this.titleEl = element('span', 'lg-sa-title');
            this.badgeEl = element('span', 'lg-sa-badge');
            this.readoutEl = element('div', 'lg-sa-readout');
            this.headLeftEl.append(this.titleEl, this.badgeEl);
            this.headEl.append(this.headLeftEl, this.readoutEl);

            this.stageEl = element('div', 'lg-sa-stage');
            this.canvasEl = element('div', 'lg-sa-canvas');
            this.svgEl = shape('svg', {
                class: 'lg-sa-svg',
                viewBox: `0 0 ${VW} ${VH}`,
                role: 'img',
                'aria-label': '比例尺与面积比动态板',
            });

            this.defsEl = arrowDefs(
                Object.entries(TONE).map(([key, t]) => [this.arrowId(key), t.stroke]),
                { width: 6.5, height: 6.5 }
            );
            this.appendHatchPattern();

            this.bgLayer = shape('g', { class: 'lg-sa-bg' });
            this.ghostLayer = shape('g', { class: 'lg-sa-ghost' });
            this.mainLayer = shape('g', { class: 'lg-sa-main' });
            this.fgLayer = shape('g', { class: 'lg-sa-fg' });
            this.svgEl.append(this.defsEl, this.bgLayer, this.ghostLayer, this.mainLayer, this.fgLayer);
            this.drawGrid();

            this.chipsEl = element('div', 'lg-sa-chips');
            this.canvasEl.append(this.svgEl, this.chipsEl);
            this.stageEl.append(this.canvasEl);
            this.captionEl = element('div', 'lg-sa-caption');

            this.root.append(this.headEl, this.stageEl, this.captionEl);
            TeachPaper.mount(holder, this.root);
            TeachPaper.onDetach(this.root, () => this.stop());

            this.call = TeachPaper.commands('scale-area', {
                'area.load': (v) => this.cmdLoad(v),
                'area.set': (v) => this.cmdSet(v),
                'area.stretch': (v, hurry) => this.cmdStretch(v, hurry),
                'area.overlap': (v, hurry) => this.cmdOverlap(v, hurry),
                'area.cut': (v, hurry) => this.cmdCut(v, hurry),
                'point.highlight': (v) => this.cmdHighlight(v),
                'point.spotlight': (v) => this.cmdSpotlight(v),
                'point.clear': () => this.cmdClearPoint(),
                'positions.rect': (v) => this.cmdRect(v),
            });

            this.render();
        }

        isQuiet() {
            return this.envQuiet || this.inputQuiet;
        }

        arrowId(toneKey) {
            return `lg-sa-${this.uid}-arr-${toneKey}`;
        }

        appendHatchPattern() {
            const pat = shape('pattern', {
                id: `lg-sa-${this.uid}-hatch`,
                width: 8,
                height: 8,
                patternUnits: 'userSpaceOnUse',
                patternTransform: 'rotate(45)',
            });
            pat.append(shape('line', {
                class: 'lg-sa-overlap-hatch',
                x1: 0,
                y1: 0,
                x2: 0,
                y2: 8,
            }));
            this.defsEl.append(pat);
        }

        drawGrid() {
            this.bgLayer.replaceChildren();
            for (let x = 32; x < VW; x += 32) {
                this.bgLayer.append(shape('line', { class: 'lg-sa-grid-line', x1: x, y1: 0, x2: x, y2: VH }));
            }
            for (let y = 32; y < VH; y += 32) {
                this.bgLayer.append(shape('line', { class: 'lg-sa-grid-line', x1: 0, y1: y, x2: VW, y2: y }));
            }
        }

        stop() {
            this.animToken += 1;
            if (this.rafId !== null) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            delete this.root.dataset['animating'];
            if (this.animResolve !== null) {
                const done = this.animResolve;
                this.animResolve = null;
                done();
            }
        }

        /** Runs a 60fps domain animation; never skips for prefers-reduced-motion. */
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
                        if (this.animResolve === resolve)
                            this.animResolve = null;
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
                    if (this.animResolve === resolve)
                        this.animResolve = null;
                    onDone?.();
                    resolve();
                };
                this.rafId = requestAnimationFrame(step);
            });
        }

        fit(view) {
            this.viewLimits = TeachPaper.view(view);
            TeachPaper.fitScale(this.root, '--lg-sa-k', this.viewLimits, MIN_K);
            return null;
        }

        getState() {
            return util.clone(this.state);
        }

        setState(snapshot) {
            this.stop();
            const rec = record(snapshot);
            if (rec['mode'] !== undefined)
                this.inputQuiet = rec['mode'] === 'practice';
            this.root.dataset['mode'] = this.isQuiet() ? 'practice' : 'lecture';
            this.state = {
                ...defaultState(),
                ...util.clone(rec),
            };
            TeachPaper.hold(this.root);
            this.render();
        }

        cue(name, hurry = false) {
            if (!hurry && !this.isQuiet())
                Sound.cue(name);
        }

        registerTarget(id, svgGroup, chipEl) {
            if (id === '')
                return;
            if (svgGroup !== null) {
                const boundSvg = this.idElements.get(id) === svgGroup;
                svgGroup.classList.add('lg-sa-item');
                svgGroup.setAttribute('data-id', id);
                if (!boundSvg)
                    svgGroup.addEventListener('click', () => this.onTap(id));
                this.idElements.set(id, svgGroup);
            }
            if (chipEl !== null) {
                const boundChip = this.chipElements.get(id) === chipEl;
                chipEl.dataset['id'] = id;
                if (!boundChip)
                    chipEl.addEventListener('click', () => this.onTap(id));
                this.chipElements.set(id, chipEl);
                if (!this.idElements.has(id))
                    this.idElements.set(id, chipEl);
            }
        }

        onTap(id) {
            if (this.isQuiet())
                return;
            this.cue('tick', false);
            this.emit({ name: 'area.tap', id });
        }

        addChip(opts) {
            const chip = element('div', 'lg-sa-chip');
            chip.style.left = `${clamp((opts.x / VW) * 100, 7, 93).toFixed(2)}%`;
            chip.style.top = `${clamp((opts.y / VH) * 100, 9, 91).toFixed(2)}%`;
            if (opts.tone !== undefined)
                chip.dataset['tone'] = opts.tone;
            if (opts.variant !== undefined)
                chip.dataset['variant'] = opts.variant;
            if (opts.ghost === true)
                chip.dataset['ghost'] = 'true';
            if (opts.pop === true)
                chip.dataset['pop'] = 'true';
            writeMath(chip, opts.content);
            this.chipsEl.append(chip);
            if (opts.id !== undefined)
                this.registerTarget(opts.id, null, chip);
            return chip;
        }

        writeRichEl(el, content) {
            el.replaceChildren();
            if (content !== undefined && content !== null && content !== '')
                writeMath(el, content);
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
            if (!this.updateChrome())
                return false;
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
                if (hiSet.has(id))
                    el.setAttribute('data-highlighted', 'true');
                else
                    el.removeAttribute('data-highlighted');
                if (spSet.has(id))
                    el.setAttribute('data-spotlight', 'true');
                else
                    el.removeAttribute('data-spotlight');
                if (hasSpotlight && !spSet.has(id))
                    el.setAttribute('data-dimmed', 'true');
                else
                    el.removeAttribute('data-dimmed');
            };
            for (const [id, el] of this.idElements)
                applyEl(el, id);
            for (const [id, el] of this.chipElements)
                applyEl(el, id);
        }

        render(animating = false) {
            const chromeResized = this.syncChromeVisibility();
            this.ghostLayer.replaceChildren();
            this.mainLayer.replaceChildren();
            this.fgLayer.replaceChildren();
            this.chipsEl.replaceChildren();
            this.idElements.clear();
            this.chipElements.clear();

            const ctx = {
                defs: this.defsEl,
                ghostLayer: this.ghostLayer,
                mainLayer: this.mainLayer,
                fgLayer: this.fgLayer,
                state: this.state,
                uid: this.uid,
                arrowId: (tone) => this.arrowId(tone),
                addChip: (opts) => this.addChip(opts),
                registerTarget: (id, svgG, chip) => this.registerTarget(id, svgG, chip),
            };

            if (this.state.kind === 'scale') {
                if (this.state.scaleLayout === 'grid')
                    renderGridScale(ctx);
                else
                    renderFactorScale(ctx);
            }
            else if (this.state.kind === 'overlap') {
                renderOverlapScene(ctx);
            }
            else if (this.state.splitLayout === 'regions') {
                renderRegionsSplit(ctx);
            }
            else {
                renderTriangleSplit(ctx);
            }

            this.applyPointAnnotations();
            if (this.viewLimits !== null && (!animating || chromeResized)) {
                TeachPaper.fitScale(this.root, '--lg-sa-k', this.viewLimits, MIN_K);
            }
        }

        /* ==================== Command Handlers ==================== */

        applyMetaPatch(opts) {
            if (opts['title'] !== undefined)
                this.state.title = text(opts['title']);
            if (opts['badge'] !== undefined)
                this.state.badge = text(opts['badge']);
            if (opts['readout'] !== undefined)
                this.state.readout = opts['readout'];
            if (opts['readoutTone'] !== undefined)
                this.state.readoutTone = toneOf(opts['readoutTone'], this.state.readoutTone);
            if (opts['caption'] !== undefined)
                this.state.caption = opts['caption'];
        }

        cmdLoad(value) {
            this.stop();
            const rec = record(value);
            if (rec['mode'] !== undefined)
                this.inputQuiet = rec['mode'] === 'practice';
            this.root.dataset['mode'] = this.isQuiet() ? 'practice' : 'lecture';
            this.state = parseSceneInto(this.state, rec);
            this.render();
        }

        cmdSet(value) {
            this.stop();
            const opts = record(value);
            if (opts['kind'] !== undefined && text(opts['kind']) !== this.state.kind) {
                this.state = parseSceneInto(this.state, opts);
                this.render();
                return;
            }
            this.applyMetaPatch(opts);
            if (opts['stretchProgress'] !== undefined)
                this.state.stretchProgress = clamp01(numOf(opts['stretchProgress'], this.state.stretchProgress));
            if (opts['overlapProgress'] !== undefined)
                this.state.overlapProgress = clamp01(numOf(opts['overlapProgress'], this.state.overlapProgress));
            if (opts['cutProgress'] !== undefined)
                this.state.cutProgress = clamp01(numOf(opts['cutProgress'], this.state.cutProgress));
            if (opts['labelMode'] !== undefined) {
                const lm = text(opts['labelMode']);
                if (lm === 'fraction' || lm === 'complement' || lm === 'both')
                    this.state.labelMode = lm;
            }
            if (opts['overlapLabel'] !== undefined)
                this.state.overlapLabel = opts['overlapLabel'];
            if (opts['revealIds'] !== undefined) {
                const set = new Set(util.list(opts['revealIds']).map(text));
                for (const r of this.state.regions) {
                    if (set.has(r.id))
                        r.revealed = true;
                }
            }
            if (opts['regions'] !== undefined)
                this.state.regions = parseRegions(opts['regions']);
            this.render();
            this.cue('pop', false);
        }

        cmdStretch(value, hurry) {
            const opts = record(value);
            const needsReload =
                this.state.kind !== 'scale' ||
                opts['layout'] !== undefined ||
                opts['factor'] !== undefined ||
                opts['rows'] !== undefined ||
                opts['cols'] !== undefined ||
                opts['direction'] !== undefined;
            if (needsReload) {
                this.state = parseSceneInto(this.state, {
                    ...opts,
                    kind: 'scale',
                    stretchProgress: 0,
                });
            }
            else {
                this.applyMetaPatch(opts);
            }
            const fromP = numOf(opts['from'], 0);
            const toP = clamp01(numOf(opts['to'], 1));
            const duration = numOf(opts['duration'], 1350);
            this.cue('move', hurry);

            return this.animate(
                duration,
                hurry,
                (rawT) => {
                    this.state.stretchProgress = lerp(fromP, toP, rawT);
                    this.render(true);
                },
                () => {
                    this.state.stretchProgress = toP;
                    if (opts['finalReadout'] !== undefined)
                        this.state.readout = opts['finalReadout'];
                    this.render();
                    this.cue('merge', hurry);
                }
            );
        }

        cmdOverlap(value, hurry) {
            const opts = record(value);
            const needsReload =
                this.state.kind !== 'overlap' ||
                opts['shapeA'] !== undefined ||
                opts['shapeB'] !== undefined ||
                opts['overlapRatio'] !== undefined;
            if (needsReload) {
                this.state = parseSceneInto(this.state, {
                    ...opts,
                    kind: 'overlap',
                    overlapProgress: 0,
                });
            }
            else {
                this.applyMetaPatch(opts);
                if (opts['labelMode'] !== undefined) {
                    const lm = text(opts['labelMode']);
                    if (lm === 'fraction' || lm === 'complement' || lm === 'both')
                        this.state.labelMode = lm;
                }
            }
            const fromP = numOf(opts['from'], this.state.overlapProgress >= 0.98 ? 0 : this.state.overlapProgress);
            const toP = clamp01(numOf(opts['to'], 1));
            const duration = numOf(opts['duration'], 1100);
            this.cue('move', hurry);

            return this.animate(
                duration,
                hurry,
                (rawT) => {
                    this.state.overlapProgress = lerp(fromP, toP, rawT);
                    this.render(true);
                },
                () => {
                    this.state.overlapProgress = toP;
                    if (opts['finalReadout'] !== undefined)
                        this.state.readout = opts['finalReadout'];
                    this.render();
                    this.cue('merge', hurry);
                }
            );
        }

        cmdCut(value, hurry) {
            const opts = record(value);
            const needsReload =
                this.state.kind !== 'split' ||
                opts['layout'] !== undefined ||
                opts['baseSplits'] !== undefined ||
                opts['regions'] !== undefined ||
                opts['cutLines'] !== undefined;
            if (needsReload) {
                this.state = parseSceneInto(this.state, {
                    ...opts,
                    kind: 'split',
                    cutProgress: 0,
                });
            }
            else {
                this.applyMetaPatch(opts);
                if (opts['revealIds'] !== undefined) {
                    const set = new Set(util.list(opts['revealIds']).map(text));
                    for (const r of this.state.regions) {
                        if (set.has(r.id))
                            r.revealed = true;
                    }
                }
            }
            const fromP = numOf(opts['from'], 0);
            const toP = clamp01(numOf(opts['to'], 1));
            const duration = numOf(opts['duration'], 1250);
            this.cue('split', hurry);

            return this.animate(
                duration,
                hurry,
                (rawT) => {
                    this.state.cutProgress = lerp(fromP, toP, rawT);
                    this.render(true);
                },
                () => {
                    this.state.cutProgress = toP;
                    if (opts['finalReadout'] !== undefined)
                        this.state.readout = opts['finalReadout'];
                    this.render();
                    this.cue('pop', hurry);
                }
            );
        }

        extractIds(value) {
            if (Array.isArray(value))
                return value.map(text).filter(Boolean);
            if (typeof value === 'string')
                return value !== '' ? [value] : [];
            const rec = record(value);
            return util
                .list(rec['ids'] ?? rec['id'])
                .map(text)
                .filter(Boolean);
        }

        cmdHighlight(value) {
            const ids = this.extractIds(value);
            this.state.highlighted = ids;
            this.applyPointAnnotations();
            if (ids.length > 0)
                this.cue('pop', false);
        }

        cmdSpotlight(value) {
            const ids = this.extractIds(value);
            this.state.spotlighted = ids;
            this.applyPointAnnotations();
            if (ids.length > 0)
                this.cue('pop', false);
        }

        cmdClearPoint() {
            this.state.highlighted = [];
            this.state.spotlighted = [];
            this.applyPointAnnotations();
        }

        cmdRect(value) {
            const id = typeof value === 'string' ? value : text(record(value)['id']);
            if (id === '')
                return TeachPaper.rect(this.root);
            const target = this.idElements.get(id) ?? this.chipElements.get(id) ?? null;
            return TeachPaper.rect(target);
        }
    }

    LessonComponents.register('scale-area', {
        interfaces: ['area', 'point', 'positions'],
        fluid: true,
        create: (holder, input, env) => new ScaleArea(holder, input, env),
    });
}
