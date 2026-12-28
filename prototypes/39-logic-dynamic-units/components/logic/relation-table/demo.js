"use strict";
// Stage 1 design-review demo for logic/relation-table.
{
  const PRESETS = {
    age: {
      name: '年龄同增同减表',
      problem: '示例原题：爸爸今年比小明大 24 岁，6 年后爸爸年龄是小明的 3 倍，求小明今年几岁？',
      input: {
        title: '',
        badge: '',
        cornerLabel: '人物',
        columns: [
          { id: 'now', label: '今年', tone: 'blue' },
          { id: 'after', label: '6 年后', tone: 'teal', hidden: true },
        ],
        rows: [
          {
            id: 'father',
            label: '爸爸',
            tone: 'blue',
            cells: {
              now: { tex: 'x + 24' },
              after: { tex: 'x + 30', hidden: true },
            },
          },
          {
            id: 'son',
            label: '小明',
            tone: 'teal',
            cells: {
              now: { tex: 'x' },
              after: { tex: 'x + 6', hidden: true },
            },
          },
        ],
        caption: '',
      },
      reveal: {
        cols: ['after'],
        cells: ['father:after', 'son:after'],
      },
      shift: {
        fromCol: 'now',
        toCol: 'after',
        badge: '+ 6 年',
        updates: {
          father: { tex: 'x + 30', tone: 'blue' },
          son: { tex: 'x + 6', tone: 'teal' },
        },
      },
      links: [
        {
          id: 'diff-now',
          from: 'father:now',
          to: 'son:now',
          label: '差 $= 24$ 不变',
          kind: 'diff',
          tone: 'amber',
        },
        {
          id: 'ratio-after',
          from: 'father:after',
          to: 'son:after',
          label: '爸爸 $= 3 \\times$ 小明',
          kind: 'ratio',
          tone: 'blue',
        },
      ],
      focusIds: (state) => {
        const afterVisible = state.columns.some((c) => c.id === 'after' && !c.hidden);
        return afterVisible ? ['father:after', 'son:after', 'ratio-after'] : ['father:now', 'son:now'];
      },
      finalState: {
        title: '',
        badge: '',
        cornerLabel: '人物',
        columns: [
          { id: 'now', label: '今年', tone: 'blue' },
          { id: 'after', label: '6 年后', tone: 'teal' },
        ],
        rows: [
          {
            id: 'father',
            label: '爸爸',
            tone: 'blue',
            cells: {
              now: { tex: 'x + 24' },
              after: { tex: 'x + 30', tone: 'blue' },
            },
          },
          {
            id: 'son',
            label: '小明',
            tone: 'teal',
            cells: {
              now: { tex: 'x' },
              after: { tex: 'x + 6', tone: 'teal' },
            },
          },
        ],
        links: [
          {
            id: 'diff-now',
            from: 'father:now',
            to: 'son:now',
            label: '差 $= 24$ 不变',
            kind: 'diff',
            tone: 'amber',
          },
          {
            id: 'ratio-after',
            from: 'father:after',
            to: 'son:after',
            label: '爸爸 $= 3 \\times$ 小明',
            kind: 'ratio',
            tone: 'blue',
          },
        ],
        caption: '',
      },
    },

    transfer: {
      name: '书架/库存调配表',
      problem: '示例原题：甲书架的书是乙的 2 倍，甲给乙 12 本后两架一样多，求乙原有多少本？',
      input: {
        title: '',
        badge: '',
        cornerLabel: '书架',
        columns: [
          { id: 'before', label: '调配前', tone: 'blue' },
          { id: 'after', label: '调配后', tone: 'teal', hidden: true },
        ],
        rows: [
          {
            id: 'shelfA',
            label: '甲书架',
            tone: 'blue',
            cells: {
              before: { tex: '2x' },
              after: { tex: '2x - 12', hidden: true },
            },
          },
          {
            id: 'shelfB',
            label: '乙书架',
            tone: 'teal',
            cells: {
              before: { tex: 'x' },
              after: { tex: 'x + 12', hidden: true },
            },
          },
        ],
        caption: '',
      },
      reveal: {
        cols: ['after'],
        cells: ['shelfA:after', 'shelfB:after'],
      },
      shift: {
        fromCol: 'before',
        toCol: 'after',
        badges: {
          shelfA: '- 12 本',
          shelfB: '+ 12 本',
        },
        updates: {
          shelfA: { tex: '2x - 12', tone: 'amber' },
          shelfB: { tex: 'x + 12', tone: 'teal' },
        },
      },
      links: [
        {
          id: 'sum-const',
          from: 'shelfA:before',
          to: 'shelfB:before',
          label: '总和 $= 3x$ 不变',
          kind: 'diff',
          tone: 'amber',
        },
        {
          id: 'eq-after',
          from: 'shelfA:after',
          to: 'shelfB:after',
          label: '甲 $=$ 乙',
          kind: 'equal',
          tone: 'green',
        },
      ],
      focusIds: (state) => {
        const afterVisible = state.columns.some((c) => c.id === 'after' && !c.hidden);
        return afterVisible ? ['shelfA:after', 'shelfB:after', 'eq-after'] : ['shelfA:before', 'shelfB:before'];
      },
      finalState: {
        title: '',
        badge: '',
        cornerLabel: '书架',
        columns: [
          { id: 'before', label: '调配前', tone: 'blue' },
          { id: 'after', label: '调配后', tone: 'teal' },
        ],
        rows: [
          {
            id: 'shelfA',
            label: '甲书架',
            tone: 'blue',
            cells: {
              before: { tex: '2x' },
              after: { tex: '2x - 12', tone: 'amber' },
            },
          },
          {
            id: 'shelfB',
            label: '乙书架',
            tone: 'teal',
            cells: {
              before: { tex: 'x' },
              after: { tex: 'x + 12', tone: 'teal' },
            },
          },
        ],
        links: [
          {
            id: 'sum-const',
            from: 'shelfA:before',
            to: 'shelfB:before',
            label: '总和 $= 3x$ 不变',
            kind: 'diff',
            tone: 'amber',
          },
          {
            id: 'eq-after',
            from: 'shelfA:after',
            to: 'shelfB:after',
            label: '甲 $=$ 乙',
            kind: 'equal',
            tone: 'green',
          },
        ],
        caption: '',
      },
    },

    work: {
      name: '分段合做工程表',
      problem: '示例原题：手工任务甲独做 12 天、乙独做 15 天；先甲独做 3 天，再合做几天完成？',
      input: {
        title: '',
        badge: '',
        cornerLabel: '阶段',
        columns: [
          { id: 'rate', label: '工作效率', tone: 'blue' },
          { id: 'time', label: '工作时间', tone: 'amber' },
          { id: 'work', label: '完成工作量', tone: 'teal' },
        ],
        rows: [
          {
            id: 's1',
            label: '甲独做',
            tone: 'blue',
            barSegmentId: 's1',
            cells: {
              rate: { tex: '\\frac{1}{12}' },
              time: { text: '$3$ 天' },
              work: { tex: '\\frac{3}{12} = \\frac{1}{4}', hidden: true },
            },
          },
          {
            id: 's2',
            label: '甲乙合做',
            tone: 'teal',
            barSegmentId: 's2',
            cells: {
              rate: { tex: '\\frac{1}{12} + \\frac{1}{15}' },
              time: { text: '$x$ 天' },
              work: { tex: '\\left(\\frac{1}{12}+\\frac{1}{15}\\right)x', hidden: true },
            },
          },
        ],
        bar: {
          title: '分段进度',
          totalLabel: '工作总量 $= 1$',
          segments: [
            {
              id: 's1',
              rowId: 's1',
              label: '甲独做 3 天',
              formula: { tex: '\\frac{1}{4}' },
              ratio: 0.25,
              tone: 'blue',
              filled: false,
            },
            {
              id: 's2',
              rowId: 's2',
              label: '甲乙合做 $x$ 天',
              formula: { tex: '\\left(\\frac{1}{12}+\\frac{1}{15}\\right)x' },
              ratio: 0.75,
              tone: 'teal',
              filled: false,
            },
          ],
        },
        caption: '',
      },
      reveal: {
        cells: ['s1:work', 's2:work'],
      },
      shift: {
        fromCol: 'time',
        toCol: 'work',
        badge: '× 效率',
        updates: {
          s1: { tex: '\\frac{3}{12} = \\frac{1}{4}', tone: 'blue' },
          s2: { tex: '\\left(\\frac{1}{12}+\\frac{1}{15}\\right)x', tone: 'teal' },
        },
      },
      links: [
        {
          id: 'work-sum',
          from: 's1:work',
          to: 's2:work',
          label: '两段之和 $= 1$',
          kind: 'equal',
          tone: 'green',
        },
      ],
      focusIds: () => ['s2', 's2:work'],
      finalState: {
        title: '',
        badge: '',
        cornerLabel: '阶段',
        columns: [
          { id: 'rate', label: '工作效率', tone: 'blue' },
          { id: 'time', label: '工作时间', tone: 'amber' },
          { id: 'work', label: '完成工作量', tone: 'teal' },
        ],
        rows: [
          {
            id: 's1',
            label: '甲独做',
            tone: 'blue',
            barSegmentId: 's1',
            cells: {
              rate: { tex: '\\frac{1}{12}' },
              time: { text: '$3$ 天' },
              work: { tex: '\\frac{3}{12} = \\frac{1}{4}', tone: 'blue' },
            },
          },
          {
            id: 's2',
            label: '甲乙合做',
            tone: 'teal',
            barSegmentId: 's2',
            cells: {
              rate: { tex: '\\frac{1}{12} + \\frac{1}{15}' },
              time: { text: '$x$ 天' },
              work: { tex: '\\left(\\frac{1}{12}+\\frac{1}{15}\\right)x', tone: 'teal' },
            },
          },
        ],
        bar: {
          title: '分段进度',
          totalLabel: '工作总量 $= 1$',
          segments: [
            {
              id: 's1',
              rowId: 's1',
              label: '甲独做 3 天',
              formula: { tex: '\\frac{1}{4}' },
              ratio: 0.25,
              tone: 'blue',
              filled: true,
            },
            {
              id: 's2',
              rowId: 's2',
              label: '甲乙合做 $x$ 天',
              formula: { tex: '\\left(\\frac{1}{12}+\\frac{1}{15}\\right)x' },
              ratio: 0.75,
              tone: 'teal',
              filled: true,
            },
          ],
          summary: {
            tex: '\\frac{3}{12} + \\left(\\frac{1}{12} + \\frac{1}{15}\\right)x = 1',
          },
        },
        caption: '',
      },
    },
  };

  const mainHost = document.getElementById('main');
  const narrowHost = document.getElementById('narrow');
  const narrowBox = document.getElementById('narrow-box');
  const logEl = document.getElementById('log');
  const modePill = document.getElementById('mode-pill');
  const toggleBoundaryBtn = document.getElementById('toggle-boundary');
  const toggleModeBtn = document.getElementById('toggle-mode');
  const narrowNormalBtn = document.getElementById('narrow-normal');
  const narrowTightBtn = document.getElementById('narrow-tight');
  const presetBtns = [...document.querySelectorAll('[data-preset]')];
  const actionBtns = [...document.querySelectorAll('[data-action]')];

  let activePresetKey = 'age';
  let currentMode = 'lecture';
  let narrowTight = false;
  let mainComp = null;
  let narrowComp = null;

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

  const applyNarrowFit = () => {
    if (!narrowComp) return;
    narrowBox.classList.toggle('is-tight', narrowTight);
    narrowNormalBtn.setAttribute('aria-pressed', String(!narrowTight));
    narrowTightBtn.setAttribute('aria-pressed', String(narrowTight));
    narrowComp.fit(narrowTight ? { width: 360, height: 220 } : null);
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
    return Promise.all(jobs).then((res) => {
      applyNarrowFit();
      return res;
    });
  };

  const mountInstances = (initialData) => {
    if (mainComp) mainComp.stop();
    if (narrowComp) narrowComp.stop();
    mainHost.replaceChildren();
    narrowHost.replaceChildren();

    const def = LessonComponents.get('relation-table');
    const env = { mode: currentMode };
    mainComp = def.create(mainHost, LessonComponents.util.clone(initialData), env);
    narrowComp = def.create(narrowHost, LessonComponents.util.clone(initialData), env);

    mainComp.on((ev) => {
      logLine('事件(主舞台)', JSON.stringify(ev));
    });
    narrowComp.on((ev) => {
      logLine('事件(窄屏)', JSON.stringify(ev));
    });

    applyNarrowFit();
  };

  const switchPreset = (key) => {
    const preset = PRESETS[key];
    if (!preset) return;
    activePresetKey = key;
    updatePresetButtons();
    logLine('指令', `table.load → ${preset.name}`);
    callBoth('table.load', LessonComponents.util.clone(preset.input));
  };

  const ensureRevealedForLink = () => {
    if (!mainComp) return;
    const preset = PRESETS[activePresetKey];
    const st = mainComp.getState();
    const hasHiddenCol = st.columns.some((c) => c.hidden);
    const hasHiddenCell = st.rows.some((r) => Object.values(r.cells).some((cell) => cell.hidden));
    if (hasHiddenCol || hasHiddenCell) {
      callBoth('table.shift', preset.shift, { hurry: true });
    }
  };

  const ensureWorkPreset = () => {
    if (activePresetKey === 'work') return;
    activePresetKey = 'work';
    updatePresetButtons();
    const workData = LessonComponents.util.clone(PRESETS.work.input);
    for (const row of workData.rows) {
      if (row.cells.work) delete row.cells.work.hidden;
    }
    callBoth('table.load', workData);
  };

  const runAction = async (action) => {
    if (!mainComp || !narrowComp) return;
    const preset = PRESETS[activePresetKey];

    if (action === 'reveal') {
      logLine('指令', `table.reveal → ${JSON.stringify(preset.reveal)}`);
      await callBoth('table.reveal', preset.reveal);
      return;
    }

    if (action === 'shift') {
      logLine('指令', `table.shift → ${preset.shift.fromCol} → ${preset.shift.toCol}`);
      await callBoth('table.shift', preset.shift);
      return;
    }

    if (action === 'link') {
      ensureRevealedForLink();
      logLine('指令', `table.link → ${preset.links.map((l) => l.id).join(', ')}`);
      await callBoth('table.link', { links: preset.links });
      return;
    }

    if (action === 'progress-1') {
      ensureWorkPreset();
      const st = mainComp.getState();
      if (st.rows.some((r) => r.cells.work && r.cells.work.hidden)) {
        await callBoth('table.reveal', PRESETS.work.reveal, { hurry: true });
      }
      logLine('指令', 'table.progress → segmentIds: ["s1"]');
      await callBoth('table.progress', { segmentIds: ['s1'] });
      return;
    }

    if (action === 'progress-2') {
      ensureWorkPreset();
      const st = mainComp.getState();
      if (st.rows.some((r) => r.cells.work && r.cells.work.hidden)) {
        await callBoth('table.reveal', PRESETS.work.reveal, { hurry: true });
      }
      if (!st.filledSegments.includes('s1')) {
        await callBoth('table.progress', { segmentIds: ['s1'] }, { hurry: true });
      }
      logLine('指令', 'table.progress → segmentIds: ["s2"] + summary 总等式');
      await callBoth('table.progress', {
        segmentIds: ['s2'],
        summary: {
          tex: '\\frac{3}{12} + \\left(\\frac{1}{12} + \\frac{1}{15}\\right)x = 1',
        },
      });
      return;
    }

    if (action === 'highlight') {
      const ids = preset.focusIds(mainComp.getState());
      logLine('指令', `point.highlight → ${JSON.stringify(ids)}`);
      await callBoth('point.highlight', { ids });
      return;
    }

    if (action === 'spotlight') {
      const ids = preset.focusIds(mainComp.getState());
      logLine('指令', `point.spotlight → ${JSON.stringify(ids)}`);
      await callBoth('point.spotlight', { ids });
      return;
    }

    if (action === 'hurry') {
      logLine('指令', `瞬间终态 { hurry: true } → ${preset.name}`);
      if (activePresetKey === 'work') {
        await callBoth('table.reveal', PRESETS.work.reveal, { hurry: true });
        await callBoth(
          'table.progress',
          {
            segmentIds: ['s1', 's2'],
            summary: {
              tex: '\\frac{3}{12} + \\left(\\frac{1}{12} + \\frac{1}{15}\\right)x = 1',
            },
          },
          { hurry: true },
        );
      } else {
        await callBoth('table.shift', preset.shift, { hurry: true });
        await callBoth('table.link', { links: preset.links }, { hurry: true });
      }
      return;
    }

    if (action === 'set-state') {
      logLine('状态', `setState → 直接摆成「${preset.name}」讲完的样子`);
      mainComp.setState(LessonComponents.util.clone(preset.finalState));
      narrowComp.setState(LessonComponents.util.clone(preset.finalState));
      applyNarrowFit();
      return;
    }

    if (action === 'stop') {
      mainComp.stop();
      narrowComp.stop();
      logLine('控制', 'stop() → 已立刻停止当前动画');
      return;
    }

    if (action === 'clear') {
      logLine('指令', 'table.clear + point.clear');
      await callBoth('table.clear');
      await callBoth('point.clear');
    }
  };

  toggleBoundaryBtn.addEventListener('click', () => {
    const nextOn = document.body.dataset.boundary !== 'on';
    document.body.dataset.boundary = nextOn ? 'on' : 'off';
    toggleBoundaryBtn.setAttribute('aria-pressed', String(nextOn));
  });

  toggleModeBtn.addEventListener('click', () => {
    const snap = mainComp ? mainComp.getState() : PRESETS[activePresetKey].input;
    currentMode = currentMode === 'lecture' ? 'practice' : 'lecture';
    const isPractice = currentMode === 'practice';
    modePill.textContent = isPractice ? '练习模式' : '讲解模式';
    toggleModeBtn.setAttribute('aria-pressed', String(isPractice));
    toggleModeBtn.textContent = isPractice ? '切回讲解模式' : '切到练习模式';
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
    logLine('窄屏', 'fit({ width: 360, height: 220 }) → 矮高度紧凑缩放');
  });

  for (const btn of presetBtns) {
    btn.addEventListener('click', () => switchPreset(btn.dataset.preset));
  }
  for (const btn of actionBtns) {
    btn.addEventListener('click', () => {
      runAction(btn.dataset.action);
    });
  }

  // Auto-bootstrap immediately with no start gate.
  Promise.all([
    ThemeConstants.load('../../../content/themes/starlab.yaml'),
    LessonComponents.load(['relation-table'], '../../../components/'),
  ])
    .then(([theme]) => {
      ThemeConstants.apply(document.documentElement, theme);
      return LessonComponents.preload(['relation-table']);
    })
    .then(() => {
      mountInstances(PRESETS.age.input);
      logLine('就绪', '已加载 starlab 主题与 relation-table（无开始门控，主舞台与窄屏同步）');
    })
    .catch((err) => {
      logLine('错误', err && err.message ? err.message : String(err));
      console.error(err);
    });
}
