"use strict";
// Stage 1 design-review demo for logic/number-line.
// Loads starlab theme via ThemeConstants and the component via LessonComponents,
// auto-renders immediately with zero start gate, and mirrors every command to
// both the main stage and the 360px narrow stage.
{
  const mainHost = document.getElementById('main');
  const narrowHost = document.getElementById('narrow');
  const logEl = document.getElementById('log');
  const modePill = document.getElementById('mode-pill');
  const boundaryBtn = document.getElementById('toggle-boundary');
  const toggleModeBtn = document.getElementById('toggle-mode');
  const fitTightBtn = document.getElementById('fit-tight');
  const fitNormalBtn = document.getElementById('fit-normal');

  const env = { mode: 'lecture' };

  const SLIDE_2 = {
    min: -5,
    max: 6,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    expr: '$|x+2|+|x-3|$',
    targets: [
      { at: -2, label: '-2', tone: 'blue' },
      { at: 3, label: '3', tone: 'teal' },
    ],
    from: -4.4,
    to: 5.2,
    pauseAt: 0.5,
    duration: 2100,
  };

  const SLIDE_3 = {
    min: -4,
    max: 6,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    expr: '$|x+2|+|x-1|+|x-4|$',
    targets: [
      { at: -2, label: '-2', tone: 'blue' },
      { at: 1, label: '1', tone: 'amber' },
      { at: 4, label: '4', tone: 'teal' },
    ],
    from: -3.5,
    to: 5.4,
    pauseAt: 1,
    duration: 2200,
  };

  const SYMBOLIC_AXIS = {
    min: -5,
    max: 4,
    step: 0,
    onlyCustomTicks: true,
    title: '',
    badge: '',
    caption: '',
    ticks: [
      { at: -3.4, label: 'a', symbolic: true, tone: 'blue' },
      { at: 0, label: '0', symbolic: false },
      { at: 1.8, label: 'b', symbolic: true, tone: 'teal' },
    ],
    distances: [
      { from: -3.4, to: 0, label: '|a|', tone: 'blue' },
      { from: 0, to: 1.8, label: '|b|', tone: 'teal' },
    ],
  };

  const ZONES_CMD = {
    min: -4,
    max: 6,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    cuts: [
      { at: -1, label: 'x = -1', tone: 'amber' },
      { at: 3, label: 'x = 3', tone: 'teal' },
    ],
    regions: [
      {
        from: -Infinity,
        to: -1,
        label: 'x < -1',
        tone: 'amber',
        signs: [
          { expr: 'x+1', sign: '-' },
          { expr: 'x-3', sign: '-' },
        ],
      },
      {
        from: -1,
        to: 3,
        label: '-1 ≤ x ≤ 3',
        tone: 'blue',
        signs: [
          { expr: 'x+1', sign: '+' },
          { expr: 'x-3', sign: '-' },
        ],
      },
      {
        from: 3,
        to: Infinity,
        label: 'x > 3',
        tone: 'teal',
        signs: [
          { expr: 'x+1', sign: '+' },
          { expr: 'x-3', sign: '+' },
        ],
      },
    ],
    duration: 1150,
  };

  const INTERVAL_CMD = {
    min: -1,
    max: 6,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    intervals: [
      { from: 1, to: Infinity, fromOpen: false, toOpen: true, label: 'x ≥ 1', tone: 'blue' },
    ],
    boundary: {
      side: 'right',
      fromAt: 2.3,
      toAt: 4,
      open: true,
      openAtEnd: false,
      label: 'a',
      tone: 'amber',
    },
    duration: 2000,
  };

  const MOTION_SEGMENTS = {
    min: -7,
    max: 8,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    segments: [
      {
        id: 'AB',
        label: 'A',
        labelB: 'B',
        startA: -6,
        startB: -4,
        speed: 2,
        midpointLabel: 'M',
        tone: 'blue',
      },
      {
        id: 'CD',
        label: 'C',
        labelB: 'D',
        startA: 3,
        startB: 7,
        speed: -2,
        midpointLabel: 'N',
        tone: 'teal',
      },
    ],
    tStart: 0,
    tEnd: 3.6,
    liveDist: { from: 'M', to: 'N', label: 'MN' },
    freezes: [
      { t: 2, tag: 't = 2 s', label: '相遇前 MN = 2', tone: 'amber' },
      { t: 3, tag: 't = 3 s', label: '相遇后 MN = 2', tone: 'good' },
    ],
    duration: 2300,
  };

  const FOLD_CMD = {
    min: -3,
    max: 6,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    center: 1.5,
    pairs: [
      { left: -1, right: 4, leftLabel: 'A(-1)', rightLabel: 'B(4)', tone: 'blue' },
      { left: 0, right: 3, leftLabel: 'C(0)', rightLabel: 'D(3)', tone: 'teal' },
    ],
    duration: 1650,
  };

  const ROLL_CMD = {
    min: -1,
    max: 7,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    shape: 'square',
    vertices: ['A', 'B', 'C', 'D'],
    startAt: 0,
    steps: 5,
    stepLen: 1,
    duration: 2100,
  };

  const ANSWER_POINTS = {
    min: -4,
    max: 6,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    answerMode: 'points',
    multi: true,
    candidates: [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6],
    prompt: '在数轴上点出所有满足 $|x - 1| = 3$ 的解：',
  };

  const ANSWER_INTERVAL = {
    min: -4,
    max: 6,
    step: 1,
    title: '',
    badge: '',
    caption: '',
    answerMode: 'interval',
    candidates: [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6],
    prompt: '选择方向并在数轴上画出 $-1 \\le x < 3$ 的解集：',
  };

  const nowStamp = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  const logLine = (msg) => {
    const line = document.createElement('div');
    const ts = document.createElement('span');
    ts.className = 't';
    ts.textContent = `[${nowStamp()}] `;
    line.append(ts, document.createTextNode(msg));
    logEl.prepend(line);
    while (logEl.children.length > 40) logEl.lastElementChild.remove();
  };

  let mainComp = null;
  let narrowComp = null;
  let activePreset = 'slide2';
  let activeSlideSpec = SLIDE_2;
  let lastAnim = { call: 'axis.slide', value: SLIDE_2 };
  let finishedSnapshot = null;

  const both = (fn) => {
    if (mainComp) fn(mainComp);
    if (narrowComp) fn(narrowComp);
  };

  const runCmd = (name, value, ctx, extra) => {
    both((c) => c.call(name, value, ctx, extra));
    const suffix = ctx && ctx.hurry ? ' { hurry: true }' : '';
    logLine(`→ ${name}${suffix}`);
  };

  const setActivePresetButton = (key) => {
    activePreset = key;
    document.querySelectorAll('#preset-chips [data-preset]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-preset') === key));
    });
  };

  const applyPreset = (key) => {
    setActivePresetButton(key);
    if (key === 'slide2') {
      activeSlideSpec = SLIDE_2;
      lastAnim = { call: 'axis.slide', value: SLIDE_2 };
      runCmd('axis.slide', SLIDE_2, { hurry: true });
    } else if (key === 'slide3') {
      activeSlideSpec = SLIDE_3;
      lastAnim = { call: 'axis.slide', value: SLIDE_3 };
      runCmd('axis.slide', SLIDE_3, { hurry: true });
    } else if (key === 'symbolic') {
      runCmd('axis.load', SYMBOLIC_AXIS);
    } else if (key === 'zones') {
      lastAnim = { call: 'axis.zones', value: ZONES_CMD };
      runCmd('axis.zones', ZONES_CMD, { hurry: true });
    } else if (key === 'interval') {
      lastAnim = { call: 'axis.interval', value: INTERVAL_CMD };
      runCmd('axis.interval', INTERVAL_CMD, { hurry: true });
    } else if (key === 'motion') {
      lastAnim = { call: 'axis.motion', value: MOTION_SEGMENTS };
      runCmd('axis.motion', MOTION_SEGMENTS, { hurry: true });
    } else if (key === 'foldRoll') {
      lastAnim = { call: 'axis.fold', value: FOLD_CMD };
      runCmd('axis.fold', FOLD_CMD, { hurry: true });
    } else if (key === 'answerPoints') {
      runCmd('answer.wait', ANSWER_POINTS);
    } else if (key === 'answerInterval') {
      runCmd('answer.wait', ANSWER_INTERVAL);
    }
  };

  const runActionCommand = (cmd) => {
    if (cmd === 'slide') {
      const spec = activePreset === 'slide3' ? SLIDE_3 : activeSlideSpec;
      lastAnim = { call: 'axis.slide', value: spec };
      runCmd('axis.slide', spec);
    } else if (cmd === 'zones') {
      lastAnim = { call: 'axis.zones', value: ZONES_CMD };
      runCmd('axis.zones', ZONES_CMD);
    } else if (cmd === 'interval') {
      lastAnim = { call: 'axis.interval', value: INTERVAL_CMD };
      runCmd('axis.interval', INTERVAL_CMD);
    } else if (cmd === 'motion') {
      lastAnim = { call: 'axis.motion', value: MOTION_SEGMENTS };
      runCmd('axis.motion', MOTION_SEGMENTS);
    } else if (cmd === 'fold') {
      lastAnim = { call: 'axis.fold', value: FOLD_CMD };
      runCmd('axis.fold', FOLD_CMD);
    } else if (cmd === 'roll') {
      lastAnim = { call: 'axis.roll', value: ROLL_CMD };
      runCmd('axis.roll', ROLL_CMD);
    } else if (cmd === 'checkReveal') {
      const st = mainComp ? mainComp.getState() : null;
      if (!st || st.answer.mode === 'none') {
        setActivePresetButton('answerPoints');
        runCmd('answer.wait', ANSWER_POINTS);
        runCmd('answer.show', ['0', '4']);
        runCmd('answer.check', { right: false }, null, false);
        runCmd('answer.reveal', ['-2', '4']);
        return;
      }
      if (st.answer.mode === 'points') {
        const picked = st.answer.points.map((n) => String(n)).sort();
        const isRight = picked.length === 2 && picked[0] === '-2' && picked[1] === '4';
        runCmd('answer.check', { right: isRight }, null, isRight);
        runCmd('answer.reveal', ['-2', '4']);
      } else {
        const iv = st.answer.interval;
        const isRight =
          iv && iv.dir === 'segment' && iv.a === -1 && iv.b === 3 && iv.aOpen === false && iv.bOpen === true;
        runCmd('answer.check', { right: Boolean(isRight) }, null, Boolean(isRight));
        runCmd('answer.reveal', '[-1,3)');
      }
    }
  };

  const currentHighlightIds = () => {
    if (activePreset === 'symbolic') return ['-3.4', '0', '1.8'];
    if (activePreset === 'slide3') return ['-2', '1', '4'];
    if (activePreset === 'zones') return ['-1', '3'];
    if (activePreset === 'interval') return ['1', '4'];
    if (activePreset === 'motion') return ['-1', '1'];
    return ['-2', '3'];
  };

  const runStateAction = (act) => {
    if (act === 'highlight') {
      runCmd('point.highlight', currentHighlightIds());
    } else if (act === 'spotlight') {
      runCmd('point.spotlight', currentHighlightIds());
    } else if (act === 'hurry') {
      runCmd(lastAnim.call, lastAnim.value, { hurry: true });
    } else if (act === 'setState') {
      if (finishedSnapshot) {
        setActivePresetButton('motion');
        both((c) => c.setState(finishedSnapshot));
        logLine('→ setState(动线段双解定格终态，无动画瞬间还原)');
      }
    } else if (act === 'stop') {
      both((c) => c.stop());
      logLine('→ stop()');
    } else if (act === 'clear') {
      runCmd('point.clear');
      runCmd('strike.clear');
    }
  };

  // Boundary toggle
  boundaryBtn.addEventListener('click', () => {
    const next = document.body.getAttribute('data-boundary') !== 'on';
    document.body.setAttribute('data-boundary', next ? 'on' : 'off');
    boundaryBtn.setAttribute('aria-pressed', String(next));
    boundaryBtn.textContent = next ? '显示组件边界' : '隐藏组件边界';
  });

  // Lecture / practice mode toggle
  toggleModeBtn.addEventListener('click', () => {
    const toPractice = env.mode !== 'practice';
    env.mode = toPractice ? 'practice' : 'lecture';
    toggleModeBtn.setAttribute('aria-pressed', String(toPractice));
    toggleModeBtn.textContent = toPractice ? '切回讲题模式' : '切到练习模式';
    modePill.textContent = toPractice
      ? '当前：练习模式（静默作答，提交才反馈）'
      : '当前：讲题模式（点击带轻提示音）';
    logLine(`→ env.mode = '${env.mode}'`);
  });

  // Narrow box tight / normal height toggles
  fitTightBtn.addEventListener('click', () => {
    narrowHost.classList.add('is-tight');
    fitTightBtn.setAttribute('aria-pressed', 'true');
    fitNormalBtn.setAttribute('aria-pressed', 'false');
    if (narrowComp) narrowComp.fit({ width: 360, height: 220 });
    logLine('→ narrow.fit({ width: 360, height: 220 })');
  });

  fitNormalBtn.addEventListener('click', () => {
    narrowHost.classList.remove('is-tight');
    fitTightBtn.setAttribute('aria-pressed', 'false');
    fitNormalBtn.setAttribute('aria-pressed', 'true');
    if (narrowComp) narrowComp.fit(null);
    logLine('→ narrow.fit(null)');
  });

  // Wire simulator chip clicks
  document.querySelectorAll('#preset-chips [data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => applyPreset(btn.getAttribute('data-preset')));
  });
  document.querySelectorAll('#cmd-chips [data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => runActionCommand(btn.getAttribute('data-cmd')));
  });
  document.querySelectorAll('#state-chips [data-act]').forEach((btn) => {
    btn.addEventListener('click', () => runStateAction(btn.getAttribute('data-act')));
  });

  // Bootstrap theme & component, then auto-render immediately (no start gate)
  Promise.all([
    ThemeConstants.load('../../../content/themes/starlab.yaml').then((t) =>
      ThemeConstants.apply(document.documentElement, t),
    ),
    LessonComponents.load(['number-line'], '../../../components/').then(() =>
      LessonComponents.preload(['number-line']),
    ),
  ])
    .then(() => {
      const def = LessonComponents.get('number-line');
      const initialInput = { min: -5, max: 6, step: 1, title: '', badge: '', caption: '' };

      mainComp = def.create(mainHost, initialInput, env);
      narrowComp = def.create(narrowHost, initialInput, env);

      // Attach dashed component boundary markers directly onto both mounted component roots
      for (const host of [mainHost, narrowHost]) {
        const compRoot = host.firstElementChild;
        if (compRoot) {
          compRoot.classList.add('demo-comp-root');
          compRoot.setAttribute('data-boundary-label', '动态数轴与区间推演台');
        }
      }

      // Capture a clean finished state snapshot for the setState demo button
      mainComp.call('axis.motion', MOTION_SEGMENTS, { hurry: true });
      finishedSnapshot = mainComp.getState();

      // Listen for events from main & narrow stages
      mainComp.on((ev) => logLine(`← [主舞台] ${JSON.stringify(ev)}`));
      narrowComp.on((ev) => logLine(`← [窄屏] ${JSON.stringify(ev)}`));

      // Initial render: crisp 2-zero flat-bottom valley (少字留白, no header bar)
      mainComp.call('axis.slide', SLIDE_2, { hurry: true });
      narrowComp.call('axis.slide', SLIDE_2, { hurry: true });
    })
    .catch((err) => {
      logLine(`✕ 初始化失败：${err && err.message ? err.message : String(err)}`);
      console.error(err);
    });
}
