"use strict";
// RelationTable (logic/relation-table): dynamic quantity relation matrix with
// KaTeX headers & cells, 60fps time/transfer shift sweeps, zero-overlap SVG
// relation arcs/brackets, and an optional linked piecewise work-rate progress track.
//
// Inputs: { title?, badge?, cornerLabel?, columns: [...], rows: [...],
//           links?: [...], bar?: { title?, totalLabel?, segments: [...], summary? },
//           caption? }.
// Interfaces: table, point, positions.
//   table.load      load or replace the table, links, and optional progress bar
//   table.reveal    unveil hidden rows, columns, or specific cells ('rowId:colId')
//   table.shift     60fps sweep wave + floating delta pills from fromCol to toCol
//   table.link      draw glowing zero-overlap SVG arcs/brackets connecting cells
//   table.progress  60fps fill of piecewise bar segment(s) + matching row glow + summary brace
//   table.clear     clear link arcs & highlights (or { reset: true } for full reset)
//   point.highlight / point.spotlight / point.clear
//   positions.rect  bounding rect of any row, col, cell ('rowId:colId'), segment, link, bar, or root
// Events: { name: 'table.tap', id, kind }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  const MIN_RT_K = 0.68;
  const TONE_SET = new Set(['blue', 'teal', 'amber', 'green', 'wrong']);
  const BRACE_D =
    'M 2 2 C 2 8, 8 9, 20 9 L 44 9 C 48 9, 50 11, 50 14 ' +
    'C 50 11, 52 9, 56 9 L 80 9 C 92 9, 98 8, 98 2';
  let seqId = 0;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath, write } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, quad, px, stageScale, measureIn, arrowDefs } = AnimKit;

  const toneOf = (value, fallback = '') => {
    const t = text(value);
    return TONE_SET.has(t) ? t : fallback;
  };

  const toneVar = (tone) => {
    if (tone === 'teal') return 'var(--th-wood-a)';
    if (tone === 'amber') return 'var(--th-alert)';
    if (tone === 'green') return 'var(--th-glass-right)';
    if (tone === 'wrong') return 'var(--th-wrong)';
    return 'var(--th-accent)';
  };

  const writeLabel = (target, content) => {
    if (content === undefined || content === null || content === '') return;
    if (typeof content === 'object') {
      writeMath(target, content);
      return;
    }
    const s = text(content);
    if (s === '') return;
    if (s.includes('$')) write(target, s);
    else writeMath(target, s);
  };

  const parseCell = (raw) => {
    if (raw === undefined || raw === null) return { text: '' };
    if (typeof raw === 'string' || typeof raw === 'number') {
      return { text: String(raw) };
    }
    const obj = record(raw);
    const tex = text(obj.tex);
    const txt = text(obj.text);
    const note = text(obj.note);
    const tone = toneOf(obj.tone);
    const hidden = obj.hidden === true;
    return {
      ...(tex !== '' ? { tex } : {}),
      ...(txt !== '' ? { text: txt } : {}),
      ...(note !== '' ? { note } : {}),
      ...(tone !== '' ? { tone } : {}),
      ...(hidden ? { hidden: true } : {}),
    };
  };

  const parseColumn = (raw, idx) => {
    const obj = record(raw);
    const id = text(obj.id) || `c${idx}`;
    const tone = toneOf(obj.tone);
    const label =
      typeof obj.label === 'object' && obj.label !== null ? obj.label : text(obj.label) || id;
    return {
      id,
      label,
      ...(tone !== '' ? { tone } : {}),
      hidden: obj.hidden === true,
    };
  };

  const parseRow = (raw, idx) => {
    const obj = record(raw);
    const id = text(obj.id) || `r${idx}`;
    const tone = toneOf(obj.tone);
    const barSegmentId = text(obj.barSegmentId);
    const label =
      typeof obj.label === 'object' && obj.label !== null ? obj.label : text(obj.label) || id;
    const rawCells = record(obj.cells);
    const cells = {};
    for (const [colId, val] of Object.entries(rawCells)) {
      cells[colId] = parseCell(val);
    }
    return {
      id,
      label,
      ...(tone !== '' ? { tone } : {}),
      ...(barSegmentId !== '' ? { barSegmentId } : {}),
      hidden: obj.hidden === true,
      cells,
    };
  };

  const parseLink = (raw, idx) => {
    const obj = record(raw);
    const from = text(obj.from);
    const to = text(obj.to);
    if (from === '' || to === '') return null;
    const id = text(obj.id) || `link-${idx}`;
    const kind = text(obj.kind) || 'equal';
    const tone = toneOf(obj.tone, kind === 'diff' ? 'amber' : 'blue');
    const label =
      typeof obj.label === 'object' && obj.label !== null ? obj.label : text(obj.label);
    return { id, from, to, label, kind, tone };
  };

  const parseBar = (raw) => {
    if (raw === undefined || raw === null) return null;
    const obj = record(raw);
    const rawSegs = util.list(obj.segments);
    if (rawSegs.length === 0) return null;
    const segments = rawSegs.map((entry, idx) => {
      const s = record(entry);
      const id = text(s.id) || `seg-${idx}`;
      const rowId = text(s.rowId);
      const ratioNum = Number(s.ratio);
      const ratio = Number.isFinite(ratioNum) && ratioNum > 0 ? ratioNum : 0.25;
      const tone = toneOf(s.tone, idx % 2 === 0 ? 'blue' : 'teal');
      const label =
        typeof s.label === 'object' && s.label !== null ? s.label : text(s.label) || id;
      const formula =
        typeof s.formula === 'object' && s.formula !== null ? s.formula : text(s.formula);
      return {
        id,
        ...(rowId !== '' ? { rowId } : {}),
        label,
        ...(formula !== '' ? { formula } : {}),
        ratio,
        tone,
        filled: s.filled === true,
      };
    });
    const title = text(obj.title);
    const totalLabel =
      typeof obj.totalLabel === 'object' && obj.totalLabel !== null
        ? obj.totalLabel
        : text(obj.totalLabel);
    const summary =
      obj.summary !== undefined && obj.summary !== null && obj.summary !== ''
        ? typeof obj.summary === 'object'
          ? obj.summary
          : text(obj.summary)
        : null;
    return {
      title,
      totalLabel,
      segments,
      summary,
    };
  };

  const parseState = (rawInput) => {
    const src = record(rawInput);
    const columns = util.list(src.columns).map(parseColumn);
    const rows = util.list(src.rows).map(parseRow);
    const links = util
      .list(src.links)
      .map(parseLink)
      .filter((item) => item !== null);
    const bar = parseBar(src.bar);
    const summary =
      src.summary !== undefined && src.summary !== null && src.summary !== ''
        ? typeof src.summary === 'object'
          ? src.summary
          : text(src.summary)
        : bar?.summary ?? null;
    const filledSegments = bar
      ? bar.segments.filter((s) => s.filled).map((s) => s.id)
      : [];
    const highlighted = util.list(src.highlighted).map(text).filter(Boolean);
    return {
      title: text(src.title),
      badge: text(src.badge),
      cornerLabel: text(src.cornerLabel),
      caption: text(src.caption),
      columns,
      rows,
      links,
      bar,
      filledSegments,
      summary,
      highlighted,
      spotlight: src.spotlight === true,
    };
  };

  const parseCellKey = (key) => {
    const idx = key.indexOf(':');
    if (idx <= 0 || idx >= key.length - 1) return null;
    return { rowId: key.slice(0, idx), colId: key.slice(idx + 1) };
  };

  const cellKey = (rowId, colId) => `${rowId}:${colId}`;

  /** Prevents two pills in the same horizontal lane from overlapping. */
  const separateHorizontalPills = (items, minX, maxX, gap = 6) => {
    if (items.length <= 1) return;
    items.sort((a, b) => a.cx - b.cx);
    for (let i = 1; i < items.length; i += 1) {
      const prev = items[i - 1];
      const curr = items[i];
      const needed = prev.cx + prev.w / 2 + gap + curr.w / 2;
      if (curr.cx < needed) curr.cx = needed;
    }
    const last = items[items.length - 1];
    const overflow = last.cx + last.w / 2 - maxX;
    if (overflow > 0) {
      for (const item of items) item.cx -= overflow;
    }
    for (const item of items) {
      item.cx = Math.max(minX + item.w / 2, Math.min(maxX - item.w / 2, item.cx));
    }
  };

  /** Prevents two pills in the right vertical gutter from overlapping. */
  const separateVerticalPills = (items, minY, maxY, gap = 6) => {
    if (items.length <= 1) return;
    items.sort((a, b) => a.cy - b.cy);
    for (let i = 1; i < items.length; i += 1) {
      const prev = items[i - 1];
      const curr = items[i];
      const needed = prev.cy + prev.h / 2 + gap + curr.h / 2;
      if (curr.cy < needed) curr.cy = needed;
    }
    const last = items[items.length - 1];
    const overflow = last.cy + last.h / 2 - maxY;
    if (overflow > 0) {
      for (const item of items) item.cy -= overflow;
    }
    for (const item of items) {
      item.cy = Math.max(minY + item.h / 2, Math.min(maxY - item.h / 2, item.cy));
    }
  };

  class RelationTable extends LessonComponents.Base {
    constructor(holder, input, env) {
      super();
      this.holder = holder;
      this.env = env ?? {};
      this.uid = `lgrt-${++seqId}`;
      this.initialInput = util.clone(input ?? {});
      this.state = parseState(input);
      this.limits = null;
      this.activeRaf = 0;
      this.activeCleanup = null;
      this.activeResolve = null;
      this.resizeObserver = null;
      this.layoutRaf = 0;

      this.root = element('div', 'lg-rt');
      this.headEl = element('div', 'lg-rt-head');
      this.titleEl = element('div', 'lg-rt-title');
      this.badgeEl = element('span', 'lg-rt-badge');
      this.headEl.append(this.titleEl, this.badgeEl);

      this.boardEl = element('div', 'lg-rt-board');
      this.matrixStage = element('div', 'lg-rt-matrix-stage');
      this.tableShell = element('div', 'lg-rt-table-shell');
      this.gridEl = element('div', 'lg-rt-grid');
      this.tableShell.append(this.gridEl);

      this.linksSvg = shape('svg', { class: 'lg-rt-links-svg', 'aria-hidden': 'true' });
      this.linksPills = element('div', 'lg-rt-links-pills');
      this.fxEl = element('div', 'lg-rt-fx');
      this.fxSvg = shape('svg', { class: 'lg-rt-fx-svg', 'aria-hidden': 'true' });
      this.fxEl.append(this.fxSvg);

      this.matrixStage.append(this.tableShell, this.linksSvg, this.linksPills, this.fxEl);
      this.boardEl.append(this.matrixStage);

      this.barWrap = element('div', 'lg-rt-bar-wrap');
      this.captionEl = element('div', 'lg-rt-caption');

      this.root.append(this.headEl, this.boardEl, this.barWrap, this.captionEl);
      TeachPaper.mount(holder, this.root);

      this.colEls = new Map();
      this.rowHeadEls = new Map();
      this.cellEls = new Map();
      this.segEls = new Map();
      this.legendEls = new Map();
      this.linkPillEls = new Map();

      this.dispatch = TeachPaper.commands('relation-table', {
        'table.load': (value) => this.cmdLoad(value),
        'table.reveal': (value, hurry) => this.cmdReveal(value, hurry),
        'table.shift': (value, hurry) => this.cmdShift(value, hurry),
        'table.link': (value, hurry) => this.cmdLink(value, hurry),
        'table.progress': (value, hurry) => this.cmdProgress(value, hurry),
        'table.clear': (value) => this.cmdClear(value),
        'point.highlight': (value) => this.cmdPoint(value, false),
        'point.spotlight': (value) => this.cmdPoint(value, true),
        'point.clear': () => this.cmdPointClear(),
        'positions.rect': (value) => this.cmdRect(value),
      });

      this.render();
      this.installResizeObserver();
      this.scheduleLayoutLinks();
    }

    installResizeObserver() {
      if (typeof ResizeObserver === 'undefined') return;
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.root.isConnected) {
          this.resizeObserver?.disconnect();
          return;
        }
        this.scheduleLayoutLinks();
      });
      this.resizeObserver.observe(this.matrixStage);
    }

    scheduleLayoutLinks() {
      if (this.layoutRaf !== 0) cancelAnimationFrame(this.layoutRaf);
      this.layoutRaf = requestAnimationFrame(() => {
        this.layoutRaf = 0;
        if (!this.root.isConnected) return;
        this.layoutLinks();
      });
    }

    call(name, value, context, right) {
      return this.dispatch(name, value, context, right);
    }

    fit(view) {
      this.limits = TeachPaper.view(view);
      this.applyFit();
      this.scheduleLayoutLinks();
      return null;
    }

    applyFit() {
      TeachPaper.fitScale(this.root, '--lg-rt-k', this.limits, MIN_RT_K);
      if (this.limits !== null && this.root.offsetHeight > this.limits.height) {
        const current = Number(this.root.style.getPropertyValue('--lg-rt-k')) || 1;
        const refined = Math.max(MIN_RT_K, current * (this.limits.height / this.root.offsetHeight));
        this.root.style.setProperty('--lg-rt-k', refined.toFixed(3));
      }
    }

    stop() {
      if (this.layoutRaf !== 0) {
        cancelAnimationFrame(this.layoutRaf);
        this.layoutRaf = 0;
      }
      if (this.activeRaf !== 0) {
        cancelAnimationFrame(this.activeRaf);
        this.activeRaf = 0;
      }
      if (this.activeCleanup !== null) {
        const cleanup = this.activeCleanup;
        this.activeCleanup = null;
        cleanup();
      }
      if (this.activeResolve !== null) {
        const resolve = this.activeResolve;
        this.activeResolve = null;
        resolve();
      }
      this.clearFxLayer();
      this.root.classList.remove('lg-rt-animating');
      TeachPaper.onDetach(this.root, () => {
        this.resizeObserver?.disconnect();
      });
    }

    getState() {
      return util.clone(this.state);
    }

    setState(next) {
      this.stop();
      this.state = parseState(next);
      TeachPaper.hold(this.root);
      this.render();
      this.applyFit();
      this.layoutLinks();
    }

    clearFxLayer() {
      this.fxSvg.replaceChildren();
      for (const child of [...this.fxEl.children]) {
        if (child !== this.fxSvg) child.remove();
      }
    }

    runAnimation(durationMs, onFrame, onFinish) {
      this.stop();
      if (durationMs <= 0) {
        onFrame(1);
        onFinish();
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        this.activeResolve = resolve;
        this.activeCleanup = onFinish;
        const started = performance.now();
        const tick = (now) => {
          const raw = clamp01((now - started) / durationMs);
          onFrame(raw);
          if (raw < 1) {
            this.activeRaf = requestAnimationFrame(tick);
            return;
          }
          this.activeRaf = 0;
          const cleanup = this.activeCleanup;
          const done = this.activeResolve;
          this.activeCleanup = null;
          this.activeResolve = null;
          if (cleanup !== null) cleanup();
          if (done !== null) done();
        };
        this.activeRaf = requestAnimationFrame(tick);
      });
    }

    visibleColumns() {
      return this.state.columns.filter((c) => !c.hidden);
    }

    visibleRows() {
      return this.state.rows.filter((r) => !r.hidden);
    }

    render() {
      this.colEls.clear();
      this.rowHeadEls.clear();
      this.cellEls.clear();
      this.segEls.clear();
      this.legendEls.clear();
      this.linkPillEls.clear();

      // Header
      const hasHead = this.state.title !== '' || this.state.badge !== '';
      this.headEl.hidden = !hasHead;
      this.titleEl.hidden = this.state.title === '';
      this.titleEl.replaceChildren();
      if (this.state.title !== '') writeLabel(this.titleEl, this.state.title);
      this.badgeEl.hidden = this.state.badge === '';
      this.badgeEl.replaceChildren();
      if (this.state.badge !== '') writeLabel(this.badgeEl, this.state.badge);

      // Matrix Grid
      const cols = this.visibleColumns();
      const rows = this.visibleRows();
      const rowHeadTrack =
        cols.length >= 3 ? 'minmax(68px, 0.8fr)' : 'minmax(62px, 0.72fr)';
      this.gridEl.style.gridTemplateColumns = `${rowHeadTrack} repeat(${Math.max(1, cols.length)}, minmax(0, 1fr))`;
      this.gridEl.replaceChildren();

      const corner = element('div', 'lg-rt-corner');
      writeLabel(corner, this.state.cornerLabel || '项目');
      this.gridEl.append(corner);

      for (const col of cols) {
        const th = element(
          'button',
          col.tone ? `lg-rt-col-head lg-rt-tone-${col.tone}` : 'lg-rt-col-head',
        );
        th.type = 'button';
        th.dataset.colId = col.id;
        writeLabel(th, col.label);
        th.addEventListener('click', () => {
          this.emit({ name: 'table.tap', id: col.id, kind: 'column' });
        });
        this.colEls.set(col.id, th);
        this.gridEl.append(th);
      }

      for (const row of rows) {
        const rh = element(
          'button',
          row.tone ? `lg-rt-row-head lg-rt-tone-${row.tone}` : 'lg-rt-row-head',
        );
        rh.type = 'button';
        rh.dataset.rowId = row.id;
        const inner = element('span', 'lg-rt-row-head-inner');
        inner.append(element('span', 'lg-rt-row-dot'));
        const labelSpan = element('span', '');
        writeLabel(labelSpan, row.label);
        inner.append(labelSpan);
        rh.append(inner);
        rh.addEventListener('click', () => {
          this.emit({ name: 'table.tap', id: row.id, kind: 'row' });
        });
        this.rowHeadEls.set(row.id, rh);
        this.gridEl.append(rh);

        for (const col of cols) {
          const cellData = row.cells[col.id] ?? { text: '' };
          const key = cellKey(row.id, col.id);
          const tone = cellData.tone || row.tone || col.tone || '';
          const classes = ['lg-rt-cell'];
          if (tone !== '') classes.push(`lg-rt-tone-${tone}`);
          if (cellData.hidden) classes.push('lg-rt-cell-hidden');
          const cellBtn = element('button', classes.join(' '));
          cellBtn.type = 'button';
          cellBtn.dataset.cellKey = key;
          cellBtn.dataset.rowId = row.id;
          cellBtn.dataset.colId = col.id;

          if (cellData.hidden) {
            cellBtn.append(element('span', 'lg-rt-cell-placeholder', '?'));
          } else {
            const main = element('span', 'lg-rt-cell-main');
            writeLabel(main, cellData);
            cellBtn.append(main);
            if (cellData.note) {
              const noteEl = element('span', 'lg-rt-cell-note');
              writeLabel(noteEl, cellData.note);
              cellBtn.append(noteEl);
            }
          }

          cellBtn.addEventListener('click', () => {
            this.emit({ name: 'table.tap', id: key, kind: 'cell' });
          });
          this.cellEls.set(key, cellBtn);
          this.gridEl.append(cellBtn);
        }
      }

      this.updateLinkLaneClasses();
      this.renderBar();

      // Caption
      const hasCaption = this.state.caption !== '';
      this.captionEl.hidden = !hasCaption;
      this.captionEl.replaceChildren();
      if (hasCaption) writeLabel(this.captionEl, this.state.caption);

      this.applyPointState();
    }

    classifyLinkRoute(link) {
      const fromP = parseCellKey(link.from);
      const toP = parseCellKey(link.to);
      if (fromP === null || toP === null) return null;
      const cols = this.visibleColumns();
      const rows = this.visibleRows();
      const fromColIdx = cols.findIndex((c) => c.id === fromP.colId);
      const toColIdx = cols.findIndex((c) => c.id === toP.colId);
      const fromRowIdx = rows.findIndex((r) => r.id === fromP.rowId);
      const toRowIdx = rows.findIndex((r) => r.id === toP.rowId);
      if (fromColIdx < 0 || toColIdx < 0 || fromRowIdx < 0 || toRowIdx < 0) return null;

      if (fromColIdx === toColIdx && fromRowIdx !== toRowIdx) {
        return fromColIdx === cols.length - 1 ? 'right' : 'inner-bottom';
      }
      if (fromRowIdx === toRowIdx && fromColIdx !== toColIdx) {
        return fromRowIdx === 0 ? 'top' : 'bottom';
      }
      return 'bottom';
    }

    updateLinkLaneClasses() {
      let hasRight = false;
      let hasTop = false;
      let hasBottom = false;
      let hasInnerRail = false;
      for (const link of this.state.links) {
        const route = this.classifyLinkRoute(link);
        if (route === 'right') hasRight = true;
        else if (route === 'top') hasTop = true;
        else if (route === 'inner-bottom') {
          hasBottom = true;
          hasInnerRail = true;
        } else if (route === 'bottom') {
          hasBottom = true;
        }
      }
      this.tableShell.classList.toggle('lg-rt-has-right', hasRight);
      this.tableShell.classList.toggle('lg-rt-has-top', hasTop);
      this.tableShell.classList.toggle('lg-rt-has-bottom', hasBottom);
      this.tableShell.classList.toggle('lg-rt-has-inner-rail', hasInnerRail);
    }

    renderBar() {
      const bar = this.state.bar;
      this.barWrap.replaceChildren();
      if (bar === null || bar.segments.length === 0) {
        this.barWrap.hidden = true;
        return;
      }
      this.barWrap.hidden = false;

      if (bar.title !== '' || bar.totalLabel !== '') {
        const head = element('div', 'lg-rt-bar-head');
        if (bar.title !== '') {
          const title = element('span', 'lg-rt-bar-title');
          writeLabel(title, bar.title);
          head.append(title);
        }
        if (bar.totalLabel !== '') {
          const total = element('span', 'lg-rt-bar-total');
          writeLabel(total, bar.totalLabel);
          head.append(total);
        }
        this.barWrap.append(head);
      }

      const track = element('div', 'lg-rt-track');
      const sumRatio = bar.segments.reduce((acc, s) => acc + s.ratio, 0);
      const denom = Math.max(1, sumRatio);
      const filledSet = new Set(this.state.filledSegments);

      for (const seg of bar.segments) {
        const pct = (seg.ratio / denom) * 100;
        const isFilled = filledSet.has(seg.id);
        const btn = element(
          'button',
          `lg-rt-seg lg-rt-tone-${seg.tone}${isFilled ? ' lg-rt-seg-filled' : ''}`,
        );
        btn.type = 'button';
        btn.dataset.segId = seg.id;
        btn.style.width = `${pct.toFixed(4)}%`;

        const fill = element('span', 'lg-rt-seg-fill');
        fill.style.width = isFilled ? '100%' : '0%';
        const spark = element('span', 'lg-rt-seg-spark');
        fill.append(spark);

        const labelEl = element('span', 'lg-rt-seg-text');
        if (seg.label && seg.formula) {
          writeLabel(labelEl, seg.label);
          labelEl.append(document.createTextNode('：'));
          writeLabel(labelEl, seg.formula);
        } else {
          writeLabel(labelEl, seg.formula || seg.label);
        }

        btn.append(fill, labelEl);
        btn.addEventListener('click', () => {
          this.emit({ name: 'table.tap', id: seg.id, kind: 'segment' });
        });
        this.segEls.set(seg.id, { btn, fill, spark, labelEl, seg });
        track.append(btn);
      }
      this.barWrap.append(track);

      // Summary brace and total equation pill (compact, no redundant legend strip)
      this.summaryEl = null;
      if (this.state.summary !== null && this.state.summary !== '') {
        const sumWrap = element('div', 'lg-rt-summary');
        const brace = shape('svg', {
          class: 'lg-rt-brace-svg',
          viewBox: '0 0 100 16',
          preserveAspectRatio: 'none',
          'aria-hidden': 'true',
        });
        brace.append(shape('path', { class: 'lg-rt-brace-path', d: BRACE_D }));
        const pill = element('div', 'lg-rt-summary-pill');
        writeLabel(pill, this.state.summary);
        sumWrap.append(brace, pill);
        this.summaryEl = sumWrap;
        this.barWrap.append(sumWrap);
      }
    }

    layoutLinks(animatePaths = false) {
      this.linksSvg.replaceChildren();
      this.linksPills.replaceChildren();
      this.linkPillEls.clear();

      for (const el of this.cellEls.values()) {
        el.classList.remove('lg-rt-linked');
        el.style.removeProperty('--lg-rt-link-color');
      }

      if (this.state.links.length === 0) return [];

      const scale = stageScale(this.matrixStage);
      const stageW = this.matrixStage.offsetWidth;
      const stageH = this.matrixStage.offsetHeight;
      if (stageW <= 0 || stageH <= 0) return [];

      this.linksSvg.setAttribute('viewBox', `0 0 ${stageW.toFixed(1)} ${stageH.toFixed(1)}`);
      const gridBox = measureIn(this.gridEl, scale);
      if (gridBox === null) return [];

      const markerEntries = [];
      const drawnItems = [];
      const rightPills = [];
      const topPills = [];
      const bottomPills = [];
      let rightTrackIndex = 0;

      for (const link of this.state.links) {
        const route = this.classifyLinkRoute(link);
        const fromEl = this.cellEls.get(link.from) ?? null;
        const toEl = this.cellEls.get(link.to) ?? null;
        if (route === null || fromEl === null || toEl === null) continue;

        const fb = measureIn(fromEl, scale);
        const tb = measureIn(toEl, scale);
        if (fb === null || tb === null) continue;

        const stroke = toneVar(link.tone);
        fromEl.classList.add('lg-rt-linked');
        toEl.classList.add('lg-rt-linked');
        fromEl.style.setProperty('--lg-rt-link-color', stroke);
        toEl.style.setProperty('--lg-rt-link-color', stroke);

        const arrowId = `${this.uid}-arr-${link.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        if (link.kind === 'ratio') {
          markerEntries.push([arrowId, stroke]);
        }

        const pillEl = link.label
          ? element('div', `lg-rt-link-pill lg-rt-pill-${link.tone}`)
          : null;
        if (pillEl !== null) {
          pillEl.dataset.linkId = link.id;
          writeLabel(pillEl, link.label);
          this.linksPills.append(pillEl);
          this.linkPillEls.set(link.id, pillEl);
        }

        const pillW = pillEl ? pillEl.offsetWidth : 0;
        const pillH = pillEl ? pillEl.offsetHeight : 0;

        let pathD = '';
        let stemD = '';
        let dots = [];

        if (route === 'right') {
          const [topB, botB] = fb.cy <= tb.cy ? [fb, tb] : [tb, fb];
          const xTop = topB.r + 2;
          const yTop = topB.cy;
          const xBot = botB.r + 2;
          const yBot = botB.cy;
          const gutterLeft = Math.max(xTop, xBot);
          const avail = Math.max(24, stageW - gutterLeft);
          const bow = Math.min(20, Math.max(12, avail * 0.16)) + rightTrackIndex * 8;
          rightTrackIndex += 1;
          const ctrlX = gutterLeft + bow;
          if (link.kind === 'ratio') {
            // Curve from the reference cell (to/bottom) into the target cell (from/top) so marker-end points into the target.
            const sx = tb.r + 2;
            const sy = tb.cy;
            const ex = fb.r + 2;
            const ey = fb.cy;
            pathD = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${ctrlX.toFixed(1)} ${sy.toFixed(1)}, ${ctrlX.toFixed(1)} ${ey.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
            dots = [[sx, sy]];
          } else {
            pathD = `M ${xTop.toFixed(1)} ${yTop.toFixed(1)} C ${ctrlX.toFixed(1)} ${yTop.toFixed(1)}, ${ctrlX.toFixed(1)} ${yBot.toFixed(1)}, ${xBot.toFixed(1)} ${yBot.toFixed(1)}`;
            dots = [
              [xTop, yTop],
              [xBot, yBot],
            ];
          }
          if (pillEl !== null) {
            const apexX = gutterLeft + bow * 0.75;
            const preferredLeft = apexX + 5;
            const clampedLeft = Math.min(preferredLeft, Math.max(gutterLeft + 4, stageW - pillW - 2));
            rightPills.push({
              el: pillEl,
              x: clampedLeft,
              cy: (yTop + yBot) / 2,
              w: pillW,
              h: pillH,
            });
          }
        } else if (route === 'inner-bottom') {
          const [topB, botB] = fb.cy <= tb.cy ? [fb, tb] : [tb, fb];
          const xTop = topB.r + 1;
          const xBot = botB.r + 1;
          const railX = Math.max(xTop, xBot) + 5.5;
          const r = 4;
          pathD =
            `M ${xTop.toFixed(1)} ${topB.cy.toFixed(1)} ` +
            `L ${(railX - r).toFixed(1)} ${topB.cy.toFixed(1)} ` +
            `Q ${railX.toFixed(1)} ${topB.cy.toFixed(1)} ${railX.toFixed(1)} ${(topB.cy + r).toFixed(1)} ` +
            `L ${railX.toFixed(1)} ${(botB.cy - r).toFixed(1)} ` +
            `Q ${railX.toFixed(1)} ${botB.cy.toFixed(1)} ${(railX - r).toFixed(1)} ${botB.cy.toFixed(1)} ` +
            `L ${xBot.toFixed(1)} ${botB.cy.toFixed(1)}`;
          const pillY = gridBox.b + 17;
          const stemEndY = pillY - pillH / 2 + 1;
          stemD = `M ${railX.toFixed(1)} ${(botB.cy - 2).toFixed(1)} L ${railX.toFixed(1)} ${stemEndY.toFixed(1)}`;
          dots = [
            [xTop, topB.cy],
            [xBot, botB.cy],
          ];
          if (pillEl !== null) {
            bottomPills.push({
              el: pillEl,
              cx: Math.max(pillW / 2 + 2, Math.min(stageW - pillW / 2 - 2, railX)),
              y: pillY,
              w: pillW,
              h: pillH,
            });
          }
        } else if (route === 'top') {
          const [leftB, rightB] = fb.cx <= tb.cx ? [fb, tb] : [tb, fb];
          const x1 = leftB.cx;
          const y1 = leftB.t - 2;
          const x2 = rightB.cx;
          const y2 = rightB.t - 2;
          const ctrlY = Math.max(4, Math.min(y1, y2) - 24);
          pathD = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${((x1 + x2) / 2).toFixed(1)} ${ctrlY.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
          dots = [
            [x1, y1],
            [x2, y2],
          ];
          if (pillEl !== null) {
            topPills.push({
              el: pillEl,
              cx: (x1 + x2) / 2,
              y: Math.max(pillH / 2 + 2, ctrlY + 6),
              w: pillW,
              h: pillH,
            });
          }
        } else {
          // Bottom arc (horizontal lower row or diagonal)
          const [leftB, rightB] = fb.cx <= tb.cx ? [fb, tb] : [tb, fb];
          const x1 = leftB.cx;
          const y1 = leftB.b + 2;
          const x2 = rightB.cx;
          const y2 = rightB.b + 2;
          const ctrlY = gridBox.b + 24;
          pathD = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${((x1 + x2) / 2).toFixed(1)} ${ctrlY.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
          dots = [
            [x1, y1],
            [x2, y2],
          ];
          if (pillEl !== null) {
            bottomPills.push({
              el: pillEl,
              cx: (x1 + x2) / 2,
              y: gridBox.b + 17,
              w: pillW,
              h: pillH,
            });
          }
        }

        const group = shape('g', { 'data-link-id': link.id });
        const mainAttrs = {
          d: pathD,
          fill: 'none',
          stroke,
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        };
        if (link.kind === 'diff') mainAttrs['stroke-dasharray'] = '5 3.5';
        if (link.kind === 'ratio') mainAttrs['marker-end'] = `url(#${arrowId})`;
        const mainPath = shape('path', mainAttrs);
        group.append(mainPath);

        let stemPath = null;
        if (stemD !== '') {
          stemPath = shape('path', {
            d: stemD,
            fill: 'none',
            stroke,
            'stroke-width': '2',
            'stroke-dasharray': '3 3',
            'stroke-linecap': 'round',
            opacity: '0.85',
          });
          group.append(stemPath);
        }

        const dotEls = [];
        for (const [dx, dy] of dots) {
          const dot = shape('circle', {
            cx: dx.toFixed(1),
            cy: dy.toFixed(1),
            r: '3.2',
            fill: stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '1.4',
          });
          group.append(dot);
          dotEls.push(dot);
        }

        this.linksSvg.append(group);
        drawnItems.push({ mainPath, stemPath, dotEls, pillEl, isDashed: link.kind === 'diff' });
      }

      if (markerEntries.length > 0) {
        this.linksSvg.prepend(arrowDefs(markerEntries, { width: 6, height: 6, refX: 6 }));
      }

      // Position pills with collision avoidance
      separateVerticalPills(rightPills, 4, stageH - 4, 6);
      for (const item of rightPills) {
        item.el.style.left = px(item.x);
        item.el.style.top = px(item.cy);
        item.el.style.transform = 'translate(0, -50%)';
      }

      separateHorizontalPills(topPills, 2, stageW - 2, 6);
      for (const item of topPills) {
        item.el.style.left = px(item.cx);
        item.el.style.top = px(item.y);
        item.el.style.transform = 'translate(-50%, -50%)';
      }

      separateHorizontalPills(bottomPills, 2, stageW - 2, 6);
      for (const item of bottomPills) {
        item.el.style.left = px(item.cx);
        item.el.style.top = px(item.y);
        item.el.style.transform = 'translate(-50%, -50%)';
      }

      this.applyPointState();

      if (animatePaths) {
        for (const item of drawnItems) {
          const len =
            typeof item.mainPath.getTotalLength === 'function'
              ? item.mainPath.getTotalLength()
              : 120;
          item.len = Math.max(1, len);
          item.mainPath.style.strokeDasharray = `${item.len.toFixed(1)}`;
          item.mainPath.style.strokeDashoffset = `${item.len.toFixed(1)}`;
          if (item.stemPath !== null) item.stemPath.style.opacity = '0';
          for (const dot of item.dotEls) dot.style.opacity = '0';
          if (item.pillEl !== null) {
            item.pillEl.style.opacity = '0';
            item.pillEl.dataset.baseTransform = item.pillEl.style.transform;
            item.pillEl.style.transform = `${item.pillEl.style.transform} scale(0.75)`;
          }
        }
      }
      return drawnItems;
    }

    // ---------- Commands ----------

    cmdLoad(value) {
      this.stop();
      this.state = parseState(value);
      this.render();
      this.applyFit();
      this.layoutLinks();
    }

    cmdReveal(value, hurry) {
      const spec = record(value);
      const rowIds = new Set(util.list(spec.rows).map(text).filter(Boolean));
      const colIds = new Set(
        [...util.list(spec.cols), ...util.list(spec.columns)].map(text).filter(Boolean),
      );
      const cellKeys = new Set(util.list(spec.cells).map(text).filter(Boolean));
      const dur = hurry ? 0 : Math.max(120, Number(spec.duration) || 460);

      for (const col of this.state.columns) {
        if (colIds.has(col.id)) col.hidden = false;
      }
      for (const row of this.state.rows) {
        if (rowIds.has(row.id)) row.hidden = false;
        for (const [colId, cell] of Object.entries(row.cells)) {
          if (cellKeys.has(cellKey(row.id, colId))) {
            delete cell.hidden;
          }
        }
      }

      this.render();
      this.applyFit();
      this.layoutLinks();

      const targets = [];
      for (const cid of colIds) {
        const h = this.colEls.get(cid);
        if (h) targets.push(h);
        for (const row of this.visibleRows()) {
          const c = this.cellEls.get(cellKey(row.id, cid));
          if (c) targets.push(c);
        }
      }
      for (const rid of rowIds) {
        const rh = this.rowHeadEls.get(rid);
        if (rh) targets.push(rh);
        for (const col of this.visibleColumns()) {
          const c = this.cellEls.get(cellKey(rid, col.id));
          if (c) targets.push(c);
        }
      }
      for (const k of cellKeys) {
        const c = this.cellEls.get(k);
        if (c) targets.push(c);
      }

      const unique = [...new Set(targets)];
      if (unique.length === 0 || dur <= 0) return Promise.resolve();

      Sound.cue('pop');
      this.root.classList.add('lg-rt-animating');
      for (const el of unique) {
        el.style.opacity = '0';
        el.style.transform = 'scale(0.86) translateY(6px)';
      }

      return this.runAnimation(
        dur,
        (raw) => {
          const u = easeOut(raw);
          for (const el of unique) {
            el.style.opacity = String(u);
            el.style.transform = `scale(${lerp(0.86, 1, u).toFixed(3)}) translateY(${lerp(6, 0, u).toFixed(1)}px)`;
          }
        },
        () => {
          this.root.classList.remove('lg-rt-animating');
          for (const el of unique) {
            el.style.opacity = '';
            el.style.transform = '';
          }
          this.layoutLinks();
        },
      );
    }

    cmdShift(value, hurry) {
      const spec = record(value);
      const fromColId = text(spec.fromCol);
      const toColId = text(spec.toCol);
      if (fromColId === '' || toColId === '') return Promise.resolve();

      const toCol = this.state.columns.find((c) => c.id === toColId);
      const fromCol = this.state.columns.find((c) => c.id === fromColId);
      if (!toCol || !fromCol) return Promise.resolve();

      fromCol.hidden = false;
      toCol.hidden = false;

      const updates = record(spec.updates);
      const explicitRows = util.list(spec.rows).map(text).filter(Boolean);
      const shiftRowIds =
        explicitRows.length > 0
          ? explicitRows
          : Object.keys(updates).length > 0
            ? Object.keys(updates)
            : this.visibleRows().map((r) => r.id);

      for (const row of this.state.rows) {
        if (!shiftRowIds.includes(row.id)) continue;
        if (Object.hasOwn(updates, row.id)) {
          row.cells[toColId] = parseCell(updates[row.id]);
        } else if (row.cells[toColId]) {
          delete row.cells[toColId].hidden;
        }
      }

      this.render();
      this.applyFit();
      this.layoutLinks();

      const dur = hurry ? 0 : Math.max(260, Number(spec.duration) || 960);
      if (dur <= 0) return Promise.resolve();

      const scale = stageScale(this.matrixStage);
      const stageW = this.matrixStage.offsetWidth;
      const stageH = this.matrixStage.offsetHeight;
      if (stageW <= 0 || stageH <= 0) return Promise.resolve();

      const badgeRaw = spec.badges ?? spec.badge;
      const badgeForRow = (rowId) => {
        if (badgeRaw === undefined || badgeRaw === null) return '';
        if (typeof badgeRaw === 'string' || typeof badgeRaw === 'number') return String(badgeRaw);
        const obj = record(badgeRaw);
        if (typeof obj.tex === 'string' || typeof obj.text === 'string') return obj;
        if (Object.hasOwn(obj, rowId)) return obj[rowId];
        return '';
      };

      const flights = [];
      const toHead = this.colEls.get(toColId) ?? null;

      for (const rowId of shiftRowIds) {
        const srcEl = this.cellEls.get(cellKey(rowId, fromColId)) ?? null;
        const dstEl = this.cellEls.get(cellKey(rowId, toColId)) ?? null;
        if (srcEl === null || dstEl === null) continue;
        const sb = measureIn(srcEl, scale);
        const db = measureIn(dstEl, scale);
        if (sb === null || db === null) continue;
        const sx = sb.cx;
        const sy = sb.cy;
        const tx = db.cx;
        const ty = db.cy;
        const cx = (sx + tx) / 2;
        const cy = Math.min(sy, ty) - Math.min(28, Math.max(16, Math.abs(tx - sx) * 0.18));

        const pillContent = badgeForRow(rowId);
        let pillEl = null;
        if (pillContent !== '') {
          pillEl = element('div', 'lg-rt-fly-pill');
          writeLabel(pillEl, pillContent);
          pillEl.style.left = px(sx);
          pillEl.style.top = px(sy);
          pillEl.style.opacity = '0';
          this.fxEl.append(pillEl);
        }

        const path = shape('path', {
          d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`,
          fill: 'none',
          stroke: 'var(--th-accent)',
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
          'marker-end': `url(#${this.uid}-shift-arr)`,
          opacity: '0.9',
        });
        const len = Math.max(1, typeof path.getTotalLength === 'function' ? path.getTotalLength() : 120);
        path.style.strokeDasharray = `${len.toFixed(1)}`;
        path.style.strokeDashoffset = `${len.toFixed(1)}`;
        this.fxSvg.append(path);

        dstEl.style.opacity = '0';
        dstEl.style.transform = 'scale(0.84)';
        flights.push({ srcEl, dstEl, pillEl, path, len, sx, sy, cx, cy, tx, ty, landed: false });
      }

      if (flights.length === 0) return Promise.resolve();

      this.fxSvg.setAttribute('viewBox', `0 0 ${stageW.toFixed(1)} ${stageH.toFixed(1)}`);
      this.fxSvg.prepend(arrowDefs([[`${this.uid}-shift-arr`, 'var(--th-accent)']], { width: 6, height: 6, refX: 7 }));

      if (toHead !== null) {
        toHead.style.opacity = '0';
        toHead.style.transform = 'translateY(-4px)';
      }

      this.root.classList.add('lg-rt-animating');
      Sound.cue('move');

      const stagger = flights.length > 1 ? 0.14 / (flights.length - 1) : 0;

      return this.runAnimation(
        dur,
        (raw) => {
          if (toHead !== null) {
            const hu = easeOut(raw / 0.25);
            toHead.style.opacity = String(hu);
            toHead.style.transform = `translateY(${lerp(-4, 0, hu).toFixed(1)}px)`;
          }

          flights.forEach((f, idx) => {
            const start = idx * stagger;
            const local = clamp01((raw - start) / (1 - stagger * (flights.length - 1)));
            const arcU = easeInOut(clamp01(local / 0.68));
            f.path.style.strokeDashoffset = `${(f.len * (1 - arcU)).toFixed(1)}`;
            const fadeOut = local > 0.72 ? 1 - clamp01((local - 0.72) / 0.24) : 1;
            f.path.style.opacity = (0.88 * fadeOut).toFixed(3);

            if (f.pillEl !== null) {
              const flyU = easeInOut(clamp01((local - 0.05) / 0.62));
              const x = quad(f.sx, f.cx, f.tx, flyU);
              const y = quad(f.sy, f.cy, f.ty, flyU);
              const pillIn = easeOut(clamp01(local / 0.14));
              const pillOut = 1 - clamp01((local - 0.68) / 0.2);
              f.pillEl.style.left = px(x);
              f.pillEl.style.top = px(y);
              f.pillEl.style.opacity = String(Math.min(pillIn, pillOut));
              f.pillEl.style.transform = `translate(-50%, -50%) scale(${lerp(0.92, 1.05, Math.sin(flyU * Math.PI)).toFixed(3)})`;
            }

            const landU = easeOut(clamp01((local - 0.58) / 0.34));
            f.dstEl.style.opacity = String(landU);
            f.dstEl.style.transform = `scale(${lerp(0.84, 1, landU).toFixed(3)})`;
            if (local >= 0.64 && !f.landed) {
              f.landed = true;
              f.dstEl.classList.add('lg-rt-pulse');
              if (idx === 0) Sound.cue('pop');
            }
          });
        },
        () => {
          this.root.classList.remove('lg-rt-animating');
          if (toHead !== null) {
            toHead.style.opacity = '';
            toHead.style.transform = '';
          }
          for (const f of flights) {
            f.dstEl.style.opacity = '';
            f.dstEl.style.transform = '';
            f.dstEl.classList.remove('lg-rt-pulse');
          }
          this.clearFxLayer();
          this.layoutLinks();
        },
      );
    }

    cmdLink(value, hurry) {
      const spec = record(value);
      const rawLinks = Array.isArray(value) ? value : util.list(spec.links);
      const parsed = rawLinks.map(parseLink).filter((item) => item !== null);
      this.state.links = spec.append === true ? [...this.state.links, ...parsed] : parsed;
      this.updateLinkLaneClasses();
      this.applyFit();

      const dur = hurry ? 0 : Math.max(180, Number(spec.duration) || 680);
      if (this.state.links.length === 0 || dur <= 0) {
        this.layoutLinks(false);
        return Promise.resolve();
      }

      const items = this.layoutLinks(true);
      if (items.length === 0) return Promise.resolve();

      Sound.cue('merge');
      return this.runAnimation(
        dur,
        (raw) => {
          const lineU = easeInOut(clamp01(raw / 0.66));
          const pillU = easeOut(clamp01((raw - 0.36) / 0.52));
          for (const item of items) {
            item.mainPath.style.strokeDashoffset = `${(item.len * (1 - lineU)).toFixed(1)}`;
            if (item.stemPath !== null) {
              item.stemPath.style.opacity = (0.85 * easeOut(clamp01((raw - 0.25) / 0.4))).toFixed(3);
            }
            const dotOp = easeOut(clamp01(raw / 0.25));
            for (const dot of item.dotEls) dot.style.opacity = String(dotOp);
            if (item.pillEl !== null) {
              item.pillEl.style.opacity = String(pillU);
              const base = item.pillEl.dataset.baseTransform || '';
              item.pillEl.style.transform = `${base} scale(${lerp(0.75, 1, pillU).toFixed(3)})`;
            }
          }
        },
        () => {
          for (const item of items) {
            item.mainPath.style.strokeDashoffset = '';
            item.mainPath.style.strokeDasharray = item.isDashed ? '5 3.5' : '';
            if (item.stemPath !== null) item.stemPath.style.opacity = '';
            for (const dot of item.dotEls) dot.style.opacity = '';
            if (item.pillEl !== null) {
              item.pillEl.style.opacity = '';
              item.pillEl.style.transform = item.pillEl.dataset.baseTransform || '';
            }
          }
        },
      );
    }

    cmdProgress(value, hurry) {
      if (this.state.bar === null) return Promise.resolve();
      const spec = record(value);
      const segIds = util
        .list(spec.segmentIds ?? spec.segments ?? spec.id)
        .map(text)
        .filter(Boolean);
      const validIds = segIds.filter((id) => this.state.bar.segments.some((s) => s.id === id));
      if (validIds.length === 0 && spec.summary === undefined) return Promise.resolve();

      const prevFilled = new Set(this.state.filledSegments);
      const newlyFilled = validIds.filter((id) => !prevFilled.has(id));
      for (const id of validIds) prevFilled.add(id);
      this.state.filledSegments = [...prevFilled];

      const hasNewSummary = spec.summary !== undefined && spec.summary !== null && spec.summary !== '';
      if (hasNewSummary) {
        this.state.summary = typeof spec.summary === 'object' ? spec.summary : text(spec.summary);
      }

      // Highlight corresponding table row(s)
      const matchingRowIds = [];
      for (const segId of validIds) {
        const seg = this.state.bar.segments.find((s) => s.id === segId);
        for (const row of this.state.rows) {
          if (row.id === segId || row.barSegmentId === segId || seg?.rowId === row.id) {
            matchingRowIds.push(row.id);
          }
        }
      }
      if (matchingRowIds.length > 0) {
        this.state.highlighted = [...new Set([...matchingRowIds, ...validIds])];
        this.state.spotlight = false;
      }

      this.renderBar();
      this.applyPointState();
      this.applyFit();
      this.scheduleLayoutLinks();

      const dur = hurry ? 0 : Math.max(220, Number(spec.duration) || 820);
      if (dur <= 0) return Promise.resolve();

      const animateIds = newlyFilled.length > 0 ? newlyFilled : validIds;
      const targets = animateIds
        .map((id) => this.segEls.get(id))
        .filter((entry) => entry !== undefined);

      for (const entry of targets) {
        entry.fill.style.width = '0%';
        entry.spark.style.opacity = '1';
        entry.labelEl.style.opacity = '0';
      }

      const sumEl = hasNewSummary ? this.summaryEl : null;
      if (sumEl !== null) {
        sumEl.style.opacity = '0';
        sumEl.style.transform = 'translateY(6px) scale(0.92)';
      }

      this.root.classList.add('lg-rt-animating');
      Sound.cue('move');
      let summaryChimed = false;

      return this.runAnimation(
        dur,
        (raw) => {
          const fillSpan = sumEl !== null ? 0.72 : 1;
          const u = easeInOut(clamp01(raw / fillSpan));
          for (const entry of targets) {
            entry.fill.style.width = `${(u * 100).toFixed(2)}%`;
            entry.spark.style.opacity = (u > 0.04 && u < 0.96 ? 1 : 0).toString();
            entry.labelEl.style.opacity = String(easeOut(clamp01((u - 0.35) / 0.5)));
          }
          if (sumEl !== null) {
            const su = easeOut(clamp01((raw - 0.64) / 0.34));
            sumEl.style.opacity = String(su);
            sumEl.style.transform = `translateY(${lerp(6, 0, su).toFixed(1)}px) scale(${lerp(0.92, 1, su).toFixed(3)})`;
            if (raw >= 0.68 && !summaryChimed) {
              summaryChimed = true;
              Sound.cue('pop');
            }
          }
        },
        () => {
          this.root.classList.remove('lg-rt-animating');
          for (const entry of targets) {
            entry.fill.style.width = '100%';
            entry.spark.style.opacity = '0';
            entry.labelEl.style.opacity = '';
          }
          if (sumEl !== null) {
            sumEl.style.opacity = '';
            sumEl.style.transform = '';
          }
        },
      );
    }

    cmdClear(value) {
      this.stop();
      const spec = record(value);
      if (spec.reset === true) {
        this.state = parseState(this.initialInput);
        this.render();
        this.applyFit();
        this.layoutLinks();
        return;
      }
      this.state.links = [];
      this.state.highlighted = [];
      this.state.spotlight = false;
      this.updateLinkLaneClasses();
      this.layoutLinks();
      this.applyPointState();
      this.applyFit();
    }

    cmdPoint(value, spotlight) {
      const ids =
        typeof value === 'object' && value !== null && !Array.isArray(value)
          ? util.list(record(value).ids ?? record(value).id).map(text).filter(Boolean)
          : util.list(value).map(text).filter(Boolean);
      this.state.highlighted = ids;
      this.state.spotlight = spotlight && ids.length > 0;
      this.applyPointState();
    }

    cmdPointClear() {
      this.state.highlighted = [];
      this.state.spotlight = false;
      this.applyPointState();
    }

    applyPointState() {
      const hi = new Set(this.state.highlighted);
      const spot = this.state.spotlight && hi.size > 0;

      for (const [colId, el] of this.colEls.entries()) {
        const on = hi.has(colId);
        el.classList.toggle('lg-rt-hi', on);
        el.classList.toggle('lg-rt-dim', spot && !on);
      }

      for (const [rowId, el] of this.rowHeadEls.entries()) {
        const on = hi.has(rowId);
        el.classList.toggle('lg-rt-hi', on);
        el.classList.toggle('lg-rt-dim', spot && !on);
      }

      for (const [key, el] of this.cellEls.entries()) {
        const parsed = parseCellKey(key);
        const on =
          hi.has(key) ||
          (parsed !== null && (hi.has(parsed.rowId) || hi.has(parsed.colId)));
        el.classList.toggle('lg-rt-hi', on);
        el.classList.toggle('lg-rt-dim', spot && !on);
      }

      for (const [segId, entry] of this.segEls.entries()) {
        const on = hi.has(segId) || hi.has(`bar:${segId}`) || hi.has('bar');
        entry.btn.classList.toggle('lg-rt-seg-hi', on);
        entry.btn.classList.toggle('lg-rt-dim', spot && !on);
        const chip = this.legendEls.get(segId);
        if (chip) {
          chip.classList.toggle('lg-rt-hi', on);
          chip.classList.toggle('lg-rt-dim', spot && !on);
        }
      }

      for (const [linkId, pill] of this.linkPillEls.entries()) {
        const on = hi.has(linkId);
        pill.classList.toggle('lg-rt-pill-hi', on);
        pill.classList.toggle('lg-rt-dim', spot && !on);
      }
    }

    findTarget(id) {
      if (id === '' || id === 'root') return this.root;
      if (id === 'bar') return this.barWrap.hidden ? null : this.barWrap;
      if (id === 'summary') return this.summaryEl ?? null;
      if (this.cellEls.has(id)) return this.cellEls.get(id);
      if (this.rowHeadEls.has(id)) return this.rowHeadEls.get(id);
      if (this.colEls.has(id)) return this.colEls.get(id);
      if (this.segEls.has(id)) return this.segEls.get(id).btn;
      if (id.startsWith('bar:') && this.segEls.has(id.slice(4))) {
        return this.segEls.get(id.slice(4)).btn;
      }
      if (this.linkPillEls.has(id)) return this.linkPillEls.get(id);
      return null;
    }

    cmdRect(value) {
      const id = text(typeof value === 'object' && value !== null ? record(value).id : value);
      return TeachPaper.rect(this.findTarget(id));
    }
  }

  LessonComponents.register('relation-table', {
    interfaces: ['table', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new RelationTable(holder, input, env),
  });
}
