'use strict';
// Stage-1 design-review demo script for logic/angle-dial.
// Loads starlab.yaml theme + LessonComponents via ../../catalog.json and keeps
// #main (desktop) and #narrow (360px portrait / 360x210 tight) strictly in sync.
{
  const logEl = document.getElementById('log');
  const mainHolder = document.getElementById('main');
  const narrowHolder = document.getElementById('narrow');
  const narrowBox = document.getElementById('narrow-box');
  const modePill = document.getElementById('mode-pill');
  const fitPill = document.getElementById('fit-pill');

  let mainInst = null;
  let narrowInst = null;
  let practiceMode = false;
  let tightMode = false;
  let currentPreset = 'dms';
  let lastAction = null;

  const stamp = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };

  const log = (msg) => {
    const line = document.createElement('div');
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = `[${stamp()}] `;
    line.append(t, document.createTextNode(msg));
    logEl.prepend(line);
  };

  /* 5 original presets: all with title:'', badge:'', readout:'', caption:'' and original numbers */
  const PRESETS = {
    dms: {
      kind: 'dms',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      dmsMode: 'op',
      operator: '-',
      rows: [
        { id: 'r0', deg: 54, min: 16, sec: 25, tone: 'blue' },
        { id: 'r1', deg: 19, min: 42, sec: 50, tone: 'teal' },
      ],
    },
    rays: {
      kind: 'rays',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      protractor: 'semi',
      rays: [
        { id: 'OA', deg: 0, startDeg: 0, omega: 0, label: '$OA$', tone: 'ink', fixed: true },
        { id: 'OB', deg: 160, startDeg: 160, omega: 0, label: '$OB$', tone: 'ink', fixed: true },
        {
          id: 'OP',
          deg: 36,
          startDeg: 36,
          omega: 18,
          bounds: [0, 160],
          label: '$OP$',
          tone: 'blue',
          fixed: false,
        },
        {
          id: 'OQ',
          deg: 124,
          startDeg: 124,
          omega: -6,
          bounds: [0, 160],
          label: '$OQ$',
          tone: 'amber',
          fixed: false,
        },
      ],
      bisectors: [
        { id: 'OM', fromRay: 'OA', toRay: 'OP', ratio: 0.5, label: '$OM$', tone: 'teal' },
        { id: 'ON', fromRay: 'OP', toRay: 'OB', ratio: 0.5, label: '$ON$', tone: 'good' },
      ],
      angles: [
        {
          id: 'ang-mon',
          fromRay: 'OM',
          toRay: 'ON',
          radius: 56,
          tone: 'good',
          label: '$\\angle MON = {deg}^\\circ$',
        },
      ],
    },
    compass: {
      kind: 'compass',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      vectors: [
        { id: 'OA', from: 'N', toward: 'E', deg: 34, label: '$A$', tone: 'blue' },
        { id: 'OB', from: 'S', toward: 'E', deg: 56, label: '$B$', tone: 'teal' },
        { id: 'OC', from: 'N', toward: 'W', deg: 48, label: '$C$', tone: 'amber' },
      ],
    },
    clock: {
      kind: 'clock',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      hour: 4,
      min: 0,
      hideClock: false,
      showHandGap: true,
    },
    setSquare: {
      kind: 'setSquare',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      squares: [
        {
          id: 'sq1',
          variant: '30-60-90',
          corner: 90,
          deg: 0,
          size: 136,
          label: '$30^\\circ\\text{-}60^\\circ\\text{-}90^\\circ$',
          legLabels: ['$A$', '$C$'],
          tone: 'blue',
        },
        {
          id: 'sq2',
          variant: '45-45-90',
          corner: 90,
          deg: 32,
          size: 132,
          label: '$45^\\circ\\text{-}45^\\circ\\text{-}90^\\circ$',
          legLabels: ['$B$', '$D$'],
          tone: 'teal',
        },
      ],
      angles: [
        { id: 'ang-ov', role: 'overlap', radius: 46, tone: 'amber', label: '${deg}^\\circ$' },
      ],
    },
  };

  /* Step command definitions (each pairs cleanly with its mode) */
  const STEPS = {
    'dms-borrow': {
      preset: 'dms',
      cmd: 'dial.dmsStep',
      payload: {
        action: 'borrow',
        rowIndex: 0,
        from: 'deg',
        to: 'min',
        amount: 1,
        factor: 60,
      },
    },
    'dms-compute': {
      preset: 'dms',
      cmd: 'dial.dmsStep',
      payload: {
        action: 'compute',
        rows: [
          { id: 'r0', deg: 53, min: 75, sec: 85, oldDeg: 54, oldMin: 16, oldSec: 25, tone: 'blue' },
          { id: 'r1', deg: 19, min: 42, sec: 50, tone: 'teal' },
        ],
        result: { id: 'res', deg: 34, min: 33, sec: 35, tone: 'good' },
      },
    },
    'dms-convert': {
      preset: 'dms',
      cmd: 'dial.dmsStep',
      payload: {
        action: 'toDms',
        dmsMode: 'convert',
        decimal: 38.45,
      },
    },
    'rays-rotate': {
      preset: 'rays',
      cmd: 'dial.rotate',
      payload: {
        tStart: 0,
        tEnd: 11,
        duration: 2400,
        keepFreezes: true,
        freezes: [
          { id: 'frz-1', t: 4.5, rayIds: ['OP'], label: '$t_1=4.5\\text{ s}$', tone: 'amber' },
          { id: 'frz-2', t: 8.5, rayIds: ['OP'], label: '$t_2=8.5\\text{ s}$', tone: 'good' },
        ],
      },
    },
    'rays-ghost': {
      preset: 'rays',
      cmd: 'dial.ghost',
      payload: {
        ghosts: [
          { id: 'gh-in', deg: 52, arcFromDeg: 0, arcRadius: 72, label: '$OK_1$', arcLabel: '$52^\\circ$', tone: 'teal' },
          { id: 'gh-out', deg: 116, arcFromDeg: 36, arcRadius: 84, label: '$OK_2$', arcLabel: '$80^\\circ$', tone: 'amber' },
        ],
      },
    },
    'compass-sweep': {
      preset: 'compass',
      sequence: [
        {
          cmd: 'dial.rotate',
          payload: { fromMeridian: true, duration: 1200 },
        },
        {
          cmd: 'dial.angle',
          payload: {
            angles: [
              {
                id: 'ang-aob',
                fromVector: 'OA',
                toVector: 'OB',
                radius: 66,
                tone: 'good',
                label: '$\\angle AOB = {deg}^\\circ$',
                rightAngle: true,
              },
            ],
          },
        },
      ],
    },
    'clock-chase': {
      preset: 'clock',
      cmd: 'dial.rotate',
      payload: {
        fromMin: 240,
        toMin: 280,
        duration: 2400,
        keepFreezes: true,
        showTrails: true,
        freezes: [
          { id: 'clk-pre', atMin: 240 + 60 / 5.5, label: '$60^\\circ$ · $4\\text{:}10\\frac{10}{11}$', tone: 'teal' },
          { id: 'clk-post', atMin: 240 + 180 / 5.5, label: '$60^\\circ$ · $4\\text{:}32\\frac{8}{11}$', tone: 'amber' },
        ],
      },
    },
    'setsq-rotate': {
      preset: 'setSquare',
      sequence: [
        {
          cmd: 'dial.rotate',
          payload: { squareId: 'sq2', fromDeg: 32, toDeg: 62, duration: 1200 },
        },
        {
          cmd: 'dial.angle',
          payload: {
            angles: [
              { id: 'ang-ov', role: 'overlap', radius: 44, tone: 'amber', label: '${deg}^\\circ$' },
              { id: 'ang-ol', role: 'outer-left', radius: 68, tone: 'blue', equalTicks: 1, label: '$\\angle AOB = {deg}^\\circ$' },
              { id: 'ang-or', role: 'outer-right', radius: 68, tone: 'good', equalTicks: 1, label: '$\\angle COD = {deg}^\\circ$' },
            ],
          },
        },
      ],
    },
  };

  /* Finished-lecture snapshot for direct setState demonstration */
  const FINISHED_SNAPSHOT = {
    kind: 'rays',
    title: '',
    badge: '',
    readout: '',
    caption: '',
    readoutTone: 'good',
    protractor: 'semi',
    rays: [
      { id: 'OA', deg: 0, startDeg: 0, omega: 0, label: '$OA$', tone: 'ink', fixed: true },
      { id: 'OB', deg: 160, startDeg: 160, omega: 0, label: '$OB$', tone: 'ink', fixed: true },
      { id: 'OP', deg: 86, startDeg: 36, omega: 18, bounds: [0, 160], label: '$OP$', tone: 'blue', fixed: false },
      { id: 'OQ', deg: 58, startDeg: 124, omega: -6, bounds: [0, 160], label: '$OQ$', tone: 'amber', fixed: false },
    ],
    bisectors: [
      { id: 'OM', fromRay: 'OA', toRay: 'OP', ratio: 0.5, label: '$OM$', tone: 'teal', showTicks: true },
      { id: 'ON', fromRay: 'OP', toRay: 'OB', ratio: 0.5, label: '$ON$', tone: 'good', showTicks: true },
    ],
    angles: [
      { id: 'ang-mon', fromRay: 'OM', toRay: 'ON', radius: 56, tone: 'good', label: '$\\angle MON = {deg}^\\circ$', rightAngle: true, equalTicks: 0, progress: 1 },
    ],
    freezes: [
      { id: 'frz-1', t: 4.5, rayIds: ['OP'], label: '$t_1=4.5\\text{ s}$', tone: 'amber', stamped: true, justStamped: false },
      { id: 'frz-2', t: 8.5, rayIds: ['OP'], label: '$t_2=8.5\\text{ s}$', tone: 'good', stamped: true, justStamped: false },
    ],
    tStart: 0,
    tEnd: 11,
    tCur: 11,
    timeUnit: 's',
  };

  const applyNarrowFit = () => {
    if (!narrowInst) return;
    if (tightMode) {
      narrowBox.classList.add('is-tight');
      narrowInst.fit({ width: 360, height: 210 });
      fitPill.textContent = '360×210 · 紧张高度';
    } else {
      narrowBox.classList.remove('is-tight');
      narrowInst.fit(null);
      fitPill.textContent = '360px · 自由高度';
    }
  };

  const mountBoth = (initialState) => {
    const def = LessonComponents.get('angle-dial');
    const env = { mode: practiceMode ? 'practice' : 'lecture' };
    mainHolder.replaceChildren();
    narrowHolder.replaceChildren();
    mainInst = def.create(mainHolder, PRESETS[currentPreset], env);
    narrowInst = def.create(narrowHolder, PRESETS[currentPreset], env);
    if (initialState) {
      mainInst.setState(initialState);
      narrowInst.setState(initialState);
    }
    mainInst.on((ev) => log(`主画布事件：${JSON.stringify(ev)}`));
    narrowInst.on((ev) => log(`窄屏镜像事件：${JSON.stringify(ev)}`));
    applyNarrowFit();
  };

  const callBoth = (cmd, value, ctx) => {
    if (!mainInst || !narrowInst) return Promise.resolve();
    const p1 = mainInst.call(cmd, value, ctx);
    const p2 = narrowInst.call(cmd, value, ctx);
    return Promise.all([Promise.resolve(p1), Promise.resolve(p2)]);
  };

  const setActivePresetChip = (presetKey) => {
    document.querySelectorAll('#preset-chips .chip').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.preset === presetKey ? 'true' : 'false');
    });
  };

  const loadPreset = (presetKey) => {
    currentPreset = presetKey;
    setActivePresetChip(presetKey);
    const data = PRESETS[presetKey];
    callBoth('dial.load', data);
    log(`加载预设：${presetKey}（kind="${data.kind}"）`);
  };

  const runStep = async (stepKey, hurry = false) => {
    const step = STEPS[stepKey];
    if (!step) return;
    lastAction = stepKey;
    if (currentPreset !== step.preset) {
      loadPreset(step.preset);
    }
    const ctx = hurry ? { hurry: true } : {};
    if (step.sequence) {
      for (const item of step.sequence) {
        log(`执行 ${item.cmd}${hurry ? '（hurry: true）' : ''}`);
        await callBoth(item.cmd, item.payload, ctx);
      }
    } else {
      log(`执行 ${step.cmd}${hurry ? '（hurry: true）' : ''}`);
      await callBoth(step.cmd, step.payload, ctx);
    }
  };

  const highlightTargetForPreset = () => {
    if (currentPreset === 'dms') return ['r0-deg', 'r0-min'];
    if (currentPreset === 'rays') return ['ang-mon', 'OM', 'ON'];
    if (currentPreset === 'compass') return ['OA', 'OB'];
    if (currentPreset === 'clock') return ['minute-hand', 'hour-hand'];
    return ['sq2', 'ang-ov'];
  };

  const bindControls = () => {
    // Boundary dashed outline toggle
    const toggleBoundary = document.getElementById('toggle-boundary');
    toggleBoundary.addEventListener('click', () => {
      const on = document.body.dataset.boundary !== 'on';
      document.body.dataset.boundary = on ? 'on' : 'off';
      toggleBoundary.setAttribute('aria-pressed', String(on));
      toggleBoundary.textContent = on ? '组件边界：显示（蓝虚线）' : '组件边界：隐藏';
    });

    // Preset chips
    document.querySelectorAll('#preset-chips .chip').forEach((btn) => {
      btn.addEventListener('click', () => loadPreset(btn.dataset.preset));
    });

    // Step animation chips
    document.querySelectorAll('#step-chips .chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        runStep(btn.dataset.step, false);
      });
    });

    // Hurry button: replays last step (or default step for current preset) with { hurry: true }
    document.getElementById('btn-hurry').addEventListener('click', () => {
      const fallbackByPreset = {
        dms: 'dms-borrow',
        rays: 'rays-rotate',
        compass: 'compass-sweep',
        clock: 'clock-chase',
        setSquare: 'setsq-rotate',
      };
      const key =
        lastAction && STEPS[lastAction]?.preset === currentPreset
          ? lastAction
          : fallbackByPreset[currentPreset];
      runStep(key, true);
    });

    // Direct setState finished snapshot
    document.getElementById('btn-setstate').addEventListener('click', () => {
      currentPreset = 'rays';
      setActivePresetChip('rays');
      mainInst.setState(FINISHED_SNAPSHOT);
      narrowInst.setState(FINISHED_SNAPSHOT);
      log('调用 setState(snapshot)：直接无动画还原至讲完终态');
    });

    // Stop active animation immediately
    document.getElementById('btn-stop').addEventListener('click', () => {
      mainInst.stop();
      narrowInst.stop();
      log('调用 stop()：已立刻停止当前动画并清理 rAF/计时器');
    });

    // Point highlight / spotlight / clear
    document.getElementById('btn-highlight').addEventListener('click', () => {
      const ids = highlightTargetForPreset();
      callBoth('point.highlight', ids);
      log(`point.highlight(${JSON.stringify(ids)})`);
    });
    document.getElementById('btn-spotlight').addEventListener('click', () => {
      const ids = highlightTargetForPreset();
      callBoth('point.spotlight', ids);
      log(`point.spotlight(${JSON.stringify(ids)})`);
    });
    document.getElementById('btn-clear').addEventListener('click', () => {
      callBoth('point.clear');
      log('point.clear()');
    });

    // Mode toggle (lecture vs practice silent mode)
    const toggleMode = document.getElementById('toggle-mode');
    toggleMode.addEventListener('click', () => {
      const snap = mainInst ? mainInst.getState() : null;
      practiceMode = !practiceMode;
      toggleMode.setAttribute('aria-pressed', String(practiceMode));
      toggleMode.textContent = practiceMode ? '切回讲解模式（带音效）' : '切到练习模式（静音）';
      modePill.textContent = practiceMode ? '练习模式（静音）' : '讲解模式（带音效）';
      mountBoth(snap);
      log(`切换运行模式：${practiceMode ? 'practice（静音）' : 'lecture（带音效）'}`);
    });

    // Fit normal vs tight 360x210
    const fitNormal = document.getElementById('fit-normal');
    const fitTight = document.getElementById('fit-tight');
    fitNormal.addEventListener('click', () => {
      tightMode = false;
      fitNormal.setAttribute('aria-pressed', 'true');
      fitTight.setAttribute('aria-pressed', 'false');
      applyNarrowFit();
      log('窄屏容器：fit(null) 自由高度');
    });
    fitTight.addEventListener('click', () => {
      tightMode = true;
      fitNormal.setAttribute('aria-pressed', 'false');
      fitTight.setAttribute('aria-pressed', 'true');
      applyNarrowFit();
      log('窄屏容器：fit({ width: 360, height: 210 }) 紧张高度');
    });
  };

  Promise.all([
    ThemeConstants.load('../../../content/themes/starlab.yaml'),
    LessonComponents.load(['angle-dial'], '../../'),
  ])
    .then(([theme]) => {
      ThemeConstants.apply(document.documentElement, theme);
      mountBoth(null);
      bindControls();
      log('主题 starlab.yaml 与组件 logic/angle-dial 加载完成');
    })
    .catch((err) => {
      log(`加载失败：${err && err.message ? err.message : String(err)}`);
    });
}
