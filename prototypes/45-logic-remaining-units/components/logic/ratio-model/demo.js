'use strict';
// Stage-1 design review controller for logic/ratio-model.
// Loads starlab.yaml theme + component bundle via LessonComponents.load and
// drives synchronized wide (#main) and narrow (#narrow) instances.
(async function () {
  const mainHost = document.getElementById('main');
  const narrowHost = document.getElementById('narrow');
  const narrowWrap = document.getElementById('narrow-wrap');
  const logEl = document.getElementById('log');
  const modePill = document.getElementById('mode-pill');
  const narrowPill = document.getElementById('narrow-pill');
  const toggleBoundaryBtn = document.getElementById('toggle-boundary');
  const toggleModeBtn = document.getElementById('toggle-mode');
  const fitTightBtn = document.getElementById('fit-tight');
  const fitNormalBtn = document.getElementById('fit-normal');

  const log = (msg) => {
    const now = new Date();
    const t = [now.getHours(), now.getMinutes(), now.getSeconds()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');
    const line = document.createElement('div');
    const stamp = document.createElement('span');
    stamp.className = 't';
    stamp.textContent = `[${t}] `;
    line.append(stamp, document.createTextNode(msg));
    logEl.prepend(line);
  };

  // All 4 presets keep title:'', badge:'', readout:'', caption:'' with 100% original numbers.
  const PRESETS = {
    bridge: {
      kind: 'bars',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      pairs: {
        pairALabel: '比 ①',
        pairBLabel: '比 ②',
        sharedId: 'B',
        sharedLabel: '乙',
        pairA: [
          { id: 'A', label: '甲', parts: 3, tone: 'blue' },
          { id: 'B', label: '乙', parts: 4, tone: 'amber' },
        ],
        pairB: [
          { id: 'B2', label: '乙', parts: 6, tone: 'amber' },
          { id: 'C', label: '丙', parts: 5, tone: 'teal' },
        ],
      },
    },
    percent: {
      kind: 'bars',
      barMode: 'percent',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      unitLabel: '$100\\%$',
      bars: [
        { id: 'base', label: '原价', parts: 100, percent: 100, tone: 'blue', role: 'base' },
        { id: 'target', label: '现价', parts: 100, percent: 100, tone: 'teal', role: 'target' },
      ],
    },
    'beaker-single': {
      kind: 'beaker',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      hidePercent: true,
      showFraction: false,
      soluteName: '糖',
      solventName: '水',
      solutionName: '糖水',
      unit: 'g',
      beakers: [
        {
          id: 'cup',
          label: '糖水杯',
          solute: 24,
          total: 120,
          capacity: 220,
          tone: 'blue',
        },
      ],
    },
    'beaker-mix': {
      kind: 'beaker',
      title: '',
      badge: '',
      readout: '',
      caption: '',
      hidePercent: true,
      soluteName: '盐',
      solventName: '水',
      solutionName: '盐水',
      unit: 'g',
      beakers: [
        { id: 'A', label: 'A 杯', solute: 18, total: 120, capacity: 160, tone: 'blue', role: 'source' },
        { id: 'B', label: 'B 杯', solute: 32, total: 80, capacity: 160, tone: 'teal', role: 'source' },
        { id: 'mix', label: '混合杯', solute: 0, total: 0, capacity: 240, tone: 'amber', role: 'target' },
      ],
    },
  };

  // Pre-built finished snapshots for zero-animation setState() verification
  const FINISHED_SNAPSHOTS = {
    bridge: {
      ...PRESETS.bridge,
      bridgeStage: 'merged',
      bridgeProgress: 1,
      bars: [
        { id: 'A', label: '甲', parts: 9, baseParts: 3, percent: 9, tone: 'blue', role: '', unitText: '', valueLabel: '' },
        { id: 'B', label: '乙', parts: 12, baseParts: 4, percent: 12, tone: 'amber', role: '', unitText: '', valueLabel: '' },
        { id: 'C', label: '丙', parts: 10, baseParts: 5, percent: 10, tone: 'teal', role: '', unitText: '', valueLabel: '' },
      ],
      kTagged: true,
      kSymbol: 'k',
      kProgress: 1,
      kLabels: { A: '$9k$', B: '$12k$', C: '$10k$' },
      kSumLabel: '$31k$',
      readout: '',
    },
    percent: {
      ...PRESETS.percent,
      deltaPercent: 25,
      scaleFromPercent: 125,
      scaleToPercent: 125,
      scaleProgress: 1,
      bars: [
        { id: 'base', label: '原价', parts: 100, baseParts: 100, percent: 100, tone: 'blue', role: 'base', unitText: '', valueLabel: '' },
        { id: 'target', label: '现价', parts: 125, baseParts: 100, percent: 125, tone: 'teal', role: 'target', unitText: '', valueLabel: '' },
      ],
      readout: '',
    },
    'beaker-single': {
      ...PRESETS['beaker-single'],
      hidePercent: false,
      beakers: [
        {
          id: 'cup',
          label: '糖水杯',
          solute: 54,
          total: 200,
          capacity: 220,
          tone: 'blue',
          role: '',
          soluteName: '',
          solventName: '',
          solutionName: '',
          unit: '',
          drained: false,
          initialSolute: 24,
          initialTotal: 120,
        },
      ],
      readout: '',
    },
    'beaker-mix': {
      ...PRESETS['beaker-mix'],
      hidePercent: false,
      beakers: [
        { id: 'A', label: 'A 杯', solute: 0, total: 0, capacity: 160, tone: 'blue', role: 'source', soluteName: '', solventName: '', solutionName: '', unit: '', drained: true, initialSolute: 18, initialTotal: 120 },
        { id: 'B', label: 'B 杯', solute: 0, total: 0, capacity: 160, tone: 'teal', role: 'source', soluteName: '', solventName: '', solutionName: '', unit: '', drained: true, initialSolute: 32, initialTotal: 80 },
        { id: 'mix', label: '混合杯', solute: 50, total: 200, capacity: 240, tone: 'amber', role: 'target', soluteName: '', solventName: '', solutionName: '', unit: '', drained: false, initialSolute: 0, initialTotal: 0 },
      ],
      readout: '',
    },
  };

  let currentPreset = 'bridge';
  let currentMode = 'lecture';
  let isTight = false;
  let mainInst = null;
  let narrowInst = null;

  try {
    const theme = await ThemeConstants.load('../../../content/themes/starlab.yaml');
    ThemeConstants.apply(document.documentElement, theme);
    await LessonComponents.load(['ratio-model'], '../../');
  } catch (err) {
    log(`加载失败：${err.message}`);
    return;
  }

  const def = LessonComponents.get('ratio-model');
  const mountBoth = (inputState) => {
    if (mainInst) mainInst.stop();
    if (narrowInst) narrowInst.stop();
    mainHost.replaceChildren();
    narrowHost.replaceChildren();
    const env = { mode: currentMode };
    mainInst = def.create(mainHost, LessonComponents.util.clone(inputState), env);
    narrowInst = def.create(narrowHost, LessonComponents.util.clone(inputState), env);
    mainInst.on((ev) => log(`main 事件：${JSON.stringify(ev)}`));
    narrowInst.on((ev) => log(`narrow 事件：${JSON.stringify(ev)}`));
    applyNarrowFit();
  };

  const applyNarrowFit = () => {
    if (!narrowInst) return;
    narrowWrap.classList.toggle('is-tight', isTight);
    if (isTight) {
      narrowInst.fit({ width: 360, height: 210 });
      narrowPill.textContent = '360×210 极限挤压';
    } else {
      narrowInst.fit(null);
      narrowPill.textContent = '360px 自然高度';
    }
    fitTightBtn.setAttribute('aria-pressed', String(isTight));
    fitNormalBtn.setAttribute('aria-pressed', String(!isTight));
  };

  const callBoth = (name, value, ctx) =>
    Promise.all([mainInst.call(name, value, ctx), narrowInst.call(name, value, ctx)]);

  const setPresetButtons = (key) => {
    document.querySelectorAll('#preset-chips .chip').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.preset === key));
    });
  };

  const loadPreset = (key) => {
    currentPreset = key;
    setPresetButtons(key);
    callBoth('ratio.load', PRESETS[key]);
    applyNarrowFit();
    log(`ratio.load → 预设「${key}」`);
  };

  // Mount initial preset
  mountBoth(PRESETS[currentPreset]);
  log('已加载 starlab 主题并挂载宽/窄双画布（默认：连比公共项桥接）');

  // Preset chips
  document.getElementById('preset-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-preset]');
    if (!btn) return;
    loadPreset(btn.dataset.preset);
  });

  // Action chips (each auto-ensures compatible scene when needed)
  document.getElementById('action-chips').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-cmd]');
    if (!btn) return;
    const cmd = btn.dataset.cmd;
    if (cmd === 'bridge') {
      if (currentPreset !== 'bridge') loadPreset('bridge');
      log('ratio.bridge → 按 LCM(4,6)=12 细分子格并合体');
      await callBoth('ratio.bridge', { duration: 1750 });
    } else if (cmd === 'tag-k') {
      if (currentPreset !== 'bridge' && currentPreset !== 'percent') loadPreset('bridge');
      log('ratio.tagK → 设 k 法逐行盖章');
      await callBoth('ratio.tagK', { symbol: 'k', sumLabel: '$31k$' });
    } else if (cmd === 'scale-up') {
      if (currentPreset !== 'percent') loadPreset('percent');
      log('ratio.scaleBar → +25%');
      await callBoth('ratio.scaleBar', { mode: 'percent', deltaPercent: 25 });
    } else if (cmd === 'scale-down') {
      if (currentPreset !== 'percent') loadPreset('percent');
      log('ratio.scaleBar → -20%');
      await callBoth('ratio.scaleBar', { mode: 'percent', deltaPercent: -20 });
    } else if (cmd === 'scale-inverse') {
      currentPreset = 'percent';
      setPresetButtons('percent');
      log('ratio.scaleBar → 反比例（速度×1.25、时间÷1.25）');
      await callBoth('ratio.scaleBar', {
        mode: 'inverse',
        factor: 1.25,
        inverseProductLabel: '$v \\times t = 20$',
        bars: [
          { id: 'speed', label: '速度 $v$', parts: 4, baseParts: 4, tone: 'blue', role: 'direct' },
          { id: 'time', label: '时间 $t$', parts: 5, baseParts: 5, tone: 'amber', role: 'inverse' },
        ],
      });
    } else if (cmd === 'pour-solute') {
      if (currentPreset !== 'beaker-single') loadPreset('beaker-single');
      log('ratio.pour(addSolute) → 加糖 +30g（溶质与总液面同升）');
      await callBoth('ratio.pour', { action: 'addSolute', beakerId: 'cup', amount: 30 });
    } else if (cmd === 'pour-solvent') {
      if (currentPreset !== 'beaker-single') loadPreset('beaker-single');
      log('ratio.pour(addSolvent) → 加水 +50g（溶质不变、总液面上升）');
      await callBoth('ratio.pour', { action: 'addSolvent', beakerId: 'cup', amount: 50 });
    } else if (cmd === 'pour-mix') {
      if (currentPreset !== 'beaker-mix') loadPreset('beaker-mix');
      log('ratio.pour(mix) → A 杯与 B 杯依次倒入混合杯');
      await callBoth('ratio.pour', { action: 'mix', fromIds: ['A', 'B'], toId: 'mix' });
    } else if (cmd === 'reveal-pct') {
      log('ratio.set → hidePercent: false（揭晓精确浓度%）');
      await callBoth('ratio.set', { hidePercent: false });
    } else if (cmd === 'spotlight') {
      const targetId =
        currentPreset === 'bridge'
          ? 'B'
          : currentPreset === 'percent'
            ? 'target'
            : currentPreset === 'beaker-mix'
              ? 'mix'
              : 'cup';
      log(`point.spotlight → ['${targetId}']`);
      await callBoth('point.spotlight', [targetId]);
    }
  });

  // State, annotation & mode chips
  document.getElementById('btn-hurry').addEventListener('click', async () => {
    if (currentPreset === 'bridge') {
      await callBoth('ratio.bridge', {}, { hurry: true });
      log('ratio.bridge({ hurry: true }) → 瞬间完成桥接');
    } else if (currentPreset === 'percent') {
      await callBoth('ratio.scaleBar', { mode: 'percent', deltaPercent: 25 }, { hurry: true });
      log('ratio.scaleBar({ hurry: true }) → 瞬间跳至 125%');
    } else if (currentPreset === 'beaker-single') {
      await callBoth('ratio.pour', { action: 'addSolute', beakerId: 'cup', amount: 30 }, { hurry: true });
      log('ratio.pour(addSolute, { hurry: true }) → 瞬间加糖 +30g');
    } else {
      await callBoth('ratio.pour', { action: 'mix', fromIds: ['A', 'B'], toId: 'mix' }, { hurry: true });
      log('ratio.pour(mix, { hurry: true }) → 瞬间完成双杯混合');
    }
  });

  document.getElementById('btn-setstate').addEventListener('click', () => {
    const snap = FINISHED_SNAPSHOTS[currentPreset];
    mainInst.setState(snap);
    narrowInst.setState(snap);
    applyNarrowFit();
    log(`setState() → 零动画直接摆成「${currentPreset}」讲完状态`);
  });

  document.getElementById('btn-stop').addEventListener('click', () => {
    mainInst.stop();
    narrowInst.stop();
    log('stop() → 已中止当前动画与定时器');
  });

  document.getElementById('btn-clear-point').addEventListener('click', () => {
    callBoth('point.clear');
    log('point.clear → 已清除高亮与聚光');
  });

  toggleModeBtn.addEventListener('click', () => {
    const saved = mainInst.getState();
    currentMode = currentMode === 'lecture' ? 'practice' : 'lecture';
    const isPractice = currentMode === 'practice';
    modePill.textContent = isPractice ? '练习态 practice（静默）' : '讲解态 lecture';
    toggleModeBtn.textContent = isPractice ? '切换为讲解态（lecture）' : '切换为练习态（practice）';
    toggleModeBtn.setAttribute('aria-pressed', String(isPractice));
    mountBoth(saved);
    log(`模式切换 → ${currentMode}（已通过 getState() 无损保留当前画面）`);
  });

  toggleBoundaryBtn.addEventListener('click', () => {
    const nextOn = document.body.dataset.boundary !== 'on';
    document.body.dataset.boundary = nextOn ? 'on' : 'off';
    toggleBoundaryBtn.setAttribute('aria-pressed', String(nextOn));
    toggleBoundaryBtn.textContent = nextOn ? '隐藏组件边界' : '显示组件边界';
  });

  fitTightBtn.addEventListener('click', () => {
    isTight = true;
    applyNarrowFit();
    log('narrow.fit({ width: 360, height: 210 })');
  });

  fitNormalBtn.addEventListener('click', () => {
    isTight = false;
    applyNarrowFit();
    log('narrow.fit(null) → 恢复自然高度');
  });
})();
