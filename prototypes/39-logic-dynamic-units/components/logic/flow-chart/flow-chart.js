'use strict';
// FlowChart (logic/flow-chart): dynamic flowchart execution & backtracking
// workbench with 60fps SVG path data-ball traversal, loop iteration trace
// strip, and reverse-path deduction with inverse-operation badges and
// candidate validity stamping.
//
// Inputs: { title?, badge?, nodes: [{ id, kind: 'start'|'op'|'cond'|'end',
// col, row, label, sub?, inverse?, tone? }], edges: [{ id, from, to, label?,
// branch?: 'yes'|'no'|'loop', bend?: 'top'|'bottom'|'left'|'right', tone? }],
// trace?, backtrack?, caption?, highlighted?, spotlighted? }.
// Interfaces: flow, point, positions.
//   flow.load         load flowchart graph and optional initial trace/caption
//   flow.run          animate a glowing data ball forward along edges at 60fps
//   flow.backtrack    animate reverse pulses backward from output to inputs
//   flow.clearTrace   clear trace strip, backtrack results, overlays & focus
//   point.highlight / point.spotlight / point.clear
//   positions.rect    bounding rect of any node, edge, trace, backtrack or root
// Events: { name: 'flow.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  const MIN_FLOW_K = 0.64;
  const DEFAULT_STEP_MS = 460;
  const DEFAULT_REV_STEP_MS = 320;
  const SAFE_MATH_ASCII = /^[0-9a-zA-Z+\-*/=<>().^_{}\\| ,!?]+$/;
  const MATH_SIGNAL = /[\\^_=<>+\-*/]/;

  const util = LessonComponents.util;
  const { element, shape, text, record, write, writeMath } = TeachPaper;
  const { easeInOut, px, stageScale, measureIn, arrowDefs } = AnimKit;

  let instanceSeq = 0;

  /** Renders text or KaTeX math safely without feeding unsupported Unicode symbols to KaTeX. */
  const writeLabel = (into, raw) => {
    if (raw === undefined || raw === null || raw === '') return;
    if (typeof raw === 'object') {
      writeMath(into, raw);
      return;
    }
    const str = text(raw);
    if (str === '') return;
    if (str.includes('$')) {
      write(into, str);
      return;
    }
    if (SAFE_MATH_ASCII.test(str) && MATH_SIGNAL.test(str)) {
      writeMath(into, str);
      return;
    }
    write(into, str);
  };

  const readContent = (raw) => {
    if (typeof raw === 'object' && raw !== null) {
      const obj = record(raw);
      const tex = text(obj['tex']);
      if (tex !== '') return { tex };
      const plain = text(obj['text']);
      if (plain !== '') return { text: plain };
      return '';
    }
    return text(raw);
  };

  const readNum = (raw, fallback) => {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };

  const parseNode = (raw) => {
    const obj = record(raw);
    const kindRaw = text(obj['kind']);
    const kind =
      kindRaw === 'start' || kindRaw === 'op' || kindRaw === 'cond' || kindRaw === 'end'
        ? kindRaw
        : 'op';
    return {
      id: text(obj['id']),
      kind,
      col: readNum(obj['col'], 0),
      row: readNum(obj['row'], 0),
      label: readContent(obj['label']),
      sub: readContent(obj['sub']),
      inverse: text(obj['inverse']),
      tone: text(obj['tone']),
    };
  };

  const parseEdge = (raw) => {
    const obj = record(raw);
    const branchRaw = text(obj['branch']);
    const branch =
      branchRaw === 'yes' || branchRaw === 'no' || branchRaw === 'loop' ? branchRaw : '';
    const bendRaw = text(obj['bend']);
    const bend =
      bendRaw === 'top' || bendRaw === 'bottom' || bendRaw === 'left' || bendRaw === 'right'
        ? bendRaw
        : '';
    return {
      id: text(obj['id']),
      from: text(obj['from']),
      to: text(obj['to']),
      label: readContent(obj['label']),
      branch,
      bend,
      tone: text(obj['tone']),
    };
  };

  const parseTrace = (raw) => {
    const obj = record(raw);
    const vRaw = text(obj['verdict']);
    const verdict = vRaw === 'yes' || vRaw === 'no' ? vRaw : '';
    return {
      id: text(obj['id']),
      roundLabel: text(obj['roundLabel']),
      text: readContent(obj['text']),
      verdict,
    };
  };

  const parseBacktrackCard = (raw) => {
    const obj = record(raw);
    return {
      id: text(obj['id']),
      label: text(obj['label']),
      result: readContent(obj['result']),
      valid: obj['valid'] === true,
      checkNote: text(obj['checkNote']),
      chain: text(obj['chain']),
    };
  };

  const initFlowState = (raw) => {
    const i = record(raw);
    const edgeStates = {};
    for (const [k, v] of Object.entries(record(i['edgeStates']))) edgeStates[k] = text(v);
    const verdicts = {};
    for (const [k, v] of Object.entries(record(i['verdicts']))) {
      const s = text(v);
      if (s === 'yes' || s === 'no') verdicts[k] = s;
    }
    const inverses = {};
    for (const [k, v] of Object.entries(record(i['inverses']))) {
      const s = text(v);
      if (s !== '') inverses[k] = s;
    }
    const ballRaw = i['ball'];
    const ball =
      ballRaw !== null && typeof ballRaw === 'object'
        ? {
            nodeId: text(record(ballRaw)['nodeId']),
            value: readContent(record(ballRaw)['value']),
            mode: text(record(ballRaw)['mode']) === 'rev' ? 'rev' : 'run',
          }
        : null;
    const modeRaw = text(i['mode']);
    const mode = modeRaw === 'run' || modeRaw === 'rev' ? modeRaw : '';
    return {
      title: text(i['title']),
      badge: text(i['badge']),
      mode,
      nodes: util.list(i['nodes']).map(parseNode),
      edges: util.list(i['edges']).map(parseEdge),
      trace: util.list(i['trace']).map(parseTrace),
      backtrack: util.list(i['backtrack']).map(parseBacktrackCard),
      litNodes: util.list(i['litNodes']).map(text),
      revNodes: util.list(i['revNodes']).map(text),
      validNodes: util.list(i['validNodes']).map(text),
      edgeStates,
      verdicts,
      inverses,
      ball,
      caption: text(i['caption']),
      highlighted: util.list(i['highlighted']).map(text),
      spotlighted: util.list(i['spotlighted']).map(text),
    };
  };

  const addUnique = (arr, id) => {
    if (id !== '' && !arr.includes(id)) arr.push(id);
  };

  const fmt = (n) => n.toFixed(1);

  /** Builds a rounded-corner orthogonal polyline SVG path from an array of {x, y} points. */
  const roundedOrthoPath = (pts, radius) => {
    if (pts.length < 2) return '';
    let d = `M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`;
    for (let i = 1; i < pts.length - 1; i += 1) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const next = pts[i + 1];
      const dx1 = curr.x - prev.x;
      const dy1 = curr.y - prev.y;
      const len1 = Math.hypot(dx1, dy1);
      const dx2 = next.x - curr.x;
      const dy2 = next.y - curr.y;
      const len2 = Math.hypot(dx2, dy2);
      const r = Math.min(radius, len1 * 0.45, len2 * 0.45);
      if (r < 1) {
        d += ` L ${fmt(curr.x)} ${fmt(curr.y)}`;
        continue;
      }
      const ax = curr.x - (dx1 / len1) * r;
      const ay = curr.y - (dy1 / len1) * r;
      const bx = curr.x + (dx2 / len2) * r;
      const by = curr.y + (dy2 / len2) * r;
      d += ` L ${fmt(ax)} ${fmt(ay)} Q ${fmt(curr.x)} ${fmt(curr.y)} ${fmt(bx)} ${fmt(by)}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${fmt(last.x)} ${fmt(last.y)}`;
    return d;
  };

  /** Computes SVG path d and clean label anchor { lx, ly } for one flowchart edge. */
  const routeEdge = (edge, fromNode, toNode, boxes, allNodes, bounds, bendSlots, k) => {
    const a = boxes.get(edge.from);
    const b = boxes.get(edge.to);
    if (!a || !b) return null;

    const padStart = 2;
    const padEnd = 5;
    const cornerR = Math.max(7, 11 * k);
    const sameRow = Math.abs(a.cy - b.cy) < 16;
    const sameCol = Math.abs(a.cx - b.cx) < 16;

    // Detect if any intermediate node blocks a direct same-row segment.
    const minC = Math.min(fromNode.col, toNode.col);
    const maxC = Math.max(fromNode.col, toNode.col);
    const blockedRow =
      sameRow &&
      allNodes.some(
        (n) => n.id !== fromNode.id && n.id !== toNode.id && n.row === fromNode.row && n.col > minC && n.col < maxC,
      );

    let bend = edge.bend;
    if (bend === '' && (edge.branch === 'loop' || (sameRow && b.cx < a.cx) || blockedRow)) {
      bend = 'bottom';
    }

    if (bend === 'bottom') {
      const slot = bendSlots.bottom;
      bendSlots.bottom += 1;
      const channelY = bounds.maxB + Math.max(20, 26 * k) + slot * Math.max(16, 20 * k);
      const pts = [
        { x: a.cx, y: a.b + padStart },
        { x: a.cx, y: channelY },
        { x: b.cx, y: channelY },
        { x: b.cx, y: b.b + padEnd },
      ];
      return {
        d: roundedOrthoPath(pts, cornerR),
        lx: (a.cx + b.cx) / 2,
        ly: channelY,
      };
    }

    if (bend === 'top') {
      const slot = bendSlots.top;
      bendSlots.top += 1;
      const channelY = bounds.minT - Math.max(20, 26 * k) - slot * Math.max(16, 20 * k);
      const pts = [
        { x: a.cx, y: a.t - padStart },
        { x: a.cx, y: channelY },
        { x: b.cx, y: channelY },
        { x: b.cx, y: b.t - padEnd },
      ];
      return {
        d: roundedOrthoPath(pts, cornerR),
        lx: (a.cx + b.cx) / 2,
        ly: channelY,
      };
    }

    if (bend === 'left') {
      const slot = bendSlots.left;
      bendSlots.left += 1;
      const channelX = bounds.minL - Math.max(18, 24 * k) - slot * Math.max(14, 18 * k);
      const pts = [
        { x: a.l - padStart, y: a.cy },
        { x: channelX, y: a.cy },
        { x: channelX, y: b.cy },
        { x: b.l - padEnd, y: b.cy },
      ];
      return {
        d: roundedOrthoPath(pts, cornerR),
        lx: channelX,
        ly: (a.cy + b.cy) / 2,
      };
    }

    if (bend === 'right') {
      const slot = bendSlots.right;
      bendSlots.right += 1;
      const channelX = bounds.maxR + Math.max(18, 24 * k) + slot * Math.max(14, 18 * k);
      const pts = [
        { x: a.r + padStart, y: a.cy },
        { x: channelX, y: a.cy },
        { x: channelX, y: b.cy },
        { x: b.r + padEnd, y: b.cy },
      ];
      return {
        d: roundedOrthoPath(pts, cornerR),
        lx: channelX,
        ly: (a.cy + b.cy) / 2,
      };
    }

    // Direct straight horizontal segment
    if (sameRow && b.cx > a.cx) {
      const x1 = a.r + padStart;
      const x2 = Math.max(x1 + 4, b.l - padEnd);
      const y = (a.cy + b.cy) / 2;
      return {
        d: `M ${fmt(x1)} ${fmt(y)} L ${fmt(x2)} ${fmt(y)}`,
        lx: (x1 + x2) / 2,
        ly: y - Math.max(11, 13 * k),
      };
    }

    // Direct straight vertical segment
    if (sameCol) {
      const down = b.cy > a.cy;
      const x = (a.cx + b.cx) / 2;
      const y1 = down ? a.b + padStart : a.t - padStart;
      const y2 = down ? b.t - padEnd : b.b + padEnd;
      return {
        d: `M ${fmt(x)} ${fmt(y1)} L ${fmt(x)} ${fmt(y2)}`,
        lx: x + Math.max(16, 20 * k),
        ly: (y1 + y2) / 2,
      };
    }

    // Fan-out from cond diamond: exit top/bottom vertex, elbow horizontally into target
    if (fromNode.kind === 'cond') {
      const goingUp = b.cy < a.cy;
      const goingRight = b.cx >= a.cx;
      const sy = goingUp ? a.t - padStart : a.b + padStart;
      const ex = goingRight ? b.l - padEnd : b.r + padEnd;
      const pts = [
        { x: a.cx, y: sy },
        { x: a.cx, y: b.cy },
        { x: ex, y: b.cy },
      ];
      return {
        d: roundedOrthoPath(pts, cornerR),
        lx: a.cx + (ex - a.cx) * 0.44,
        ly: b.cy,
      };
    }

    // Converging into end capsule (or node on a different row): exit horizontally, elbow into top/bottom
    if (toNode.kind === 'end') {
      const fromAbove = a.cy < b.cy;
      const goingRight = b.cx >= a.cx;
      const sx = goingRight ? a.r + padStart : a.l - padStart;
      const ey = fromAbove ? b.t - padEnd : b.b + padEnd;
      const pts = [
        { x: sx, y: a.cy },
        { x: b.cx, y: a.cy },
        { x: b.cx, y: ey },
      ];
      return {
        d: roundedOrthoPath(pts, cornerR),
        lx: (sx + b.cx) / 2,
        ly: a.cy + (fromAbove ? -Math.max(11, 13 * k) : Math.max(11, 13 * k)),
      };
    }

    // General smooth S-curve between different rows & columns
    const goingRight = b.cx >= a.cx;
    const sx = goingRight ? a.r + padStart : a.l - padStart;
    const ex = goingRight ? b.l - padEnd : b.r + padEnd;
    const midX = (sx + ex) / 2;
    return {
      d: `M ${fmt(sx)} ${fmt(a.cy)} C ${fmt(midX)} ${fmt(a.cy)}, ${fmt(midX)} ${fmt(b.cy)}, ${fmt(ex)} ${fmt(b.cy)}`,
      lx: midX,
      ly: (a.cy + b.cy) / 2,
    };
  };

  class FlowChart extends LessonComponents.Base {
    constructor(host, input, env) {
      super();
      this.uid = ++instanceSeq;
      this.quiet = record(env)['mode'] === 'practice';
      this.root = element('div', 'lg-fc');
      this.state = initFlowState(input);
      this.view = null;
      this.resizeObserver = null;
      this.drawRaf = 0;
      this.rafId = 0;
      this.timers = [];
      this.animToken = 0;
      this.animResolve = null;

      this.stageEl = null;
      this.svgEl = null;
      this.labelsEl = null;
      this.overlayEl = null;
      this.ballEl = null;
      this.nodeEls = new Map();
      this.edgePaths = new Map();
      this.nodeBoxes = new Map();

      this.call = this.createCommands();
      Sound.pressable(this.root);
      host.append(this.root);
      this.root.addEventListener('click', (ev) => this.handleClick(ev));

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          if (!this.root.isConnected) {
            this.resizeObserver?.disconnect();
            return;
          }
          this.scheduleDraw();
        });
        this.resizeObserver.observe(this.root);
      }

      void document.fonts?.ready.then(() => {
        if (this.root.isConnected) this.scheduleDraw();
      });

      this.render();
    }

    fit(view) {
      this.view = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-fc-k', this.view, MIN_FLOW_K);
      this.drawGeometry();
      return null;
    }

    stop() {
      this.cancelAnim();
      TeachPaper.onDetach(this.root, () => this.resizeObserver?.disconnect());
    }

    getState() {
      return util.clone(this.state);
    }

    setState(next) {
      this.cancelAnim();
      if (next !== null && typeof next === 'object') {
        this.state = initFlowState(next);
        this.render();
      }
    }

    cue(kind, hurry) {
      if (!hurry && !this.quiet) Sound.cue(kind);
    }

    createCommands() {
      return TeachPaper.commands('flow-chart', {
        'flow.load': (v) => this.setState(v ?? {}),
        'flow.run': (v, hurry) => this.runFlow(record(v), hurry),
        'flow.backtrack': (v, hurry) => this.runBacktrack(record(v), hurry),
        'flow.clearTrace': (v) => this.clearTrace(record(v)),
        'point.highlight': (v) => this.setFocus(util.list(v).map(text), []),
        'point.spotlight': (v) => this.setFocus([], util.list(v).map(text)),
        'point.clear': () => this.setFocus([], []),
        'positions.rect': (v) => this.rectFor(v),
      });
    }

    handleClick(ev) {
      if (!(ev.target instanceof Element)) return;
      const node = ev.target.closest('[data-node-id]');
      if (node !== null) {
        const id = node.getAttribute('data-node-id') ?? '';
        if (id !== '') this.emit({ name: 'flow.tap', id });
      }
    }

    cancelAnim() {
      this.animToken += 1;
      if (this.rafId !== 0) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      if (this.drawRaf !== 0) {
        cancelAnimationFrame(this.drawRaf);
        this.drawRaf = 0;
      }
      for (const timer of this.timers) clearTimeout(timer);
      this.timers = [];
      if (this.animResolve !== null) {
        const done = this.animResolve;
        this.animResolve = null;
        done();
      }
    }

    waitMs(ms, token) {
      return new Promise((resolve) => {
        if (token !== this.animToken || ms <= 0) {
          resolve();
          return;
        }
        const id = window.setTimeout(() => {
          this.timers = this.timers.filter((t) => t !== id);
          resolve();
        }, ms);
        this.timers.push(id);
      });
    }

    scheduleDraw() {
      if (this.drawRaf !== 0) cancelAnimationFrame(this.drawRaf);
      this.drawRaf = requestAnimationFrame(() => {
        this.drawRaf = 0;
        if (!this.root.isConnected) return;
        this.drawGeometry();
      });
    }

    setFocus(highlighted, spotlighted) {
      this.state.highlighted = highlighted;
      this.state.spotlighted = spotlighted;
      this.applyDynamicClasses();
      this.drawGeometry();
    }

    clearTrace(opts) {
      this.cancelAnim();
      const s = this.state;
      s.mode = '';
      s.trace = [];
      s.backtrack = [];
      s.litNodes = [];
      s.revNodes = [];
      s.validNodes = [];
      s.edgeStates = {};
      s.verdicts = {};
      s.inverses = {};
      s.ball = null;
      if (opts['keepCaption'] !== true) s.caption = '';
      if (opts['keepFocus'] !== true) {
        s.highlighted = [];
        s.spotlighted = [];
      }
      this.render();
    }

    rectFor(target) {
      const id = text(target);
      if (id === '' || id === 'root') return TeachPaper.rect(this.root);
      const node = this.nodeEls.get(id);
      if (node !== undefined) return TeachPaper.rect(node);
      const edge = this.edgePaths.get(id);
      if (edge !== undefined) return TeachPaper.rect(edge);
      const byAttr = this.root.querySelector(`[data-id="${CSS.escape(id)}"]`);
      return TeachPaper.rect(byAttr);
    }

    markerId(tone) {
      return `fc-arr-${this.uid}-${tone}`;
    }

    currentK() {
      const val = parseFloat(getComputedStyle(this.root).getPropertyValue('--lg-fc-k'));
      return Number.isFinite(val) && val > 0 ? val : 1;
    }

    /** Full DOM rebuild of header, stage, trace strip, backtrack strip, and caption. */
    render() {
      const s = this.state;
      this.root.classList.toggle('lg-fc-has-spot', s.spotlighted.length > 0);
      this.nodeEls.clear();
      this.edgePaths.clear();
      this.nodeBoxes.clear();
      this.ballEl = null;

      const children = [];
      if (s.title !== '' || s.badge !== '') {
        children.push(this.buildHeader());
      }
      children.push(this.buildStage());
      if (s.trace.length > 0) children.push(this.buildTraceStrip());
      if (s.backtrack.length > 0) children.push(this.buildBacktrackStrip());
      if (s.caption !== '') {
        const cap = element('div', 'lg-fc-caption');
        writeLabel(cap, s.caption);
        children.push(cap);
      }

      this.root.replaceChildren(...children);
      if (this.view !== null) TeachPaper.fitScale(this.root, '--lg-fc-k', this.view, MIN_FLOW_K);
      this.drawGeometry();
    }

    buildHeader() {
      const s = this.state;
      const head = element('div', 'lg-fc-head');
      const title = element('div', 'lg-fc-title');
      writeLabel(title, s.title);
      head.append(title);

      const badges = element('div', 'lg-fc-badges');
      if (s.mode === 'run') {
        badges.append(element('div', 'lg-fc-mode-pill lg-fc-mode-run', '正向流转'));
      } else if (s.mode === 'rev') {
        badges.append(element('div', 'lg-fc-mode-pill lg-fc-mode-rev', '逆向倒推'));
      }
      if (s.badge !== '') {
        badges.append(element('div', 'lg-fc-badge', s.badge));
      }
      head.append(badges);
      return head;
    }

    buildStage() {
      const s = this.state;
      const stage = element('div', 'lg-fc-stage');
      this.stageEl = stage;

      // Reserve padding on sides that host loop-back channels or inverse badges.
      const nodeById = new Map(s.nodes.map((n) => [n.id, n]));
      let padTop = false;
      let padBottom = false;
      let padLeft = false;
      let padRight = false;
      for (const e of s.edges) {
        if (e.bend === 'top') padTop = true;
        else if (e.bend === 'bottom') padBottom = true;
        else if (e.bend === 'left') padLeft = true;
        else if (e.bend === 'right') padRight = true;
        else if (e.branch === 'loop') padBottom = true;
        else {
          const from = nodeById.get(e.from);
          const to = nodeById.get(e.to);
          if (from && to && from.row === to.row && to.col < from.col) padBottom = true;
        }
      }
      stage.classList.toggle('lg-fc-pad-top', padTop);
      stage.classList.toggle('lg-fc-pad-bottom', padBottom);
      stage.classList.toggle('lg-fc-pad-left', padLeft);
      stage.classList.toggle('lg-fc-pad-right', padRight);
      stage.classList.toggle('lg-fc-pad-inv', !padTop && Object.keys(s.inverses).length > 0);

      const svg = shape('svg', { class: 'lg-fc-svg', 'aria-hidden': 'true' });
      this.svgEl = svg;

      const grid = element('div', 'lg-fc-grid');
      const cols = s.nodes.reduce((m, n) => Math.max(m, n.col + 1), 1);
      const rows = s.nodes.reduce((m, n) => Math.max(m, n.row + 1), 1);
      grid.style.setProperty('--fc-cols', String(cols));
      grid.style.setProperty('--fc-rows', String(rows));

      for (const n of s.nodes) {
        const el = this.buildNodeEl(n);
        el.style.gridColumn = String(n.col + 1);
        el.style.gridRow = String(n.row + 1);
        this.nodeEls.set(n.id, el);
        grid.append(el);
      }

      const labels = element('div', 'lg-fc-edge-labels');
      this.labelsEl = labels;

      const overlay = element('div', 'lg-fc-overlay');
      this.overlayEl = overlay;

      stage.append(svg, grid, labels, overlay);
      return stage;
    }

    buildNodeEl(n) {
      const s = this.state;
      const btn = element('button', `lg-fc-node lg-fc-node-${n.kind}`);
      btn.type = 'button';
      btn.dataset['id'] = n.id;
      btn.dataset['nodeId'] = n.id;
      if (n.tone !== '') btn.dataset['tone'] = n.tone;

      if (n.kind === 'cond') {
        const dSvg = shape('svg', {
          class: 'lg-fc-diamond-svg',
          viewBox: '0 0 120 76',
          preserveAspectRatio: 'none',
          'aria-hidden': 'true',
        });
        dSvg.append(
          shape('polygon', {
            class: 'lg-fc-diamond-poly',
            points: '60,2 118,38 60,74 2,38',
          }),
        );
        btn.append(dSvg);
      }

      const lbl = element('span', 'lg-fc-node-label');
      writeLabel(lbl, n.label);
      btn.append(lbl);

      if (n.sub !== '') {
        const sub = element('span', 'lg-fc-node-sub');
        writeLabel(sub, n.sub);
        btn.append(sub);
      }

      this.syncNodeClasses(btn, n.id, s);
      btn.setAttribute('aria-label', lbl.textContent.trim() || n.id);
      return btn;
    }

    syncNodeClasses(el, id, s) {
      if (!el) return;
      const verdict = s.verdicts[id];
      el.classList.toggle('lg-fc-lit', s.litNodes.includes(id) || s.highlighted.includes(id));
      el.classList.toggle('lg-fc-rev', s.revNodes.includes(id));
      el.classList.toggle('lg-fc-valid-hit', s.validNodes.includes(id));
      el.classList.toggle('lg-fc-spot', s.spotlighted.includes(id));
      el.classList.toggle('lg-fc-cond-yes', verdict === 'yes');
      el.classList.toggle('lg-fc-cond-no', verdict === 'no');
    }

    applyDynamicClasses() {
      const s = this.state;
      this.root.classList.toggle('lg-fc-has-spot', s.spotlighted.length > 0);
      for (const [id, el] of this.nodeEls) {
        this.syncNodeClasses(el, id, s);
      }
      const traceEl = this.root.querySelector('.lg-fc-trace');
      if (traceEl !== null) {
        traceEl.classList.toggle('lg-fc-lit', s.highlighted.includes('trace'));
      }
      const btEl = this.root.querySelector('.lg-fc-backtrack');
      if (btEl !== null) {
        btEl.classList.toggle('lg-fc-lit', s.highlighted.includes('backtrack'));
      }
    }

    buildTraceStrip() {
      const s = this.state;
      const strip = element('div', 'lg-fc-trace');
      strip.dataset['id'] = 'trace';
      if (s.highlighted.includes('trace')) strip.classList.add('lg-fc-lit');
      strip.append(element('span', 'lg-fc-trace-head', '推演记录'));

      for (const item of s.trace) {
        const cls =
          item.verdict === 'yes'
            ? 'lg-fc-trace-chip lg-fc-trace-chip-yes'
            : item.verdict === 'no'
              ? 'lg-fc-trace-chip lg-fc-trace-chip-no'
              : 'lg-fc-trace-chip';
        const chip = element('div', cls);
        if (item.roundLabel !== '') {
          chip.append(element('span', 'lg-fc-trace-round', `${item.roundLabel}:`));
        }
        const body = element('span');
        writeLabel(body, item.text);
        chip.append(body);
        if (item.verdict === 'yes') {
          chip.append(element('span', 'lg-fc-trace-tag lg-fc-trace-tag-yes', '✓ 是'));
        } else if (item.verdict === 'no') {
          chip.append(element('span', 'lg-fc-trace-tag lg-fc-trace-tag-no', '↺ 否'));
        }
        strip.append(chip);
      }
      return strip;
    }

    buildBacktrackStrip() {
      const s = this.state;
      const wrap = element('div', 'lg-fc-backtrack');
      wrap.dataset['id'] = 'backtrack';
      if (s.highlighted.includes('backtrack')) wrap.classList.add('lg-fc-lit');

      for (const item of s.backtrack) {
        const card = element(
          'div',
          `lg-fc-bt-card ${item.valid ? 'lg-fc-bt-card-valid' : 'lg-fc-bt-card-invalid'}`,
        );
        if (item.id !== '') card.dataset['id'] = item.id;

        const top = element('div', 'lg-fc-bt-top');
        top.append(element('span', 'lg-fc-bt-label', item.label || '反推路径'));
        top.append(
          element(
            'span',
            `lg-fc-bt-stamp ${item.valid ? 'lg-fc-bt-stamp-valid' : 'lg-fc-bt-stamp-invalid'}`,
            item.valid ? '✓ 符合条件' : '✕ 不合条件，舍去',
          ),
        );
        card.append(top);

        const body = element('div', 'lg-fc-bt-body');
        if (item.chain !== '') {
          const chain = element('span', 'lg-fc-bt-chain');
          writeLabel(chain, item.chain);
          body.append(chain);
        }
        if (item.result !== '') {
          const res = element('span', 'lg-fc-bt-result');
          writeLabel(res, item.result);
          body.append(res);
        }
        card.append(body);

        if (item.checkNote !== '') {
          const note = element('div', 'lg-fc-bt-note');
          writeLabel(note, item.checkNote);
          card.append(note);
        }
        wrap.append(card);
      }
      return wrap;
    }

    /** Measures all nodes in zoom-compensated stage space, draws SVG edges, edge pills, and static overlays. */
    drawGeometry() {
      const stage = this.stageEl;
      const svg = this.svgEl;
      const labelsEl = this.labelsEl;
      if (!stage || !svg || !labelsEl) return;

      const w = stage.offsetWidth;
      const h = stage.offsetHeight;
      if (w <= 0 || h <= 0) return;

      const scale = stageScale(stage);
      const boxes = new Map();
      let minL = Infinity;
      let maxR = -Infinity;
      let minT = Infinity;
      let maxB = -Infinity;

      for (const [id, el] of this.nodeEls) {
        const m = measureIn(el, scale);
        if (m === null) continue;
        boxes.set(id, m);
        if (m.l < minL) minL = m.l;
        if (m.r > maxR) maxR = m.r;
        if (m.t < minT) minT = m.t;
        if (m.b > maxB) maxB = m.b;
      }
      this.nodeBoxes = boxes;

      svg.setAttribute('viewBox', `0 0 ${fmt(w)} ${fmt(h)}`);
      svg.replaceChildren();
      labelsEl.replaceChildren();
      this.edgePaths.clear();

      const defs = arrowDefs(
        [
          [this.markerId('default'), 'var(--th-edge)'],
          [this.markerId('loop'), 'var(--th-staff)'],
          [this.markerId('lit'), 'var(--th-accent)'],
          [this.markerId('yes'), 'var(--th-glass-right)'],
          [this.markerId('no'), 'var(--th-alert)'],
          [this.markerId('rev'), 'var(--th-wood-a)'],
          [this.markerId('rev-valid'), 'var(--th-glass-right)'],
          [this.markerId('rev-invalid'), 'var(--th-wrong)'],
        ],
        { width: 6.5, height: 6.5, refX: 7.5, refY: 5 },
      );
      svg.append(defs);

      const s = this.state;
      const nodeById = new Map(s.nodes.map((n) => [n.id, n]));
      const bounds = { minL, maxR, minT, maxB };
      const bendSlots = { top: 0, bottom: 0, left: 0, right: 0 };
      const k = this.currentK();

      for (const edge of s.edges) {
        const fromNode = nodeById.get(edge.from);
        const toNode = nodeById.get(edge.to);
        if (!fromNode || !toNode) continue;

        const geom = routeEdge(edge, fromNode, toNode, boxes, s.nodes, bounds, bendSlots, k);
        if (geom === null) continue;

        const st = s.edgeStates[edge.id] ?? '';
        const isSpot = s.spotlighted.includes(edge.id);
        const isHi = s.highlighted.includes(edge.id);

        let cls = 'lg-fc-edge';
        let marker = 'default';
        if (edge.branch === 'loop') {
          cls += ' lg-fc-edge-loop';
          marker = 'loop';
        }
        if (st === 'lit' || isHi) {
          cls += ' lg-fc-edge-lit';
          marker = 'lit';
        } else if (st === 'yes') {
          cls += ' lg-fc-edge-yes';
          marker = 'yes';
        } else if (st === 'no') {
          cls += ' lg-fc-edge-no';
          marker = 'no';
        } else if (st === 'rev') {
          cls += ' lg-fc-edge-rev';
          marker = 'rev';
        } else if (st === 'rev-valid') {
          cls += ' lg-fc-edge-rev-valid';
          marker = 'rev-valid';
        } else if (st === 'rev-invalid') {
          cls += ' lg-fc-edge-rev-invalid';
          marker = 'rev-invalid';
        }
        if (isSpot) {
          cls += ' lg-fc-edge-spot';
          marker = 'lit';
        }

        const path = shape('path', {
          d: geom.d,
          class: cls,
          'marker-end': `url(#${this.markerId(marker)})`,
          'data-edge-id': edge.id,
        });
        svg.append(path);
        this.edgePaths.set(edge.id, path);

        if (edge.label !== '') {
          let pillCls = 'lg-fc-edge-pill';
          if (edge.branch === 'yes') pillCls += ' lg-fc-edge-pill-yes';
          else if (edge.branch === 'no') pillCls += ' lg-fc-edge-pill-no';
          else if (edge.branch === 'loop') pillCls += ' lg-fc-edge-pill-loop';

          if (st === 'lit' || st === 'yes' || st === 'no') pillCls += ' lg-fc-edge-pill-lit';
          else if (st === 'rev-valid') pillCls += ' lg-fc-edge-pill-rev-valid';
          else if (st === 'rev-invalid') pillCls += ' lg-fc-edge-pill-rev-invalid';

          const pill = element('div', pillCls);
          writeLabel(pill, edge.label);
          pill.style.left = px(Math.max(18, Math.min(w - 18, geom.lx)));
          pill.style.top = px(Math.max(10, Math.min(h - 10, geom.ly)));
          labelsEl.append(pill);
        }
      }

      this.renderStaticOverlays(w, h);
    }

    /** Renders settled verdicts, inverse-op badges, and resting ball inside overlayEl. */
    renderStaticOverlays(stageW, stageH) {
      const overlay = this.overlayEl;
      if (!overlay) return;
      overlay.replaceChildren();
      this.ballEl = null;

      const s = this.state;
      const k = this.currentK();

      // Verdict badges perched cleanly over cond diamond apex
      for (const [nodeId, v] of Object.entries(s.verdicts)) {
        const box = this.nodeBoxes.get(nodeId);
        if (!box) continue;
        const badge = element(
          'div',
          `lg-fc-verdict ${v === 'yes' ? 'lg-fc-verdict-yes' : 'lg-fc-verdict-no'}`,
          v === 'yes' ? '✓ 是' : '✕ 否',
        );
        badge.style.left = px(Math.max(22, Math.min(stageW - 22, box.cx)));
        badge.style.top = px(Math.max(11, box.t - 1));
        overlay.append(badge);
      }

      // Inverse operation badges beside op nodes (de-overlapped on narrow screens)
      const invEntries = [];
      for (const [nodeId, invText] of Object.entries(s.inverses)) {
        const box = this.nodeBoxes.get(nodeId);
        if (!box) continue;
        const inv = element('div', 'lg-fc-inv-badge');
        writeLabel(inv, invText);
        const cx = Math.max(26, Math.min(stageW - 26, box.cx));
        const top = Math.max(19, box.t - Math.max(4, 6 * k));
        inv.style.left = px(cx);
        inv.style.top = px(top);
        overlay.append(inv);
        invEntries.push({ el: inv, cx, top, w: inv.offsetWidth });
      }
      if (invEntries.length > 1) {
        invEntries.sort((a, b) => a.cx - b.cx);
        for (let i = 1; i < invEntries.length; i += 1) {
          const prev = invEntries[i - 1];
          const curr = invEntries[i];
          if (Math.abs(prev.top - curr.top) < 16) {
            const minGap = 4;
            const need = prev.w / 2 + curr.w / 2 + minGap - (curr.cx - prev.cx);
            if (need > 0) {
              const shift = need / 2;
              prev.cx = Math.max(prev.w / 2 + 2, prev.cx - shift);
              curr.cx = Math.min(stageW - curr.w / 2 - 2, curr.cx + shift);
              prev.el.style.left = px(prev.cx);
              curr.el.style.left = px(curr.cx);
            }
          }
        }
      }

      // Settled ball perched cleanly above node rim so node text stays unobstructed
      if (s.ball !== null && s.ball.nodeId !== '') {
        const box = this.nodeBoxes.get(s.ball.nodeId);
        if (box) {
          const ball = this.createBallEl(s.ball.value, s.ball.mode);
          ball.style.left = px(Math.max(18, Math.min(stageW - 18, box.cx)));
          ball.style.top = px(Math.max(12, Math.min(stageH - 12, box.t - Math.max(5, 7 * k))));
          overlay.append(ball);
          this.ballEl = ball;
        }
      }
    }

    createBallEl(value, mode) {
      const ball = element('div', mode === 'rev' ? 'lg-fc-ball lg-fc-ball-rev' : 'lg-fc-ball');
      writeLabel(ball, value);
      return ball;
    }

    setBallValue(ball, value, animate) {
      ball.replaceChildren();
      writeLabel(ball, value);
      if (animate) {
        ball.classList.remove('lg-fc-ball-morph');
        void ball.offsetWidth;
        ball.classList.add('lg-fc-ball-morph');
      }
    }

    pulseNode(nodeId) {
      const el = this.nodeEls.get(nodeId);
      if (!el) return;
      el.classList.remove('lg-fc-pulse');
      void el.offsetWidth;
      el.classList.add('lg-fc-pulse');
    }

    /** Animates a ball smoothly along an SVGPathElement at 60fps, forward or backward. */
    animateAlongEdge(edgeId, ball, reverse, durationMs, token) {
      return new Promise((resolve) => {
        const path = this.edgePaths.get(edgeId);
        const svg = this.svgEl;
        if (!path || !svg || durationMs <= 0) {
          resolve();
          return;
        }
        const total = path.getTotalLength();
        if (total <= 0) {
          resolve();
          return;
        }

        // Animated progress glow trail overlay along the exact SVG path
        const trail = shape('path', {
          d: path.getAttribute('d') ?? '',
          class: reverse ? 'lg-fc-edge-trail lg-fc-edge-trail-rev' : 'lg-fc-edge-trail',
        });
        trail.style.strokeDasharray = `${total.toFixed(1)} ${total.toFixed(1)}`;
        trail.style.strokeDashoffset = total.toFixed(1);
        svg.append(trail);

        const startTs = performance.now();
        const tick = (now) => {
          if (token !== this.animToken || !this.root.isConnected) {
            trail.remove();
            this.rafId = 0;
            resolve();
            return;
          }
          const rawP = Math.min(1, (now - startTs) / durationMs);
          const p = easeInOut(rawP);
          const curPath = this.edgePaths.get(edgeId) ?? path;
          const curLen = curPath.getTotalLength();
          const dist = reverse ? curLen * (1 - p) : curLen * p;
          const pt = curPath.getPointAtLength(Math.max(0, Math.min(curLen, dist)));
          ball.style.left = px(pt.x);
          ball.style.top = px(pt.y);

          if (reverse) {
            trail.style.strokeDashoffset = (-curLen * (1 - p)).toFixed(1);
          } else {
            trail.style.strokeDashoffset = (curLen * (1 - p)).toFixed(1);
          }

          if (rawP < 1) {
            this.rafId = requestAnimationFrame(tick);
          } else {
            trail.remove();
            this.rafId = 0;
            resolve();
          }
        };
        this.rafId = requestAnimationFrame(tick);
      });
    }

    /** Appends or refreshes the bottom trace strip without tearing down the active SVG stage. */
    syncTraceStrip() {
      const existing = this.root.querySelector('.lg-fc-trace');
      if (this.state.trace.length === 0) {
        existing?.remove();
        return;
      }
      const next = this.buildTraceStrip();
      if (existing !== null) {
        existing.replaceWith(next);
      } else {
        const cap = this.root.querySelector('.lg-fc-caption');
        const bt = this.root.querySelector('.lg-fc-backtrack');
        if (bt !== null) bt.before(next);
        else if (cap !== null) cap.before(next);
        else this.root.append(next);
      }
      if (this.view !== null) TeachPaper.fitScale(this.root, '--lg-fc-k', this.view, MIN_FLOW_K);
    }

    /** Appends or refreshes the bottom backtrack strip without tearing down the active SVG stage. */
    syncBacktrackStrip() {
      const existing = this.root.querySelector('.lg-fc-backtrack');
      if (this.state.backtrack.length === 0) {
        existing?.remove();
        return;
      }
      const next = this.buildBacktrackStrip();
      if (existing !== null) {
        existing.replaceWith(next);
      } else {
        const cap = this.root.querySelector('.lg-fc-caption');
        if (cap !== null) cap.before(next);
        else this.root.append(next);
      }
      if (this.view !== null) TeachPaper.fitScale(this.root, '--lg-fc-k', this.view, MIN_FLOW_K);
    }

    /** Updates caption in place without rebuilding the SVG stage. */
    syncCaption() {
      const existing = this.root.querySelector('.lg-fc-caption');
      if (this.state.caption === '') {
        existing?.remove();
        return;
      }
      const cap = element('div', 'lg-fc-caption');
      writeLabel(cap, this.state.caption);
      if (existing !== null) existing.replaceWith(cap);
      else this.root.append(cap);
    }

    /** Command: flow.run({ startValue, steps, roundLabel?, clearTrace?, duration?, caption? }) */
    async runFlow(payload, hurry) {
      this.cancelAnim();
      const token = this.animToken;
      const s = this.state;

      const startValue = readContent(payload['startValue']);
      const steps = util.list(payload['steps']).map((raw) => {
        const o = record(raw);
        const v = text(o['verdict']);
        return {
          edgeId: text(o['edgeId']),
          toNode: text(o['toNode']),
          value: o['value'] !== undefined ? readContent(o['value']) : undefined,
          note: text(o['note']),
          verdict: v === 'yes' || v === 'no' ? v : '',
          roundLabel: text(o['roundLabel']),
          traceText: o['traceText'] !== undefined ? readContent(o['traceText']) : '',
        };
      });
      const topRoundLabel = text(payload['roundLabel']);
      const clearTraceFlag = payload['clearTrace'] === true;
      const totalDur = readNum(payload['duration'], 0);
      const caption = text(payload['caption']);

      // Prepare clean forward-run state
      s.mode = 'run';
      s.backtrack = [];
      s.revNodes = [];
      s.validNodes = [];
      s.inverses = {};
      s.litNodes = [];
      s.edgeStates = {};
      s.verdicts = {};
      s.ball = null;
      if (clearTraceFlag) s.trace = [];
      if (payload['caption'] !== undefined) s.caption = caption;

      const startNode =
        s.nodes.find((n) => n.kind === 'start') ??
        (steps[0] ? s.nodes.find((n) => n.id === s.edges.find((e) => e.id === steps[0].edgeId)?.from) : s.nodes[0]);
      const startId = startNode ? startNode.id : '';
      if (startId !== '') addUnique(s.litNodes, startId);

      // Instant settlement when hurry is requested
      if (hurry) {
        let curVal = startValue;
        let lastNodeId = startId;
        let stepTraced = false;
        let lapStartVal = startValue;
        const edgeById = new Map(s.edges.map((e) => [e.id, e]));

        for (const st of steps) {
          const edge = edgeById.get(st.edgeId);
          if (st.value !== undefined) curVal = st.value;
          if (st.toNode !== '') {
            addUnique(s.litNodes, st.toNode);
            lastNodeId = st.toNode;
          }
          if (st.verdict !== '' && st.toNode !== '') s.verdicts[st.toNode] = st.verdict;
          if (st.edgeId !== '') {
            s.edgeStates[st.edgeId] =
              edge?.branch === 'yes' ? 'yes' : edge?.branch === 'no' || edge?.branch === 'loop' ? 'no' : 'lit';
          }
          if (st.roundLabel !== '' || st.traceText !== '') {
            stepTraced = true;
            s.trace.push({
              id: `t-${s.trace.length + 1}`,
              roundLabel: st.roundLabel,
              text:
                st.traceText !== ''
                  ? st.traceText
                  : `${text(lapStartVal)} → ${text(curVal)}`,
              verdict: st.verdict,
            });
            lapStartVal = curVal;
          }
        }
        if (!stepTraced && topRoundLabel !== '') {
          const lastVerdict = [...steps].reverse().find((x) => x.verdict !== '')?.verdict ?? '';
          s.trace.push({
            id: `t-${s.trace.length + 1}`,
            roundLabel: topRoundLabel,
            text: `${text(startValue)} → ${text(curVal)}`,
            verdict: lastVerdict,
          });
        }
        s.ball = lastNodeId !== '' ? { nodeId: lastNodeId, value: curVal, mode: 'run' } : null;
        this.render();
        return;
      }

      // Render fresh stage before starting 60fps animation
      this.render();
      if (token !== this.animToken || !this.root.isConnected) return;

      const stepMs =
        totalDur > 0 && steps.length > 0
          ? Math.max(220, Math.round(totalDur / steps.length))
          : DEFAULT_STEP_MS;
      const nodeById = new Map(s.nodes.map((n) => [n.id, n]));
      const edgeById = new Map(s.edges.map((e) => [e.id, e]));

      // Spawn glowing Data Ball on start node
      const overlay = this.overlayEl;
      if (!overlay) return;
      const ball = this.createBallEl(startValue, 'run');
      const startBox = this.nodeBoxes.get(startId);
      if (startBox) {
        ball.style.left = px(startBox.cx);
        ball.style.top = px(startBox.cy);
      }
      overlay.append(ball);
      this.ballEl = ball;

      this.pulseNode(startId);
      this.cue('pop', false);
      await this.waitMs(180, token);
      if (token !== this.animToken) return;

      let curVal = startValue;
      let lastNodeId = startId;
      let lapStartVal = startValue;
      let stepTraced = false;

      for (const st of steps) {
        if (token !== this.animToken) return;
        const edge = edgeById.get(st.edgeId);

        if (st.edgeId !== '') {
          await this.animateAlongEdge(st.edgeId, ball, false, stepMs, token);
          if (token !== this.animToken) return;
          s.edgeStates[st.edgeId] =
            edge?.branch === 'yes' ? 'yes' : edge?.branch === 'no' || edge?.branch === 'loop' ? 'no' : 'lit';
        }

        const targetNode = nodeById.get(st.toNode);
        if (st.toNode !== '') {
          addUnique(s.litNodes, st.toNode);
          lastNodeId = st.toNode;
          this.syncNodeClasses(this.nodeEls.get(st.toNode), st.toNode, s);
          this.pulseNode(st.toNode);
          const toBox = this.nodeBoxes.get(st.toNode);
          if (toBox) {
            ball.style.left = px(toBox.cx);
            ball.style.top = px(toBox.cy);
          }
        }

        if (st.value !== undefined) {
          const changed = text(st.value) !== text(curVal);
          curVal = st.value;
          this.setBallValue(ball, curVal, changed);
        }

        if (targetNode?.kind === 'cond') {
          this.cue('branch', false);
          if (st.verdict !== '') {
            s.verdicts[st.toNode] = st.verdict;
            this.syncNodeClasses(this.nodeEls.get(st.toNode), st.toNode, s);
          }
        } else if (targetNode?.kind === 'end') {
          this.cue('cancel', false);
        } else {
          this.cue('move', false);
        }

        // Refresh edge strokes + verdict badges while preserving live ball
        this.drawGeometry();
        if (this.overlayEl && !ball.isConnected) this.overlayEl.append(ball);
        this.ballEl = ball;

        // Append step-level trace entry (e.g., as each loop round completes!)
        if (st.roundLabel !== '' || st.traceText !== '') {
          stepTraced = true;
          s.trace.push({
            id: `t-${s.trace.length + 1}`,
            roundLabel: st.roundLabel,
            text:
              st.traceText !== ''
                ? st.traceText
                : `${text(lapStartVal)} → ${text(curVal)}`,
            verdict: st.verdict,
          });
          lapStartVal = curVal;
          this.syncTraceStrip();
          this.drawGeometry();
          if (this.overlayEl && !ball.isConnected) this.overlayEl.append(ball);
          this.ballEl = ball;
        }

        await this.waitMs(targetNode?.kind === 'cond' ? 280 : 190, token);
      }

      if (token !== this.animToken) return;

      // Append top-level round trace chip if none was appended at step level
      if (!stepTraced && topRoundLabel !== '') {
        const lastVerdict = [...steps].reverse().find((x) => x.verdict !== '')?.verdict ?? '';
        s.trace.push({
          id: `t-${s.trace.length + 1}`,
          roundLabel: topRoundLabel,
          text: `${text(startValue)} → ${text(curVal)}`,
          verdict: lastVerdict,
        });
        this.syncTraceStrip();
      }

      s.ball = lastNodeId !== '' ? { nodeId: lastNodeId, value: curVal, mode: 'run' } : null;
      this.drawGeometry();
    }

    /** Command: flow.backtrack({ targetValue, paths, append?, duration?, caption? }) */
    async runBacktrack(payload, hurry) {
      this.cancelAnim();
      const token = this.animToken;
      const s = this.state;

      const append = payload['append'] === true;
      const targetValue = readContent(payload['targetValue']);
      const baseIndex = append ? s.backtrack.length : 0;
      const existingCardIds = append
        ? new Set(s.backtrack.map((c) => c.id).filter(Boolean))
        : new Set();

      const rawPaths = util.list(payload['paths']).map((raw, idx) => {
        const o = record(raw);
        const explicitId = text(o['id']);
        return {
          id: explicitId || `bt-${baseIndex + idx + 1}`,
          explicitId,
          label: text(o['label']),
          valid: o['valid'] === true,
          checkNote: text(o['checkNote']),
          result: readContent(o['result']),
          chain: text(o['chain']),
          edges: util.list(o['edges']).map((eraw) => {
            const eo = record(eraw);
            return {
              edgeId: text(eo['edgeId']),
              fromNode: text(eo['fromNode']),
              inverseLabel: text(eo['inverseLabel']),
              value: eo['value'] !== undefined ? readContent(eo['value']) : undefined,
              note: text(eo['note']),
            };
          }),
        };
      });
      const paths = append
        ? rawPaths.filter((p) => p.explicitId === '' || !existingCardIds.has(p.explicitId))
        : rawPaths;
      const totalDur = readNum(payload['duration'], 0);
      const caption = text(payload['caption']);

      // Preserve prior completed backtrack state when append === true; otherwise reset cleanly
      s.mode = 'rev';
      s.litNodes = [];
      s.verdicts = {};
      s.trace = [];
      s.ball = null;
      if (!append) {
        s.revNodes = [];
        s.validNodes = [];
        s.edgeStates = {};
        s.inverses = {};
        s.backtrack = [];
      }
      if (payload['caption'] !== undefined) s.caption = caption;

      const priorValidEdges = new Set();
      const priorInvalidEdges = new Set();
      if (append) {
        for (const [eid, est] of Object.entries(s.edgeStates)) {
          if (est === 'rev-valid') priorValidEdges.add(eid);
          else if (est === 'rev-invalid') priorInvalidEdges.add(eid);
        }
      }

      const nodeById = new Map(s.nodes.map((n) => [n.id, n]));
      const endNode = s.nodes.find((n) => n.kind === 'end') ?? s.nodes[s.nodes.length - 1];
      const endId = endNode ? endNode.id : '';
      if (endId !== '') addUnique(s.revNodes, endId);

      // Pre-compute edge validity: an edge stays green if ANY valid path uses it,
      // and turns red dashed if ONLY invalid paths use it.
      const buildChainStr = (p) => {
        if (p.chain !== '') return p.chain;
        const vals = [text(targetValue)];
        for (const e of p.edges) {
          if (e.value !== undefined && text(e.value) !== '' && text(e.value) !== vals[vals.length - 1]) {
            vals.push(text(e.value));
          }
        }
        return vals.join(' → ');
      };

      const applyPathFinalEdgeStates = (completedPaths) => {
        const validSet = new Set(priorValidEdges);
        const invalidSet = new Set(priorInvalidEdges);
        for (const cp of completedPaths) {
          for (const step of cp.edges) {
            if (step.edgeId === '') continue;
            if (cp.valid) validSet.add(step.edgeId);
            else invalidSet.add(step.edgeId);
          }
        }
        for (const id of invalidSet) {
          if (!validSet.has(id)) s.edgeStates[id] = 'rev-invalid';
        }
        for (const id of validSet) {
          s.edgeStates[id] = 'rev-valid';
        }
      };

      // Instant settlement when hurry is true
      if (hurry) {
        for (const p of paths) {
          for (const step of p.edges) {
            if (step.fromNode !== '') {
              addUnique(s.revNodes, step.fromNode);
              const fn = nodeById.get(step.fromNode);
              const inv = step.inverseLabel !== '' ? step.inverseLabel : fn?.inverse ?? '';
              if (inv !== '') s.inverses[step.fromNode] = inv;
            }
          }
          const lastFrom = p.edges[p.edges.length - 1]?.fromNode ?? '';
          if (p.valid && lastFrom !== '') addUnique(s.validNodes, lastFrom);
          s.backtrack.push({
            id: p.id,
            label: p.label,
            result: p.result,
            valid: p.valid,
            checkNote: p.checkNote,
            chain: buildChainStr(p),
          });
        }
        applyPathFinalEdgeStates(paths);
        // Hide transient ball once final verdict cards are stamped
        s.ball = null;
        this.render();
        return;
      }

      // Render fresh stage with inverse-badge top padding pre-reserved so geometry never jumps!
      const hasAnyInv =
        Object.keys(s.inverses).length > 0 ||
        paths.some((p) =>
          p.edges.some((e) => e.inverseLabel !== '' || (nodeById.get(e.fromNode)?.inverse ?? '') !== ''),
        );
      this.render();
      if (hasAnyInv && this.stageEl && !this.stageEl.classList.contains('lg-fc-pad-top')) {
        this.stageEl.classList.add('lg-fc-pad-inv');
        this.drawGeometry();
      }
      if (token !== this.animToken || !this.root.isConnected) return;

      const totalSteps = paths.reduce((acc, p) => acc + p.edges.length, 0);
      const stepMs =
        totalDur > 0 && totalSteps > 0
          ? Math.max(200, Math.round(totalDur / totalSteps))
          : DEFAULT_REV_STEP_MS;

      const completed = [];

      for (const p of paths) {
        if (token !== this.animToken) return;
        const overlay = this.overlayEl;
        if (!overlay) return;

        // Spawn reverse pulse ball at output node
        const ball = this.createBallEl(targetValue, 'rev');
        const endBox = this.nodeBoxes.get(endId);
        if (endBox) {
          ball.style.left = px(endBox.cx);
          ball.style.top = px(endBox.cy);
        }
        overlay.append(ball);
        this.ballEl = ball;
        this.pulseNode(endId);
        this.cue('pop', false);
        await this.waitMs(140, token);
        if (token !== this.animToken) return;

        let curVal = targetValue;

        for (const step of p.edges) {
          if (token !== this.animToken) return;

          if (step.edgeId !== '') {
            await this.animateAlongEdge(step.edgeId, ball, true, stepMs, token);
            if (token !== this.animToken) return;
            s.edgeStates[step.edgeId] = 'rev';
          }

          if (step.fromNode !== '') {
            addUnique(s.revNodes, step.fromNode);
            const fn = nodeById.get(step.fromNode);
            const inv = step.inverseLabel !== '' ? step.inverseLabel : fn?.inverse ?? '';
            if (inv !== '') {
              s.inverses[step.fromNode] = inv;
            }
            const fEl = this.nodeEls.get(step.fromNode);
            if (fEl) this.syncNodeClasses(fEl, step.fromNode, s);
            this.pulseNode(step.fromNode);
            const fBox = this.nodeBoxes.get(step.fromNode);
            if (fBox) {
              ball.style.left = px(fBox.cx);
              ball.style.top = px(fBox.cy);
            }
            this.cue(fn?.kind === 'op' ? 'split' : 'tick', false);
          }

          if (step.value !== undefined) {
            const changed = text(step.value) !== text(curVal);
            curVal = step.value;
            this.setBallValue(ball, curVal, changed);
          }

          this.drawGeometry();
          if (this.overlayEl && !ball.isConnected) this.overlayEl.append(ball);
          this.ballEl = ball;
          await this.waitMs(110, token);
        }

        if (token !== this.animToken) return;

        // Path completed: stamp valid/invalid card and color the branch
        completed.push(p);
        applyPathFinalEdgeStates(completed);
        const lastFrom = p.edges[p.edges.length - 1]?.fromNode ?? '';
        if (p.valid && lastFrom !== '') {
          addUnique(s.validNodes, lastFrom);
          const lEl = this.nodeEls.get(lastFrom);
          if (lEl) this.syncNodeClasses(lEl, lastFrom, s);
          this.cue('cancel', false);
        } else {
          this.cue('split', false);
        }

        s.backtrack.push({
          id: p.id,
          label: p.label,
          result: p.result,
          valid: p.valid,
          checkNote: p.checkNote,
          chain: buildChainStr(p),
        });
        this.syncBacktrackStrip();
        this.drawGeometry();
        await this.waitMs(260, token);
      }

      if (token !== this.animToken) return;
      // Hide transient ball once final verdict cards are stamped
      s.ball = null;
      this.drawGeometry();
    }
  }

  LessonComponents.register('flow-chart', {
    interfaces: ['flow', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new FlowChart(holder, input, env),
  });
}
