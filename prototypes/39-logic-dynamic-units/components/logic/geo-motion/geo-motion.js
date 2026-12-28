"use strict";
// GeoMotion (logic/geo-motion): dynamic geometry and motion board supporting
// four unified interactive modes:
//   - angle   : rays/segments/lines, 60fps angle sweep, multi-possibility ghost rays & sectors
//   - splice  : geometric tiles assembling at 60fps + animated equal-edge dimension braces
//   - compare : rope folding surplus/deficit alignment vs reference beam + total gap bracket
//   - track   : straight road/river (with current) or stadium oval loop + 60fps trails & freeze-frames
//
// Interfaces: scene, point, positions.
//   scene.load        load a scene specification (kind: 'angle' | 'splice' | 'compare' | 'track')
//   scene.sweep       60fps ray rotation with live angle readout & multi-possibility ghost rays
//   scene.assemble    60fps slide-and-snap tile assembly animation
//   scene.brace       animated dimension braces + synced equal opposite-edge pulse
//   scene.foldCompare 60fps rope fold/stretch alignment exposing surplus/deficit & gap bracket
//   scene.run         60fps motion along line/loop with live telemetry & multi-moment freeze stamps
//   point.highlight / point.spotlight / point.clear
//   positions.rect    bounding rect of any named element id or board root
// Events: { name: 'scene.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  const VW = 640;
  const VH = 290;
  const MIN_K = 0.65;
  const DEG2RAD = Math.PI / 180;
  const VALID_TONES = new Set(['blue', 'amber', 'teal', 'good', 'wrong', 'ink']);

  const TONE = {
    blue: {
      stroke: 'var(--th-accent)',
      fill: 'color-mix(in srgb, var(--th-accent) 18%, var(--th-sheet-a))',
      glow: 'color-mix(in srgb, var(--th-accent) 26%, transparent)',
      ink: 'var(--th-accent-ink)',
    },
    amber: {
      stroke: 'var(--th-alert)',
      fill: 'color-mix(in srgb, var(--th-alert) 22%, var(--th-sheet-a))',
      glow: 'color-mix(in srgb, var(--th-alert) 28%, transparent)',
      ink: 'var(--th-ink-strong)',
    },
    teal: {
      stroke: 'var(--th-wood-a)',
      fill: 'color-mix(in srgb, var(--th-wood-a) 18%, var(--th-sheet-a))',
      glow: 'color-mix(in srgb, var(--th-wood-a) 26%, transparent)',
      ink: 'var(--th-wood-b)',
    },
    good: {
      stroke: 'var(--th-glass-right)',
      fill: 'color-mix(in srgb, var(--th-glass-right) 18%, var(--th-sheet-a))',
      glow: 'color-mix(in srgb, var(--th-glass-right) 24%, transparent)',
      ink: 'var(--th-glass-right)',
    },
    wrong: {
      stroke: 'var(--th-wrong)',
      fill: 'color-mix(in srgb, var(--th-wrong) 15%, var(--th-sheet-a))',
      glow: 'color-mix(in srgb, var(--th-wrong) 22%, transparent)',
      ink: 'var(--th-wrong)',
    },
    ink: {
      stroke: 'var(--th-ink-strong)',
      fill: 'color-mix(in srgb, var(--th-staff) 13%, var(--th-sheet-a))',
      glow: 'color-mix(in srgb, var(--th-staff) 20%, transparent)',
      ink: 'var(--th-ink-strong)',
    },
  };

  let instanceCounter = 0;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, arrowDefs } = AnimKit;

  const toneOf = (raw, fallback = 'blue') => {
    const s = text(raw);
    return VALID_TONES.has(s) ? s : fallback;
  };

  const numOf = (raw, fallback = 0) => {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };

  const fmtNum = (n, decimals = 1) => {
    const rounded = Number(n.toFixed(decimals));
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** Converts math angle (0=east, 90=north) to SVG coordinates. */
  const polar = (cx, cy, r, deg) => ({
    x: cx + r * Math.cos(deg * DEG2RAD),
    y: cy - r * Math.sin(deg * DEG2RAD),
  });

  /** Builds SVG arc path from angle a1 to a2 (math degrees). */
  const arcPath = (cx, cy, r, a1, a2, closedSector) => {
    const diff = a2 - a1;
    const absDiff = Math.abs(diff);
    if (absDiff < 0.25) return '';
    const clampedDiff = absDiff >= 359.8 ? (diff > 0 ? 359.8 : -359.8) : diff;
    const endDeg = a1 + clampedDiff;
    const p1 = polar(cx, cy, r, a1);
    const p2 = polar(cx, cy, r, endDeg);
    const largeArc = Math.abs(clampedDiff) > 180 ? 1 : 0;
    const sweepFlag = clampedDiff > 0 ? 0 : 1;
    if (closedSector) {
      return `M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 ${largeArc} ${sweepFlag} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} Z`;
    }
    return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 ${largeArc} ${sweepFlag} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  };

  /** Right-angle square corner path between two angles at vertex (cx, cy). */
  const rightAnglePath = (cx, cy, a1, a2, size = 15) => {
    const u1x = Math.cos(a1 * DEG2RAD);
    const u1y = -Math.sin(a1 * DEG2RAD);
    const u2x = Math.cos(a2 * DEG2RAD);
    const u2y = -Math.sin(a2 * DEG2RAD);
    const p1x = cx + size * u1x;
    const p1y = cy + size * u1y;
    const p2x = p1x + size * u2x;
    const p2y = p1y + size * u2y;
    const p3x = cx + size * u2x;
    const p3y = cy + size * u2y;
    return `M ${p1x.toFixed(1)} ${p1y.toFixed(1)} L ${p2x.toFixed(1)} ${p2y.toFixed(1)} L ${p3x.toFixed(1)} ${p3y.toFixed(1)}`;
  };

  /** Curly dimension brace SVG path between (x1,y1) and (x2,y2), bowing toward outward normal (nx,ny). */
  const curlyBracePath = (x1, y1, x2, y2, nx, ny, depth = 12) => {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 6) return '';
    const d = Math.min(depth, len * 0.22);
    const h = d * 0.52;
    const q1x = x1 + dx * 0.14 + nx * h;
    const q1y = y1 + dy * 0.14 + ny * h;
    const c1x = mx - dx * 0.08 + nx * h;
    const c1y = my - dy * 0.08 + ny * h;
    const tipX = mx + nx * d;
    const tipY = my + ny * d;
    const c2x = mx + dx * 0.08 + nx * h;
    const c2y = my + dy * 0.08 + ny * h;
    const q2x = x2 - dx * 0.14 + nx * h;
    const q2y = y2 - dy * 0.14 + ny * h;
    return [
      `M ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      `Q ${(x1 + nx * h).toFixed(1)} ${(y1 + ny * h).toFixed(1)} ${q1x.toFixed(1)} ${q1y.toFixed(1)}`,
      `L ${c1x.toFixed(1)} ${c1y.toFixed(1)}`,
      `Q ${(mx + nx * h).toFixed(1)} ${(my + ny * h).toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
      `Q ${(mx + nx * h).toFixed(1)} ${(my + ny * h).toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)}`,
      `L ${q2x.toFixed(1)} ${q2y.toFixed(1)}`,
      `Q ${(x2 + nx * h).toFixed(1)} ${(y2 + ny * h).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    ].join(' ');
  };

  /** Stadium oval loop geometry centered at (320, 152). */
  const LOOP_CX = 320;
  const LOOP_CY = 152;
  const LOOP_S = 220;
  const LOOP_R = 72;

  /**
   * Maps a normalized fraction [0, 1) around a stadium oval loop (clockwise from
   * top-center start flag) and an outward radial lane offset to { x, y, nx, ny, angleDeg }.
   */
  const loopPoint = (frac, laneOffset = 0) => {
    const r = LOOP_R + laneOffset;
    const halfS = LOOP_S / 2;
    const seg1 = halfS;
    const seg2 = Math.PI * r;
    const seg3 = LOOP_S;
    const seg4 = Math.PI * r;
    const seg5 = halfS;
    const perim = seg1 + seg2 + seg3 + seg4 + seg5;
    const f = ((frac % 1) + 1) % 1;
    let d = f * perim;

    if (d <= seg1) {
      // Top right straight: moving +x
      return { x: LOOP_CX + d, y: LOOP_CY - r, nx: 0, ny: -1, angleDeg: 0 };
    }
    d -= seg1;
    if (d <= seg2) {
      // Right semicircle: angle from -90deg (top) to +90deg (bottom) in SVG coords
      const theta = -Math.PI / 2 + d / r;
      const nx = Math.cos(theta);
      const ny = Math.sin(theta);
      return {
        x: LOOP_CX + halfS + r * nx,
        y: LOOP_CY + r * ny,
        nx,
        ny,
        angleDeg: (theta + Math.PI / 2) / DEG2RAD,
      };
    }
    d -= seg2;
    if (d <= seg3) {
      // Bottom straight: moving -x
      return { x: LOOP_CX + halfS - d, y: LOOP_CY + r, nx: 0, ny: 1, angleDeg: 180 };
    }
    d -= seg3;
    if (d <= seg4) {
      // Left semicircle: angle from +90deg (bottom) to +270deg (top) in SVG coords
      const theta = Math.PI / 2 + d / r;
      const nx = Math.cos(theta);
      const ny = Math.sin(theta);
      return {
        x: LOOP_CX - halfS + r * nx,
        y: LOOP_CY + r * ny,
        nx,
        ny,
        angleDeg: (theta + Math.PI / 2) / DEG2RAD,
      };
    }
    d -= seg4;
    // Top left straight back to top center: moving +x
    return { x: LOOP_CX - halfS + d, y: LOOP_CY - r, nx: 0, ny: -1, angleDeg: 0 };
  };

  /** Stadium oval SVG path at radial offset laneOffset. */
  const loopPath = (laneOffset = 0) => {
    const r = LOOP_R + laneOffset;
    const halfS = LOOP_S / 2;
    const xL = (LOOP_CX - halfS).toFixed(1);
    const xR = (LOOP_CX + halfS).toFixed(1);
    const yT = (LOOP_CY - r).toFixed(1);
    const yB = (LOOP_CY + r).toFixed(1);
    const rf = r.toFixed(1);
    return `M ${xL} ${yT} L ${xR} ${yT} A ${rf} ${rf} 0 0 1 ${xR} ${yB} L ${xL} ${yB} A ${rf} ${rf} 0 0 1 ${xL} ${yT} Z`;
  };

  /** Evaluates continuous mover position at time t with optional startAt and turnAt segments. */
  const evalMover = (mover, t, shapeKind, trackLen) => {
    const startAt = numOf(mover.startAt, 0);
    const startPos = numOf(mover.startPos, 0);
    const baseSpeed = numOf(mover.speed, 0);

    if (t <= startAt) {
      const wrapped = shapeKind === 'loop' ? ((startPos % trackLen) + trackLen) % trackLen : startPos;
      return { rawPos: startPos, pos: wrapped, speed: baseSpeed, waiting: true };
    }

    const segments = [];
    if (Array.isArray(mover.turnAt)) {
      for (const item of mover.turnAt) {
        const rec = record(item);
        segments.push({ t: numOf(rec.t, Infinity), speed: numOf(rec.speed, -baseSpeed) });
      }
      segments.sort((a, b) => a.t - b.t);
    } else if (typeof mover.turnAt === 'number' && Number.isFinite(mover.turnAt)) {
      segments.push({ t: mover.turnAt, speed: -baseSpeed });
    } else if (mover.turnAt && typeof mover.turnAt === 'object') {
      const rec = record(mover.turnAt);
      if (Number.isFinite(Number(rec.t))) {
        segments.push({ t: Number(rec.t), speed: numOf(rec.speed ?? rec.newSpeed, -baseSpeed) });
      }
    }

    let curT = startAt;
    let curSpeed = baseSpeed;
    let rawPos = startPos;
    for (const seg of segments) {
      if (seg.t <= curT) {
        curSpeed = seg.speed;
        continue;
      }
      if (t <= seg.t) break;
      rawPos += (seg.t - curT) * curSpeed;
      curT = seg.t;
      curSpeed = seg.speed;
    }
    rawPos += (t - curT) * curSpeed;

    const pos =
      shapeKind === 'loop'
        ? ((rawPos % trackLen) + trackLen) % trackLen
        : clamp(rawPos, 0, trackLen);
    return { rawPos, pos, speed: curSpeed, waiting: false };
  };

  /** Shortest separation between two track positions. */
  const trackDistance = (p1, p2, shapeKind, trackLen) => {
    const d = Math.abs(p1 - p2);
    if (shapeKind === 'loop') return Math.min(d, Math.abs(trackLen - d));
    return d;
  };

  /** Default empty scene. */
  const defaultState = () => ({
    kind: 'angle',
    title: '',
    badge: '',
    readout: '',
    readoutTone: 'blue',
    caption: '',
    // Mode A: angle
    vertex: { x: 250, y: 218, label: 'O' },
    radius: 158,
    rays: [],
    arcs: [],
    ghosts: [],
    sweepArc: null,
    // Mode B: splice
    pieces: [],
    assembled: true,
    assembleProgress: 1,
    braces: [],
    braceProgress: 1,
    // Mode C: compare
    refLen: 10,
    refLabel: '标准长度',
    unit: '米',
    cases: [],
    folded: false,
    foldProgress: 0,
    activeCase: null,
    showBracket: false,
    gapBracket: null,
    // Mode D: track
    shape: 'line',
    trackLength: 400,
    trackUnit: 'm',
    timeUnit: 's',
    startLabel: 'A',
    endLabel: 'B',
    current: null,
    markers: [],
    movers: [],
    freezes: [],
    tStart: 0,
    tEnd: 10,
    tCur: 0,
    trailStart: 0,
    liveDist: true,
    // Shared annotations
    highlighted: [],
    spotlighted: [],
  });

  const parseSceneInto = (state, raw) => {
    const spec = record(raw);
    const kind = ['angle', 'splice', 'compare', 'track'].includes(text(spec.kind))
      ? text(spec.kind)
      : state.kind;

    const next = defaultState();
    next.kind = kind;
    next.title = text(spec.title);
    next.badge = text(spec.badge);
    next.readout = spec.readout !== undefined && spec.readout !== null ? spec.readout : '';
    next.readoutTone = toneOf(spec.readoutTone, 'blue');
    next.caption = spec.caption !== undefined && spec.caption !== null ? spec.caption : '';

    if (kind === 'angle') {
      const v = record(spec.vertex);
      next.vertex = {
        x: numOf(v.x, 250),
        y: numOf(v.y, 218),
        label: text(v.label) || 'O',
      };
      next.radius = numOf(spec.radius, 156);
      next.rays = util.list(spec.rays).map((item, idx) => {
        const r = record(item);
        return {
          id: text(r.id) || `ray-${idx}`,
          deg: numOf(r.deg, 0),
          label: text(r.label),
          style: ['ray', 'segment', 'line'].includes(text(r.style)) ? text(r.style) : 'ray',
          tone: toneOf(r.tone, idx === 0 ? 'ink' : 'blue'),
          length: r.length !== undefined ? numOf(r.length, next.radius) : next.radius,
          dashed: r.dashed === true,
          fixed: r.fixed === true,
        };
      });
      next.arcs = util.list(spec.arcs).map((item, idx) => {
        const a = record(item);
        return {
          id: text(a.id) || `arc-${idx}`,
          fromDeg: numOf(a.fromDeg, 0),
          toDeg: numOf(a.toDeg, 45),
          radius: numOf(a.radius, 48 + idx * 14),
          label: a.label ?? '',
          tone: toneOf(a.tone, 'blue'),
          rightAngle: a.rightAngle === true,
          fill: a.fill !== false,
          ticks: numOf(a.ticks, 0),
        };
      });
      next.ghosts = util.list(spec.ghosts).map((item, idx) => {
        const g = record(item);
        return {
          id: text(g.id) || `ghost-${idx}`,
          deg: numOf(g.deg, 30),
          label: text(g.label),
          tone: toneOf(g.tone, 'teal'),
          arcFromDeg: g.arcFromDeg !== undefined ? numOf(g.arcFromDeg, 0) : null,
          arcLabel: g.arcLabel ?? '',
          revealed: g.revealed !== false,
          progress: g.revealed !== false ? 1 : 0,
        };
      });
    } else if (kind === 'splice') {
      const rawPieces = util.list(spec.pieces);
      next.pieces = rawPieces.map((item, idx) => {
        const p = record(item);
        return {
          id: text(p.id) || `piece-${idx}`,
          x: numOf(p.x, 0),
          y: numOf(p.y, 0),
          w: Math.max(0.2, numOf(p.w, 1)),
          h: Math.max(0.2, numOf(p.h, 1)),
          startX: p.startX !== undefined ? numOf(p.startX, 0) : null,
          startY: p.startY !== undefined ? numOf(p.startY, 0) : null,
          label: p.label ?? '',
          subLabel: text(p.subLabel),
          tone: toneOf(p.tone, idx % 2 === 0 ? 'blue' : 'teal'),
        };
      });
      next.assembled = spec.assembled !== false;
      next.assembleProgress = next.assembled ? 1 : 0;
      next.braces = util.list(spec.braces).map((item, idx) => {
        const b = record(item);
        return {
          id: text(b.id) || `brace-${idx}`,
          side: ['top', 'bottom', 'left', 'right'].includes(text(b.side)) ? text(b.side) : 'top',
          from: b.from !== undefined ? b.from : 'min',
          to: b.to !== undefined ? b.to : 'max',
          offset: numOf(b.offset, 14),
          label: b.label ?? '',
          tone: toneOf(b.tone, 'blue'),
          equalGroup: text(b.equalGroup),
        };
      });
      next.braceProgress = next.braces.length > 0 ? 1 : 0;
    } else if (kind === 'compare') {
      next.refLen = Math.max(0.5, numOf(spec.refLen, 10));
      next.refLabel = spec.refLabel ?? '参考长度';
      next.unit = text(spec.unit) || '米';
      next.cases = util.list(spec.cases).map((item, idx) => {
        const c = record(item);
        return {
          id: text(c.id) || `case-${idx}`,
          label: text(c.label) || `方案 ${idx + 1}`,
          folds: Math.max(1, Math.round(numOf(c.folds, idx + 2))),
          unitExpr: c.unitExpr ?? '',
          diff: numOf(c.diff, 0),
          diffLabel: c.diffLabel ?? '',
          tone: toneOf(c.tone, idx === 0 ? 'blue' : 'teal'),
        };
      });
      next.folded = spec.folded === true;
      next.foldProgress = next.folded ? 1 : 0;
      next.showBracket = spec.showBracket === true;
      next.gapBracket = spec.gapBracket ? record(spec.gapBracket) : null;
    } else if (kind === 'track') {
      next.shape = text(spec.shape) === 'loop' ? 'loop' : 'line';
      next.trackLength = Math.max(1, numOf(spec.length ?? spec.trackLength, 400));
      next.trackUnit = text(spec.unit ?? spec.trackUnit) || 'm';
      next.timeUnit = text(spec.timeUnit) || 's';
      next.startLabel = text(spec.startLabel) || (next.shape === 'loop' ? '起点 S' : 'A');
      next.endLabel = text(spec.endLabel) || 'B';
      if (spec.current && typeof spec.current === 'object') {
        const c = record(spec.current);
        next.current = {
          dir: numOf(c.dir, 1) < 0 ? -1 : 1,
          label: text(c.label) || '水流方向',
        };
      }
      next.markers = util.list(spec.markers).map((item) => {
        const m = record(item);
        return { pos: numOf(m.pos, 0), label: text(m.label) };
      });
      next.movers = util.list(spec.movers).map((item, idx) => {
        const m = record(item);
        return {
          id: text(m.id) || `mover-${idx}`,
          label: text(m.label) || (idx === 0 ? '甲' : '乙'),
          startPos: numOf(m.startPos, 0),
          speed: numOf(m.speed, 10),
          startAt: numOf(m.startAt, 0),
          turnAt: m.turnAt ?? null,
          lane: m.lane !== undefined ? numOf(m.lane, idx) : idx,
          tone: toneOf(m.tone, idx === 0 ? 'blue' : idx === 1 ? 'amber' : 'teal'),
        };
      });
      next.tStart = numOf(spec.tStart, 0);
      next.tEnd = numOf(spec.tEnd, 10);
      next.tCur = numOf(spec.tCur, next.tStart);
      next.trailStart = next.tStart;
      next.liveDist = spec.liveDist !== false;
      next.freezes = util.list(spec.freezes).map((item, idx) => {
        const f = record(item);
        return {
          id: text(f.id) || `freeze-${idx}`,
          t: numOf(f.t, 0),
          label: f.label ?? '',
          tag: text(f.tag),
          pos: f.pos !== undefined ? numOf(f.pos, 0) : null,
          tone: toneOf(f.tone, 'good'),
          stamped: f.stamped === true || next.tCur >= numOf(f.t, 0) && spec.tCur !== undefined,
        };
      });
    }

    return next;
  };

  class GeoMotion extends LessonComponents.Base {
    constructor(holder, input, env) {
      super();
      this.uid = ++instanceCounter;
      this.holder = holder;
      this.mode = record(env).mode === 'practice' ? 'practice' : 'lecture';
      this.viewLimits = null;
      this.rafId = null;
      this.animResolve = null;
      this.animToken = 0;
      this.currentOffset = 0;
      this.idElements = new Map();
      this.chipElements = new Map();

      this.state = parseSceneInto(defaultState(), input);

      // Build DOM structure
      this.root = element('section', 'lg-gm');
      this.root.setAttribute('aria-label', '动态几何与运动画板');

      this.headEl = element('header', 'lg-gm-head');
      this.headLeftEl = element('div', 'lg-gm-head-left');
      this.titleEl = element('span', 'lg-gm-title');
      this.badgeEl = element('span', 'lg-gm-badge');
      this.readoutEl = element('div', 'lg-gm-readout');
      this.headLeftEl.append(this.titleEl, this.badgeEl);
      this.headEl.append(this.headLeftEl, this.readoutEl);

      this.stageEl = element('div', 'lg-gm-stage');
      this.canvasEl = element('div', 'lg-gm-canvas');
      this.svgEl = shape('svg', {
        class: 'lg-gm-svg',
        viewBox: `0 0 ${VW} ${VH}`,
        preserveAspectRatio: 'xMidYMid meet',
        role: 'img',
        'aria-label': '几何与运动图形',
      });
      this.chipsEl = element('div', 'lg-gm-chips');
      this.canvasEl.append(this.svgEl, this.chipsEl);
      this.stageEl.append(this.canvasEl);

      this.captionEl = element('div', 'lg-gm-caption');
      this.root.append(this.headEl, this.stageEl, this.captionEl);

      // Build reusable SVG defs + layer groups
      this.defsEl = arrowDefs(
        Object.entries(TONE).map(([k, v]) => [this.arrowId(k), v.stroke]),
        { width: 6, height: 6, refX: 7.5, refY: 5 }
      );
      this.bgLayer = shape('g', { class: 'lg-gm-layer-bg' });
      this.ghostLayer = shape('g', { class: 'lg-gm-layer-ghost' });
      this.mainLayer = shape('g', { class: 'lg-gm-layer-main' });
      this.fgLayer = shape('g', { class: 'lg-gm-layer-fg' });
      this.svgEl.append(this.defsEl, this.bgLayer, this.ghostLayer, this.mainLayer, this.fgLayer);

      this.drawGrid();

      TeachPaper.mount(holder, this.root);
      this.dispatch = TeachPaper.commands('geo-motion', {
        'scene.load': (value) => this.cmdLoad(value),
        'scene.sweep': (value, hurry) => this.cmdSweep(value, hurry),
        'scene.assemble': (value, hurry) => this.cmdAssemble(value, hurry),
        'scene.brace': (value, hurry) => this.cmdBrace(value, hurry),
        'scene.foldCompare': (value, hurry) => this.cmdFoldCompare(value, hurry),
        'scene.run': (value, hurry) => this.cmdRun(value, hurry),
        'point.highlight': (value) => this.cmdHighlight(value),
        'point.spotlight': (value) => this.cmdSpotlight(value),
        'point.clear': () => this.cmdClearPoint(),
        'positions.rect': (value) => this.cmdRect(value),
      });

      this.render();
    }

    arrowId(toneKey) {
      return `lg-gm-${this.uid}-arr-${toneKey}`;
    }

    drawGrid() {
      this.bgLayer.replaceChildren();
      const step = 32;
      for (let x = step; x < VW; x += step) {
        this.bgLayer.append(
          shape('line', { class: 'lg-gm-grid-line', x1: x, y1: 0, x2: x, y2: VH })
        );
      }
      for (let y = step; y < VH; y += step) {
        this.bgLayer.append(
          shape('line', { class: 'lg-gm-grid-line', x1: 0, y1: y, x2: VW, y2: y })
        );
      }
    }

    /** Cancels any running 60fps animation and settles its promise cleanly. */
    stop() {
      this.animToken += 1;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.animResolve !== null) {
        const done = this.animResolve;
        this.animResolve = null;
        done();
      }
    }

    /** Runs a 60fps animation loop calling onFrame(rawT) from 0 to 1. */
    animate(durationMs, hurry, onFrame, onDone) {
      this.stop();
      if (hurry || durationMs <= 0) {
        onFrame(1);
        if (onDone) onDone();
        return Promise.resolve();
      }
      const token = this.animToken;
      return new Promise((resolve) => {
        this.animResolve = resolve;
        const start = performance.now();
        const step = (now) => {
          if (token !== this.animToken || !this.root.isConnected) {
            this.rafId = null;
            if (this.animResolve === resolve) this.animResolve = null;
            resolve();
            return;
          }
          const raw = clamp01((now - start) / durationMs);
          onFrame(raw);
          if (raw < 1) {
            this.rafId = requestAnimationFrame(step);
          } else {
            this.rafId = null;
            if (this.animResolve === resolve) this.animResolve = null;
            if (onDone) onDone();
            resolve();
          }
        };
        this.rafId = requestAnimationFrame(step);
      });
    }

    fit(view) {
      this.viewLimits = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-gm-k', this.viewLimits, MIN_K);
      return null;
    }

    call(name, value, context, right) {
      return this.dispatch(name, value, context, right);
    }

    getState() {
      return util.clone(this.state);
    }

    setState(snapshot) {
      this.stop();
      this.state = { ...defaultState(), ...util.clone(record(snapshot)) };
      this.render();
    }

    // ---------- Registration & Tap Helpers ----------

    registerTarget(id, svgGroup, chipEl) {
      if (!id) return;
      if (svgGroup) {
        svgGroup.classList.add('lg-gm-item');
        svgGroup.dataset.id = id;
        svgGroup.addEventListener('click', () => this.onTap(id));
        this.idElements.set(id, svgGroup);
      }
      if (chipEl) {
        chipEl.dataset.id = id;
        chipEl.addEventListener('click', () => this.onTap(id));
        this.chipElements.set(id, chipEl);
        if (!this.idElements.has(id)) this.idElements.set(id, chipEl);
      }
    }

    cue(name) {
      if (this.mode !== 'practice') Sound.cue(name);
    }

    onTap(id) {
      this.cue('tick');
      this.emit({ name: 'scene.tap', id });
    }

    /** Creates a KaTeX-rendered HTML overlay chip aligned to SVG coordinates (x, y). */
    addChip(opts) {
      const chip = element('div', 'lg-gm-chip');
      const leftPct = clamp((opts.x / VW) * 100, 6, 94);
      const topPct = clamp((opts.y / VH) * 100, 8, 92);
      chip.style.left = `${leftPct.toFixed(2)}%`;
      chip.style.top = `${topPct.toFixed(2)}%`;
      if (opts.tone) chip.dataset.tone = opts.tone;
      if (opts.variant) chip.dataset.variant = opts.variant;
      if (opts.ghost) chip.dataset.ghost = 'true';
      if (opts.pop) chip.dataset.pop = 'true';
      writeMath(chip, opts.content);
      this.chipsEl.append(chip);
      if (opts.id) this.registerTarget(opts.id, null, chip);
      return chip;
    }

    syncChrome() {
      const hasTitle = Boolean(this.state.title);
      const hasBadge = Boolean(this.state.badge);
      const hasReadout = this.readoutEl.childNodes.length > 0;
      this.titleEl.style.display = hasTitle ? '' : 'none';
      this.badgeEl.style.display = hasBadge ? '' : 'none';
      this.headLeftEl.style.display = hasTitle || hasBadge ? '' : 'none';
      this.headEl.style.display = hasTitle || hasBadge || hasReadout ? '' : 'none';
      this.headEl.dataset.onlyReadout = !hasTitle && !hasBadge && hasReadout ? 'true' : 'false';
      const hasCaption = this.captionEl.childNodes.length > 0;
      this.captionEl.style.display = hasCaption ? '' : 'none';
    }

    setReadout(content, tone) {
      this.readoutEl.replaceChildren();
      if (tone) this.readoutEl.dataset.tone = tone;
      else delete this.readoutEl.dataset.tone;
      if (content !== undefined && content !== null && content !== '') {
        writeMath(this.readoutEl, content);
      }
      this.syncChrome();
    }

    setCaption(content) {
      this.captionEl.replaceChildren();
      if (content !== undefined && content !== null && content !== '') {
        writeMath(this.captionEl, content);
      }
      this.syncChrome();
    }

    applyPointAnnotations() {
      const hiSet = new Set(this.state.highlighted);
      const spSet = new Set(this.state.spotlighted);
      const hasSpotlight = spSet.size > 0;

      const applyEl = (el, id) => {
        const isHi = hiSet.has(id);
        const isSp = spSet.has(id);
        if (isHi) el.dataset.highlighted = 'true';
        else delete el.dataset.highlighted;
        if (isSp) el.dataset.spotlight = 'true';
        else delete el.dataset.spotlight;
        if (hasSpotlight && !isSp) el.dataset.dimmed = 'true';
        else delete el.dataset.dimmed;
      };

      for (const [id, el] of this.idElements.entries()) applyEl(el, id);
      for (const [id, el] of this.chipElements.entries()) applyEl(el, id);
    }

    // ---------- Header & Dispatch Render ----------

    render() {
      this.titleEl.textContent = this.state.title;
      this.badgeEl.textContent = this.state.badge;
      this.setReadout(this.state.readout, this.state.readoutTone);
      this.setCaption(this.state.caption);
      this.syncChrome();

      this.ghostLayer.replaceChildren();
      this.mainLayer.replaceChildren();
      this.fgLayer.replaceChildren();
      this.chipsEl.replaceChildren();
      this.idElements.clear();
      this.chipElements.clear();

      if (this.state.kind === 'angle') this.renderAngle();
      else if (this.state.kind === 'splice') this.renderSplice();
      else if (this.state.kind === 'compare') this.renderCompare();
      else if (this.state.kind === 'track') this.renderTrack();

      this.applyPointAnnotations();
      if (this.viewLimits !== null) {
        TeachPaper.fitScale(this.root, '--lg-gm-k', this.viewLimits, MIN_K);
      }
    }

    // =========================================================================
    // MODE A: ANGLE (Dynamic rays/segments/lines + 60fps sweep + ghost ranges)
    // =========================================================================

    renderAngle() {
      const { vertex, radius, rays, arcs, ghosts, sweepArc } = this.state;
      const vx = vertex.x;
      const vy = vertex.y;

      // Subtle protractor baseline semicircle guide
      const guideR = Math.min(radius * 0.78, 128);
      this.ghostLayer.append(
        shape('path', {
          class: 'lg-gm-axis-line',
          fill: 'none',
          d: arcPath(vx, vy, guideR, 0, 180, false),
          opacity: '0.42',
        })
      );

      // 1. Static arcs & sectors
      for (const arc of arcs) {
        const pal = TONE[arc.tone] ?? TONE.blue;
        const g = shape('g');
        const span = Math.abs(arc.toDeg - arc.fromDeg);
        const isRight = arc.rightAngle || Math.abs(span - 90) < 0.8;

        if (arc.fill) {
          const dSec = arcPath(vx, vy, arc.radius, arc.fromDeg, arc.toDeg, true);
          if (dSec) g.append(shape('path', { class: 'lg-gm-sector', d: dSec, fill: pal.stroke }));
        }
        if (isRight) {
          g.append(
            shape('path', {
              class: 'lg-gm-right-angle',
              d: rightAnglePath(vx, vy, arc.fromDeg, arc.toDeg, 16),
              stroke: pal.stroke,
            })
          );
        } else {
          const dArc = arcPath(vx, vy, arc.radius, arc.fromDeg, arc.toDeg, false);
          if (dArc) g.append(shape('path', { class: 'lg-gm-arc', d: dArc, stroke: pal.stroke }));
        }

        // Bisector tick marks
        if (arc.ticks > 0) {
          const midDeg = (arc.fromDeg + arc.toDeg) / 2;
          const offsets = arc.ticks === 1 ? [0] : [-4, 4];
          for (const off of offsets) {
            const pA = polar(vx, vy, arc.radius - 5, midDeg + off);
            const pB = polar(vx, vy, arc.radius + 5, midDeg + off);
            g.append(
              shape('line', {
                x1: pA.x.toFixed(1),
                y1: pA.y.toFixed(1),
                x2: pB.x.toFixed(1),
                y2: pB.y.toFixed(1),
                stroke: pal.stroke,
                'stroke-width': '2',
                'stroke-linecap': 'round',
              })
            );
          }
        }

        this.ghostLayer.append(g);
        this.registerTarget(arc.id, g, null);

        if (arc.label !== '') {
          const midDeg = (arc.fromDeg + arc.toDeg) / 2;
          const lp = polar(vx, vy, arc.radius + 20, midDeg);
          this.addChip({ id: arc.id, x: lp.x, y: lp.y, content: arc.label, tone: arc.tone, variant: 'pill' });
        }
      }

      // 2. Dynamic sweep sector (from scene.sweep)
      if (sweepArc) {
        const pal = TONE[sweepArc.tone] ?? TONE.blue;
        const span = Math.abs(sweepArc.toDeg - sweepArc.fromDeg);
        const rSec = sweepArc.radius ?? 76;
        const g = shape('g');
        const dSec = arcPath(vx, vy, rSec, sweepArc.fromDeg, sweepArc.toDeg, true);
        if (dSec) g.append(shape('path', { class: 'lg-gm-sector', d: dSec, fill: pal.stroke }));
        if (Math.abs(span - 90) < 1.0 && sweepArc.rightAngleAt !== false) {
          g.append(
            shape('path', {
              class: 'lg-gm-right-angle',
              d: rightAnglePath(vx, vy, sweepArc.fromDeg, sweepArc.toDeg, 17),
              stroke: pal.stroke,
            })
          );
        } else {
          const dArc = arcPath(vx, vy, rSec, sweepArc.fromDeg, sweepArc.toDeg, false);
          if (dArc) g.append(shape('path', { class: 'lg-gm-arc', d: dArc, stroke: pal.stroke }));
        }
        this.ghostLayer.append(g);

        if (sweepArc.arcLabel && span > 4) {
          const midDeg = (sweepArc.fromDeg + sweepArc.toDeg) / 2;
          const lp = polar(vx, vy, rSec + 18, midDeg);
          const lbl =
            typeof sweepArc.arcLabel === 'string'
              ? sweepArc.arcLabel.replace('{deg}', fmtNum(span, 0))
              : sweepArc.arcLabel;
          this.addChip({ x: lp.x, y: lp.y, content: lbl, tone: sweepArc.tone, variant: 'pill' });
        }
      }

      // 3. Multi-possibility Ghost Rays & Sectors
      for (let i = 0; i < ghosts.length; i++) {
        const gh = ghosts[i];
        if (!gh.revealed) continue;
        const pal = TONE[gh.tone] ?? TONE.teal;
        const g = shape('g');
        const gp = gh.progress !== undefined ? easeOut(clamp01(gh.progress)) : 1;
        const drawDeg =
          gh.arcFromDeg !== null && gp < 0.999 ? lerp(gh.arcFromDeg, gh.deg, gp) : gh.deg;
        const rayScale = gh.arcFromDeg === null && gp < 0.999 ? lerp(0.18, 0.94, gp) : 0.94;
        const tip = polar(vx, vy, radius * rayScale, drawDeg);

        if (gh.arcFromDeg !== null) {
          const rGh = 94 + i * 10;
          const dSec = arcPath(vx, vy, rGh, gh.arcFromDeg, drawDeg, true);
          if (dSec) {
            g.append(
              shape('path', {
                class: 'lg-gm-sector',
                'data-ghost': 'true',
                d: dSec,
                fill: pal.stroke,
              })
            );
          }
          const dArc = arcPath(vx, vy, rGh, gh.arcFromDeg, drawDeg, false);
          if (dArc) {
            g.append(
              shape('path', {
                class: 'lg-gm-arc',
                'data-ghost': 'true',
                d: dArc,
                stroke: pal.stroke,
              })
            );
          }
          if (gh.arcLabel && gp >= 0.45) {
            const midDeg = (gh.arcFromDeg + drawDeg) / 2;
            const ap = polar(vx, vy, rGh + 11, midDeg);
            this.addChip({
              x: ap.x,
              y: ap.y,
              content: gh.arcLabel,
              tone: gh.tone,
              variant: 'pill',
              ghost: true,
            });
          }
        }

        g.append(
          shape('line', {
            class: 'lg-gm-ray-line',
            'data-ghost': 'true',
            x1: vx.toFixed(1),
            y1: vy.toFixed(1),
            x2: tip.x.toFixed(1),
            y2: tip.y.toFixed(1),
            stroke: pal.stroke,
            'marker-end': `url(#${this.arrowId(gh.tone)})`,
          })
        );
        this.ghostLayer.append(g);

        let chip = null;
        if (gh.label && gp >= 0.45) {
          const lp = polar(vx, vy, radius * 0.96 + 22, drawDeg);
          const cosA = Math.cos(drawDeg * DEG2RAD);
          const xNudge = Math.abs(cosA) > 0.15 ? Math.sign(cosA) * 26 : 0;
          chip = this.addChip({
            id: gh.id,
            x: lp.x + xNudge,
            y: lp.y,
            content: gh.label,
            tone: gh.tone,
            variant: 'tag',
            ghost: true,
            pop: gh.justPopped === true,
          });
        }
        this.registerTarget(gh.id, g, chip);
      }

      // 4. Primary Rays / Segments / Lines
      for (const ray of rays) {
        const pal = TONE[ray.tone] ?? TONE.blue;
        const g = shape('g');
        const rayLen = numOf(ray.length, radius);
        const tip = polar(vx, vy, rayLen, ray.deg);

        if (ray.style === 'line') {
          const back = polar(vx, vy, rayLen * 0.72, ray.deg + 180);
          g.append(
            shape('line', {
              class: 'lg-gm-ray-line',
              x1: back.x.toFixed(1),
              y1: back.y.toFixed(1),
              x2: tip.x.toFixed(1),
              y2: tip.y.toFixed(1),
              stroke: pal.stroke,
              'stroke-dasharray': ray.dashed ? '7 5' : '',
              'marker-end': `url(#${this.arrowId(ray.tone)})`,
            })
          );
        } else {
          const attrs = {
            class: 'lg-gm-ray-line',
            x1: vx.toFixed(1),
            y1: vy.toFixed(1),
            x2: tip.x.toFixed(1),
            y2: tip.y.toFixed(1),
            stroke: pal.stroke,
          };
          if (ray.dashed) attrs['stroke-dasharray'] = '7 5';
          if (ray.style === 'ray') attrs['marker-end'] = `url(#${this.arrowId(ray.tone)})`;
          g.append(shape('line', attrs));
          if (ray.style === 'segment') {
            g.append(
              shape('circle', {
                cx: tip.x.toFixed(1),
                cy: tip.y.toFixed(1),
                r: '4.5',
                fill: pal.stroke,
              })
            );
          }
        }

        this.mainLayer.append(g);

        let chip = null;
        if (ray.label) {
          const lp = polar(vx, vy, ray.length + 22, ray.deg);
          chip = this.addChip({
            id: ray.id,
            x: lp.x,
            y: lp.y,
            content: ray.label,
            tone: ray.tone === 'ink' ? undefined : ray.tone,
            variant: 'tag',
          });
        }
        this.registerTarget(ray.id, g, chip);
      }

      // 5. Vertex O dot and label
      const vg = shape('g');
      vg.append(shape('circle', { class: 'lg-gm-vertex-dot', cx: vx, cy: vy, r: '5.5' }));
      const vText = shape('text', {
        class: 'lg-gm-svg-label',
        x: (vx - 6).toFixed(1),
        y: (vy + 22).toFixed(1),
        'text-anchor': 'middle',
      });
      vText.textContent = vertex.label;
      vg.append(vText);
      this.fgLayer.append(vg);
    }

    // =========================================================================
    // MODE B: SPLICE (Dynamic tile assembly + equal-edge dimension braces)
    // =========================================================================

    computeSpliceLayout() {
      const pieces = this.state.pieces;
      if (pieces.length === 0) {
        return { minX: 0, minY: 0, maxX: 1, maxY: 1, scale: 60, ox: 260, oy: 110 };
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of pieces) {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x + p.w);
        maxY = Math.max(maxY, p.y + p.h);
      }
      const spanW = Math.max(0.5, maxX - minX);
      const spanH = Math.max(0.5, maxY - minY);

      // Generous margins around assembled block so top/bottom/left/right braces never clip
      const safeW = 360;
      const safeH = 156;
      const scale = Math.min(safeW / spanW, safeH / spanH);
      const drawnW = spanW * scale;
      const drawnH = spanH * scale;
      const ox = (VW - drawnW) / 2;
      const oy = (VH - drawnH) / 2;
      return { minX, minY, maxX, maxY, scale, ox, oy };
    }

    renderSplice() {
      const { pieces, assembleProgress, braces, braceProgress } = this.state;
      const layout = this.computeSpliceLayout();
      const mapX = (lx) => layout.ox + (lx - layout.minX) * layout.scale;
      const mapY = (ly) => layout.oy + (ly - layout.minY) * layout.scale;

      const cxFinal = (layout.minX + layout.maxX) / 2;
      const cyFinal = (layout.minY + layout.maxY) / 2;

      // Subtle assembled target outline ghost while tiles are separated
      if (assembleProgress < 0.99 && pieces.length > 0) {
        this.ghostLayer.append(
          shape('rect', {
            x: mapX(layout.minX).toFixed(1),
            y: mapY(layout.minY).toFixed(1),
            width: ((layout.maxX - layout.minX) * layout.scale).toFixed(1),
            height: ((layout.maxY - layout.minY) * layout.scale).toFixed(1),
            fill: 'none',
            stroke: 'color-mix(in srgb, var(--th-staff) 34%, transparent)',
            'stroke-width': '1.6',
            'stroke-dasharray': '6 4',
            rx: '6',
          })
        );
      }

      // Render tiles with per-piece smooth stagger interpolation
      const total = pieces.length;
      for (let i = 0; i < total; i++) {
        const p = pieces[i];
        const pal = TONE[p.tone] ?? TONE.blue;
        const pcx = p.x + p.w / 2;
        const pcy = p.y + p.h / 2;

        // Auto-exploded start coordinates if none explicitly specified
        const defDx = (pcx - cxFinal) * 0.55 + (pcx === cxFinal ? (i % 2 === 0 ? -0.4 : 0.4) : 0);
        const defDy = (pcy - cyFinal) * 0.55 + (pcy === cyFinal ? (i % 2 === 0 ? -0.35 : 0.35) : 0);
        const sx = p.startX !== null ? p.startX : p.x + defDx;
        const sy = p.startY !== null ? p.startY : p.y + defDy;

        const stagger = total > 1 ? (i / (total - 1)) * 0.22 : 0;
        const localT = easeOut(clamp01((assembleProgress - stagger) / Math.max(0.2, 1 - stagger)));

        const curX = mapX(lerp(sx, p.x, localT));
        const curY = mapY(lerp(sy, p.y, localT));
        const wPx = p.w * layout.scale;
        const hPx = p.h * layout.scale;

        // Clamp slightly during exploded state so no tile escapes viewport
        const drawX = clamp(curX, 16, VW - 16 - wPx);
        const drawY = clamp(curY, 16, VH - 16 - hPx);

        const g = shape('g');
        const rectClass =
          this.state.justSnapped === true ? 'lg-gm-piece-rect lg-gm-piece-seam' : 'lg-gm-piece-rect';
        g.append(
          shape('rect', {
            class: rectClass,
            x: drawX.toFixed(1),
            y: drawY.toFixed(1),
            width: wPx.toFixed(1),
            height: hPx.toFixed(1),
            fill: pal.fill,
            stroke: pal.stroke,
          })
        );

        // Subtle inner corner tick for squares (w === h)
        if (Math.abs(p.w - p.h) < 0.01 && wPx > 28) {
          g.append(
            shape('path', {
              d: `M ${(drawX + 6).toFixed(1)} ${(drawY + 13).toFixed(1)} L ${(drawX + 13).toFixed(1)} ${(drawY + 13).toFixed(1)} L ${(drawX + 13).toFixed(1)} ${(drawY + 6).toFixed(1)}`,
              fill: 'none',
              stroke: pal.stroke,
              'stroke-width': '1.3',
              opacity: '0.5',
            })
          );
        }

        this.mainLayer.append(g);

        let chip = null;
        if (p.label !== '') {
          chip = this.addChip({
            id: p.id,
            x: drawX + wPx / 2,
            y: drawY + hPx / 2,
            content: p.label,
            tone: p.tone,
            variant: 'plain',
          });
        }
        this.registerTarget(p.id, g, chip);
      }

      // Render dimension braces along outer edges
      if (braces.length > 0 && braceProgress > 0.01) {
        const groupCounts = new Map();
        for (const b of braces) {
          if (b.equalGroup) {
            groupCounts.set(b.equalGroup, (groupCounts.get(b.equalGroup) ?? 0) + 1);
          }
        }

        const bp = easeOut(braceProgress);
        for (const b of braces) {
          const pal = TONE[b.tone] ?? TONE.blue;
          const isEqual = b.equalGroup !== '' && (groupCounts.get(b.equalGroup) ?? 0) >= 2;
          const fromVal =
            b.from === 'min'
              ? b.side === 'top' || b.side === 'bottom'
                ? layout.minX
                : layout.minY
              : numOf(b.from, layout.minX);
          const toVal =
            b.to === 'max'
              ? b.side === 'top' || b.side === 'bottom'
                ? layout.maxX
                : layout.maxY
              : numOf(b.to, layout.maxX);

          let x1 = 0;
          let y1 = 0;
          let x2 = 0;
          let y2 = 0;
          let nx = 0;
          let ny = -1;
          const gap = 8 + (b.offset ? Math.max(0, b.offset - 14) : 0);

          if (b.side === 'top') {
            x1 = mapX(fromVal);
            x2 = mapX(toVal);
            y1 = y2 = mapY(layout.minY) - gap;
            nx = 0;
            ny = -1;
          } else if (b.side === 'bottom') {
            x1 = mapX(fromVal);
            x2 = mapX(toVal);
            y1 = y2 = mapY(layout.maxY) + gap;
            nx = 0;
            ny = 1;
          } else if (b.side === 'left') {
            x1 = x2 = mapX(layout.minX) - gap;
            y1 = mapY(fromVal);
            y2 = mapY(toVal);
            nx = -1;
            ny = 0;
          } else {
            x1 = x2 = mapX(layout.maxX) + gap;
            y1 = mapY(fromVal);
            y2 = mapY(toVal);
            nx = 1;
            ny = 0;
          }

          // Animate brace expanding smoothly outward from its center
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2;
          const ax1 = lerp(mx, x1, bp);
          const ay1 = lerp(my, y1, bp);
          const ax2 = lerp(mx, x2, bp);
          const ay2 = lerp(my, y2, bp);

          const g = shape('g');
          const d = curlyBracePath(ax1, ay1, ax2, ay2, nx, ny, 13);
          if (d) {
            g.append(
              shape('path', {
                class: isEqual ? 'lg-gm-brace-path lg-gm-brace-equal' : 'lg-gm-brace-path',
                d,
                stroke: pal.stroke,
              })
            );
          }
          this.fgLayer.append(g);

          let chip = null;
          if (b.label !== '' && bp > 0.45) {
            const labelDist = b.side === 'left' || b.side === 'right' ? 38 : 27;
            chip = this.addChip({
              id: b.id,
              x: mx + nx * labelDist,
              y: my + ny * labelDist,
              content: b.label,
              tone: b.tone,
              variant: 'pill',
              pop: bp < 0.99,
            });
          }
          this.registerTarget(b.id, g, chip);
        }
      }
    }

    // =========================================================================
    // MODE C: COMPARE (True-length kinematic ribbon folding vs reference beam)
    // =========================================================================

    renderCompare() {
      const { refLen, refLabel, unit, cases, foldProgress, activeCase, showBracket, gapBracket } =
        this.state;
      const p = easeInOut(foldProgress);

      const x0 = 132;
      // Scale canvas to the TRUE full unfolded length (folds * foldedLen) so total ribbon length is 100% conserved.
      const totalLens = cases.map((c) => Math.max(0.5, refLen + c.diff) * Math.max(1, c.folds));
      const maxTotalLen = Math.max(refLen * 1.4, ...totalLens);
      const pxPerUnit = 468 / Math.max(1, maxTotalLen * 1.02);
      const xRef = x0 + refLen * pxPerUnit;

      // 1. Fixed reference beam at top
      const refG = shape('g');
      const beamY = 22;
      const beamH = 26;
      refG.append(
        shape('rect', {
          class: 'lg-gm-ref-beam',
          x: x0.toFixed(1),
          y: beamY,
          width: (refLen * pxPerUnit).toFixed(1),
          height: beamH,
          rx: '6',
        })
      );
      // Left origin wall & right reference dashed drop-line
      refG.append(
        shape('line', {
          x1: x0.toFixed(1),
          y1: beamY - 4,
          x2: x0.toFixed(1),
          y2: 242,
          stroke: 'var(--th-ink-strong)',
          'stroke-width': '2.2',
        })
      );
      refG.append(
        shape('line', {
          class: 'lg-gm-ref-guide',
          x1: xRef.toFixed(1),
          y1: beamY + beamH,
          x2: xRef.toFixed(1),
          y2: 242,
        })
      );
      this.ghostLayer.append(refG);
      const refChip = this.addChip({
        id: 'ref',
        x: (x0 + xRef) / 2,
        y: beamY + beamH / 2,
        content: refLabel,
        variant: 'plain',
      });
      this.registerTarget('ref', refG, refChip);

      // Show a subtle full-length reference guide at t = 0 so kids immediately see both unfolded ribbons are equal
      if (p < 0.85 && totalLens.length > 0) {
        const xFull = x0 + totalLens[0] * pxPerUnit;
        const fade = clamp01(1 - p / 0.85);
        this.ghostLayer.append(
          shape('line', {
            x1: xFull.toFixed(1),
            y1: 58,
            x2: xFull.toFixed(1),
            y2: 222,
            stroke: 'color-mix(in srgb, var(--th-staff) 42%, transparent)',
            'stroke-width': '1.5',
            'stroke-dasharray': '5 4',
            opacity: fade.toFixed(2),
          })
        );
        if (fade > 0.2) {
          this.addChip({
            x: xFull - 2,
            y: 44,
            content: '原长 $x$',
            tone: 'ink',
            variant: 'pill',
          });
        }
      }

      // 2. Render each folding case row with exact rigid-segment length conservation
      const count = Math.max(1, cases.length);
      const areaTop = 74;
      const areaBottom = 220;
      const rowSpan = (areaBottom - areaTop) / count;
      const endXs = [];

      for (let idx = 0; idx < cases.length; idx++) {
        const c = cases[idx];
        const pal = TONE[c.tone] ?? TONE.blue;
        const isCaseActive = !activeCase || activeCase === c.id;
        const caseP = isCaseActive ? p : foldProgress > 0 ? 1 : 0;

        const rowCenterY = areaTop + rowSpan * (idx + 0.5);
        const folds = Math.max(1, c.folds);
        const foldedLen = Math.max(0.5, refLen + c.diff);
        const segPx = foldedLen * pxPerUnit;
        const xFoldedEnd = x0 + segPx;
        endXs.push({ x: xFoldedEnd, diff: c.diff, caseItem: c });

        const g = shape('g');

        // Case label pill on left column
        const labelChip = this.addChip({
          id: c.id,
          x: 64,
          y: rowCenterY,
          content: c.unitExpr ? `${c.label} · ${c.unitExpr}` : c.label,
          tone: c.tone,
          variant: 'tag',
        });

        // Kinematic accordion folding: N segments each of EXACT length segPx.
        // Segment 0 stays pinned horizontally on top; odd segments rotate 0 -> pi (leftward),
        // even segments stay horizontal (0 rad) so every segment's Euclidean length = segPx at ALL times!
        const maxGap = Math.min(11, (rowSpan - 26) / Math.max(1, folds));
        const strandGap = maxGap * caseP;
        const stackH = (folds - 1) * strandGap;
        const y0 = rowCenterY - stackH / 2;

        // Hinge angle: 0 at t=0 (completely flat straight ribbon of length folds*segPx),
        // pi at t=1 (completely folded back into folds stacked layers of length segPx).
        const theta = Math.PI * caseP;
        // Compress the vertical swing amplitude slightly so swinging arms stay inside the row cleanly
        // while keeping exact segment length via true circular rotation scaled vertically into an oval perspective.
        const swingYScale = 0.24;

        const pts = [];
        let cx = x0 + 2;
        let cy = y0;
        pts.push({ x: cx, y: cy });
        const creasePts = [];

        for (let s = 0; s < folds; s++) {
          if (s % 2 === 0) {
            // Even segment (0, 2, ...): always points horizontally right by exact segPx
            cx += segPx;
            pts.push({ x: cx, y: cy });
          } else {
            // Crisp vertical U-turn step at the fold crease so folded strands sit parallel
            cy += strandGap;
            pts.push({ x: cx, y: cy });
            // Odd segment (1, 3, ...): swings smoothly from 0 rad (right) through pi/2 to pi rad (left)
            const dx = segPx * Math.cos(theta);
            const dy = segPx * Math.sin(theta) * swingYScale;
            cx += dx;
            cy += dy;
            pts.push({ x: cx, y: cy });
          }
          if (s < folds - 1) {
            creasePts.push({ x: cx, y: cy });
            if (s % 2 === 1) {
              cy += strandGap;
              pts.push({ x: cx, y: cy });
            }
          }
        }

        // Glow highlight for surplus (overhang) or dashed box for deficit (shortage) once folded
        const boxTop = y0 - 9;
        const boxH = stackH + 18;
        const revealAlpha = clamp01((caseP - 0.65) / 0.35);

        if (c.diff > 0 && revealAlpha > 0.02) {
          const overW = Math.max(4, xFoldedEnd - xRef);
          g.append(
            shape('rect', {
              class: 'lg-gm-overhang-glow',
              x: xRef.toFixed(1),
              y: boxTop.toFixed(1),
              width: overW.toFixed(1),
              height: boxH.toFixed(1),
              fill: TONE.amber.fill,
              stroke: TONE.amber.stroke,
              opacity: revealAlpha.toFixed(2),
            })
          );
          const lbl = c.diffLabel || `余 ${fmtNum(c.diff)} ${unit}`;
          this.addChip({
            x: xRef + overW / 2 + (overW < 50 ? 24 : 0),
            y: boxTop - 10,
            content: lbl,
            tone: 'amber',
            variant: 'pill',
            pop: revealAlpha < 0.99,
          });
        } else if (c.diff < 0 && revealAlpha > 0.02) {
          const defW = Math.max(4, xRef - xFoldedEnd);
          g.append(
            shape('rect', {
              class: 'lg-gm-deficit-box',
              x: xFoldedEnd.toFixed(1),
              y: boxTop.toFixed(1),
              width: defW.toFixed(1),
              height: boxH.toFixed(1),
              opacity: revealAlpha.toFixed(2),
            })
          );
          const lbl = c.diffLabel || `差 ${fmtNum(Math.abs(c.diff))} ${unit}`;
          this.addChip({
            x: xFoldedEnd + defW / 2 + (defW < 44 ? 18 : 0),
            y: boxTop - 10,
            content: lbl,
            tone: 'wrong',
            variant: 'pill',
            pop: revealAlpha < 0.99,
          });
        }

        // Build crisp continuous ribbon path through kinematic joints
        const pathParts = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
        g.append(
          shape('path', {
            class: 'lg-gm-rope-strand',
            d: pathParts.join(' '),
            stroke: pal.stroke,
          })
        );

        // Mark fold crease hinge dots along the ribbon so kids watch the exact 1/2 or 1/3 hinges bend
        for (const cp of creasePts) {
          g.append(
            shape('circle', {
              cx: cp.x.toFixed(1),
              cy: cp.y.toFixed(1),
              r: '4.2',
              fill: 'var(--th-sheet-a)',
              stroke: pal.stroke,
              'stroke-width': '2.3',
            })
          );
        }

        this.mainLayer.append(g);
        this.registerTarget(c.id, g, labelChip);
      }

      // 3. Highlighted total difference bracket across cases
      const bracketReveal = showBracket ? clamp01((p - 0.65) / 0.35) : 0;
      if (bracketReveal > 0.05 && endXs.length >= 2) {
        const xs = endXs.map((e) => e.x);
        const minEnd = Math.min(...xs);
        const maxEnd = Math.max(...xs);
        if (maxEnd - minEnd > 6) {
          const by = 238;
          const midX = (minEnd + maxEnd) / 2;
          const xL = lerp(midX, minEnd, bracketReveal);
          const xR = lerp(midX, maxEnd, bracketReveal);
          const bTone = toneOf(gapBracket?.tone, 'good');
          const bPal = TONE[bTone] ?? TONE.good;

          const bg = shape('g');
          bg.append(
            shape('path', {
              class: 'lg-gm-brace-path lg-gm-brace-equal',
              d: curlyBracePath(xL, by, xR, by, 0, 1, 13),
              stroke: bPal.stroke,
            })
          );
          this.fgLayer.append(bg);

          const autoGap = Math.abs(cases[0].diff - cases[1].diff);
          const bLabel =
            gapBracket?.label ||
            `总差 = ${fmtNum(Math.abs(cases[0].diff))} ${cases[0].diff * cases[1].diff < 0 ? '+' : '-'} ${fmtNum(Math.abs(cases[1].diff))} = ${fmtNum(autoGap)} ${unit}`;
          const bChip = this.addChip({
            id: 'gap-bracket',
            x: midX,
            y: by + 26,
            content: bLabel,
            tone: bTone,
            variant: 'pill',
            pop: bracketReveal < 0.99,
          });
          this.registerTarget('gap-bracket', bg, bChip);
        }
      }
    }

    // =========================================================================
    // MODE D: TRACK (Straight road/river or Stadium loop + 60fps trails & freezes)
    // =========================================================================

    renderTrack() {
      const {
        shape: shapeKind,
        trackLength,
        trackUnit,
        timeUnit,
        startLabel,
        endLabel,
        current,
        markers,
        movers,
        freezes,
        tStart,
        tCur,
      } = this.state;

      const xA = 64;
      const xB = 576;
      const yLine = 152;
      const lineToX = (pos) => xA + (clamp(pos, 0, trackLength) / trackLength) * (xB - xA);

      if (shapeKind === 'line') {
        // Optional river band with flowing chevrons
        if (current) {
          this.ghostLayer.append(
            shape('rect', {
              class: 'lg-gm-river-bed',
              x: xA - 10,
              y: yLine - 28,
              width: xB - xA + 20,
              height: 56,
              rx: '28',
            })
          );
          const dir = current.dir;
          const spacing = 64;
          const phase = ((this.currentOffset * dir) % spacing + spacing) % spacing;
          for (let x = xA + 16 + phase - spacing; x < xB - 12; x += spacing) {
            if (x < xA + 10) continue;
            const s = dir * 6;
            this.ghostLayer.append(
              shape('path', {
                class: 'lg-gm-river-chevron',
                d: `M ${(x - s).toFixed(1)} ${yLine - 7} L ${(x + s).toFixed(1)} ${yLine} L ${(x - s).toFixed(1)} ${yLine + 7}`,
              })
            );
          }
          this.addChip({
            x: 320,
            y: yLine + 44,
            content: `${current.label} ${dir > 0 ? '→' : '←'}`,
            tone: 'teal',
            variant: 'pill',
          });
        }

        // Road track bed + dashed centerline
        this.ghostLayer.append(
          shape('line', {
            class: 'lg-gm-track-bed',
            x1: xA,
            y1: yLine,
            x2: xB,
            y2: yLine,
          })
        );
        this.ghostLayer.append(
          shape('line', {
            class: 'lg-gm-track-center',
            x1: xA,
            y1: yLine,
            x2: xB,
            y2: yLine,
          })
        );

        // Start/End endpoints & labels
        for (const [epX, epLabel] of [
          [xA, startLabel],
          [xB, endLabel],
        ]) {
          this.mainLayer.append(
            shape('circle', {
              cx: epX,
              cy: yLine,
              r: '5.5',
              fill: 'var(--th-sheet-a)',
              stroke: 'var(--th-ink-strong)',
              'stroke-width': '2.4',
            })
          );
          this.addChip({ x: epX, y: yLine + 28, content: epLabel, variant: 'tag' });
        }

        // Distance markers
        for (const m of markers) {
          const mx = lineToX(m.pos);
          this.ghostLayer.append(
            shape('line', {
              x1: mx.toFixed(1),
              y1: yLine - 11,
              x2: mx.toFixed(1),
              y2: yLine + 11,
              stroke: 'var(--th-staff)',
              'stroke-width': '1.6',
            })
          );
          if (m.label) {
            const lbl = shape('text', {
              class: 'lg-gm-svg-sublabel',
              x: mx.toFixed(1),
              y: yLine + 24,
              'text-anchor': 'middle',
            });
            lbl.textContent = m.label;
            this.ghostLayer.append(lbl);
          }
        }
      } else {
        // Stadium oval loop track
        this.ghostLayer.append(shape('path', { class: 'lg-gm-track-bed', d: loopPath(0) }));
        this.ghostLayer.append(shape('path', { class: 'lg-gm-track-center', d: loopPath(0) }));

        // Start flag at top center (frac = 0)
        const sPt = loopPoint(0, 0);
        this.mainLayer.append(
          shape('line', {
            x1: sPt.x,
            y1: sPt.y - 12,
            x2: sPt.x,
            y2: sPt.y + 12,
            stroke: 'var(--th-ink-strong)',
            'stroke-width': '2.6',
          })
        );
        this.mainLayer.append(
          shape('path', {
            d: `M ${sPt.x} ${sPt.y - 12} L ${sPt.x + 14} ${sPt.y - 7} L ${sPt.x} ${sPt.y - 2} Z`,
            fill: 'var(--th-wrong)',
          })
        );
        this.addChip({ x: sPt.x, y: sPt.y - 30, content: startLabel, variant: 'tag' });

        // Center track circumference badge
        this.addChip({
          x: LOOP_CX,
          y: LOOP_CY,
          content: `周长 $${fmtNum(trackLength, 0)}\\text{ ${trackUnit}}$`,
          variant: 'plain',
        });
      }

      // 2. Render Motion Trails & Movers
      const trailBase =
        this.state.trailStart !== undefined && this.state.trailStart !== null
          ? this.state.trailStart
          : tStart;
      const totalLanes = Math.max(1, movers.length);
      const laneOffsetOf = (mover) => {
        if (totalLanes === 1) return 0;
        const centerIdx = (totalLanes - 1) / 2;
        return (mover.lane - centerIdx) * (shapeKind === 'loop' ? 14 : 16);
      };

      for (const mover of movers) {
        const pal = TONE[mover.tone] ?? TONE.blue;
        const laneOff = laneOffsetOf(mover);
        const cur = evalMover(mover, tCur, shapeKind, trackLength);

        // Motion trail from trailBase to tCur (preserving prior segments on continuation)
        if (tCur > Math.max(trailBase, mover.startAt)) {
          const t0 = Math.max(trailBase, mover.startAt);
          const steps = shapeKind === 'loop' ? 56 : 36;
          const pts = [];
          for (let s = 0; s <= steps; s++) {
            const ts = lerp(t0, tCur, s / steps);
            const ev = evalMover(mover, ts, shapeKind, trackLength);
            if (shapeKind === 'line') {
              pts.push(`${lineToX(ev.pos).toFixed(1)},${(yLine + laneOff).toFixed(1)}`);
            } else {
              const lp = loopPoint(ev.pos / trackLength, laneOff);
              pts.push(`${lp.x.toFixed(1)},${lp.y.toFixed(1)}`);
            }
          }
          if (pts.length > 1) {
            this.ghostLayer.append(
              shape('polyline', {
                class: 'lg-gm-trail',
                points: pts.join(' '),
                stroke: pal.stroke,
              })
            );
          }
        }

        // Mover marker puck/capsule & direction arrow
        let mx = 0;
        let my = 0;
        let headingDeg = 0;
        if (shapeKind === 'line') {
          mx = lineToX(cur.pos);
          my = yLine + laneOff;
          headingDeg = cur.speed >= 0 ? 0 : 180;
        } else {
          const lp = loopPoint(cur.pos / trackLength, laneOff);
          mx = lp.x;
          my = lp.y;
          headingDeg = cur.speed >= 0 ? lp.angleDeg : lp.angleDeg + 180;
        }

        const labelText = mover.label.trim().slice(0, 4);
        const g = shape('g');
        const rad = headingDeg * DEG2RAD;
        if (labelText.length > 1) {
          const w = Math.max(26, labelText.length * 14 + 10);
          const h = 22;
          const rxHalf = w / 2;
          const ryHalf = h / 2;
          g.append(
            shape('rect', {
              class: 'lg-gm-mover-body',
              x: (mx - rxHalf).toFixed(1),
              y: (my - ryHalf).toFixed(1),
              width: w.toFixed(1),
              height: String(h),
              rx: '11',
              fill: pal.stroke,
            })
          );
          // Directional chevron nose positioned cleanly on capsule rim
          const cosR = Math.cos(rad);
          const sinR = Math.sin(rad);
          const edgeR = Math.hypot(cosR * rxHalf, sinR * ryHalf);
          const nx = mx + cosR * (edgeR + 4.5);
          const ny = my + sinR * (edgeR + 4.5);
          const bcx = mx + cosR * (edgeR - 1.5);
          const bcy = my + sinR * (edgeR - 1.5);
          const px = -sinR * 4.8;
          const py = cosR * 4.8;
          g.append(
            shape('polygon', {
              points: `${nx.toFixed(1)},${ny.toFixed(1)} ${(bcx + px).toFixed(1)},${(bcy + py).toFixed(1)} ${(bcx - px).toFixed(1)},${(bcy - py).toFixed(1)}`,
              fill: pal.stroke,
            })
          );
        } else {
          g.append(
            shape('circle', {
              class: 'lg-gm-mover-body',
              cx: mx.toFixed(1),
              cy: my.toFixed(1),
              r: '12',
              fill: pal.stroke,
            })
          );
          // Directional chevron nose on rim
          const nx = mx + Math.cos(rad) * 15;
          const ny = my + Math.sin(rad) * 15;
          const bx1 = mx + Math.cos(rad + 2.3) * 9;
          const by1 = my + Math.sin(rad + 2.3) * 9;
          const bx2 = mx + Math.cos(rad - 2.3) * 9;
          const by2 = my + Math.sin(rad - 2.3) * 9;
          g.append(
            shape('polygon', {
              points: `${nx.toFixed(1)},${ny.toFixed(1)} ${bx1.toFixed(1)},${by1.toFixed(1)} ${bx2.toFixed(1)},${by2.toFixed(1)}`,
              fill: pal.stroke,
            })
          );
        }

        const lbl = shape('text', {
          x: mx.toFixed(1),
          y: (my + 4).toFixed(1),
          'text-anchor': 'middle',
          fill: 'var(--th-light)',
          'font-size': '11',
          'font-weight': '800',
        });
        lbl.textContent = labelText;
        g.append(lbl);
        this.fgLayer.append(g);
        this.registerTarget(mover.id, g, null);
      }

      // 3. Persistent Freeze-Frame Ghost Markers & Badges
      const stampedFreezes = freezes.filter((f) => f.stamped);
      for (let i = 0; i < stampedFreezes.length; i++) {
        const f = stampedFreezes[i];
        const pal = TONE[f.tone] ?? TONE.good;
        const fg = shape('g');

        let anchorX = 320;
        let anchorY = yLine;
        let chipX = 320;
        let chipY = 42;

        if (shapeKind === 'line') {
          const pos = Number.isFinite(f.pos)
            ? f.pos
            : movers.length > 0
              ? evalMover(movers[0], f.t, shapeKind, trackLength).pos
              : trackLength / 2;
          anchorX = lineToX(pos);
          anchorY = yLine;

          // Stamp translucent ghost circles for all movers at freeze time f.t
          for (const mv of movers) {
            const ev = evalMover(mv, f.t, shapeKind, trackLength);
            const gx = lineToX(ev.pos);
            const gy = yLine + laneOffsetOf(mv);
            fg.append(
              shape('circle', {
                class: 'lg-gm-freeze-ring',
                cx: gx.toFixed(1),
                cy: gy.toFixed(1),
                r: '11',
                stroke: (TONE[mv.tone] ?? pal).stroke,
              })
            );
          }

          // Alternate callouts neatly above/below with gentle horizontal spread
          const above = i % 2 === 0;
          const tier = Math.floor(i / 2);
          chipX = clamp(anchorX, 78, VW - 78);
          chipY = above ? 46 + tier * 28 : 244 - tier * 28;
        } else {
          const refPos = Number.isFinite(f.pos)
            ? f.pos
            : movers.length > 0
              ? evalMover(movers[0], f.t, shapeKind, trackLength).pos
              : 0;
          const pt = loopPoint(refPos / trackLength, 0);
          anchorX = pt.x;
          anchorY = pt.y;

          for (const mv of movers) {
            const ev = evalMover(mv, f.t, shapeKind, trackLength);
            const gp = loopPoint(ev.pos / trackLength, laneOffsetOf(mv));
            fg.append(
              shape('circle', {
                class: 'lg-gm-freeze-ring',
                cx: gp.x.toFixed(1),
                cy: gp.y.toFixed(1),
                r: '10',
                stroke: (TONE[mv.tone] ?? pal).stroke,
              })
            );
          }

          // Project badge outward along stadium normal, nudging if near top start flag
          const outDist = 52;
          chipX = clamp(anchorX + pt.nx * outDist, 88, VW - 88);
          chipY = clamp(anchorY + pt.ny * outDist, 30, VH - 28);
          if (Math.abs(chipX - LOOP_CX) < 70 && chipY < 70) {
            chipX = anchorX >= LOOP_CX ? LOOP_CX + 115 : LOOP_CX - 115;
          }
          // Spread subsequent freezes slightly if very close to an earlier freeze chip
          if (i > 0) {
            chipY = clamp(chipY + (i % 2 === 1 ? 14 : -14), 28, VH - 26);
          }
        }

        fg.append(
          shape('line', {
            class: 'lg-gm-freeze-stem',
            x1: anchorX.toFixed(1),
            y1: anchorY.toFixed(1),
            x2: chipX.toFixed(1),
            y2: chipY.toFixed(1),
            stroke: pal.stroke,
          })
        );
        fg.append(
          shape('circle', {
            cx: anchorX.toFixed(1),
            cy: anchorY.toFixed(1),
            r: '4',
            fill: pal.stroke,
          })
        );
        this.mainLayer.append(fg);

        const content = f.label || `${f.tag || '定格'} · t=${fmtNum(f.t)}${timeUnit}`;
        const chip = this.addChip({
          id: f.id,
          x: chipX,
          y: chipY,
          content,
          tone: f.tone,
          variant: 'pill',
          ghost: true,
          pop: f.justStamped === true,
        });
        this.registerTarget(f.id, fg, chip);
      }
    }

    // =========================================================================
    // COMMANDS
    // =========================================================================

    cmdLoad(value) {
      this.stop();
      this.state = parseSceneInto(this.state, value);
      this.render();
      this.cue('pop');
    }

    cmdSweep(value, hurry) {
      const opts = record(value);
      const keepGhosts = opts.keepGhosts === true && this.state.kind === 'angle';
      const prevGhosts = keepGhosts
        ? this.state.ghosts.map((g) => ({
            ...g,
            revealed: true,
            progress: 1,
            justPopped: false,
            revealStartT: null,
          }))
        : [];
      const prevSweepArc = keepGhosts ? this.state.sweepArc : null;

      if (this.state.kind !== 'angle' || opts.rays !== undefined || opts.vertex !== undefined) {
        this.state = parseSceneInto(this.state, { kind: 'angle', ...opts });
      }
      if (opts.title !== undefined) this.state.title = text(opts.title);
      if (opts.badge !== undefined) this.state.badge = text(opts.badge);
      const rayId = text(opts.rayId) || this.state.rays.at(-1)?.id || '';
      const ray = this.state.rays.find((r) => r.id === rayId) ?? this.state.rays.at(-1);
      if (!ray) return Promise.resolve();

      const fromDeg = opts.fromDeg !== undefined ? numOf(opts.fromDeg, ray.deg) : ray.deg;
      const toDeg = opts.toDeg !== undefined ? numOf(opts.toDeg, fromDeg) : fromDeg + 90;
      const baseDeg =
        opts.baseDeg !== undefined ? numOf(opts.baseDeg, 0) : (this.state.rays[0]?.deg ?? 0);
      const duration = numOf(opts.duration, 1300);

      if (opts.caption !== undefined) this.state.caption = opts.caption;

      let newGhosts = [];
      if (opts.ghosts !== undefined) {
        const seenIds = new Set(prevGhosts.map((g) => g.id));
        const parsedIncoming = util.list(opts.ghosts).map((item, idx) => {
          const g = record(item);
          const colorIdx = prevGhosts.length + idx;
          return {
            id: text(g.id) || `ghost-${colorIdx}`,
            deg: numOf(g.deg, 30),
            label: text(g.label),
            tone: toneOf(g.tone, colorIdx % 2 === 0 ? 'teal' : 'amber'),
            arcFromDeg: g.arcFromDeg !== undefined ? numOf(g.arcFromDeg, baseDeg) : baseDeg,
            arcLabel: g.arcLabel ?? '',
            revealed: false,
            progress: 0,
            justPopped: false,
            revealStartT: null,
          };
        });
        if (keepGhosts) {
          for (const g of parsedIncoming) {
            if (seenIds.has(g.id)) continue;
            seenIds.add(g.id);
            newGhosts.push(g);
          }
          this.state.ghosts = [...prevGhosts, ...newGhosts];
        } else {
          newGhosts = parsedIncoming;
          this.state.ghosts = parsedIncoming;
        }
      } else if (keepGhosts) {
        this.state.ghosts = prevGhosts;
      }

      const arcTone = toneOf(
        opts.tone,
        prevSweepArc?.tone ?? (ray.tone === 'ink' ? 'blue' : ray.tone)
      );
      const liveTpl =
        typeof opts.liveReadout === 'string' ? opts.liveReadout : '当前夹角 $= {deg}^\\circ$';
      const isStaticSweep = Math.abs(toDeg - fromDeg) < 0.5;
      let hitRightAngle = isStaticSweep;

      this.cue('move');
      return this.animate(
        duration,
        hurry,
        (rawT) => {
          const e = easeInOut(rawT);
          const curDeg = lerp(fromDeg, toDeg, e);
          ray.deg = curDeg;
          const span = Math.abs(curDeg - baseDeg);

          this.state.sweepArc = {
            fromDeg: baseDeg,
            toDeg: curDeg,
            radius: numOf(opts.arcRadius, prevSweepArc?.radius ?? 54),
            tone: arcTone,
            arcLabel: opts.arcLabel ?? prevSweepArc?.arcLabel ?? `${fmtNum(span, 0)}°`,
            rightAngleAt: opts.rightAngleAt !== false,
          };
          this.state.readout = liveTpl.replace('{deg}', fmtNum(span, 0));
          this.state.readoutTone = Math.abs(span - 90) < 1 ? 'good' : arcTone;

          if (!hitRightAngle && Math.abs(span - 90) < 1.2 && rawT > 0.05) {
            hitRightAngle = true;
            if (!hurry) this.cue('tick');
          }

          // Reveal & animate newly added ghosts cleanly (including when fromDeg === toDeg)
          const minSweep = Math.min(fromDeg, curDeg);
          const maxSweep = Math.max(fromDeg, curDeg);
          const newCount = Math.max(1, newGhosts.length);
          for (let nIdx = 0; nIdx < newGhosts.length; nIdx++) {
            const gh = newGhosts[nIdx];
            if (isStaticSweep) {
              const slotStart = 0.04 + (nIdx / newCount) * 0.45;
              const slotDur = Math.max(0.32, (0.9 - slotStart) / Math.max(1, newCount - nIdx));
              if (!gh.revealed && (rawT >= slotStart || rawT >= 0.99)) {
                gh.revealed = true;
                gh.revealStartT = rawT;
                gh.justPopped = !hurry;
                if (!hurry) this.cue('tick');
              } else {
                gh.justPopped = false;
              }
              if (gh.revealed) {
                gh.progress = hurry ? 1 : clamp01((rawT - slotStart) / slotDur);
              }
            } else {
              if (!gh.revealed) {
                const passed = gh.deg >= minSweep - 1 && gh.deg <= maxSweep + 1;
                const fallbackReveal = rawT >= 0.48 + nIdx * 0.2 || rawT >= 0.99;
                if (passed || fallbackReveal) {
                  gh.revealed = true;
                  gh.revealStartT = rawT;
                  gh.justPopped = !hurry;
                  if (!hurry) this.cue('tick');
                }
              } else {
                gh.justPopped = false;
              }
              if (gh.revealed) {
                const startT = gh.revealStartT ?? rawT;
                gh.progress = hurry ? 1 : clamp01((rawT - startT) / 0.24);
              }
            }
          }

          this.render();
        },
        () => {
          for (const gh of this.state.ghosts) {
            gh.revealed = true;
            gh.progress = 1;
            gh.justPopped = false;
            gh.revealStartT = null;
          }
          if (opts.finalReadout !== undefined) this.state.readout = opts.finalReadout;
          this.render();
          if (!hurry) this.cue('pop');
        }
      );
    }

    cmdAssemble(value, hurry) {
      const opts = record(value);
      if (this.state.kind !== 'splice' || opts.pieces !== undefined) {
        this.state = parseSceneInto(this.state, { kind: 'splice', ...opts, assembled: false });
      }
      if (opts.title !== undefined) this.state.title = text(opts.title);
      if (opts.badge !== undefined) this.state.badge = text(opts.badge);
      if (opts.caption !== undefined) this.state.caption = opts.caption;
      if (opts.readout !== undefined) this.state.readout = opts.readout;
      if (opts.readoutTone !== undefined) this.state.readoutTone = toneOf(opts.readoutTone, 'blue');

      const duration = numOf(opts.duration, 950);
      this.state.assembled = false;
      this.state.justSnapped = false;
      this.state.assembleProgress = 0;
      this.render();

      this.cue('move');
      return this.animate(
        duration,
        hurry,
        (rawT) => {
          this.state.assembleProgress = rawT;
          this.render();
        },
        () => {
          this.state.assembled = true;
          this.state.assembleProgress = 1;
          this.state.justSnapped = !hurry;
          this.render();
          this.state.justSnapped = false;
          if (!hurry) this.cue('merge');
        }
      );
    }

    cmdBrace(value, hurry) {
      const opts = record(value);
      if (this.state.kind !== 'splice' && opts.pieces !== undefined) {
        this.state = parseSceneInto(this.state, { kind: 'splice', ...opts, assembled: true });
      }
      if (opts.title !== undefined) this.state.title = text(opts.title);
      if (opts.badge !== undefined) this.state.badge = text(opts.badge);
      if (opts.caption !== undefined) this.state.caption = opts.caption;
      if (opts.readout !== undefined) this.state.readout = opts.readout;
      if (opts.readoutTone !== undefined) this.state.readoutTone = toneOf(opts.readoutTone, 'good');

      if (opts.braces !== undefined) {
        this.state.braces = util.list(opts.braces).map((item, idx) => {
          const b = record(item);
          return {
            id: text(b.id) || `brace-${idx}`,
            side: ['top', 'bottom', 'left', 'right'].includes(text(b.side)) ? text(b.side) : 'top',
            from: b.from !== undefined ? b.from : 'min',
            to: b.to !== undefined ? b.to : 'max',
            offset: numOf(b.offset, 14),
            label: b.label ?? '',
            tone: toneOf(b.tone, 'blue'),
            equalGroup: text(b.equalGroup),
          };
        });
      }

      const duration = numOf(opts.duration, 680);
      this.state.braceProgress = 0;
      this.cue('branch');

      return this.animate(
        duration,
        hurry,
        (rawT) => {
          this.state.braceProgress = rawT;
          this.render();
        },
        () => {
          this.state.braceProgress = 1;
          this.render();
          if (!hurry) this.cue('pop');
        }
      );
    }

    cmdFoldCompare(value, hurry) {
      const opts = record(value);
      if (this.state.kind !== 'compare' || opts.cases !== undefined || opts.refLen !== undefined) {
        this.state = parseSceneInto(this.state, { kind: 'compare', ...opts, folded: false });
      }
      if (opts.title !== undefined) this.state.title = text(opts.title);
      if (opts.badge !== undefined) this.state.badge = text(opts.badge);
      if (opts.caption !== undefined) this.state.caption = opts.caption;
      if (opts.readout !== undefined) this.state.readout = opts.readout;
      if (opts.readoutTone !== undefined) this.state.readoutTone = toneOf(opts.readoutTone, 'good');
      if (opts.gapBracket !== undefined) this.state.gapBracket = record(opts.gapBracket);

      this.state.activeCase = text(opts.activeCase) || null;
      this.state.showBracket = opts.showBracket !== false;
      const duration = numOf(opts.duration, 1200);

      this.cue('move');
      return this.animate(
        duration,
        hurry,
        (rawT) => {
          this.state.foldProgress = rawT;
          this.render();
        },
        () => {
          this.state.folded = true;
          this.state.foldProgress = 1;
          this.render();
          if (!hurry) this.cue('merge');
        }
      );
    }

    cmdRun(value, hurry) {
      const opts = record(value);
      const keepFreezes = opts.keepFreezes === true && this.state.kind === 'track';
      const prevStamped = keepFreezes
        ? this.state.freezes
            .filter((f) => f.stamped)
            .map((f) => ({ ...f, stamped: true, justStamped: false }))
        : [];
      const prevTrailStart = keepFreezes
        ? (this.state.trailStart ?? this.state.tStart)
        : null;

      if (
        this.state.kind !== 'track' ||
        opts.shape !== undefined ||
        opts.length !== undefined ||
        opts.trackLength !== undefined
      ) {
        this.state = parseSceneInto(this.state, { kind: 'track', ...opts });
      }
      if (opts.title !== undefined) this.state.title = text(opts.title);
      if (opts.badge !== undefined) this.state.badge = text(opts.badge);
      if (opts.movers !== undefined) {
        this.state.movers = util.list(opts.movers).map((item, idx) => {
          const m = record(item);
          return {
            id: text(m.id) || `mover-${idx}`,
            label: text(m.label) || (idx === 0 ? '甲' : '乙'),
            startPos: numOf(m.startPos, 0),
            speed: numOf(m.speed, 10),
            startAt: numOf(m.startAt, 0),
            turnAt: m.turnAt ?? null,
            lane: m.lane !== undefined ? numOf(m.lane, idx) : idx,
            tone: toneOf(m.tone, idx === 0 ? 'blue' : idx === 1 ? 'amber' : 'teal'),
          };
        });
      }
      if (opts.freezes !== undefined) {
        const seenIds = new Set(prevStamped.map((f) => f.id));
        const incoming = util.list(opts.freezes).map((item, idx) => {
          const f = record(item);
          const colorIdx = prevStamped.length + idx;
          return {
            id: text(f.id) || `freeze-${colorIdx}`,
            t: numOf(f.t, 0),
            label: f.label ?? '',
            tag: text(f.tag),
            pos: f.pos !== undefined ? numOf(f.pos, 0) : null,
            tone: toneOf(f.tone, colorIdx % 2 === 0 ? 'good' : 'amber'),
            stamped: false,
            justStamped: false,
          };
        });
        if (keepFreezes) {
          const merged = [...prevStamped];
          for (const f of incoming) {
            if (seenIds.has(f.id)) continue;
            seenIds.add(f.id);
            merged.push(f);
          }
          this.state.freezes = merged;
        } else {
          this.state.freezes = incoming;
        }
      } else if (keepFreezes) {
        this.state.freezes = prevStamped;
      } else {
        for (const f of this.state.freezes) {
          f.stamped = false;
          f.justStamped = false;
        }
      }

      if (opts.tStart !== undefined) this.state.tStart = numOf(opts.tStart, 0);
      if (opts.tEnd !== undefined) this.state.tEnd = numOf(opts.tEnd, 10);
      if (opts.liveDist !== undefined) this.state.liveDist = opts.liveDist !== false;
      if (opts.caption !== undefined) this.state.caption = opts.caption;

      const tStart = this.state.tStart;
      const tEnd = this.state.tEnd;
      this.state.trailStart =
        keepFreezes && prevTrailStart !== null ? Math.min(prevTrailStart, tStart) : tStart;
      const duration = numOf(opts.duration, 2400);
      const unit = this.state.trackUnit;
      const tUnit = this.state.timeUnit;

      this.cue('move');
      return this.animate(
        duration,
        hurry,
        (rawT) => {
          // Linear time progression feels physically truthful for constant-speed motion
          const tCur = lerp(tStart, tEnd, rawT);
          this.state.tCur = tCur;
          this.currentOffset = rawT * 192;

          for (const f of this.state.freezes) {
            if (!f.stamped && tCur >= f.t - 1e-6) {
              f.stamped = true;
              f.justStamped = !hurry;
              if (!hurry) this.cue('tick');
            } else {
              f.justStamped = false;
            }
          }

          if (opts.hideClock === true) {
            this.state.readout = opts.readout ?? '';
            this.state.readoutTone = opts.readoutTone ?? 'blue';
          } else if (this.state.liveDist && this.state.movers.length >= 2) {
            const p0 = evalMover(this.state.movers[0], tCur, this.state.shape, this.state.trackLength).pos;
            const p1 = evalMover(this.state.movers[1], tCur, this.state.shape, this.state.trackLength).pos;
            const dist = trackDistance(p0, p1, this.state.shape, this.state.trackLength);
            this.state.readout = `$t = ${fmtNum(tCur, 1)}\\text{ ${tUnit}}$ · 相距 $${fmtNum(dist, 0)}\\text{ ${unit}}$`;
            this.state.readoutTone = dist < this.state.trackLength * 0.025 ? 'good' : 'blue';
          } else {
            this.state.readout = `$t = ${fmtNum(tCur, 1)}\\text{ ${tUnit}}$`;
            this.state.readoutTone = 'blue';
          }

          this.render();
        },
        () => {
          this.state.tCur = tEnd;
          for (const f of this.state.freezes) {
            if (tEnd >= f.t - 1e-6) f.stamped = true;
            f.justStamped = false;
          }
          if (opts.finalReadout !== undefined) this.state.readout = opts.finalReadout;
          this.render();
          if (!hurry) this.cue('pop');
        }
      );
    }

    cmdHighlight(value) {
      const rec = record(value);
      const ids = Array.isArray(value)
        ? value.map(text).filter(Boolean)
        : typeof value === 'string'
          ? [value]
          : util.list(rec.ids ?? rec.id).map(text).filter(Boolean);
      this.state.highlighted = ids;
      this.applyPointAnnotations();
      if (ids.length > 0) this.cue('pop');
    }

    cmdSpotlight(value) {
      const rec = record(value);
      const ids = Array.isArray(value)
        ? value.map(text).filter(Boolean)
        : typeof value === 'string'
          ? [value]
          : util.list(rec.ids ?? rec.id).map(text).filter(Boolean);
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
      const id = typeof value === 'string' ? value : text(record(value).id);
      if (!id) return TeachPaper.rect(this.root);
      const target = this.idElements.get(id) ?? this.chipElements.get(id) ?? null;
      return TeachPaper.rect(target);
    }
  }

  LessonComponents.register('geo-motion', {
    interfaces: ['scene', 'point', 'positions'],
    fluid: true,
    create(holder, input, env) {
      return new GeoMotion(holder, input, env);
    },
  });
}
