"use strict";
// Stage 1 design-review demo for upgraded logic/expr-canvas.
{
  const PRESETS = {
    ineq6: {
      name: '6 步不等式推演',
      problem: '示例原题：解不等式 2(2 - x) + 3 > 13 + x（6 步完整逐行演算，验证 =/>/< 纵向对齐与纵向渐隐自动聚焦）',
      initial: {
        title: '',
        badge: '',
        caption: '',
        history: [],
        tokens: [
          { id: 'f2', tex: '2', tone: 'blue' },
          { id: 'lp', tex: '(', role: 'op' },
          { id: 't2', tex: '2' },
          { id: 'tmx', tex: '-x' },
          { id: 'rp', tex: ')', role: 'op' },
          { id: 'p3', tex: '+3' },
          { id: 'rel', tex: '>', role: 'rel' },
          { id: 'r13', tex: '13' },
          { id: 'rx', tex: '+x' },
        ],
      },
      steps: [
        {
          label: '去括号（transform.distribute）',
          op: 'transform.distribute',
          arg: {
            factorId: 'f2',
            targets: ['t2', 'tmx'],
            historyTex: '2(2 - x) + 3 > 13 + x',
            nextTokens: [
              { id: 'a4', tex: '4', tone: 'blue' },
              { id: 'am2x', tex: '-2x', tone: 'amber' },
              { id: 'p3', tex: '+3' },
              { id: 'rel', tex: '>', role: 'rel' },
              { id: 'r13', tex: '13' },
              { id: 'rx', tex: '+x' },
            ],
          },
        },
        {
          label: '合并常数（transform.merge）',
          op: 'transform.merge',
          arg: {
            groups: [{ ids: ['a4', 'p3'], toId: 'c7', tone: 'teal' }],
            historyTex: '4 - 2x + 3 > 13 + x',
            nextTokens: [
              { id: 'c7', tex: '7', tone: 'teal' },
              { id: 'am2x', tex: '-2x', tone: 'blue' },
              { id: 'rel', tex: '>', role: 'rel' },
              { id: 'r13', tex: '13' },
              { id: 'rx', tex: '+x', tone: 'amber' },
            ],
          },
        },
        {
          label: '双向移项变号（transform.move）',
          op: 'transform.move',
          arg: {
            historyTex: '7 - 2x > 13 + x',
            fly: [
              { id: 'c7', toId: 'rm7', toTex: '-7', tone: 'teal', arc: 'up', badge: '变号' },
              { id: 'rx', toId: 'lmx', toTex: '-x', tone: 'amber', arc: 'down', badge: '变号' },
            ],
            nextTokens: [
              { id: 'am2x', tex: '-2x', tone: 'blue' },
              { id: 'lmx', tex: '-x', tone: 'amber' },
              { id: 'rel', tex: '>', role: 'rel' },
              { id: 'r13', tex: '13' },
              { id: 'rm7', tex: '-7', tone: 'teal' },
            ],
          },
        },
        {
          label: '两边合并同类项（transform.merge）',
          op: 'transform.merge',
          arg: {
            groups: [
              { ids: ['am2x', 'lmx'], toId: 'coeff', tone: 'blue' },
              { ids: ['r13', 'rm7'], toId: 'r6', tone: 'teal' },
            ],
            historyTex: '-2x - x > 13 - 7',
            nextTokens: [
              { id: 'coeff', tex: '-3', tone: 'amber' },
              { id: 'vx', tex: 'x', tone: 'blue' },
              { id: 'rel', tex: '>', role: 'rel' },
              { id: 'r6', tex: '6', tone: 'teal' },
            ],
          },
        },
        {
          label: '两边除以 -3 翻号（transform.divide）',
          op: 'transform.divide',
          arg: {
            coeffId: 'coeff',
            numId: 'r6',
            flipRel: { id: 'rel', toTex: '<', badge: '除负数变号' },
            historyTex: '-3x > 6',
            nextTokens: [
              { id: 'vx', tex: 'x', tone: 'blue' },
              { id: 'rel', tex: '<', role: 'rel', tone: 'amber' },
              { id: 'frac', tex: '\\frac{6}{-3}', tone: 'teal' },
            ],
          },
        },
        {
          label: '化简得最终解集（transform.split）',
          op: 'transform.split',
          arg: {
            id: 'frac',
            toIds: ['ans'],
            historyTex: 'x < \\frac{6}{-3}',
            nextTokens: [
              { id: 'vx', tex: 'x', tone: 'blue' },
              { id: 'rel', tex: '<', role: 'rel', tone: 'amber' },
              { id: 'ans', tex: '-2', tone: 'teal' },
            ],
          },
        },
      ],
      finalState: {
        title: '',
        badge: '',
        caption: '',
        history: [
          '2(2 - x) + 3 > 13 + x',
          '4 - 2x + 3 > 13 + x',
          '7 - 2x > 13 + x',
          '-2x - x > 13 - 7',
          '-3x > 6',
          'x < \\frac{6}{-3}',
        ],
        tokens: [
          { id: 'vx', tex: 'x', tone: 'blue' },
          { id: 'rel', tex: '<', role: 'rel', tone: 'amber' },
          { id: 'ans', tex: '-2', tone: 'teal' },
        ],
      },
      focusIds: (st) => {
        const ids = st.tokens.map((t) => t.id);
        return ids.length >= 2 ? [ids[0], ids[ids.length - 1]] : ids;
      },
    },

    longEq: {
      name: '超长方程（横向滑动渐隐）',
      problem: '示例原题：整理长方程 3x + 2y - 5 + 4x - y + 8 = 2x + 3y + 11 - x + 4（360px 窄屏自动聚焦 = 并激活左右渐隐，可拖拽滑动）',
      initial: {
        title: '',
        badge: '',
        caption: '',
        history: ['3x + 2y - 5 + 4x - y + 8 = 2x + 3y + 11 - x + 4'],
        tokens: [
          { id: 'lx1', tex: '3x', tone: 'blue' },
          { id: 'lx2', tex: '+4x', tone: 'blue' },
          { id: 'ly1', tex: '+2y', tone: 'teal' },
          { id: 'ly2', tex: '-y', tone: 'teal' },
          { id: 'lc1', tex: '-5' },
          { id: 'lc2', tex: '+8' },
          { id: 'eq', tex: '=', role: 'eq' },
          { id: 'rx1', tex: '2x', tone: 'blue' },
          { id: 'rx2', tex: '-x', tone: 'blue' },
          { id: 'ry1', tex: '+3y', tone: 'teal' },
          { id: 'rc1', tex: '+11' },
          { id: 'rc2', tex: '+4' },
        ],
      },
      steps: [
        {
          label: '两边分别合并同类项（transform.merge）',
          op: 'transform.merge',
          arg: {
            groups: [
              { ids: ['lx1', 'lx2'], toId: 'l7x', tone: 'blue' },
              { ids: ['ly1', 'ly2'], toId: 'ly', tone: 'teal' },
              { ids: ['lc1', 'lc2'], toId: 'lc3', tone: 'amber' },
              { ids: ['rx1', 'rx2'], toId: 'rx', tone: 'blue' },
              { ids: ['rc1', 'rc2'], toId: 'rc15', tone: 'amber' },
            ],
            historyTex: '3x + 4x + 2y - y - 5 + 8 = 2x - x + 3y + 11 + 4',
            nextTokens: [
              { id: 'l7x', tex: '7x', tone: 'blue' },
              { id: 'ly', tex: '+y', tone: 'teal' },
              { id: 'lc3', tex: '+3', tone: 'amber' },
              { id: 'eq', tex: '=', role: 'eq' },
              { id: 'rx', tex: 'x', tone: 'blue' },
              { id: 'ry1', tex: '+3y', tone: 'teal' },
              { id: 'rc15', tex: '+15', tone: 'amber' },
            ],
          },
        },
        {
          label: '移项归类（transform.move）',
          op: 'transform.move',
          arg: {
            historyTex: '7x + y + 3 = x + 3y + 15',
            fly: [
              { id: 'rx', toId: 'lmx', toTex: '-x', tone: 'blue', arc: 'up', badge: '变号' },
              { id: 'lc3', toId: 'rm3', toTex: '-3', tone: 'amber', arc: 'down', badge: '变号' },
            ],
            nextTokens: [
              { id: 'l7x', tex: '7x', tone: 'blue' },
              { id: 'lmx', tex: '-x', tone: 'blue' },
              { id: 'ly', tex: '+y', tone: 'teal' },
              { id: 'eq', tex: '=', role: 'eq' },
              { id: 'ry1', tex: '3y', tone: 'teal' },
              { id: 'rc15', tex: '+15' },
              { id: 'rm3', tex: '-3', tone: 'amber' },
            ],
          },
        },
      ],
      finalState: {
        title: '',
        badge: '',
        caption: '',
        history: [
          '3x + 2y - 5 + 4x - y + 8 = 2x + 3y + 11 - x + 4',
          '3x + 4x + 2y - y - 5 + 8 = 2x - x + 3y + 11 + 4',
          '7x + y + 3 = x + 3y + 15',
        ],
        tokens: [
          { id: 'l6x', tex: '6x', tone: 'blue' },
          { id: 'lm2y', tex: '-2y', tone: 'teal' },
          { id: 'eq', tex: '=', role: 'eq' },
          { id: 'r12', tex: '12', tone: 'amber' },
        ],
      },
      focusIds: () => ['lx1', 'eq'],
    },

    exprChain: {
      name: '无等号代数式化简',
      problem: '示例原题：化简并因式分解代数式 3x + 10a - 3x + 15b（无关系符，全程水平居中逐行推演）',
      initial: {
        title: '',
        badge: '',
        caption: '',
        history: [],
        tokens: [
          { id: 't3x', tex: '3x', tone: 'wrong' },
          { id: 'a10', tex: '+10a', tone: 'blue' },
          { id: 'tm3x', tex: '-3x', tone: 'wrong' },
          { id: 'b15', tex: '+15b', tone: 'teal' },
        ],
      },
      steps: [
        {
          label: '相反数碰撞抵消（transform.cancel）',
          op: 'transform.cancel',
          arg: {
            pairs: [['t3x', 'tm3x']],
            badge: '0',
            historyTex: '3x + 10a - 3x + 15b',
            nextTokens: [
              { id: 'a10', tex: '10a', tone: 'blue' },
              { id: 'b15', tex: '+15b', tone: 'teal' },
            ],
          },
        },
        {
          label: '拆项（transform.split）',
          op: 'transform.split',
          arg: {
            id: 'a10',
            toIds: ['a5a', 'a5b'],
            historyTex: '10a + 15b',
            nextTokens: [
              { id: 'a5a', tex: '5a', tone: 'blue' },
              { id: 'a5b', tex: '+5a', tone: 'amber' },
              { id: 'b15', tex: '+15b', tone: 'teal' },
            ],
          },
        },
        {
          label: '提取公因式 5（transform.pack）',
          op: 'transform.pack',
          arg: {
            ids: ['a5a', 'a5b', 'b15'],
            toId: 'packed',
            tone: 'teal',
            historyTex: '5a + 5a + 15b',
            nextTokens: [{ id: 'packed', tex: '5(2a + 3b)', tone: 'teal' }],
          },
        },
      ],
      finalState: {
        title: '',
        badge: '',
        caption: '',
        history: ['3x + 10a - 3x + 15b', '10a + 15b', '5a + 5a + 15b'],
        tokens: [{ id: 'packed', tex: '5(2a + 3b)', tone: 'teal' }],
      },
      focusIds: (st) => st.tokens.slice(0, 2).map((t) => t.id),
    },
  };

  const mainHost = document.getElementById('main');
  const narrowHost = document.getElementById('narrow');
  const narrowBox = document.getElementById('narrow-box');
  const logEl = document.getElementById('log');
  const modePill = document.getElementById('mode-pill');
  const toggleBoundaryBtn = document.getElementById('toggle-boundary');
  const toggleModeBtn = document.getElementById('toggle-mode');
  const toggleLayoutBtn = document.getElementById('toggle-layout');
  const narrowNormalBtn = document.getElementById('narrow-normal');
  const narrowTightBtn = document.getElementById('narrow-tight');
  const presetBtns = [...document.querySelectorAll('[data-preset]')];
  const actionBtns = [...document.querySelectorAll('[data-action]')];

  let activePresetKey = 'ineq6';
  let stepIndex = 0;
  let currentMode = 'lecture';
  let currentLayout = 'stack';
  let narrowTight = false;
  let mainComp = null;
  let narrowComp = null;
  let runSeq = 0;

  const stamp = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  const logLine = (tag, detail) => {
    const line = document.createElement('div');
    const time = document.createElement('span');
    time.className = 't';
    time.textContent = `[${stamp()}] `;
    line.append(time, `${tag} ${detail}`);
    logEl.append(line);
    logEl.scrollTop = logEl.scrollHeight;
  };

  const updateModePill = () => {
    modePill.textContent = `${currentMode === 'practice' ? '练习模式' : '讲解模式'} · ${currentLayout}`;
  };

  const applyNarrowFit = () => {
    if (!narrowComp) return;
    narrowBox.classList.toggle('is-tight', narrowTight);
    narrowNormalBtn.setAttribute('aria-pressed', String(!narrowTight));
    narrowTightBtn.setAttribute('aria-pressed', String(narrowTight));
    narrowComp.fit(narrowTight ? { width: 360, height: 200 } : null);
  };

  const updatePresetButtons = () => {
    for (const btn of presetBtns) {
      btn.setAttribute('aria-pressed', String(btn.dataset.preset === activePresetKey));
    }
    const probEl = document.getElementById('demo-problem');
    if (probEl && PRESETS[activePresetKey]?.problem) {
      probEl.textContent = PRESETS[activePresetKey].problem;
    }
  };

  const callBoth = (name, value, ctx) => {
    const jobs = [];
    if (mainComp) jobs.push(Promise.resolve(mainComp.call(name, value, ctx)));
    if (narrowComp) jobs.push(Promise.resolve(narrowComp.call(name, value, ctx)));
    return Promise.all(jobs);
  };

  const mountInstances = (initialData) => {
    if (mainComp) mainComp.stop();
    if (narrowComp) narrowComp.stop();
    mainHost.replaceChildren();
    narrowHost.replaceChildren();

    const def = LessonComponents.get('expr-canvas');
    const env = { mode: currentMode };
    const payload = { ...LessonComponents.util.clone(initialData), layout: currentLayout };
    mainComp = def.create(mainHost, payload, env);
    narrowComp = def.create(narrowHost, LessonComponents.util.clone(payload), env);

    mainComp.on((ev) => logLine('事件(主舞台)', JSON.stringify(ev)));
    narrowComp.on((ev) => logLine('事件(窄屏)', JSON.stringify(ev)));

    applyNarrowFit();
  };

  const loadPreset = (key) => {
    const preset = PRESETS[key];
    if (!preset) return;
    runSeq++;
    activePresetKey = key;
    stepIndex = 0;
    updatePresetButtons();
    const payload = { ...LessonComponents.util.clone(preset.initial), layout: currentLayout };
    logLine('指令', `transform.load → ${preset.name}`);
    callBoth('transform.load', payload);
    applyNarrowFit();
  };

  const runStepAt = async (idx, hurry = false) => {
    const preset = PRESETS[activePresetKey];
    const step = preset.steps[idx];
    if (!step) return;
    logLine('指令', `${step.label}${hurry ? ' (hurry)' : ''}`);
    await callBoth(step.op, LessonComponents.util.clone(step.arg), hurry ? { hurry: true } : undefined);
    stepIndex = idx + 1;
  };

  // Loads the exact precondition of a given op and runs its animation immediately.
  const triggerOp = async (presetKey, targetStepIdx) => {
    const myRun = ++runSeq;
    const preset = PRESETS[presetKey];
    activePresetKey = presetKey;
    updatePresetButtons();
    await callBoth('transform.load', {
      ...LessonComponents.util.clone(preset.initial),
      layout: currentLayout,
    });
    for (let i = 0; i < targetStepIdx; i++) {
      await callBoth(preset.steps[i].op, LessonComponents.util.clone(preset.steps[i].arg), { hurry: true });
    }
    if (myRun !== runSeq) return;
    stepIndex = targetStepIdx;
    await runStepAt(targetStepIdx, false);
  };

  const runAction = async (action) => {
    if (!mainComp || !narrowComp) return;
    const preset = PRESETS[activePresetKey];

    if (action === 'next-step') {
      if (stepIndex >= preset.steps.length) {
        loadPreset(activePresetKey);
      }
      await runStepAt(stepIndex, false);
      return;
    }

    if (action === 'run-all') {
      const myRun = ++runSeq;
      if (stepIndex >= preset.steps.length) {
        loadPreset(activePresetKey);
      }
      for (let i = stepIndex; i < preset.steps.length; i++) {
        if (myRun !== runSeq) return;
        await runStepAt(i, false);
      }
      return;
    }

    if (action === 'reset') {
      loadPreset(activePresetKey);
      return;
    }

    if (action === 'op-distribute') return triggerOp('ineq6', 0);
    if (action === 'op-move') return triggerOp('ineq6', 2);
    if (action === 'op-merge') return triggerOp('ineq6', 3);
    if (action === 'op-divide') return triggerOp('ineq6', 4);
    if (action === 'op-cancel') return triggerOp('exprChain', 0);
    if (action === 'op-split') return triggerOp('exprChain', 1);
    if (action === 'op-pack') return triggerOp('exprChain', 2);

    if (action === 'highlight') {
      const ids = preset.focusIds(mainComp.getState());
      logLine('指令', `point.highlight → ${JSON.stringify(ids)}`);
      await callBoth('point.highlight', ids);
      return;
    }

    if (action === 'spotlight') {
      const ids = preset.focusIds(mainComp.getState());
      logLine('指令', `point.spotlight → ${JSON.stringify(ids)}`);
      await callBoth('point.spotlight', ids);
      return;
    }

    if (action === 'clear-point') {
      logLine('指令', 'point.clear');
      await callBoth('point.clear');
      return;
    }

    if (action === 'hurry') {
      runSeq++;
      logLine('指令', `瞬间终态 { hurry: true } → ${preset.name}`);
      await callBoth('transform.load', {
        ...LessonComponents.util.clone(preset.initial),
        layout: currentLayout,
      });
      for (let i = 0; i < preset.steps.length; i++) {
        await callBoth(preset.steps[i].op, LessonComponents.util.clone(preset.steps[i].arg), { hurry: true });
      }
      stepIndex = preset.steps.length;
      return;
    }

    if (action === 'set-state') {
      runSeq++;
      const st = { ...LessonComponents.util.clone(preset.finalState), layout: currentLayout };
      logLine('状态', `setState → 直接摆成「${preset.name}」讲完的样子`);
      mainComp.setState(st);
      narrowComp.setState(LessonComponents.util.clone(st));
      stepIndex = preset.steps.length;
      applyNarrowFit();
      return;
    }

    if (action === 'stop') {
      runSeq++;
      mainComp.stop();
      narrowComp.stop();
      logLine('控制', 'stop() → 已立刻终止动画并零跳动落定');
    }
  };

  toggleBoundaryBtn.addEventListener('click', () => {
    const nextOn = document.body.dataset.boundary !== 'on';
    document.body.dataset.boundary = nextOn ? 'on' : 'off';
    toggleBoundaryBtn.setAttribute('aria-pressed', String(nextOn));
  });

  toggleLayoutBtn.addEventListener('click', () => {
    const snap = mainComp ? mainComp.getState() : PRESETS[activePresetKey].initial;
    currentLayout = currentLayout === 'stack' ? 'single' : 'stack';
    const isSingle = currentLayout === 'single';
    toggleLayoutBtn.setAttribute('aria-pressed', String(isSingle));
    toggleLayoutBtn.textContent = isSingle
      ? '切回演算纸堆叠（layout: stack）'
      : '切到旧版单行（layout: single）';
    updateModePill();
    mountInstances(snap);
    logLine('布局', `已切到 layout: '${currentLayout}'（保留当前全部步骤）`);
  });

  toggleModeBtn.addEventListener('click', () => {
    const snap = mainComp ? mainComp.getState() : PRESETS[activePresetKey].initial;
    currentMode = currentMode === 'lecture' ? 'practice' : 'lecture';
    const isPractice = currentMode === 'practice';
    toggleModeBtn.setAttribute('aria-pressed', String(isPractice));
    toggleModeBtn.textContent = isPractice ? '切回讲解模式' : '切到练习模式';
    updateModePill();
    mountInstances(snap);
    logLine('模式', isPractice ? '已切到练习模式（保留当前状态）' : '已切回讲解模式（保留当前状态）');
  });

  narrowNormalBtn.addEventListener('click', () => {
    narrowTight = false;
    applyNarrowFit();
    logLine('窄屏', 'fit(null) → 恢复正常高度');
  });

  narrowTightBtn.addEventListener('click', () => {
    narrowTight = true;
    applyNarrowFit();
    logLine('窄屏', 'fit({ width: 360, height: 200 }) → 矮高度视口 + 顶部渐隐');
  });

  for (const btn of presetBtns) {
    btn.addEventListener('click', () => loadPreset(btn.dataset.preset));
  }
  for (const btn of actionBtns) {
    btn.addEventListener('click', () => {
      runAction(btn.dataset.action);
    });
  }

  // Expose handles for automated verification scripts.
  window.__exprCanvasDemo = {
    getMain: () => mainComp,
    getNarrow: () => narrowComp,
    loadPreset,
    runAction,
    triggerOp,
  };

  Promise.all([
    ThemeConstants.load('../../../content/themes/starlab.yaml'),
    LessonComponents.load(['expr-canvas'], '../../../components/'),
  ])
    .then(([theme]) => {
      ThemeConstants.apply(document.documentElement, theme);
      return LessonComponents.preload(['expr-canvas']);
    })
    .then(() => {
      updateModePill();
      mountInstances(PRESETS.ineq6.initial);
      logLine('就绪', '已加载 starlab 主题与升级版 expr-canvas（默认 layout: stack）');
    })
    .catch((err) => {
      logLine('错误', err && err.message ? err.message : String(err));
      console.error(err);
    });
}
