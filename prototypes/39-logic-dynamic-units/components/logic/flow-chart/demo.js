'use strict';
// Stage 1 design review demo for logic/flow-chart (动态流程图推演台).
{
  const LOOP_PRESET = {
    title: '',
    badge: '',
    caption: '',
    nodes: [
      { id: 'in', kind: 'start', col: 0, row: 0, label: '输入 $x$' },
      { id: 'op1', kind: 'op', col: 1, row: 0, label: '$\\times 3$', inverse: '$\\times 3 \\to \\div 3$' },
      { id: 'op2', kind: 'op', col: 2, row: 0, label: '$+ 5$', inverse: '$+ 5 \\to - 5$' },
      { id: 'chk', kind: 'cond', col: 3, row: 0, label: '$> 30$?' },
      { id: 'out', kind: 'end', col: 4, row: 0, label: '输出' },
    ],
    edges: [
      { id: 'e1', from: 'in', to: 'op1' },
      { id: 'e2', from: 'op1', to: 'op2' },
      { id: 'e3', from: 'op2', to: 'chk' },
      { id: 'e_yes', from: 'chk', to: 'out', label: '是', branch: 'yes' },
      { id: 'e_loop', from: 'chk', to: 'op1', label: '否（继续循环）', branch: 'loop', bend: 'bottom' },
    ],
  };

  const PARITY_PRESET = {
    title: '',
    badge: '',
    caption: '',
    nodes: [
      { id: 'p_in', kind: 'start', col: 0, row: 1, label: '输入 $x$' },
      { id: 'p_cond', kind: 'cond', col: 1, row: 1, label: '$x$ 是偶数?' },
      {
        id: 'p_even',
        kind: 'op',
        col: 2,
        row: 0,
        label: '$\\div 2$',
        inverse: '$\\div 2 \\to \\times 2$',
        tone: 'wood',
      },
      {
        id: 'p_odd',
        kind: 'op',
        col: 2,
        row: 2,
        label: '$+ 4$',
        inverse: '$+ 4 \\to - 4$',
        tone: 'alert',
      },
      { id: 'p_out', kind: 'end', col: 3, row: 1, label: '输出' },
    ],
    edges: [
      { id: 'pe0', from: 'p_in', to: 'p_cond' },
      { id: 'pe_yes', from: 'p_cond', to: 'p_even', label: '是（偶数）', branch: 'yes' },
      { id: 'pe_no', from: 'p_cond', to: 'p_odd', label: '否（奇数）', branch: 'no' },
      { id: 'pe_eout', from: 'p_even', to: 'p_out' },
      { id: 'pe_oout', from: 'p_odd', to: 'p_out' },
    ],
  };

  const RUN_SINGLE_PAYLOAD = {
    startValue: '12',
    clearTrace: true,
    roundLabel: '第 1 轮',
    caption: '',
    steps: [
      { edgeId: 'e1', toNode: 'op1', value: '36' },
      { edgeId: 'e2', toNode: 'op2', value: '41' },
      { edgeId: 'e3', toNode: 'chk', value: '41', verdict: 'yes' },
      { edgeId: 'e_yes', toNode: 'out', value: '41' },
    ],
  };

  const RUN_LOOP_PAYLOAD = {
    startValue: '4',
    clearTrace: true,
    caption: '',
    steps: [
      { edgeId: 'e1', toNode: 'op1', value: '12' },
      { edgeId: 'e2', toNode: 'op2', value: '17' },
      {
        edgeId: 'e3',
        toNode: 'chk',
        value: '17',
        verdict: 'no',
        roundLabel: '第 1 轮',
        traceText: '4 → 17',
      },
      { edgeId: 'e_loop', toNode: 'op1', value: '51' },
      { edgeId: 'e2', toNode: 'op2', value: '56' },
      {
        edgeId: 'e3',
        toNode: 'chk',
        value: '56',
        verdict: 'yes',
        roundLabel: '第 2 轮',
        traceText: '17 → 56',
      },
      { edgeId: 'e_yes', toNode: 'out', value: '56' },
    ],
  };

  const BACKTRACK_LOOP_PAYLOAD = {
    targetValue: '32',
    caption: '',
    paths: [
      {
        id: 'bt-1round',
        label: '单轮直达',
        valid: true,
        result: '$x = 9$',
        chain: '32 → 27 → 9',
        checkNote: '$9$ 为正整数且 $9 \\times 3 + 5 = 32 > 30$',
        edges: [
          { edgeId: 'e_yes', fromNode: 'chk', value: '32' },
          { edgeId: 'e3', fromNode: 'op2', inverseLabel: '$+ 5 \\to - 5$', value: '27' },
          { edgeId: 'e2', fromNode: 'op1', inverseLabel: '$\\times 3 \\to \\div 3$', value: '9' },
          { edgeId: 'e1', fromNode: 'in', value: '9' },
        ],
      },
      {
        id: 'bt-2round',
        label: '两轮回环',
        valid: false,
        result: '$x = \\frac{4}{3}$',
        chain: '32 → 9（回环）→ 4 → 4/3',
        checkNote: '输入须为正整数，$\\frac{4}{3}$ 不是整数',
        edges: [
          { edgeId: 'e_yes', fromNode: 'chk', value: '32' },
          { edgeId: 'e3', fromNode: 'op2', inverseLabel: '$+ 5 \\to - 5$', value: '27' },
          { edgeId: 'e2', fromNode: 'op1', inverseLabel: '$\\times 3 \\to \\div 3$', value: '9' },
          { edgeId: 'e_loop', fromNode: 'chk', value: '9' },
          { edgeId: 'e3', fromNode: 'op2', inverseLabel: '$+ 5 \\to - 5$', value: '4' },
          { edgeId: 'e2', fromNode: 'op1', inverseLabel: '$\\times 3 \\to \\div 3$', value: '$\\frac{4}{3}$' },
          { edgeId: 'e1', fromNode: 'in', value: '$\\frac{4}{3}$' },
        ],
      },
    ],
  };

  const RUN_PARITY_PAYLOAD = {
    startValue: '7',
    clearTrace: true,
    roundLabel: '正向推演',
    caption: '',
    steps: [
      { edgeId: 'pe0', toNode: 'p_cond', value: '7', verdict: 'no' },
      { edgeId: 'pe_no', toNode: 'p_odd', value: '11' },
      { edgeId: 'pe_oout', toNode: 'p_out', value: '11' },
    ],
  };

  const BACKTRACK_PARITY_PAYLOAD = {
    targetValue: '14',
    caption: '',
    paths: [
      {
        id: 'bt-even',
        label: '上支（偶数）',
        valid: true,
        result: '$x = 28$',
        chain: '14 → (×2) 28',
        checkNote: '$28$ 是偶数，满足进入上支条件',
        edges: [
          { edgeId: 'pe_eout', fromNode: 'p_even', inverseLabel: '$\\div 2 \\to \\times 2$', value: '28' },
          { edgeId: 'pe_yes', fromNode: 'p_cond', value: '28' },
          { edgeId: 'pe0', fromNode: 'p_in', value: '28' },
        ],
      },
      {
        id: 'bt-odd',
        label: '下支（奇数）',
        valid: false,
        result: '$x = 10$',
        chain: '14 → (-4) 10',
        checkNote: '$10$ 是偶数，不合「奇数」分岔条件',
        edges: [
          { edgeId: 'pe_oout', fromNode: 'p_odd', inverseLabel: '$+ 4 \\to - 4$', value: '10' },
          { edgeId: 'pe_no', fromNode: 'p_cond', value: '10' },
          { edgeId: 'pe0', fromNode: 'p_in', value: '10' },
        ],
      },
    ],
  };

  const SETTLED_LOOP_STATE = {
    ...LOOP_PRESET,
    mode: 'rev',
    revNodes: ['out', 'chk', 'op2', 'op1', 'in'],
    validNodes: ['in'],
    edgeStates: {
      e_yes: 'rev-valid',
      e3: 'rev-valid',
      e2: 'rev-valid',
      e1: 'rev-valid',
      e_loop: 'rev-invalid',
    },
    inverses: {
      op2: '$+ 5 \\to - 5$',
      op1: '$\\times 3 \\to \\div 3$',
    },
    ball: null,
    backtrack: [
      {
        id: 'bt-1round',
        label: '单轮直达',
        valid: true,
        result: '$x = 9$',
        chain: '32 → 27 → 9',
        checkNote: '$9$ 为正整数且 $9 \\times 3 + 5 = 32 > 30$',
      },
      {
        id: 'bt-2round',
        label: '两轮回环',
        valid: false,
        result: '$x = \\frac{4}{3}$',
        chain: '32 → 9（回环）→ 4 → 4/3',
        checkNote: '输入须为正整数，$\\frac{4}{3}$ 不是整数',
      },
    ],
  };

  const SETTLED_PARITY_STATE = {
    ...PARITY_PRESET,
    mode: 'rev',
    revNodes: ['p_out', 'p_even', 'p_odd', 'p_cond', 'p_in'],
    validNodes: ['p_in'],
    edgeStates: {
      pe_eout: 'rev-valid',
      pe_yes: 'rev-valid',
      pe0: 'rev-valid',
      pe_oout: 'rev-invalid',
      pe_no: 'rev-invalid',
    },
    inverses: {
      p_even: '$\\div 2 \\to \\times 2$',
      p_odd: '$+ 4 \\to - 4$',
    },
    ball: null,
    backtrack: [
      {
        id: 'bt-even',
        label: '上支（偶数）',
        valid: true,
        result: '$x = 28$',
        chain: '14 → (×2) 28',
        checkNote: '$28$ 是偶数，满足进入上支条件',
      },
      {
        id: 'bt-odd',
        label: '下支（奇数）',
        valid: false,
        result: '$x = 10$',
        chain: '14 → (-4) 10',
        checkNote: '$10$ 是偶数，不合「奇数」分岔条件',
      },
    ],
  };

  const mainHost = document.getElementById('main');
  const narrowHost = document.getElementById('narrow');
  const narrowBox = document.getElementById('narrow-box');
  const logEl = document.getElementById('log');
  const modePill = document.getElementById('mode-pill');
  const toggleModeBtn = document.getElementById('toggle-mode');
  const toggleBoundaryBtn = document.getElementById('toggle-boundary');
  const fitTightBtn = document.getElementById('fit-tight');
  const fitNormalBtn = document.getElementById('fit-normal');

  let compDef = null;
  let mainComp = null;
  let narrowComp = null;
  let currentPreset = 'loop';
  let currentMode = 'lecture';
  let narrowTight = false;

  const pad2 = (n) => String(n).padStart(2, '0');
  const stamp = () => {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  };

  const appendLog = (text) => {
    const line = document.createElement('div');
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = `[${stamp()}] `;
    line.append(t, document.createTextNode(text));
    logEl.prepend(line);
    while (logEl.childElementCount > 40) logEl.lastElementChild?.remove();
  };

  const updatePresetChips = () => {
    document.querySelector('[data-cmd="preset-loop"]')?.setAttribute('aria-pressed', String(currentPreset === 'loop'));
    document
      .querySelector('[data-cmd="preset-parity"]')
      ?.setAttribute('aria-pressed', String(currentPreset === 'parity'));
  };

  const applyNarrowFit = () => {
    if (!narrowComp) return;
    narrowBox.classList.toggle('is-tight', narrowTight);
    fitTightBtn.setAttribute('aria-pressed', String(narrowTight));
    fitNormalBtn.setAttribute('aria-pressed', String(!narrowTight));
    narrowComp.fit(narrowTight ? { width: 360, height: 210 } : null);
  };

  const mountInstances = (initialState) => {
    mainComp?.stop();
    narrowComp?.stop();
    mainHost.replaceChildren();
    narrowHost.replaceChildren();

    const env = { mode: currentMode };
    mainComp = compDef.create(mainHost, initialState, env);
    narrowComp = compDef.create(narrowHost, initialState, env);

    mainComp.on((ev) => appendLog(`主舞台事件 ${ev.name} → id="${ev.id}"`));
    narrowComp.on((ev) => appendLog(`窄盒事件 ${ev.name} → id="${ev.id}"`));
    applyNarrowFit();
  };

  const callBoth = (name, value, ctx) => {
    if (!mainComp || !narrowComp) return;
    const p1 = mainComp.call(name, value, ctx);
    const p2 = narrowComp.call(name, value, ctx);
    Promise.all([Promise.resolve(p1), Promise.resolve(p2)]).then(() => {
      if (narrowTight) applyNarrowFit();
    });
  };

  const ensurePreset = (presetKey) => {
    if (currentPreset === presetKey) return;
    currentPreset = presetKey;
    updatePresetChips();
    callBoth('flow.load', presetKey === 'loop' ? LOOP_PRESET : PARITY_PRESET);
  };

  const actions = {
    'preset-loop': () => {
      currentPreset = 'loop';
      updatePresetChips();
      callBoth('flow.load', LOOP_PRESET);
      appendLog('flow.load → 循环运算机（×3 → +5 → >30?）');
    },
    'preset-parity': () => {
      currentPreset = 'parity';
      updatePresetChips();
      callBoth('flow.load', PARITY_PRESET);
      appendLog('flow.load → 奇偶分岔机（偶 ÷2 / 奇 +4）');
    },
    'run-single': () => {
      ensurePreset('loop');
      callBoth('flow.run', RUN_SINGLE_PAYLOAD);
      appendLog('flow.run → 正向单轮流转（x = 12 → 36 → 41 输出）');
    },
    'run-loop': () => {
      ensurePreset('loop');
      callBoth('flow.run', RUN_LOOP_PAYLOAD);
      appendLog('flow.run → 循环迭代逐轮留痕（x = 4 两轮回环输出 56）');
    },
    'backtrack-loop': () => {
      ensurePreset('loop');
      callBoth('flow.backtrack', BACKTRACK_LOOP_PAYLOAD);
      appendLog('flow.backtrack → 循环机逆向倒推（输出 32：保留 x=9，舍去 4/3）');
    },
    'run-parity': () => {
      ensurePreset('parity');
      callBoth('flow.run', RUN_PARITY_PAYLOAD);
      appendLog('flow.run → 奇偶分岔正向流转（x = 7 走奇数下支输出 11）');
    },
    'backtrack-parity': () => {
      ensurePreset('parity');
      callBoth('flow.backtrack', BACKTRACK_PARITY_PAYLOAD);
      appendLog('flow.backtrack → 奇偶分岔双路倒推（输出 14：保留 28，舍去 10）');
    },
    highlight: () => {
      const ids = currentPreset === 'loop' ? ['op1', 'op2', 'chk'] : ['p_cond', 'p_even', 'p_odd'];
      callBoth('point.highlight', ids);
      appendLog(`point.highlight → [${ids.join(', ')}]`);
    },
    spotlight: () => {
      const ids = currentPreset === 'loop' ? ['chk', 'e_loop', 'op1'] : ['p_cond', 'pe_yes', 'p_even'];
      callBoth('point.spotlight', ids);
      appendLog(`point.spotlight → [${ids.join(', ')}]`);
    },
    hurry: () => {
      const payload = currentPreset === 'loop' ? BACKTRACK_LOOP_PAYLOAD : BACKTRACK_PARITY_PAYLOAD;
      callBoth('flow.backtrack', payload, { hurry: true });
      appendLog('flow.backtrack({ hurry: true }) → 瞬间落位终态');
    },
    'set-state': () => {
      const snap = currentPreset === 'loop' ? SETTLED_LOOP_STATE : SETTLED_PARITY_STATE;
      mainComp.setState(snap);
      narrowComp.setState(snap);
      applyNarrowFit();
      appendLog('setState(snapshot) → 直接摆成讲完的样子');
    },
    stop: () => {
      mainComp.stop();
      narrowComp.stop();
      appendLog('stop() → 立刻停止所有动画与计时器');
    },
    clear: () => {
      callBoth('flow.clearTrace', {});
      callBoth('point.clear');
      appendLog('flow.clearTrace + point.clear → 已清除追踪与高亮');
    },
    'toggle-mode': () => {
      const snap = mainComp.getState();
      currentMode = currentMode === 'lecture' ? 'practice' : 'lecture';
      const isPractice = currentMode === 'practice';
      modePill.textContent = isPractice ? '练习模式（静默）' : '讲题模式（有反馈音）';
      toggleModeBtn.textContent = isPractice ? '切回讲题模式' : '切到练习模式';
      toggleModeBtn.setAttribute('aria-pressed', String(isPractice));
      mountInstances(snap);
      appendLog(`切换模式 → ${isPractice ? 'practice（静默）' : 'lecture（有反馈音）'}`);
    },
  };

  toggleBoundaryBtn.addEventListener('click', () => {
    const on = document.body.dataset.boundary !== 'on';
    document.body.dataset.boundary = on ? 'on' : 'off';
    toggleBoundaryBtn.setAttribute('aria-pressed', String(on));
  });

  fitTightBtn.addEventListener('click', () => {
    narrowTight = true;
    applyNarrowFit();
    appendLog('narrowComp.fit({ width: 360, height: 210 }) → 矮高度模式');
  });

  fitNormalBtn.addEventListener('click', () => {
    narrowTight = false;
    applyNarrowFit();
    appendLog('narrowComp.fit(null) → 正常高度模式');
  });

  document.addEventListener('click', (ev) => {
    const btn = ev.target instanceof Element ? ev.target.closest('button[data-cmd]') : null;
    if (!btn) return;
    const key = btn.getAttribute('data-cmd');
    if (key && actions[key]) actions[key]();
  });

  async function bootstrap() {
    const [theme] = await Promise.all([
      ThemeConstants.load('../../../content/themes/starlab.yaml'),
      LessonComponents.load(['flow-chart'], '../../../components/'),
    ]);
    ThemeConstants.apply(document.documentElement, theme);
    await LessonComponents.preload(['flow-chart']);
    compDef = LessonComponents.get('flow-chart');
    mountInstances(LOOP_PRESET);
    window.__flowChartDemoReady = true;
  }

  bootstrap().catch((err) => {
    appendLog(`加载失败：${err instanceof Error ? err.message : String(err)}`);
    console.error(err);
  });
}
