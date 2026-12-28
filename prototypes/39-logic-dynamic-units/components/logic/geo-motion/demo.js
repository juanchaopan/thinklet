"use strict";
// Stage 1 design review page for logic/geo-motion.
// Bootstraps via starlab.yaml + LessonComponents.load/preload with zero gate,
// keeps #main and #narrow strictly synchronized, and leaves title/badge/caption
// empty on every preset so the canvas stays clean and uncluttered.
{
  const BOUNDARY_LABEL = '动态几何与运动画板';

  const SPLICE_PIECES = [
    { id: 't1', x: 0, y: 0, w: 2, h: 3, startX: -1.1, startY: -0.7, label: '$x$', tone: 'blue' },
    { id: 't2', x: 2, y: 0, w: 2, h: 3, startX: 2.0, startY: -1.0, label: '$x$', tone: 'blue' },
    { id: 't3', x: 4, y: 0, w: 2, h: 3, startX: 5.1, startY: -0.7, label: '$x$', tone: 'blue' },
    { id: 'b1', x: 0, y: 3, w: 3, h: 2, startX: -0.9, startY: 3.9, label: '$y$', tone: 'teal' },
    { id: 'b2', x: 3, y: 3, w: 3, h: 2, startX: 3.9, startY: 3.9, label: '$y$', tone: 'teal' },
  ];

  const SPLICE_BRACES = [
    { id: 'br-top', side: 'top', from: 0, to: 6, label: '$3x$', tone: 'blue', equalGroup: 'h-eq' },
    { id: 'br-bot', side: 'bottom', from: 0, to: 6, label: '$2y$', tone: 'teal', equalGroup: 'h-eq' },
    { id: 'br-left', side: 'left', from: 0, to: 5, label: '$x + y$', tone: 'amber' },
  ];

  // Fresh Grade 6 original compare scenario:
  // Ribbon measuring a picture frame side: folded in half -> 30 cm extra; folded in thirds -> 10 cm short.
  // x/2 - x/3 = 30 + 10 = 40 cm => x = 240 cm, frame side L = 90 cm.
  const RIBBON_CASES = [
    { id: 'c-2', label: '对折（2段）', folds: 2, diff: 30, diffLabel: '余 $30\\text{ cm}$', tone: 'blue' },
    { id: 'c-3', label: '三折（3段）', folds: 3, diff: -10, diffLabel: '差 $10\\text{ cm}$', tone: 'teal' },
  ];

  const PRESETS = {
    angle: {
      kind: 'angle',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      vertex: { x: 280, y: 226, label: 'O' },
      radius: 158,
      rays: [
        { id: 'oa', deg: 0, label: 'OA', style: 'ray', tone: 'ink', fixed: true },
        { id: 'ob', deg: 90, label: 'OB', style: 'ray', tone: 'blue' },
      ],
      arcs: [
        { id: 'arc-aob', fromDeg: 0, toDeg: 90, radius: 52, label: '$90^\\circ$', tone: 'blue', rightAngle: true },
      ],
      ghosts: [
        { id: 'oc-in', deg: 60, label: '$OC_1$（内侧）', tone: 'teal', arcFromDeg: 90, arcLabel: '$30^\\circ$', revealed: true },
        { id: 'oc-out', deg: 120, label: '$OC_2$（外侧）', tone: 'amber', arcFromDeg: 90, arcLabel: '$30^\\circ$', revealed: true },
      ],
    },
    splice: {
      kind: 'splice',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      pieces: SPLICE_PIECES,
      assembled: true,
      braces: [],
    },
    compare: {
      kind: 'compare',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      refLen: 90,
      refLabel: '画框边长 $L$',
      unit: 'cm',
      cases: RIBBON_CASES,
      folded: false,
      showBracket: false,
      gapBracket: { label: '单段相差 $30 + 10 = 40\\text{ cm}$', tone: 'good' },
    },
    line: {
      kind: 'track',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      shape: 'line',
      length: 300,
      unit: 'm',
      timeUnit: 's',
      startLabel: 'A 码头',
      endLabel: 'B 码头',
      current: { dir: 1, label: '顺水流速' },
      markers: [
        { pos: 100, label: '100m' },
        { pos: 200, label: '200m' },
      ],
      movers: [
        { id: 'slow', label: '慢船', startPos: 0, speed: 12, startAt: 0, lane: 0, tone: 'amber' },
        { id: 'fast', label: '快艇', startPos: 0, speed: 20, startAt: 6, lane: 1, tone: 'blue' },
      ],
      tStart: 0,
      tEnd: 18,
      tCur: 0,
      liveDist: true,
      freezes: [
        { id: 'fz-start', t: 6, label: '快艇起跑 · 领先 $72\\text{ m}$', tone: 'amber', stamped: false },
        { id: 'fz-catch', t: 15, label: '追上定格 · $t=15\\text{ s},\\ 180\\text{ m}$', tone: 'good', stamped: false },
      ],
    },
    loop: {
      kind: 'track',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      shape: 'loop',
      length: 400,
      unit: 'm',
      timeUnit: 's',
      startLabel: '起点 S',
      movers: [
        { id: 'runner-a', label: '甲', startPos: 0, speed: 6, lane: 0, tone: 'blue' },
        { id: 'runner-b', label: '乙', startPos: 0, speed: -4, lane: 1, tone: 'amber' },
      ],
      tStart: 0,
      tEnd: 85,
      tCur: 0,
      liveDist: true,
      freezes: [
        { id: 'meet-1', t: 40, label: '第 1 次相遇 · $t=40\\text{ s}$', tone: 'good', stamped: false },
        { id: 'meet-2', t: 80, label: '第 2 次相遇 · $t=80\\text{ s}$', tone: 'teal', stamped: false },
      ],
    },
  };

  const ANIMATIONS = {
    sweep: {
      preset: 'angle',
      cmd: 'scene.sweep',
      value: {
        title: '',
        badge: '',
        caption: '',
        vertex: { x: 280, y: 226, label: 'O' },
        radius: 158,
        rays: [
          { id: 'oa', deg: 0, label: 'OA', style: 'ray', tone: 'ink', fixed: true },
          { id: 'ob', deg: 0, label: 'OB', style: 'ray', tone: 'blue' },
        ],
        rayId: 'ob',
        baseDeg: 0,
        fromDeg: 0,
        toDeg: 90,
        duration: 1450,
        arcLabel: '$\\angle AOB = {deg}^\\circ$',
        liveReadout: '$\\angle AOB = {deg}^\\circ$',
        finalReadout: '$\\angle AOC = 60^\\circ$ 或 $120^\\circ$',
        ghosts: [
          { id: 'oc-in', deg: 60, label: '$OC_1$（内侧）', tone: 'teal', arcFromDeg: 90, arcLabel: '$30^\\circ$' },
          { id: 'oc-out', deg: 120, label: '$OC_2$（外侧）', tone: 'amber', arcFromDeg: 90, arcLabel: '$30^\\circ$' },
        ],
      },
    },
    assemble: {
      preset: 'splice',
      cmd: 'scene.assemble',
      value: {
        title: '',
        badge: '',
        caption: '',
        pieces: SPLICE_PIECES,
        duration: 1050,
        readout: '5 块全等长方形对齐咬合',
        readoutTone: 'blue',
      },
    },
    brace: {
      preset: 'splice',
      cmd: 'scene.brace',
      value: {
        title: '',
        badge: '',
        caption: '',
        pieces: SPLICE_PIECES,
        braces: SPLICE_BRACES,
        duration: 720,
        readout: '上边 $=$ 下边 $\\Rightarrow 3x = 2y$',
        readoutTone: 'good',
      },
    },
    foldCompare: {
      preset: 'compare',
      cmd: 'scene.foldCompare',
      value: {
        title: '',
        badge: '',
        caption: '',
        refLen: 90,
        refLabel: '画框边长 $L$',
        unit: 'cm',
        cases: RIBBON_CASES,
        gapBracket: { label: '单段相差 $30 + 10 = 40\\text{ cm}$', tone: 'good' },
        showBracket: true,
        duration: 1300,
        readout: '$\\frac{x}{2} - \\frac{x}{3} = 30 + 10 = 40\\text{ cm}$',
        readoutTone: 'good',
      },
    },
    runLine: {
      preset: 'line',
      cmd: 'scene.run',
      value: {
        title: '',
        badge: '',
        caption: '',
        shape: 'line',
        length: 300,
        unit: 'm',
        timeUnit: 's',
        startLabel: 'A 码头',
        endLabel: 'B 码头',
        current: { dir: 1, label: '顺水流速' },
        markers: [
          { pos: 100, label: '100m' },
          { pos: 200, label: '200m' },
        ],
        movers: [
          { id: 'slow', label: '慢船', startPos: 0, speed: 12, startAt: 0, lane: 0, tone: 'amber' },
          { id: 'fast', label: '快艇', startPos: 0, speed: 20, startAt: 6, lane: 1, tone: 'blue' },
        ],
        tStart: 0,
        tEnd: 18,
        duration: 2400,
        liveDist: true,
        freezes: [
          { id: 'fz-start', t: 6, label: '快艇起跑 · 领先 $72\\text{ m}$', tone: 'amber' },
          { id: 'fz-catch', t: 15, label: '追上定格 · $t=15\\text{ s},\\ 180\\text{ m}$', tone: 'good' },
        ],
      },
    },
    runLoop: {
      preset: 'loop',
      cmd: 'scene.run',
      value: {
        title: '',
        badge: '',
        caption: '',
        shape: 'loop',
        length: 400,
        unit: 'm',
        timeUnit: 's',
        startLabel: '起点 S',
        movers: [
          { id: 'runner-a', label: '甲', startPos: 0, speed: 6, lane: 0, tone: 'blue' },
          { id: 'runner-b', label: '乙', startPos: 0, speed: -4, lane: 1, tone: 'amber' },
        ],
        tStart: 0,
        tEnd: 85,
        duration: 2600,
        liveDist: true,
        freezes: [
          { id: 'meet-1', t: 40, label: '第 1 次相遇 · $t=40\\text{ s}$', tone: 'good' },
          { id: 'meet-2', t: 80, label: '第 2 次相遇 · $t=80\\text{ s}$', tone: 'teal' },
        ],
      },
    },
  };

  const DEFAULT_ANIM_BY_PRESET = {
    angle: 'sweep',
    splice: 'brace',
    compare: 'foldCompare',
    line: 'runLine',
    loop: 'runLoop',
  };

  const mainHost = document.getElementById('main');
  const narrowHost = document.getElementById('narrow');
  const mainStage = document.getElementById('main-stage');
  const narrowStage = document.getElementById('narrow-stage');
  const modePill = document.getElementById('mode-pill');
  const logEl = document.getElementById('log');
  const boundaryBtn = document.getElementById('toggle-boundary');
  const modeBtn = document.getElementById('toggle-mode');
  const fitTightBtn = document.getElementById('fit-tight');
  const fitNormalBtn = document.getElementById('fit-normal');

  let mainComp = null;
  let narrowComp = null;
  let currentPreset = 'angle';
  let currentMode = 'lecture';
  let isTight = false;

  const stamp = () => {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');
  };

  const appendLog = (text) => {
    const row = document.createElement('div');
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = `[${stamp()}] `;
    row.append(t, document.createTextNode(text));
    logEl.append(row);
    logEl.scrollTop = logEl.scrollHeight;
  };

  const markBoundary = (host) => {
    const root = host.firstElementChild;
    if (!root) return;
    root.classList.add('demo-comp-root');
    root.dataset.boundaryLabel = BOUNDARY_LABEL;
  };

  const setActivePresetChip = (presetKey) => {
    currentPreset = presetKey;
    document.querySelectorAll('#preset-chips [data-preset]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.preset === presetKey));
    });
  };

  const applyNarrowFit = () => {
    if (!narrowComp) return;
    if (isTight) {
      narrowHost.classList.add('is-tight');
      narrowComp.fit({ width: 360, height: 210 });
    } else {
      narrowHost.classList.remove('is-tight');
      narrowComp.fit(null);
    }
    fitTightBtn.setAttribute('aria-pressed', String(isTight));
    fitNormalBtn.setAttribute('aria-pressed', String(!isTight));
  };

  const mountInstances = (initialInput, snapshot) => {
    const def = LessonComponents.get('geo-motion');
    if (mainComp) mainComp.stop();
    if (narrowComp) narrowComp.stop();
    mainHost.replaceChildren();
    narrowHost.replaceChildren();

    const env = { mode: currentMode };
    mainComp = def.create(mainHost, initialInput, env);
    narrowComp = def.create(narrowHost, initialInput, env);

    if (snapshot) {
      mainComp.setState(snapshot);
      narrowComp.setState(snapshot);
    }

    markBoundary(mainHost);
    markBoundary(narrowHost);
    applyNarrowFit();

    mainComp.on((ev) => {
      appendLog(`事件（主画板）→ ${JSON.stringify(ev)}`);
    });
    narrowComp.on((ev) => {
      appendLog(`事件（360px 窄屏）→ ${JSON.stringify(ev)}`);
    });
  };

  const callBoth = (name, value, ctx) => {
    if (!mainComp || !narrowComp) return Promise.resolve();
    const p1 = mainComp.call(name, value, ctx);
    const p2 = narrowComp.call(name, value, ctx);
    return Promise.all([Promise.resolve(p1), Promise.resolve(p2)]);
  };

  const targetsForCurrent = () => {
    const st = mainComp ? mainComp.getState() : { kind: 'angle' };
    if (st.kind === 'angle') {
      return { highlight: ['oc-in', 'oc-out'], spotlight: ['oc-in'] };
    }
    if (st.kind === 'splice') {
      if (st.braces && st.braces.length > 0) {
        return { highlight: ['br-top', 'br-bot'], spotlight: ['br-top', 'br-bot'] };
      }
      return { highlight: ['t1', 't2', 't3'], spotlight: ['b1', 'b2'] };
    }
    if (st.kind === 'compare') {
      return { highlight: ['c-2', 'gap-bracket'], spotlight: ['gap-bracket'] };
    }
    if (st.shape === 'loop') {
      const hasMeet = (st.freezes || []).some((f) => f.stamped);
      return {
        highlight: hasMeet ? ['meet-1', 'meet-2'] : ['runner-a', 'runner-b'],
        spotlight: hasMeet ? ['meet-2'] : ['runner-a'],
      };
    }
    const hasCatch = (st.freezes || []).some((f) => f.stamped);
    return {
      highlight: hasCatch ? ['fast', 'fz-catch'] : ['slow', 'fast'],
      spotlight: hasCatch ? ['fz-catch'] : ['fast'],
    };
  };

  const finishedSnapshotFor = (presetKey) => {
    if (presetKey === 'angle') {
      return {
        kind: 'angle',
        title: '',
        badge: '',
        readout: '$\\angle AOC = 60^\\circ$ 或 $120^\\circ$',
        readoutTone: 'good',
        caption: '',
        vertex: { x: 280, y: 226, label: 'O' },
        radius: 158,
        rays: [
          { id: 'oa', deg: 0, label: 'OA', style: 'ray', tone: 'ink', fixed: true },
          { id: 'ob', deg: 90, label: 'OB', style: 'ray', tone: 'blue' },
        ],
        arcs: [],
        sweepArc: {
          fromDeg: 0,
          toDeg: 90,
          radius: 54,
          tone: 'blue',
          arcLabel: '$\\angle AOB = 90^\\circ$',
          rightAngleAt: true,
        },
        ghosts: [
          { id: 'oc-in', deg: 60, label: '$OC_1$（内侧）', tone: 'teal', arcFromDeg: 90, arcLabel: '$30^\\circ$', revealed: true },
          { id: 'oc-out', deg: 120, label: '$OC_2$（外侧）', tone: 'amber', arcFromDeg: 90, arcLabel: '$30^\\circ$', revealed: true },
        ],
      };
    }
    if (presetKey === 'splice') {
      return {
        kind: 'splice',
        title: '',
        badge: '',
        readout: '上边 $=$ 下边 $\\Rightarrow 3x = 2y$',
        readoutTone: 'good',
        caption: '',
        pieces: SPLICE_PIECES,
        assembled: true,
        assembleProgress: 1,
        braces: SPLICE_BRACES,
        braceProgress: 1,
      };
    }
    if (presetKey === 'compare') {
      return {
        kind: 'compare',
        title: '',
        badge: '',
        readout: '$\\frac{x}{2} - \\frac{x}{3} = 30 + 10 = 40\\text{ cm}$',
        readoutTone: 'good',
        caption: '',
        refLen: 90,
        refLabel: '画框边长 $L$',
        unit: 'cm',
        cases: RIBBON_CASES,
        folded: true,
        foldProgress: 1,
        showBracket: true,
        gapBracket: { label: '单段相差 $30 + 10 = 40\\text{ cm}$', tone: 'good' },
      };
    }
    if (presetKey === 'line') {
      return {
        kind: 'track',
        title: '',
        badge: '',
        readout: '$t = 18\\text{ s}$ · 相距 $24\\text{ m}$',
        readoutTone: 'blue',
        caption: '',
        shape: 'line',
        trackLength: 300,
        trackUnit: 'm',
        timeUnit: 's',
        startLabel: 'A 码头',
        endLabel: 'B 码头',
        current: { dir: 1, label: '顺水流速' },
        markers: [
          { pos: 100, label: '100m' },
          { pos: 200, label: '200m' },
        ],
        movers: [
          { id: 'slow', label: '慢船', startPos: 0, speed: 12, startAt: 0, lane: 0, tone: 'amber' },
          { id: 'fast', label: '快艇', startPos: 0, speed: 20, startAt: 6, lane: 1, tone: 'blue' },
        ],
        tStart: 0,
        tEnd: 18,
        tCur: 18,
        liveDist: true,
        freezes: [
          { id: 'fz-start', t: 6, pos: null, label: '快艇起跑 · 领先 $72\\text{ m}$', tone: 'amber', stamped: true },
          { id: 'fz-catch', t: 15, pos: null, label: '追上定格 · $t=15\\text{ s},\\ 180\\text{ m}$', tone: 'good', stamped: true },
        ],
      };
    }
    return {
      kind: 'track',
      title: '',
      badge: '',
      readout: '$t = 85\\text{ s}$ · 相距 $50\\text{ m}$',
      readoutTone: 'blue',
      caption: '',
      shape: 'loop',
      trackLength: 400,
      trackUnit: 'm',
      timeUnit: 's',
      startLabel: '起点 S',
      movers: [
        { id: 'runner-a', label: '甲', startPos: 0, speed: 6, lane: 0, tone: 'blue' },
        { id: 'runner-b', label: '乙', startPos: 0, speed: -4, lane: 1, tone: 'amber' },
      ],
      tStart: 0,
      tEnd: 85,
      tCur: 85,
      liveDist: true,
      freezes: [
        { id: 'meet-1', t: 40, pos: null, label: '第 1 次相遇 · $t=40\\text{ s}$', tone: 'good', stamped: true },
        { id: 'meet-2', t: 80, pos: null, label: '第 2 次相遇 · $t=80\\text{ s}$', tone: 'teal', stamped: true },
      ],
    };
  };

  // Wire UI controls
  boundaryBtn.addEventListener('click', () => {
    const next = document.body.dataset.boundary === 'on' ? 'off' : 'on';
    document.body.dataset.boundary = next;
    boundaryBtn.setAttribute('aria-pressed', String(next === 'on'));
    appendLog(`显示组件边界 → ${next === 'on' ? '开' : '关'}`);
  });

  fitTightBtn.addEventListener('click', () => {
    isTight = true;
    applyNarrowFit();
    appendLog('窄屏容器 → fit({ width: 360, height: 210 })');
  });

  fitNormalBtn.addEventListener('click', () => {
    isTight = false;
    applyNarrowFit();
    appendLog('窄屏容器 → fit(null) 正常高度');
  });

  document.getElementById('preset-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    const key = btn.dataset.preset;
    const spec = PRESETS[key];
    if (!spec) return;
    setActivePresetChip(key);
    callBoth('scene.load', spec);
    appendLog(`scene.load → 预设「${btn.textContent.trim()}」`);
  });

  document.getElementById('anim-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = ANIMATIONS[btn.dataset.action];
    if (!action) return;
    setActivePresetChip(action.preset);
    appendLog(`${action.cmd} → ${btn.textContent.trim()}`);
    callBoth(action.cmd, action.value);
  });

  document.getElementById('state-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.id === 'toggle-mode') {
      const snapshot = mainComp ? mainComp.getState() : null;
      currentMode = currentMode === 'lecture' ? 'practice' : 'lecture';
      const isPractice = currentMode === 'practice';
      modePill.textContent = isPractice
        ? '练习模式 · mode: practice'
        : '讲题模式 · mode: lecture';
      modeBtn.textContent = isPractice
        ? '切回讲题模式（toggle-mode）'
        : '切到练习模式（toggle-mode）';
      modeBtn.setAttribute('aria-pressed', String(isPractice));
      mountInstances(PRESETS[currentPreset], snapshot);
      appendLog(`模式切换 → ${currentMode}（已通过 getState/setState 保持当前画面）`);
      return;
    }

    const kind = btn.dataset.state;
    if (!kind) return;

    if (kind === 'highlight') {
      const ids = targetsForCurrent().highlight;
      callBoth('point.highlight', { ids });
      appendLog(`point.highlight → ${JSON.stringify(ids)}`);
    } else if (kind === 'spotlight') {
      const ids = targetsForCurrent().spotlight;
      callBoth('point.spotlight', { ids });
      appendLog(`point.spotlight → ${JSON.stringify(ids)}`);
    } else if (kind === 'hurry') {
      const animKey = DEFAULT_ANIM_BY_PRESET[currentPreset] || 'sweep';
      const action = ANIMATIONS[animKey];
      callBoth(action.cmd, action.value, { hurry: true });
      appendLog(`${action.cmd} ({ hurry: true }) → 瞬间终态`);
    } else if (kind === 'setState') {
      const snap = finishedSnapshotFor(currentPreset);
      mainComp.setState(snap);
      narrowComp.setState(snap);
      appendLog(`setState → 直接摆成「${currentPreset}」讲完的样子`);
    } else if (kind === 'stop') {
      mainComp.stop();
      narrowComp.stop();
      appendLog('stop() → 立刻停止所有动画');
    } else if (kind === 'clear') {
      callBoth('point.clear');
      appendLog('point.clear → 清除高亮与聚光');
    }
  });

  // Bootstrap theme + component via LessonComponents (auto-render immediately, no gate)
  Promise.all([
    ThemeConstants.load('../../../content/themes/starlab.yaml'),
    LessonComponents.load(['geo-motion'], '../../../components/'),
  ])
    .then(([theme]) => {
      ThemeConstants.apply(document.documentElement, theme);
      return LessonComponents.preload(['geo-motion']);
    })
    .then(() => {
      mountInstances(PRESETS.angle, null);
      appendLog('就绪：已从 starlab.yaml 加载主题并自动渲染「角度展开与内外双影」');
    })
    .catch((err) => {
      appendLog(`加载失败：${err && err.message ? err.message : String(err)}`);
    });
}
