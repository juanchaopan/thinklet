'use strict';
// RatioModel (logic/ratio-model): proportional bar strips & physical laboratory
// beaker concentration board supporting two clean modes:
//   - bars   : pair-ratio LCM bridging into continued ratios (ratio.bridge),
//              Unit "1" percentage increase/decrease & inverse-proportion
//              speed-vs-time scaling (ratio.scaleBar), and set-k stamping (ratio.tagK)
//   - beaker : graduated beaker(s) with bottom solute crystal/band layer, upper
//              solvent liquid layer, anti-spoiler concentration gauge (hidePercent),
//              and 60fps addSolute / addSolvent / mix pour physics (ratio.pour)
//
// Interfaces: ratio, point, positions.
//   ratio.load / ratio.set / ratio.bridge / ratio.scaleBar / ratio.tagK / ratio.pour
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events: { name: 'ratio.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  const VW = 640;
  const VH = 290;
  const MIN_K = 0.65;
  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, quad, arrowDefs } = AnimKit;

  let instanceCounter = 0;

  const buildTone = (stroke, base, fillPct, ink) => ({
    stroke,
    fill: `color-mix(in srgb, ${base} ${fillPct}%, var(--th-sheet-a))`,
    soft: `color-mix(in srgb, ${base} ${Math.max(8, fillPct - 8)}%, var(--th-sheet-a))`,
    ink,
  });

  const TONE = {
    blue: buildTone('var(--th-accent)', 'var(--th-accent)', 20, 'var(--th-accent-ink)'),
    amber: buildTone('var(--th-alert)', 'var(--th-alert)', 24, 'var(--th-ink-strong)'),
    teal: buildTone('var(--th-wood-a)', 'var(--th-wood-a)', 20, 'var(--th-wood-b)'),
    good: buildTone('var(--th-glass-right)', 'var(--th-glass-right)', 20, 'var(--th-glass-right)'),
    wrong: buildTone('var(--th-wrong)', 'var(--th-wrong)', 16, 'var(--th-wrong)'),
    ink: buildTone('var(--th-ink-strong)', 'var(--th-staff)', 14, 'var(--th-ink-strong)'),
  };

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
  const fmt = (n, decimals = 1) => {
    const rounded = Number(n.toFixed(decimals));
    return String(Object.is(rounded, -0) ? 0 : rounded);
  };
  const gcd = (a, b) => {
    let x = Math.abs(Math.round(a)) || 1;
    let y = Math.abs(Math.round(b)) || 1;
    while (y !== 0) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x;
  };
  const lcm = (a, b) => Math.round((Math.abs(a) * Math.abs(b)) / gcd(a, b));

  /** Stable cache key for comparing rich text / TeX chrome values across frames. */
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

  const isKind = (s) => s === 'bars' || s === 'beaker';

  /** Curly horizontal brace between (x1, y) and (x2, y), arching upward (dir = -1) or downward (dir = 1). */
  const hBracePath = (x1, x2, y, dir = -1, depth = 11) => {
    const len = Math.abs(x2 - x1);
    if (len < 10) return '';
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const mid = (left + right) / 2;
    const d = Math.min(depth, len * 0.28) * dir;
    const h = d * 0.52;
    return [
      `M ${f1(left)} ${f1(y)}`,
      `Q ${f1(left)} ${f1(y + h)} ${f1(left + Math.min(10, len * 0.16))} ${f1(y + h)}`,
      `L ${f1(mid - Math.min(8, len * 0.12))} ${f1(y + h)}`,
      `Q ${f1(mid)} ${f1(y + h)} ${f1(mid)} ${f1(y + d)}`,
      `Q ${f1(mid)} ${f1(y + h)} ${f1(mid + Math.min(8, len * 0.12))} ${f1(y + h)}`,
      `L ${f1(right - Math.min(10, len * 0.16))} ${f1(y + h)}`,
      `Q ${f1(right)} ${f1(y + h)} ${f1(right)} ${f1(y)}`,
    ].join(' ');
  };

  /** Default state blueprint for lossless serialization via getState/setState. */
  const defaultState = () => ({
    kind: 'bars',
    barMode: 'plain', // 'plain' | 'pairs' | 'percent' | 'inverse'
    title: '',
    badge: '',
    readout: '',
    readoutTone: 'blue',
    caption: '',
    // Bars mode: unified bars (2-3 items)
    bars: [],
    // Bars mode: pair-ratio bridge data
    pairs: null, // { leftPair: [barA, barB1], rightPair: [barB2, barC], factorA, factorB, lcmVal }
    bridgeStage: 'pairs', // 'pairs' | 'bridging' | 'merged'
    bridgeProgress: 0,
    bridgeJustMerged: false,
    // Bars mode: scaleBar (Unit 1 percent or inverse proportion)
    unitLabel: '',
    deltaPercent: 0,
    scaleFromPercent: 100,
    scaleToPercent: 100,
    scaleProgress: 1,
    inverseProductLabel: '',
    inverseFactor: 1,
    inverseFromFactor: 1,
    // Bars mode: tagK (设 k 法)
    kTagged: false,
    kSymbol: 'k',
    kLabels: {},
    kShowPerUnit: true,
    kSumLabel: '',
    kProgress: 0,
    // Beaker mode
    beakers: [],
    hidePercent: false,
    showFraction: false,
    soluteName: '溶质',
    solventName: '水',
    solutionName: '溶液',
    unit: 'g',
    compareLabel: '',
    pourAnim: null, // transient animation snapshot (cleared on settle)
    // Point interface
    highlighted: [],
    spotlighted: [],
  });

  const parseBarItem = (raw, idx) => {
    const rec = record(raw);
    const tones = ['blue', 'amber', 'teal'];
    const parts = Math.max(0.01, numOf(rec['parts'] ?? rec['value'], 1));
    return {
      id: text(rec['id']) || `bar-${idx}`,
      label: rec['label'] ?? `量 ${idx + 1}`,
      parts,
      baseParts: Math.max(0.01, numOf(rec['baseParts'], parts)),
      percent: numOf(rec['percent'], parts),
      tone: toneOf(rec['tone'], tones[idx % tones.length]),
      role: text(rec['role']), // 'base' | 'target' | 'direct' | 'inverse' | ''
      unitText: text(rec['unitText']),
      valueLabel: rec['valueLabel'] ?? '',
    };
  };

  const parsePairs = (raw) => {
    const rec = record(raw);
    const listA = util.list(rec['pairA'] ?? rec['first'] ?? rec['leftPair']);
    const listB = util.list(rec['pairB'] ?? rec['second'] ?? rec['rightPair']);
    if (listA.length < 2 || listB.length < 2) return null;
    const a0 = parseBarItem(listA[0], 0);
    const a1 = parseBarItem(listA[1], 1);
    const b0 = parseBarItem(listB[0], 1);
    const b1 = parseBarItem(listB[1], 2);
    const p1 = Math.max(1, Math.round(a1.parts));
    const p2 = Math.max(1, Math.round(b0.parts));
    const sharedLcm = lcm(p1, p2);
    const factorA = Math.max(1, Math.round(numOf(rec['factorA'], sharedLcm / p1)));
    const factorB = Math.max(1, Math.round(numOf(rec['factorB'], sharedLcm / p2)));
    return {
      leftPair: [a0, a1],
      rightPair: [b0, b1],
      factorA,
      factorB,
      lcmVal: p1 * factorA,
      sharedId: text(rec['sharedId']) || a1.id,
      sharedLabel: rec['sharedLabel'] ?? a1.label,
      pairALabel: text(rec['pairALabel']) || '比 ①',
      pairBLabel: text(rec['pairBLabel']) || '比 ②',
    };
  };

  const parseBeakerItem = (raw, idx) => {
    const rec = record(raw);
    const tones = ['blue', 'teal', 'amber'];
    const solute = Math.max(0, numOf(rec['solute'], 0));
    const total = Math.max(solute, numOf(rec['total'] ?? rec['solution'], 0));
    const capacity = Math.max(total > 0 ? total * 1.25 : 100, numOf(rec['capacity'], 200));
    return {
      id: text(rec['id']) || `beaker-${idx}`,
      label: rec['label'] ?? `${String.fromCharCode(65 + idx)} 杯`,
      solute,
      total,
      capacity,
      tone: toneOf(rec['tone'], tones[idx % tones.length]),
      role: text(rec['role']), // 'source' | 'target' | ''
      soluteName: text(rec['soluteName']),
      solventName: text(rec['solventName']),
      solutionName: text(rec['solutionName']),
      unit: text(rec['unit']),
      drained: rec['drained'] === true,
      initialSolute: numOf(rec['initialSolute'], solute),
      initialTotal: numOf(rec['initialTotal'], total),
    };
  };

  const unifiedBarsFromPairs = (pairs) => {
    const [a0, a1] = pairs.leftPair;
    const [, b1] = pairs.rightPair;
    return [
      {
        ...a0,
        parts: Math.round(a0.parts * pairs.factorA),
        baseParts: a0.parts,
      },
      {
        ...a1,
        id: pairs.sharedId,
        label: pairs.sharedLabel,
        parts: pairs.lcmVal,
        baseParts: a1.parts,
      },
      {
        ...b1,
        parts: Math.round(b1.parts * pairs.factorB),
        baseParts: b1.parts,
      },
    ];
  };

  const parseStateInto = (prev, rawInput, partial = false) => {
    const raw = record(rawInput);
    const next = partial ? util.clone(prev) : defaultState();

    if (raw['kind'] !== undefined && isKind(text(raw['kind']))) {
      next.kind = text(raw['kind']);
    } else if (!partial) {
      if (raw['beakers'] !== undefined) next.kind = 'beaker';
      else next.kind = 'bars';
    }

    if (raw['title'] !== undefined) next.title = text(raw['title']);
    if (raw['badge'] !== undefined) next.badge = text(raw['badge']);
    if (raw['readout'] !== undefined) next.readout = raw['readout'];
    if (raw['readoutTone'] !== undefined) next.readoutTone = toneOf(raw['readoutTone'], 'blue');
    if (raw['caption'] !== undefined) next.caption = raw['caption'];

    if (raw['barMode'] !== undefined) next.barMode = text(raw['barMode']) || 'plain';
    if (raw['unitLabel'] !== undefined) next.unitLabel = text(raw['unitLabel']);
    if (raw['inverseProductLabel'] !== undefined)
      next.inverseProductLabel = raw['inverseProductLabel'];
    if (raw['deltaPercent'] !== undefined) {
      next.deltaPercent = numOf(raw['deltaPercent'], 0);
      next.scaleFromPercent = 100 + next.deltaPercent;
      next.scaleToPercent = 100 + next.deltaPercent;
      next.scaleProgress = 1;
    }
    if (raw['inverseFactor'] !== undefined) {
      next.inverseFactor = Math.max(0.25, numOf(raw['inverseFactor'], 1));
      next.inverseFromFactor = next.inverseFactor;
    }

    if (raw['pairs'] !== undefined) {
      const parsedPairs = parsePairs(raw['pairs']);
      next.pairs = parsedPairs;
      if (parsedPairs !== null) {
        next.barMode = 'pairs';
        const merged = raw['merged'] === true || raw['bridgeStage'] === 'merged';
        next.bridgeStage = merged ? 'merged' : 'pairs';
        next.bridgeProgress = merged ? 1 : 0;
        next.bars = unifiedBarsFromPairs(parsedPairs);
      }
    }

    if (raw['bars'] !== undefined) {
      next.bars = util.list(raw['bars']).map(parseBarItem);
      if (raw['barMode'] === undefined && next.pairs === null) {
        const hasBase = next.bars.some((b) => b.role === 'base' || b.role === 'target');
        const hasInv = next.bars.some((b) => b.role === 'inverse');
        if (hasInv) next.barMode = 'inverse';
        else if (hasBase) next.barMode = 'percent';
        else next.barMode = 'plain';
      }
      if (next.barMode === 'percent') {
        const target = next.bars.find((b) => b.role === 'target') ?? next.bars[1];
        if (target !== undefined) {
          next.deltaPercent = target.percent - 100;
          next.scaleFromPercent = target.percent;
          next.scaleToPercent = target.percent;
          next.scaleProgress = 1;
        }
      }
    }

    if (raw['kTagged'] !== undefined) {
      next.kTagged = raw['kTagged'] === true;
      next.kProgress = next.kTagged ? 1 : 0;
    }
    if (raw['kSymbol'] !== undefined) next.kSymbol = text(raw['kSymbol']) || 'k';
    if (raw['kLabels'] !== undefined && typeof raw['kLabels'] === 'object') {
      next.kLabels = util.clone(record(raw['kLabels']));
    }
    if (raw['kShowPerUnit'] !== undefined) next.kShowPerUnit = raw['kShowPerUnit'] !== false;
    if (raw['kSumLabel'] !== undefined) next.kSumLabel = raw['kSumLabel'];

    if (raw['beakers'] !== undefined) {
      next.beakers = util.list(raw['beakers']).map(parseBeakerItem);
    }
    if (raw['hidePercent'] !== undefined) next.hidePercent = raw['hidePercent'] === true;
    if (raw['showFraction'] !== undefined) next.showFraction = raw['showFraction'] === true;
    if (raw['soluteName'] !== undefined) next.soluteName = text(raw['soluteName']) || '溶质';
    if (raw['solventName'] !== undefined) next.solventName = text(raw['solventName']) || '水';
    if (raw['solutionName'] !== undefined) next.solutionName = text(raw['solutionName']) || '溶液';
    if (raw['unit'] !== undefined) next.unit = text(raw['unit']) || 'g';
    if (raw['compareLabel'] !== undefined) next.compareLabel = raw['compareLabel'];

    if (raw['highlighted'] !== undefined) {
      next.highlighted = util.list(raw['highlighted']).map(text).filter(Boolean);
    }
    if (raw['spotlighted'] !== undefined) {
      next.spotlighted = util.list(raw['spotlighted']).map(text).filter(Boolean);
    }

    next.pourAnim = null;
    next.bridgeJustMerged = false;
    return next;
  };

  /* ==================== Bars Rendering Helpers ==================== */

  const drawSegmentedBar = (layer, opts) => {
    const {
      id,
      x,
      y,
      w,
      h,
      baseParts,
      subFactor,
      subProgress,
      tone,
      opacity = 1,
      showUnitK = false,
      kSymbol = 'k',
      kAlpha = 0,
      registerTarget,
    } = opts;
    const t = TONE[toneOf(tone)];
    const g = shape('g', { opacity: f1(opacity) });
    const safeW = Math.max(8, w);

    // Main bar body
    g.append(
      shape('rect', {
        class: 'lg-rm-bar-body',
        x: f1(x),
        y: f1(y),
        width: f1(safeW),
        height: f1(h),
        rx: 7,
        ry: 7,
        fill: t.fill,
        stroke: t.stroke,
      }),
    );

    // Subtle top sheen strip inside bar
    g.append(
      shape('rect', {
        x: f1(x + 3),
        y: f1(y + 2.5),
        width: f1(Math.max(2, safeW - 6)),
        height: f1(Math.max(3, h * 0.22)),
        rx: 3,
        fill: 'color-mix(in srgb, var(--th-light) 55%, transparent)',
        'pointer-events': 'none',
      }),
    );

    // Original integer unit dividers
    const count = Math.max(1, Math.round(baseParts));
    const bigStep = safeW / count;
    for (let i = 1; i < count; i += 1) {
      const lx = x + i * bigStep;
      g.append(
        shape('line', {
          class: 'lg-rm-bar-cell-line',
          x1: f1(lx),
          y1: f1(y + 2),
          x2: f1(lx),
          y2: f1(y + h - 2),
          stroke: t.stroke,
          opacity: '0.58',
        }),
      );
    }

    // Animated subdivision lines inside each original block (for ratio.bridge)
    if (subFactor > 1 && subProgress > 0.01) {
      const sp = clamp01(subProgress);
      const yEnd = lerp(y + 2, y + h - 2, sp);
      for (let i = 0; i < count; i += 1) {
        const bx = x + i * bigStep;
        for (let s = 1; s < subFactor; s += 1) {
          const sx = bx + (s / subFactor) * bigStep;
          g.append(
            shape('line', {
              class: 'lg-rm-bar-sub-line',
              x1: f1(sx),
              y1: f1(y + 2),
              x2: f1(sx),
              y2: f1(yEnd),
              stroke: t.stroke,
              opacity: f1(0.75 * sp),
            }),
          );
        }
      }
    }

    // Inline miniature k stamps per unit block (when total cells fit cleanly)
    const totalCells = count * Math.max(1, subFactor);
    if (showUnitK && kAlpha > 0.02) {
      const cellW = safeW / totalCells;
      if (totalCells <= 10 && cellW >= 18) {
        for (let c = 0; c < totalCells; c += 1) {
          const cx = x + (c + 0.5) * cellW;
          const txt = shape('text', {
            class: 'lg-rm-unit-k-text',
            x: f1(cx),
            y: f1(y + h / 2 + 0.5),
            fill: t.ink,
            opacity: f1(kAlpha),
          });
          txt.textContent = kSymbol;
          g.append(txt);
        }
      } else if (cellW >= 8) {
        // Highlight first unit block with a subtle accent fill and "k" marker
        g.append(
          shape('rect', {
            x: f1(x + 1.5),
            y: f1(y + 1.5),
            width: f1(Math.max(4, cellW - 2)),
            height: f1(h - 3),
            rx: 5,
            fill: `color-mix(in srgb, ${t.stroke} 24%, transparent)`,
            opacity: f1(kAlpha),
            'pointer-events': 'none',
          }),
        );
        const txt = shape('text', {
          class: 'lg-rm-unit-k-text',
          x: f1(x + cellW / 2),
          y: f1(y + h / 2 + 0.5),
          fill: t.ink,
          opacity: f1(kAlpha),
        });
        txt.textContent = kSymbol;
        g.append(txt);
      }
    }

    layer.append(g);
    if (id !== '') registerTarget(id, g, null);
    return g;
  };

  const renderPairsBridgeScene = (ctx) => {
    const { state, mainLayer, fgLayer, addChip, registerTarget } = ctx;
    const pairs = state.pairs;
    if (pairs === null) return;

    const [a0, a1] = pairs.leftPair;
    const [b0, b1] = pairs.rightPair;
    const p = clamp01(state.bridgeProgress);

    // If fully merged and settled, delegate to unified 3-bar view so tagK & highlights work cleanly
    if (state.bridgeStage === 'merged' && p >= 1) {
      renderUnifiedBarsScene(ctx, true);
      return;
    }

    const x0 = 108;
    const maxW = 416;
    const tSub = easeInOut(clamp01(p / 0.48));
    const tMerge = easeInOut(clamp01((p - 0.48) / 0.42));

    const maxFinalParts = Math.max(
      a0.parts * pairs.factorA,
      pairs.lcmVal,
      b1.parts * pairs.factorB,
    );
    const unitFinal = Math.min(36, maxW / Math.max(1, maxFinalParts));
    const unitA0 = Math.min(68, (maxW * 0.68) / Math.max(a0.parts, a1.parts));
    const unitB0 = Math.min(68, (maxW * 0.68) / Math.max(b0.parts, b1.parts));

    const bigUnitA = lerp(unitA0, unitFinal * pairs.factorA, tSub);
    const bigUnitB = lerp(unitB0, unitFinal * pairs.factorB, tSub);

    const wA0 = a0.parts * bigUnitA;
    const wA1 = a1.parts * bigUnitA;
    const wB0 = b0.parts * bigUnitB;
    const wB1 = b1.parts * bigUnitB;

    const barH = lerp(31, 38, tMerge);
    const yA0 = lerp(32, 49, tMerge);
    const yA1 = lerp(78, 126, tMerge);
    const yB0 = lerp(164, 126, tMerge);
    const yB1 = lerp(210, 203, tMerge);

    // Pair container boxes fade out during merge
    const boxAlpha = 1 - tMerge;
    if (boxAlpha > 0.03) {
      mainLayer.append(
        shape('rect', {
          class: 'lg-rm-pair-box',
          x: '18',
          y: '18',
          width: '604',
          height: '104',
          rx: '13',
          opacity: f1(boxAlpha),
        }),
      );
      mainLayer.append(
        shape('rect', {
          class: 'lg-rm-pair-box',
          x: '18',
          y: '150',
          width: '604',
          height: '104',
          rx: '13',
          opacity: f1(boxAlpha),
        }),
      );
      addChip({
        x: 56,
        y: 20,
        content: pairs.pairALabel,
        variant: 'meta',
        tone: 'blue',
      }).style.opacity = f1(boxAlpha);
      addChip({
        x: 56,
        y: 152,
        content: pairs.pairBLabel,
        variant: 'meta',
        tone: 'teal',
      }).style.opacity = f1(boxAlpha);

      // Multiplier badges pop in during subdivision
      if (tSub > 0.08) {
        const multAlpha = clamp01(tSub * 1.4) * boxAlpha;
        const c1 = addChip({
          x: 584,
          y: 20,
          content: `$\\times ${pairs.factorA}$`,
          tone: 'amber',
          variant: 'tag',
        });
        c1.style.opacity = f1(multAlpha);
        const c2 = addChip({
          x: 584,
          y: 152,
          content: `$\\times ${pairs.factorB}$`,
          tone: 'amber',
          variant: 'tag',
        });
        c2.style.opacity = f1(multAlpha);
      }
    }

    // Shared-item alignment bridge guide between the two middle bars
    const guideX = x0 + Math.max(wA1, wB0);
    if (boxAlpha > 0.05) {
      const rightA1 = x0 + wA1;
      const rightB0 = x0 + wB0;
      fgLayer.append(
        shape('line', {
          class: 'lg-rm-bridge-guide',
          x1: f1(rightA1),
          y1: f1(yA1 + barH),
          x2: f1(rightB0),
          y2: f1(yB0),
          opacity: f1(0.85 * boxAlpha),
        }),
      );
      if (tSub > 0.82 && tMerge < 0.45) {
        fgLayer.append(
          shape('line', {
            class: 'lg-rm-bridge-guide',
            x1: f1(guideX),
            y1: f1(yA1 - 6),
            x2: f1(guideX),
            y2: f1(yB0 + barH + 6),
            opacity: f1((1 - tMerge * 2) * 0.8),
          }),
        );
      }
    }

    // Draw the 4 bars (second shared bar fades smoothly into the first as they overlap)
    drawSegmentedBar(mainLayer, {
      id: a0.id,
      x: x0,
      y: yA0,
      w: wA0,
      h: barH,
      baseParts: a0.parts,
      subFactor: pairs.factorA,
      subProgress: tSub,
      tone: a0.tone,
      registerTarget,
    });
    drawSegmentedBar(mainLayer, {
      id: pairs.sharedId,
      x: x0,
      y: yA1,
      w: wA1,
      h: barH,
      baseParts: a1.parts,
      subFactor: pairs.factorA,
      subProgress: tSub,
      tone: a1.tone,
      registerTarget,
    });
    if (1 - tMerge > 0.04) {
      drawSegmentedBar(mainLayer, {
        id: b0.id === pairs.sharedId ? '' : b0.id,
        x: x0,
        y: yB0,
        w: wB0,
        h: barH,
        baseParts: b0.parts,
        subFactor: pairs.factorB,
        subProgress: tSub,
        tone: b0.tone,
        opacity: 1 - tMerge * 0.96,
        registerTarget,
      });
    }
    drawSegmentedBar(mainLayer, {
      id: b1.id,
      x: x0,
      y: yB1,
      w: wB1,
      h: barH,
      baseParts: b1.parts,
      subFactor: pairs.factorB,
      subProgress: tSub,
      tone: b1.tone,
      registerTarget,
    });

    // Left name chips & right count chips
    const countA0 = tSub > 0.65 ? Math.round(a0.parts * pairs.factorA) : a0.parts;
    const countA1 = tSub > 0.65 ? pairs.lcmVal : a1.parts;
    const countB0 = tSub > 0.65 ? pairs.lcmVal : b0.parts;
    const countB1 = tSub > 0.65 ? Math.round(b1.parts * pairs.factorB) : b1.parts;

    addChip({ id: a0.id, x: 58, y: yA0 + barH / 2, content: a0.label, tone: a0.tone });
    addChip({
      id: pairs.sharedId,
      x: 58,
      y: yA1 + barH / 2,
      content: pairs.sharedLabel,
      tone: a1.tone,
    });
    if (1 - tMerge > 0.15) {
      const cB0 = addChip({
        x: 58,
        y: yB0 + barH / 2,
        content: b0.label,
        tone: b0.tone,
      });
      cB0.style.opacity = f1(1 - tMerge);
    }
    addChip({ id: b1.id, x: 58, y: yB1 + barH / 2, content: b1.label, tone: b1.tone });

    const chipX = (w) => clamp(x0 + w + 36, 150, 594);
    addChip({
      x: chipX(wA0),
      y: yA0 + barH / 2,
      content: `$${countA0}$ 份`,
      tone: a0.tone,
      variant: 'tag',
    });
    addChip({
      x: chipX(wA1),
      y: yA1 + barH / 2,
      content: `$${countA1}$ 份`,
      tone: a1.tone,
      variant: 'tag',
    });
    if (1 - tMerge > 0.15) {
      const rcB0 = addChip({
        x: chipX(wB0),
        y: yB0 + barH / 2,
        content: `$${countB0}$ 份`,
        tone: b0.tone,
        variant: 'tag',
      });
      rcB0.style.opacity = f1(1 - tMerge);
    }
    addChip({
      x: chipX(wB1),
      y: yB1 + barH / 2,
      content: `$${countB1}$ 份`,
      tone: b1.tone,
      variant: 'tag',
    });
  };

  const renderUnifiedBarsScene = (ctx, fromBridge = false) => {
    const { state, mainLayer, fgLayer, addChip, registerTarget } = ctx;
    const bars = state.bars;
    if (bars.length === 0) return;

    const x0 = 108;
    const hasSum = state.kSumLabel !== '' && state.kTagged;
    const maxW = hasSum ? 336 : 410;
    const maxParts = Math.max(...bars.map((b) => b.parts), 1);
    const unitW = Math.min(46, maxW / maxParts);
    const count = bars.length;
    const barH = count <= 2 ? 44 : 38;
    const ys =
      count === 1
        ? [123]
        : count === 2
          ? [86, 174]
          : [49, 126, 203];

    const kP = state.kTagged ? clamp01(state.kProgress) : 0;

    bars.forEach((bar, idx) => {
      const y = ys[idx] ?? 49 + idx * 74;
      const w = bar.parts * unitW;
      const rowDelay = idx * 0.22;
      const rowKP = kP > 0 ? easeOut(clamp01((kP - rowDelay) / Math.max(0.25, 1 - rowDelay))) : 0;

      drawSegmentedBar(mainLayer, {
        id: bar.id,
        x: x0,
        y,
        w,
        h: barH,
        baseParts: bar.parts,
        subFactor: 1,
        subProgress: 0,
        tone: bar.tone,
        showUnitK: state.kTagged && state.kShowPerUnit,
        kSymbol: state.kSymbol,
        kAlpha: rowKP,
        registerTarget,
      });

      // Subtle merge pulse on middle shared bar right after bridge completes
      if (fromBridge && state.bridgeJustMerged && idx === 1) {
        fgLayer.append(
          shape('rect', {
            class: 'lg-rm-merge-pulse',
            x: f1(x0 - 4),
            y: f1(y - 4),
            width: f1(w + 8),
            height: f1(barH + 8),
            rx: 10,
            ry: 10,
          }),
        );
      }

      // Left quantity label
      addChip({
        id: bar.id,
        x: 58,
        y: y + barH / 2,
        content: bar.label,
        tone: bar.tone,
      });

      // Right count or set-k label
      const customK = state.kLabels[bar.id];
      const rightContent =
        rowKP > 0.12
          ? customK !== undefined && customK !== ''
            ? customK
            : `$${fmt(bar.parts, 0)}${state.kSymbol}$`
          : bar.valueLabel !== ''
            ? bar.valueLabel
            : `$${fmt(bar.parts, 0)}$ 份`;
      const rChip = addChip({
        id: `${bar.id}-val`,
        x: clamp(x0 + w + 34, 150, hasSum ? 504 : 576),
        y: y + barH / 2,
        content: rightContent,
        tone: rowKP > 0.12 ? 'amber' : bar.tone,
        variant: 'tag',
        pop: rowKP > 0.12 && rowKP < 0.85,
      });
      if (rowKP > 0.12) {
        rChip.style.transform = `translate(-50%, -50%) scale(${(0.85 + 0.15 * rowKP).toFixed(3)})`;
      }
    });

    // Optional right-side sum brace when tagK includes sumLabel
    if (hasSum && kP > 0.72) {
      const bx = 540;
      const topY = ys[0] ?? 49;
      const botY = (ys[count - 1] ?? 203) + barH;
      const midY = (topY + botY) / 2;
      fgLayer.append(
        shape('path', {
          class: 'lg-rm-brace-path',
          d: `M ${bx - 12} ${f1(topY)} Q ${bx - 4} ${f1(topY)} ${bx - 4} ${f1(topY + 12)} L ${bx - 4} ${f1(midY - 8)} Q ${bx - 4} ${f1(midY)} ${bx + 4} ${f1(midY)} Q ${bx - 4} ${f1(midY)} ${bx - 4} ${f1(midY + 8)} L ${bx - 4} ${f1(botY - 12)} Q ${bx - 4} ${f1(botY)} ${bx - 12} ${f1(botY)}`,
          stroke: 'var(--th-glass-right)',
          opacity: f1(clamp01((kP - 0.72) / 0.28)),
        }),
      );
      addChip({
        id: 'sum',
        x: 584,
        y: midY,
        content: state.kSumLabel,
        tone: 'good',
        variant: 'tag',
      });
    }

    // Bottom continued ratio summary chip when bridged
    if (fromBridge && count === 3 && !state.kTagged) {
      const ratioExpr = `$${fmt(bars[0].parts, 0)} : ${fmt(bars[1].parts, 0)} : ${fmt(bars[2].parts, 0)}$`;
      addChip({
        id: 'ratio-summary',
        x: 320,
        y: 268,
        content: ratioExpr,
        tone: 'good',
      });
    }
  };

  const renderPercentScaleScene = (ctx) => {
    const { state, mainLayer, fgLayer, addChip, registerTarget } = ctx;
    const baseBar = state.bars[0] ?? parseBarItem({ id: 'base', label: '原价', parts: 100, tone: 'blue', role: 'base' }, 0);
    const targetBar = state.bars[1] ?? parseBarItem({ id: 'target', label: '现价', parts: 100, tone: 'teal', role: 'target' }, 1);

    const x0 = 122;
    const maxTrackW = 408;
    const sp = easeInOut(clamp01(state.scaleProgress));
    const curPct = lerp(state.scaleFromPercent, state.scaleToPercent, sp);
    const maxPct = Math.max(125, curPct + 5, state.scaleToPercent + 5, state.scaleFromPercent + 5);
    const w100 = Math.min(280, (maxTrackW / maxPct) * 100);
    const wCur = Math.max(12, (curPct / 100) * w100);
    const refX = x0 + w100;

    const yBase = 80;
    const yTarget = 186;
    const barH = 44;

    // Vertical Unit "1" (100%) reference line
    fgLayer.append(
      shape('line', {
        class: 'lg-rm-ref-line',
        x1: f1(refX),
        y1: '40',
        x2: f1(refX),
        y2: '248',
      }),
    );
    const showK = state.kTagged && state.kProgress > 0.12;
    addChip({
      id: 'unit-ref',
      x: clamp(refX, 180, 520),
      y: 28,
      content: state.unitLabel !== '' ? state.unitLabel : '$100\\%$',
      tone: 'blue',
      variant: 'tag',
    });

    // Top bar: Unit "1" baseline (10 equal 10% ticks)
    drawSegmentedBar(mainLayer, {
      id: baseBar.id,
      x: x0,
      y: yBase,
      w: w100,
      h: barH,
      baseParts: 10,
      subFactor: 1,
      subProgress: 0,
      tone: baseBar.tone,
      registerTarget,
    });
    addChip({ id: baseBar.id, x: 64, y: yBase + barH / 2, content: baseBar.label, tone: baseBar.tone });
    addChip({
      id: `${baseBar.id}-pct`,
      x: clamp(x0 + w100 + 38, 170, 594),
      y: yBase + barH / 2,
      content: showK ? `$${state.kSymbol}$` : `$100\\%$`,
      tone: showK ? 'amber' : baseBar.tone,
      variant: 'tag',
    });

    // Bottom bar: Target percentage bar
    const delta = curPct - 100;
    const targetG = shape('g');
    const tTone = TONE[toneOf(targetBar.tone, 'teal')];

    if (delta >= -0.4) {
      // Base 100% body
      targetG.append(
        shape('rect', {
          class: 'lg-rm-bar-body',
          x: f1(x0),
          y: f1(yTarget),
          width: f1(w100),
          height: f1(barH),
          rx: 7,
          ry: 7,
          fill: tTone.fill,
          stroke: tTone.stroke,
        }),
      );
      // Extension block beyond 100%
      const extW = Math.max(0, wCur - w100);
      if (extW > 2) {
        const gTone = TONE.good;
        targetG.append(
          shape('rect', {
            class: 'lg-rm-bar-body',
            x: f1(refX),
            y: f1(yTarget),
            width: f1(extW),
            height: f1(barH),
            rx: 6,
            ry: 6,
            fill: gTone.fill,
            stroke: gTone.stroke,
          }),
        );
        // Dimension brace above extension
        const braceD = hBracePath(refX + 2, refX + extW - 2, yTarget - 5, -1, 10);
        if (braceD !== '') {
          fgLayer.append(
            shape('path', {
              class: 'lg-rm-brace-path',
              d: braceD,
              stroke: gTone.stroke,
            }),
          );
        }
        addChip({
          id: 'delta-chip',
          x: clamp(refX + extW / 2, 160, 580),
          y: yTarget - 25,
          content: `$+${fmt(delta, 0)}\\%$`,
          tone: 'good',
          variant: 'tag',
        });
      }
    } else {
      // Solid remaining bar (0..curPct)
      targetG.append(
        shape('rect', {
          class: 'lg-rm-bar-body',
          x: f1(x0),
          y: f1(yTarget),
          width: f1(wCur),
          height: f1(barH),
          rx: 7,
          ry: 7,
          fill: tTone.fill,
          stroke: tTone.stroke,
        }),
      );
      // Dashed cutout ghost block (curPct..100%)
      const cutW = Math.max(2, w100 - wCur);
      targetG.append(
        shape('rect', {
          class: 'lg-rm-bar-ghost',
          x: f1(x0 + wCur),
          y: f1(yTarget + 1),
          width: f1(cutW),
          height: f1(barH - 2),
          rx: 6,
          ry: 6,
        }),
      );
      // Subtle diagonal hatch lines inside cutout
      for (let hx = x0 + wCur + 8; hx < refX - 2; hx += 12) {
        targetG.append(
          shape('line', {
            x1: f1(hx),
            y1: f1(yTarget + 4),
            x2: f1(Math.max(x0 + wCur + 2, hx - 10)),
            y2: f1(yTarget + barH - 4),
            stroke: 'color-mix(in srgb, var(--th-wrong) 36%, transparent)',
            'stroke-width': '1.2',
          }),
        );
      }
      const braceD = hBracePath(x0 + wCur + 2, refX - 2, yTarget - 5, -1, 10);
      if (braceD !== '') {
        fgLayer.append(
          shape('path', {
            class: 'lg-rm-brace-path',
            d: braceD,
            stroke: TONE.wrong.stroke,
          }),
        );
      }
      addChip({
        id: 'delta-chip',
        x: clamp(x0 + wCur + cutW / 2, 160, 580),
        y: yTarget - 25,
        content: `$-${fmt(Math.abs(delta), 0)}\\%$`,
        tone: 'wrong',
        variant: 'tag',
      });
    }

    mainLayer.append(targetG);
    registerTarget(targetBar.id, targetG, null);

    addChip({
      id: targetBar.id,
      x: 64,
      y: yTarget + barH / 2,
      content: targetBar.label,
      tone: targetBar.tone,
    });
    const endX = Math.max(x0 + wCur, refX);
    addChip({
      id: `${targetBar.id}-pct`,
      x: clamp(endX + 40, 170, 594),
      y: yTarget + barH / 2,
      content: showK ? `$${fmt(curPct / 100, 2)}${state.kSymbol}$` : `$${fmt(curPct, 0)}\\%$`,
      tone: showK ? 'amber' : delta > 0.4 ? 'good' : delta < -0.4 ? 'wrong' : targetBar.tone,
      variant: 'tag',
    });
  };

  const renderInverseScaleScene = (ctx) => {
    const { state, mainLayer, fgLayer, addChip, registerTarget, arrowId } = ctx;
    const barDirect = state.bars[0] ?? parseBarItem({ id: 'speed', label: '速度 $v$', parts: 4, tone: 'blue', role: 'direct' }, 0);
    const barInv = state.bars[1] ?? parseBarItem({ id: 'time', label: '时间 $t$', parts: 5, tone: 'amber', role: 'inverse' }, 1);

    const x0 = 122;
    const maxTrackW = 394;
    const sp = easeInOut(clamp01(state.scaleProgress));
    const curFactor = lerp(state.inverseFromFactor, state.inverseFactor, sp);

    const curV = barDirect.baseParts * curFactor;
    const curT = barInv.baseParts / curFactor;
    const maxVal = Math.max(
      barDirect.baseParts * Math.max(1, state.inverseFactor),
      barInv.baseParts * Math.max(1, 1 / state.inverseFactor),
      curV,
      curT,
      1,
    );
    const unitW = Math.min(54, maxTrackW / maxVal);

    const wV0 = barDirect.baseParts * unitW;
    const wV = curV * unitW;
    const wT0 = barInv.baseParts * unitW;
    const wT = curT * unitW;

    const yV = 78;
    const yT = 184;
    const barH = 44;

    // Constant-product header badge
    const prod = barDirect.baseParts * barInv.baseParts;
    addChip({
      id: 'product-pill',
      x: 320,
      y: 28,
      content:
        state.inverseProductLabel !== ''
          ? state.inverseProductLabel
          : `$${fmt(curV, 1)} \\times ${fmt(curT, 1)} = ${fmt(prod, 0)}$`,
      tone: 'good',
    });

    // Ghost baseline outlines so change is unmistakable
    if (Math.abs(curFactor - 1) > 0.01) {
      mainLayer.append(
        shape('rect', {
          x: f1(x0),
          y: f1(yV),
          width: f1(wV0),
          height: f1(barH),
          rx: 7,
          fill: 'none',
          stroke: 'color-mix(in srgb, var(--th-accent) 44%, transparent)',
          'stroke-width': '1.6',
          'stroke-dasharray': '5 3.5',
        }),
      );
      mainLayer.append(
        shape('rect', {
          x: f1(x0),
          y: f1(yT),
          width: f1(wT0),
          height: f1(barH),
          rx: 7,
          fill: 'none',
          stroke: 'color-mix(in srgb, var(--th-alert) 55%, transparent)',
          'stroke-width': '1.6',
          'stroke-dasharray': '5 3.5',
        }),
      );
    }

    drawSegmentedBar(mainLayer, {
      id: barDirect.id,
      x: x0,
      y: yV,
      w: wV,
      h: barH,
      baseParts: Math.max(1, Math.round(curV)),
      subFactor: 1,
      subProgress: 0,
      tone: barDirect.tone,
      registerTarget,
    });
    drawSegmentedBar(mainLayer, {
      id: barInv.id,
      x: x0,
      y: yT,
      w: wT,
      h: barH,
      baseParts: Math.max(1, Math.round(curT)),
      subFactor: 1,
      subProgress: 0,
      tone: barInv.tone,
      registerTarget,
    });

    // Opposing directional change arrows
    if (Math.abs(curFactor - 1) > 0.02) {
      const growing = curFactor > 1;
      fgLayer.append(
        shape('line', {
          x1: f1(x0 + wV0),
          y1: f1(yV - 10),
          x2: f1(x0 + wV),
          y2: f1(yV - 10),
          stroke: TONE.good.stroke,
          'stroke-width': '2.2',
          'marker-end': `url(#${arrowId('good')})`,
        }),
      );
      fgLayer.append(
        shape('line', {
          x1: f1(x0 + wT0),
          y1: f1(yT - 10),
          x2: f1(x0 + wT),
          y2: f1(yT - 10),
          stroke: TONE.wrong.stroke,
          'stroke-width': '2.2',
          'marker-end': `url(#${arrowId('wrong')})`,
        }),
      );
      addChip({
        x: clamp(x0 + (wV0 + wV) / 2, 168, 540),
        y: yV - 24,
        content: growing ? `$\\times ${fmt(curFactor, 2)}$` : `$\\div ${fmt(1 / curFactor, 2)}$`,
        tone: 'good',
        variant: 'tag',
      });
      addChip({
        x: clamp(x0 + (wT0 + wT) / 2, 168, 540),
        y: yT - 24,
        content: growing ? `$\\div ${fmt(curFactor, 2)}$` : `$\\times ${fmt(1 / curFactor, 2)}$`,
        tone: 'wrong',
        variant: 'tag',
      });
    }

    addChip({ id: barDirect.id, x: 64, y: yV + barH / 2, content: barDirect.label, tone: barDirect.tone });
    addChip({ id: barInv.id, x: 64, y: yT + barH / 2, content: barInv.label, tone: barInv.tone });
    addChip({
      x: clamp(x0 + Math.max(wV, wV0) + 38, 175, 594),
      y: yV + barH / 2,
      content: `$${fmt(curV, 1)}$`,
      tone: barDirect.tone,
      variant: 'tag',
    });
    addChip({
      x: clamp(x0 + Math.max(wT, wT0) + 38, 175, 594),
      y: yT + barH / 2,
      content: `$${fmt(curT, 1)}$`,
      tone: barInv.tone,
      variant: 'tag',
    });
  };

  /* ==================== Beaker Rendering Helpers ==================== */

  const beakerPctText = (solute, total, hidePercent, showFraction) => {
    if (hidePercent) return '浓度 $?$';
    if (total <= 0) return '$0\\%$';
    const pct = (solute / total) * 100;
    const pctStr = `$${fmt(pct, pct % 1 === 0 ? 0 : 1)}\\%$`;
    if (showFraction) return `$\\frac{${fmt(solute, 0)}}{${fmt(total, 0)}} = ${fmt(pct, 1)}\\%$`;
    return pctStr;
  };

  const drawSingleBeakerSvg = (ctx, spec) => {
    const {
      beaker,
      cx,
      topY,
      bottomY,
      width,
      tiltDeg = 0,
      wavePhase = 0,
      waveAmp = 0,
      hidePercent,
      showFraction,
      soluteName,
      solutionName,
      unit,
      dimmedEmpty = false,
    } = spec;
    const { mainLayer, fgLayer, addChip, registerTarget, uid } = ctx;

    const xL = cx - width / 2;
    const xR = cx + width / 2;
    const h = bottomY - topY;
    const padX = 5;
    const innerL = xL + padX;
    const innerR = xR - padX;
    const innerW = innerR - innerL;
    const innerBottom = bottomY - 4;
    const innerH = h - 14;
    const cap = Math.max(beaker.capacity, beaker.total, 1);

    const g = shape('g', {
      opacity: dimmedEmpty ? '0.52' : '1',
      ...(Math.abs(tiltDeg) > 0.05
        ? { transform: `rotate(${f1(tiltDeg)} ${f1(xR + 4)} ${f1(topY + 4)})` }
        : {}),
    });

    // Clip path for interior liquid matching rounded glass bottom
    const clipId = `lg-rm-${uid}-clip-${beaker.id}`;
    const defs = shape('defs');
    const cp = shape('clipPath', { id: clipId });
    cp.append(
      shape('path', {
        d: `M ${f1(innerL)} ${f1(topY + 6)} L ${f1(innerL)} ${f1(innerBottom - 10)} Q ${f1(innerL)} ${f1(innerBottom)} ${f1(innerL + 10)} ${f1(innerBottom)} L ${f1(innerR - 10)} ${f1(innerBottom)} Q ${f1(innerR)} ${f1(innerBottom)} ${f1(innerR)} ${f1(innerBottom - 10)} L ${f1(innerR)} ${f1(topY + 6)} Z`,
      }),
    );
    defs.append(cp);
    g.append(defs);

    // Glass body backdrop
    const glassPath = `M ${f1(xL - 5)} ${f1(topY)} L ${f1(xL)} ${f1(topY + 7)} L ${f1(xL)} ${f1(bottomY - 12)} Q ${f1(xL)} ${f1(bottomY)} ${f1(xL + 12)} ${f1(bottomY)} L ${f1(xR - 12)} ${f1(bottomY)} Q ${f1(xR)} ${f1(bottomY)} ${f1(xR)} ${f1(bottomY - 12)} L ${f1(xR)} ${f1(topY + 7)} L ${f1(xR + 7)} ${f1(topY - 2)}`;
    g.append(
      shape('path', {
        class: 'lg-rm-beaker-glass',
        d: glassPath,
      }),
    );

    // Liquid layers inside clip path
    const liqGroup = shape('g', { 'clip-path': `url(#${clipId})` });
    const totalRatio = clamp01(beaker.total / cap);
    const totalH = beaker.total > 0 ? Math.max(10, totalRatio * innerH) : 0;
    const surfaceY = innerBottom - totalH;

    if (totalH > 0.5) {
      // Proportional bottom solute band (with min visual thickness when solute > 0)
      const rawSoluteH = beaker.solute > 0 ? (beaker.solute / cap) * innerH : 0;
      const soluteH =
        beaker.solute > 0 ? Math.min(totalH - 2, Math.max(8, rawSoluteH)) : 0;
      const soluteTopY = innerBottom - soluteH;

      // Upper solvent layer with gentle animated meniscus wave
      const waveY = (dx) =>
        surfaceY +
        (waveAmp > 0.05 ? Math.sin(wavePhase + dx * 0.09) * waveAmp : 0);
      const pts = [];
      const steps = 10;
      for (let i = 0; i <= steps; i += 1) {
        const px = innerL + (i / steps) * innerW;
        pts.push(`${i === 0 ? 'M' : 'L'} ${f1(px)} ${f1(waveY(px - innerL))}`);
      }
      const solventPath = `${pts.join(' ')} L ${f1(innerR)} ${f1(innerBottom)} L ${f1(innerL)} ${f1(innerBottom)} Z`;
      liqGroup.append(
        shape('path', {
          class: 'lg-rm-liquid-solvent',
          d: solventPath,
        }),
      );

      // Bottom solute crystal/band layer
      if (soluteH > 0.5) {
        liqGroup.append(
          shape('rect', {
            class: 'lg-rm-liquid-solute',
            x: f1(innerL),
            y: f1(soluteTopY),
            width: f1(innerW),
            height: f1(soluteH + 2),
          }),
        );
        // Subtle crystalline diamond granules settled along the bottom layer
        const grainCount = Math.min(7, Math.max(3, Math.round(innerW / 20)));
        for (let i = 0; i < grainCount; i += 1) {
          const gx = innerL + ((i + 0.5) / grainCount) * innerW;
          const gy = innerBottom - Math.min(soluteH * 0.45, 7) - (i % 2) * 2.2;
          liqGroup.append(
            shape('polygon', {
              class: 'lg-rm-crystal',
              points: `${f1(gx)},${f1(gy - 3)} ${f1(gx + 3)},${f1(gy)} ${f1(gx)},${f1(gy + 3)} ${f1(gx - 3)},${f1(gy)}`,
              opacity: '0.62',
            }),
          );
        }
        // Separation hairline between solute layer and solvent layer
        liqGroup.append(
          shape('line', {
            class: 'lg-rm-liquid-solute-sep',
            x1: f1(innerL + 2),
            y1: f1(soluteTopY),
            x2: f1(innerR - 2),
            y2: f1(soluteTopY),
          }),
        );
      }

      // Crisp top meniscus highlight
      liqGroup.append(
        shape('path', {
          class: 'lg-rm-meniscus',
          d: pts.join(' '),
        }),
      );
    }
    g.append(liqGroup);

    // Graduated volume ticks along right interior wall
    for (let tIdx = 1; tIdx <= 4; tIdx += 1) {
      const frac = tIdx / 4;
      const ty = innerBottom - frac * innerH;
      const tickLen = tIdx % 2 === 0 ? 11 : 6;
      g.append(
        shape('line', {
          class: 'lg-rm-tick-line',
          x1: f1(innerR - tickLen),
          y1: f1(ty),
          x2: f1(innerR - 1),
          y2: f1(ty),
        }),
      );
      if (tIdx % 2 === 0 && width >= 100) {
        const tl = shape('text', {
          class: 'lg-rm-tick-label',
          x: f1(innerR - tickLen - 3),
          y: f1(ty + 3),
          'text-anchor': 'end',
        });
        tl.textContent = fmt(cap * frac, 0);
        g.append(tl);
      }
    }

    // Glass specular highlight streak on left wall
    g.append(
      shape('rect', {
        class: 'lg-rm-beaker-sheen',
        x: f1(xL + 7),
        y: f1(topY + 14),
        width: '5',
        height: f1(Math.max(16, h - 32)),
        rx: '2.5',
      }),
    );

    // Rim outline on top
    g.append(
      shape('path', {
        class: 'lg-rm-beaker-rim',
        d: glassPath,
      }),
    );

    mainLayer.append(g);
    registerTarget(beaker.id, g, null);

    // Concentration badge above beaker (honoring hidePercent anti-spoiler!)
    const pctChipContent = beakerPctText(beaker.solute, beaker.total, hidePercent, showFraction);
    if (beaker.total > 0 || !dimmedEmpty) {
      addChip({
        id: `${beaker.id}-pct`,
        x: cx,
        y: Math.max(22, topY - 18),
        content: pctChipContent,
        tone: hidePercent ? 'amber' : beaker.tone,
        variant: hidePercent ? 'mystery' : 'tag',
      });
    }

    // Bottom beaker name & solute/total readout
    const sName = beaker.soluteName || soluteName;
    const u = beaker.unit || unit;
    addChip({
      id: beaker.id,
      x: cx,
      y: bottomY + 18,
      content: beaker.label,
      tone: beaker.tone,
    });
    addChip({
      x: cx,
      y: bottomY + 40,
      content: `${sName} $${fmt(beaker.solute, 0)}${u} / $${fmt(beaker.total, 0)}${u}`,
      variant: 'meta',
    });

    return { cx, topY, bottomY, xL, xR, surfaceY, innerBottom, innerH };
  };

  const renderSingleBeakerTelemetry = (ctx, beaker, geom) => {
    const { state, mainLayer, fgLayer, addChip } = ctx;
    const panelX = 392;
    const panelY = 42;
    const panelW = 224;
    const panelH = 204;

    mainLayer.append(
      shape('rect', {
        class: 'lg-rm-gauge-panel',
        x: f1(panelX),
        y: f1(panelY),
        width: f1(panelW),
        height: f1(panelH),
        rx: '14',
      }),
    );

    // Vertical proportional gauge column inside telemetry panel
    const gx = panelX + 20;
    const gy = geom.topY + 6;
    const gw = 16;
    const gh = geom.bottomY - geom.topY - 10;
    const cap = Math.max(beaker.capacity, beaker.total, 1);
    const totH = clamp01(beaker.total / cap) * gh;
    const solH = beaker.solute > 0 ? Math.min(totH, Math.max(7, (beaker.solute / cap) * gh)) : 0;

    mainLayer.append(
      shape('rect', {
        class: 'lg-rm-gauge-track',
        x: f1(gx),
        y: f1(gy),
        width: f1(gw),
        height: f1(gh),
        rx: '8',
      }),
    );
    if (totH > 0.5) {
      mainLayer.append(
        shape('rect', {
          class: 'lg-rm-liquid-solvent',
          x: f1(gx + 1),
          y: f1(gy + gh - totH),
          width: f1(gw - 2),
          height: f1(totH),
          rx: '7',
        }),
      );
    }
    if (solH > 0.5) {
      mainLayer.append(
        shape('rect', {
          class: 'lg-rm-liquid-solute',
          x: f1(gx + 1),
          y: f1(gy + gh - solH),
          width: f1(gw - 2),
          height: f1(solH),
          rx: '6',
        }),
      );
    }

    // Horizontal dotted level pointer connecting beaker surface to gauge
    if (beaker.total > 0) {
      fgLayer.append(
        shape('line', {
          x1: f1(geom.xR + 6),
          y1: f1(geom.surfaceY),
          x2: f1(gx - 4),
          y2: f1(gy + gh - totH),
          stroke: 'color-mix(in srgb, var(--th-accent) 55%, transparent)',
          'stroke-width': '1.4',
          'stroke-dasharray': '4 3',
        }),
      );
    }

    const sName = beaker.soluteName || state.soluteName;
    const wName = beaker.solventName || state.solventName;
    const solName = beaker.solutionName || state.solutionName;
    const u = beaker.unit || state.unit;
    const solvent = Math.max(0, beaker.total - beaker.solute);
    const infoX = panelX + 128;

    addChip({
      id: 'gauge-solute',
      x: infoX,
      y: panelY + 34,
      content: `${sName}：$${fmt(beaker.solute, 0)}\\text{ ${u}}$`,
      tone: 'amber',
      variant: 'tag',
    });
    addChip({
      id: 'gauge-solvent',
      x: infoX,
      y: panelY + 78,
      content: `${wName}：$${fmt(solvent, 0)}\\text{ ${u}}$`,
      tone: 'blue',
      variant: 'tag',
    });
    addChip({
      id: 'gauge-total',
      x: infoX,
      y: panelY + 122,
      content: `${solName}：$${fmt(beaker.total, 0)}\\text{ ${u}}$`,
      tone: 'ink',
      variant: 'tag',
    });
    addChip({
      id: 'gauge-conc',
      x: infoX,
      y: panelY + 170,
      content: state.hidePercent
        ? '浓度：$?$'
        : `浓度：${beakerPctText(beaker.solute, beaker.total, false, state.showFraction)}`,
      tone: state.hidePercent ? 'amber' : 'good',
      variant: state.hidePercent ? 'mystery' : 'tag',
    });
  };

  const renderPourEffects = (ctx, geoms) => {
    const { state, fgLayer, addChip } = ctx;
    const anim = state.pourAnim;
    if (anim === null) return;

    const p = clamp01(anim.progress);
    const u = state.unit;

    if (anim.action === 'addSolute') {
      const g = geoms.get(anim.beakerId);
      if (g === undefined) return;
      // Falling golden crystals from above beaker rim into liquid
      if (p < 0.94) {
        const dropCount = 7;
        for (let i = 0; i < dropCount; i += 1) {
          const localP = (p * 2.2 + i * 0.16) % 1;
          const dx = Math.sin(i * 2.3) * 18;
          const cy = lerp(g.topY - 26, g.innerBottom - 12, localP * localP);
          const alpha = localP < 0.85 ? 0.92 : (1 - localP) * 6;
          fgLayer.append(
            shape('polygon', {
              class: 'lg-rm-crystal',
              points: `${f1(g.cx + dx)},${f1(cy - 4)} ${f1(g.cx + dx + 3.8)},${f1(cy)} ${f1(g.cx + dx)},${f1(cy + 4)} ${f1(g.cx + dx - 3.8)},${f1(cy)}`,
              opacity: f1(clamp01(alpha)),
            }),
          );
        }
        addChip({
          x: g.cx + 58,
          y: Math.max(24, g.topY - 12),
          content: `$+${fmt(anim.amount, 0)}${u}$ ${state.soluteName}`,
          tone: 'amber',
          variant: 'tag',
        });
      }
    } else if (anim.action === 'addSolvent') {
      const g = geoms.get(anim.beakerId);
      if (g === undefined) return;
      if (p < 0.95) {
        const streamTopY = g.topY - 28;
        const streamEndY = lerp(streamTopY, g.surfaceY + 4, clamp01(p * 6));
        const streamW = lerp(7.5, 4.5, p);
        fgLayer.append(
          shape('path', {
            class: 'lg-rm-pour-stream lg-rm-pour-stream-water',
            d: `M ${f1(g.cx + 26)} ${f1(streamTopY)} Q ${f1(g.cx + 2)} ${f1(streamTopY + 12)} ${f1(g.cx)} ${f1(streamEndY)}`,
            'stroke-width': f1(streamW),
            opacity: f1(p > 0.85 ? (0.95 - p) * 10 : 0.85),
          }),
        );
        addChip({
          x: g.cx + 66,
          y: Math.max(24, g.topY - 12),
          content: `$+${fmt(anim.amount, 0)}${u}$ ${state.solventName}`,
          tone: 'blue',
          variant: 'tag',
        });
      }
    } else if (anim.action === 'mix') {
      const toGeom = geoms.get(anim.toId);
      const activeFromId = p < 0.5 ? anim.fromIds[0] : anim.fromIds[1];
      const fromGeom = activeFromId !== undefined ? geoms.get(activeFromId) : undefined;
      if (toGeom === undefined || fromGeom === undefined) return;
      const phaseP = p < 0.5 ? p / 0.5 : (p - 0.5) / 0.44;
      if (phaseP > 0.08 && phaseP < 0.92) {
        const sx = fromGeom.xR + 6;
        const sy = fromGeom.topY + 4;
        const ex = toGeom.cx - 8;
        const ey = toGeom.surfaceY + 2;
        const ctrlX = (sx + ex) / 2 + 16;
        const ctrlY = Math.min(sy, toGeom.topY) - 24;
        fgLayer.append(
          shape('path', {
            class: 'lg-rm-pour-stream lg-rm-pour-stream-mix',
            d: `M ${f1(sx)} ${f1(sy)} Q ${f1(ctrlX)} ${f1(ctrlY)} ${f1(ex)} ${f1(ey)}`,
            'stroke-width': '6',
            opacity: '0.82',
          }),
        );
        // Animated droplet beads traveling along the Bezier pour arc
        for (let i = 0; i < 3; i += 1) {
          const dt = (phaseP * 3 + i * 0.33) % 1;
          const bx = quad(sx, ctrlX, ex, dt);
          const by = quad(sy, ctrlY, ey, dt);
          fgLayer.append(
            shape('circle', {
              cx: f1(bx),
              cy: f1(by),
              r: '3.2',
              fill: 'var(--th-alert)',
              opacity: '0.85',
            }),
          );
        }
      }
    }
  };

  const renderBeakerScene = (ctx) => {
    const { state, mainLayer, addChip } = ctx;
    const beakers = state.beakers;
    if (beakers.length === 0) return;

    // Subtle lab bench horizon line
    mainLayer.append(
      shape('line', {
        class: 'lg-rm-bench-line',
        x1: '30',
        y1: '228',
        x2: '610',
        y2: '228',
      }),
    );

    const anim = state.pourAnim;
    const geoms = new Map();

    if (beakers.length === 1) {
      const b = beakers[0];
      const waveAmp = anim !== null && anim.beakerId === b.id ? 2.6 : 0;
      const wavePhase = anim !== null ? anim.progress * 26 : 0;
      const geom = drawSingleBeakerSvg(ctx, {
        beaker: b,
        cx: 222,
        topY: 56,
        bottomY: 226,
        width: 158,
        waveAmp,
        wavePhase,
        hidePercent: state.hidePercent,
        showFraction: state.showFraction,
        soluteName: state.soluteName,
        solutionName: state.solutionName,
        unit: state.unit,
      });
      geoms.set(b.id, geom);
      renderSingleBeakerTelemetry(ctx, b, geom);
    } else if (beakers.length === 2) {
      const xs = [184, 456];
      beakers.forEach((b, idx) => {
        const waveAmp = anim !== null && anim.beakerId === b.id ? 2.4 : 0;
        const wavePhase = anim !== null ? anim.progress * 24 : 0;
        const geom = drawSingleBeakerSvg(ctx, {
          beaker: b,
          cx: xs[idx],
          topY: 62,
          bottomY: 226,
          width: 146,
          waveAmp,
          wavePhase,
          hidePercent: state.hidePercent,
          showFraction: state.showFraction,
          soluteName: state.soluteName,
          solutionName: state.solutionName,
          unit: state.unit,
        });
        geoms.set(b.id, geom);
      });
      if (state.compareLabel !== '') {
        addChip({
          id: 'compare',
          x: 320,
          y: 144,
          content: state.compareLabel,
          tone: 'amber',
        });
      }
    } else {
      // 3-beaker mix layout: Source A + Source B -> Combined Target C
      const specs = [
        { cx: 108, width: 102, topY: 80, bottomY: 226 },
        { cx: 266, width: 102, topY: 80, bottomY: 226 },
        { cx: 486, width: 148, topY: 54, bottomY: 226 },
      ];
      const plusEl = shape('text', { class: 'lg-rm-op-symbol', x: '187', y: '154' });
      plusEl.textContent = '+';
      const arrowEl = shape('text', { class: 'lg-rm-op-symbol', x: '362', y: '154' });
      arrowEl.textContent = '→';
      mainLayer.append(plusEl, arrowEl);

      beakers.slice(0, 3).forEach((b, idx) => {
        const sp = specs[idx];
        let tiltDeg = 0;
        let waveAmp = 0;
        let wavePhase = 0;
        if (anim !== null && anim.action === 'mix') {
          const p = anim.progress;
          if (b.id === anim.fromIds[0] && p < 0.52) {
            tiltDeg = Math.sin(clamp01(p / 0.5) * Math.PI) * 18;
          } else if (b.id === anim.fromIds[1] && p >= 0.48 && p < 0.96) {
            tiltDeg = Math.sin(clamp01((p - 0.5) / 0.44) * Math.PI) * 18;
          } else if (b.id === anim.toId) {
            waveAmp = p < 0.94 ? 2.8 : 0;
            wavePhase = p * 32;
          }
        }
        const geom = drawSingleBeakerSvg(ctx, {
          beaker: b,
          cx: sp.cx,
          topY: sp.topY,
          bottomY: sp.bottomY,
          width: sp.width,
          tiltDeg,
          waveAmp,
          wavePhase,
          hidePercent: state.hidePercent,
          showFraction: state.showFraction,
          soluteName: state.soluteName,
          solutionName: state.solutionName,
          unit: state.unit,
          dimmedEmpty: b.drained && b.total <= 0.01,
        });
        geoms.set(b.id, geom);
      });
    }

    renderPourEffects(ctx, geoms);
  };

  /* ==================== Main Component Class ==================== */

  class RatioModel extends LessonComponents.Base {
    uid;
    practiceMode;
    state;
    root;
    headEl;
    headLeftEl;
    titleEl;
    badgeEl;
    readoutEl;
    svgEl;
    bgLayer;
    mainLayer;
    fgLayer;
    chipsEl;
    captionEl;
    call;
    viewLimits = null;
    rafId = null;
    timers = [];
    animToken = 0;
    animResolve = null;
    idElements = new Map();
    chipElements = new Map();
    lastTitle = null;
    lastBadge = null;
    lastReadoutKey = null;
    lastCaptionKey = null;

    constructor(holder, input, env) {
      super();
      this.uid = ++instanceCounter;
      this.practiceMode =
        record(env)['mode'] === 'practice' || record(input)['mode'] === 'practice';
      this.state = parseStateInto(defaultState(), input, false);

      this.root = element('section', 'lg-rm');
      this.root.setAttribute('aria-label', '比例条与烧杯浓度板');
      this.root.dataset['mode'] = this.practiceMode ? 'practice' : 'lecture';

      this.headEl = element('header', 'lg-rm-head');
      this.headLeftEl = element('div', 'lg-rm-head-left');
      this.titleEl = element('span', 'lg-rm-title');
      this.badgeEl = element('span', 'lg-rm-badge');
      this.readoutEl = element('div', 'lg-rm-readout');
      this.headLeftEl.append(this.titleEl, this.badgeEl);
      this.headEl.append(this.headLeftEl, this.readoutEl);

      const stageEl = element('div', 'lg-rm-stage');
      const canvasEl = element('div', 'lg-rm-canvas');
      this.svgEl = shape('svg', {
        class: 'lg-rm-svg',
        viewBox: `0 0 ${VW} ${VH}`,
        preserveAspectRatio: 'xMidYMid meet',
        role: 'img',
        'aria-label': '比例与浓度图示',
      });
      this.chipsEl = element('div', 'lg-rm-chips');
      canvasEl.append(this.svgEl, this.chipsEl);
      stageEl.append(canvasEl);

      this.captionEl = element('div', 'lg-rm-caption');
      this.root.append(this.headEl, stageEl, this.captionEl);

      const defsEl = arrowDefs(
        Object.entries(TONE).map(([k, v]) => [this.arrowId(k), v.stroke]),
        { width: 6, height: 6, refX: 7.5, refY: 5 },
      );
      this.bgLayer = shape('g', { class: 'lg-rm-layer-bg' });
      this.mainLayer = shape('g', { class: 'lg-rm-layer-main' });
      this.fgLayer = shape('g', { class: 'lg-rm-layer-fg' });
      this.svgEl.append(defsEl, this.bgLayer, this.mainLayer, this.fgLayer);
      this.drawGrid();

      TeachPaper.mount(holder, this.root);
      this.call = this.buildCommands();
      this.render();
    }

    buildCommands() {
      return TeachPaper.commands('ratio-model', {
        'ratio.load': (v) => this.cmdLoad(v),
        'ratio.set': (v) => this.cmdSet(v),
        'ratio.bridge': (v, hurry) => this.cmdBridge(v, hurry),
        'ratio.scaleBar': (v, hurry) => this.cmdScaleBar(v, hurry),
        'ratio.tagK': (v, hurry) => this.cmdTagK(v, hurry),
        'ratio.pour': (v, hurry) => this.cmdPour(v, hurry),
        'point.highlight': (v) => this.cmdHighlight(v),
        'point.spotlight': (v) => this.cmdSpotlight(v),
        'point.clear': () => this.cmdClearPoint(),
        'positions.rect': (v) => this.cmdRect(v),
      });
    }

    arrowId(toneKey) {
      return `lg-rm-${this.uid}-arr-${toneKey}`;
    }

    drawGrid() {
      this.bgLayer.replaceChildren();
      for (let x = 32; x < VW; x += 32) {
        this.bgLayer.append(
          shape('line', { class: 'lg-rm-grid-line', x1: x, y1: 0, x2: x, y2: VH }),
        );
      }
      for (let y = 32; y < VH; y += 32) {
        this.bgLayer.append(
          shape('line', { class: 'lg-rm-grid-line', x1: 0, y1: y, x2: VW, y2: y }),
        );
      }
    }

    stop() {
      this.animToken += 1;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      for (const timer of this.timers.splice(0)) clearTimeout(timer);
      delete this.root.dataset['animating'];
      if (this.animResolve !== null) {
        const done = this.animResolve;
        this.animResolve = null;
        done();
      }
    }

    // Domain animations NEVER skip for prefers-reduced-motion; only { hurry: true } snaps.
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
      TeachPaper.fitScale(this.root, '--lg-rm-k', this.viewLimits, MIN_K);
      return null;
    }

    getState() {
      const snap = util.clone(this.state);
      snap.pourAnim = null;
      snap.bridgeJustMerged = false;
      return snap;
    }

    setState(snapshot) {
      this.stop();
      this.state = {
        ...defaultState(),
        ...util.clone(record(snapshot)),
        pourAnim: null,
        bridgeJustMerged: false,
      };
      this.render();
    }

    cue(name) {
      if (!this.practiceMode) Sound.cue(name);
    }

    registerTarget(id, svgGroup, chipEl) {
      if (id === '') return;
      if (svgGroup !== null) {
        const boundSvg = this.idElements.get(id) === svgGroup;
        svgGroup.classList.add('lg-rm-item');
        svgGroup.setAttribute('data-id', id);
        if (!boundSvg) svgGroup.addEventListener('click', () => this.onTap(id));
        this.idElements.set(id, svgGroup);
      }
      if (chipEl !== null) {
        const boundChip = this.chipElements.get(id) === chipEl;
        chipEl.dataset['id'] = id;
        if (!boundChip) chipEl.addEventListener('click', () => this.onTap(id));
        this.chipElements.set(id, chipEl);
        if (!this.idElements.has(id)) this.idElements.set(id, chipEl);
      }
    }

    onTap(id) {
      if (this.practiceMode) return;
      this.cue('tick');
      this.emit({ name: 'ratio.tap', id });
    }

    addChip(opts) {
      const chip = element('div', 'lg-rm-chip');
      chip.style.left = `${clamp((opts.x / VW) * 100, 6, 94).toFixed(2)}%`;
      chip.style.top = `${clamp((opts.y / VH) * 100, 7, 94).toFixed(2)}%`;
      if (opts.tone !== undefined) chip.dataset['tone'] = opts.tone;
      if (opts.variant !== undefined) chip.dataset['variant'] = opts.variant;
      if (opts.ghost === true) chip.dataset['ghost'] = 'true';
      if (opts.pop === true) chip.dataset['pop'] = 'true';
      writeMath(chip, opts.content);
      this.chipsEl.append(chip);
      if (opts.id !== undefined) this.registerTarget(opts.id, null, chip);
      return chip;
    }

    writeRichEl(el, content) {
      el.replaceChildren();
      if (content !== undefined && content !== null && content !== '') writeMath(el, content);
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
      this.mainLayer.replaceChildren();
      this.fgLayer.replaceChildren();
      this.chipsEl.replaceChildren();
      this.idElements.clear();
      this.chipElements.clear();

      const ctx = {
        uid: this.uid,
        state: this.state,
        mainLayer: this.mainLayer,
        fgLayer: this.fgLayer,
        arrowId: (tone) => this.arrowId(tone),
        addChip: (opts) => this.addChip(opts),
        registerTarget: (id, svgG, chip) => this.registerTarget(id, svgG, chip),
      };

      if (this.state.kind === 'beaker') {
        renderBeakerScene(ctx);
      } else if (this.state.barMode === 'pairs' && this.state.pairs !== null) {
        renderPairsBridgeScene(ctx);
      } else if (this.state.barMode === 'percent') {
        renderPercentScaleScene(ctx);
      } else if (this.state.barMode === 'inverse') {
        renderInverseScaleScene(ctx);
      } else {
        renderUnifiedBarsScene(ctx, false);
      }

      this.applyPointAnnotations();
      if (this.viewLimits !== null && (!animating || chromeResized)) {
        TeachPaper.fitScale(this.root, '--lg-rm-k', this.viewLimits, MIN_K);
      }
    }

    /* ---------------- Command Handlers ---------------- */

    applyMetaPatch(opts) {
      if (opts['title'] !== undefined) this.state.title = text(opts['title']);
      if (opts['badge'] !== undefined) this.state.badge = text(opts['badge']);
      if (opts['caption'] !== undefined) this.state.caption = opts['caption'];
      if (opts['readout'] !== undefined) this.state.readout = opts['readout'];
      if (opts['readoutTone'] !== undefined)
        this.state.readoutTone = toneOf(opts['readoutTone'], 'blue');
    }

    cmdLoad(value) {
      this.stop();
      this.state = parseStateInto(defaultState(), value, false);
      this.render();
    }

    cmdSet(value) {
      this.stop();
      const rec = record(value);
      const isFull =
        rec['kind'] !== undefined ||
        rec['pairs'] !== undefined ||
        rec['bars'] !== undefined ||
        rec['beakers'] !== undefined;
      this.state = parseStateInto(this.state, rec, !isFull);
      this.render();
    }

    cmdBridge(value, hurry) {
      const opts = record(value);
      if (opts['pairs'] !== undefined) {
        this.state = parseStateInto(this.state, { ...opts, kind: 'bars', merged: false }, false);
      }
      if (this.state.kind !== 'bars' || this.state.pairs === null) return Promise.resolve();
      this.applyMetaPatch(opts);
      const pairs = this.state.pairs;
      this.state.barMode = 'pairs';
      this.state.bridgeStage = 'bridging';
      this.state.bridgeProgress = 0;
      this.state.bridgeJustMerged = false;
      this.state.kTagged = false;
      this.state.kProgress = 0;

      let splitCued = false;
      let mergeCued = false;
      this.cue('move');

      return this.animate(
        numOf(opts['duration'], 1750),
        hurry,
        (rawT) => {
          this.state.bridgeProgress = rawT;
          if (!hurry && !splitCued && rawT >= 0.08) {
            splitCued = true;
            this.cue('split');
          }
          if (!hurry && !mergeCued && rawT >= 0.5) {
            mergeCued = true;
            this.cue('merge');
          }
          this.render(true);
        },
        () => {
          this.state.bridgeStage = 'merged';
          this.state.bridgeProgress = 1;
          this.state.bridgeJustMerged = !hurry;
          this.state.bars = unifiedBarsFromPairs(pairs);
          if (opts['finalReadout'] !== undefined) {
            this.state.readout = opts['finalReadout'];
            if (opts['readoutTone'] === undefined) this.state.readoutTone = 'good';
          }
          this.render();
          this.state.bridgeJustMerged = false;
          if (!hurry) this.cue('pop');
        },
      );
    }

    cmdScaleBar(value, hurry) {
      const opts = record(value);
      const mode =
        text(opts['mode']) ||
        (opts['factor'] !== undefined ? 'inverse' : this.state.barMode === 'inverse' ? 'inverse' : 'percent');

      if (opts['bars'] !== undefined || this.state.kind !== 'bars' || this.state.barMode !== mode) {
        const defaultBars =
          mode === 'inverse'
            ? [
                { id: 'speed', label: '速度 $v$', parts: 4, baseParts: 4, tone: 'blue', role: 'direct' },
                { id: 'time', label: '时间 $t$', parts: 5, baseParts: 5, tone: 'amber', role: 'inverse' },
              ]
            : [
                { id: 'base', label: '原价', parts: 100, percent: 100, tone: 'blue', role: 'base' },
                { id: 'target', label: '现价', parts: 100, percent: 100, tone: 'teal', role: 'target' },
              ];
        this.state = parseStateInto(
          this.state,
          { ...opts, kind: 'bars', barMode: mode, bars: opts['bars'] ?? defaultBars },
          false,
        );
      }
      this.applyMetaPatch(opts);

      if (mode === 'inverse') {
        const fromF =
          opts['fromFactor'] !== undefined
            ? Math.max(0.25, numOf(opts['fromFactor'], 1))
            : this.state.inverseFactor;
        const toF = Math.max(0.25, numOf(opts['factor'], 1.25));
        this.state.inverseFromFactor = fromF;
        this.state.inverseFactor = toF;
        this.state.scaleProgress = 0;
        this.cue('move');

        return this.animate(
          numOf(opts['duration'], 1150),
          hurry,
          (rawT) => {
            this.state.scaleProgress = rawT;
            this.render(true);
          },
          () => {
            this.state.scaleProgress = 1;
            this.state.inverseFromFactor = toF;
            if (opts['finalReadout'] !== undefined) {
              this.state.readout = opts['finalReadout'];
              if (opts['readoutTone'] === undefined) this.state.readoutTone = 'good';
            }
            this.render();
            if (!hurry) this.cue('pop');
          },
        );
      }

      // Unit "1" percentage increase / decrease mode
      const target = this.state.bars[1] ?? this.state.bars[0];
      const fromPct =
        opts['fromPercent'] !== undefined
          ? numOf(opts['fromPercent'], 100)
          : target !== undefined
            ? target.percent
            : this.state.scaleToPercent;
      const deltaPct = numOf(opts['deltaPercent'], 25);
      const toPct =
        opts['toPercent'] !== undefined
          ? Math.max(5, numOf(opts['toPercent'], 100))
          : opts['relative'] === 'current'
            ? Math.max(5, fromPct * (1 + deltaPct / 100))
            : Math.max(5, 100 + deltaPct);

      this.state.scaleFromPercent = fromPct;
      this.state.scaleToPercent = toPct;
      this.state.deltaPercent = toPct - 100;
      this.state.scaleProgress = 0;
      this.cue('move');

      return this.animate(
        numOf(opts['duration'], 1100),
        hurry,
        (rawT) => {
          this.state.scaleProgress = rawT;
          const curPct = lerp(fromPct, toPct, easeInOut(rawT));
          if (target !== undefined) target.percent = curPct;
          this.render(true);
        },
        () => {
          this.state.scaleProgress = 1;
          this.state.scaleFromPercent = toPct;
          if (target !== undefined) target.percent = toPct;
          if (opts['finalReadout'] !== undefined) {
            this.state.readout = opts['finalReadout'];
          }
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    cmdTagK(value, hurry) {
      const opts = record(value);
      if (this.state.kind !== 'bars') return Promise.resolve();
      // If still on unmerged pairs, finalize merge first so k stamps land on unified bars
      if (this.state.barMode === 'pairs' && this.state.pairs !== null && this.state.bridgeStage !== 'merged') {
        this.state.bridgeStage = 'merged';
        this.state.bridgeProgress = 1;
        this.state.bars = unifiedBarsFromPairs(this.state.pairs);
      }
      this.applyMetaPatch(opts);
      this.state.kSymbol = text(opts['symbol']) || this.state.kSymbol || 'k';
      if (opts['labels'] !== undefined && typeof opts['labels'] === 'object') {
        this.state.kLabels = util.clone(record(opts['labels']));
      } else {
        this.state.kLabels = {};
      }
      if (opts['showPerUnit'] !== undefined) this.state.kShowPerUnit = opts['showPerUnit'] !== false;
      if (opts['sumLabel'] !== undefined) this.state.kSumLabel = opts['sumLabel'];

      this.state.kTagged = true;
      this.state.kProgress = 0;
      let popped = 0;

      return this.animate(
        numOf(opts['duration'], 860),
        hurry,
        (rawT) => {
          this.state.kProgress = rawT;
          const step = Math.floor(rawT * Math.max(1, this.state.bars.length));
          if (!hurry && step > popped) {
            popped = step;
            this.cue('pop');
          }
          this.render(true);
        },
        () => {
          this.state.kProgress = 1;
          if (opts['finalReadout'] !== undefined) {
            this.state.readout = opts['finalReadout'];
          }
          this.render();
          if (!hurry) this.cue('merge');
        },
      );
    }

    cmdPour(value, hurry) {
      const opts = record(value);
      if (opts['beakers'] !== undefined || this.state.kind !== 'beaker') {
        this.state = parseStateInto(this.state, { ...opts, kind: 'beaker' }, false);
      }
      if (this.state.beakers.length === 0) return Promise.resolve();
      this.applyMetaPatch(opts);
      if (opts['hidePercent'] !== undefined) this.state.hidePercent = opts['hidePercent'] === true;
      if (opts['revealPercent'] === true) this.state.hidePercent = false;

      const action = text(opts['action']) || (this.state.beakers.length >= 3 ? 'mix' : 'addSolute');

      if (action === 'addSolute' || action === 'addSolvent') {
        const targetId = text(opts['beakerId']) || this.state.beakers[0].id;
        const beaker = this.state.beakers.find((b) => b.id === targetId) ?? this.state.beakers[0];
        const amount = Math.max(1, numOf(opts['amount'], 20));
        const s0 = beaker.solute;
        const t0 = beaker.total;
        const s1 = action === 'addSolute' ? s0 + amount : s0;
        const t1 = t0 + amount;
        if (t1 > beaker.capacity * 0.96) beaker.capacity = Math.ceil((t1 * 1.18) / 20) * 20;

        this.state.pourAnim = { action, beakerId: beaker.id, amount, progress: 0 };
        this.cue('move');

        return this.animate(
          numOf(opts['duration'], 1250),
          hurry,
          (rawT) => {
            const e = easeInOut(rawT);
            beaker.solute = lerp(s0, s1, e);
            beaker.total = lerp(t0, t1, e);
            if (this.state.pourAnim !== null) this.state.pourAnim.progress = rawT;
            this.render(true);
          },
          () => {
            beaker.solute = s1;
            beaker.total = t1;
            this.state.pourAnim = null;
            if (opts['finalReadout'] !== undefined) {
              this.state.readout = opts['finalReadout'];
            }
            this.render();
            if (!hurry) this.cue('pop');
          },
        );
      }

      // action === 'mix': two source beakers pour sequentially into combined beaker
      if (this.state.beakers.length === 2) {
        const [a, b] = this.state.beakers;
        this.state.beakers.push(
          parseBeakerItem(
            {
              id: 'mix',
              label: '混合杯',
              solute: 0,
              total: 0,
              capacity: Math.max(200, Math.ceil(((a.total + b.total) * 1.2) / 20) * 20),
              tone: 'amber',
              role: 'target',
            },
            2,
          ),
        );
      }
      const fromIds = util.list(opts['fromIds']).map(text).filter(Boolean);
      const bA =
        this.state.beakers.find((b) => b.id === (fromIds[0] ?? '')) ?? this.state.beakers[0];
      const bB =
        this.state.beakers.find((b) => b.id === (fromIds[1] ?? '')) ?? this.state.beakers[1];
      const bTo =
        this.state.beakers.find((b) => b.id === text(opts['toId'])) ?? this.state.beakers[2];
      if (!bA || !bB || !bTo) return Promise.resolve();

      // Allow re-running mix cleanly if sources were already drained
      const srcASolute = bA.total > 0 ? bA.solute : bA.initialSolute;
      const srcATotal = bA.total > 0 ? bA.total : bA.initialTotal;
      const srcBSolute = bB.total > 0 ? bB.solute : bB.initialSolute;
      const srcBTotal = bB.total > 0 ? bB.total : bB.initialTotal;
      bA.initialSolute = srcASolute;
      bA.initialTotal = srcATotal;
      bB.initialSolute = srcBSolute;
      bB.initialTotal = srcBTotal;
      bA.drained = false;
      bB.drained = false;

      const finalSolute = srcASolute + srcBSolute;
      const finalTotal = srcATotal + srcBTotal;
      if (finalTotal > bTo.capacity * 0.96) {
        bTo.capacity = Math.ceil((finalTotal * 1.18) / 20) * 20;
      }

      this.state.pourAnim = {
        action: 'mix',
        fromIds: [bA.id, bB.id],
        toId: bTo.id,
        progress: 0,
      };
      let secondCued = false;
      this.cue('move');

      return this.animate(
        numOf(opts['duration'], 1900),
        hurry,
        (rawT) => {
          if (this.state.pourAnim !== null) this.state.pourAnim.progress = rawT;
          const p1 = easeInOut(clamp01(rawT / 0.48));
          const p2 = easeInOut(clamp01((rawT - 0.5) / 0.44));
          if (!hurry && !secondCued && rawT >= 0.5) {
            secondCued = true;
            this.cue('move');
          }
          bA.solute = lerp(srcASolute, 0, p1);
          bA.total = lerp(srcATotal, 0, p1);
          bA.drained = p1 >= 0.99;

          bB.solute = lerp(srcBSolute, 0, p2);
          bB.total = lerp(srcBTotal, 0, p2);
          bB.drained = p2 >= 0.99;

          bTo.solute = lerp(0, srcASolute, p1) + lerp(0, srcBSolute, p2);
          bTo.total = lerp(0, srcATotal, p1) + lerp(0, srcBTotal, p2);

          this.render(true);
        },
        () => {
          bA.solute = 0;
          bA.total = 0;
          bA.drained = true;
          bB.solute = 0;
          bB.total = 0;
          bB.drained = true;
          bTo.solute = finalSolute;
          bTo.total = finalTotal;
          this.state.pourAnim = null;
          if (opts['finalReadout'] !== undefined) {
            this.state.readout = opts['finalReadout'];
            if (opts['readoutTone'] === undefined) this.state.readoutTone = 'good';
          }
          this.render();
          if (!hurry) this.cue('merge');
        },
      );
    }

    extractIds(value) {
      if (Array.isArray(value)) return value.map(text).filter(Boolean);
      if (typeof value === 'string') return value !== '' ? [value] : [];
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

  LessonComponents.register('ratio-model', {
    interfaces: ['ratio', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new RatioModel(holder, input, env),
  });
}
