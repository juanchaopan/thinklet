'use strict';

(function () {
  const THEME_URL = '../../../content/themes/starlab.yaml';
  const COMP_BASE = '../../';

  const mainHost = document.getElementById('main');
  const narrowHost = document.getElementById('narrow');
  const narrowBox = document.getElementById('narrow-box');
  const logEl = document.getElementById('log');
  const modePill = document.getElementById('mode-pill');
  const fitPill = document.getElementById('fit-pill');
  const toggleBoundaryBtn = document.getElementById('toggle-boundary');
  const fitNormalBtn = document.getElementById('fit-normal');
  const fitTightBtn = document.getElementById('fit-tight');
  const presetBox = document.getElementById('preset-chips');
  const stepBox = document.getElementById('step-chips');
  const stateBox = document.getElementById('state-chips');

  let mainComp = null;
  let narrowComp = null;
  let mode = 'lecture';
  let isTight = false;
  let activePresetIdx = 0;

  const PRESETS = [
    {
      label: '整点覆盖双态（countIntegers）',
      input: {
        title: '',
        badge: '',
        caption: '',
        min: -3,
        max: 7,
        step: 1,
        motion: {
          segments: [{ id: 'AB', label: 'A', labelB: 'B', startA: -2, startB: 1, speed: 1, tone: 'teal' }],
          tStart: 0,
          tEnd: 4.5,
          t: 0,
          countIntegers: true,
          hideCount: false,
          freezes: [],
        },
      },
      hurryCmd: {
        call: 'axis.motion',
        value: {
          min: -3,
          max: 7,
          step: 1,
          segments: [{ id: 'AB', label: 'A', labelB: 'B', startA: -2, startB: 1, speed: 1, tone: 'teal' }],
          tStart: 0,
          tEnd: 4.5,
          countIntegers: true,
          hideCount: false,
          freezes: [
            { id: 'f-gap', t: 1.5, label: 't = 1.5 s', tag: 't = 1.5 s', tone: 'amber' },
            { id: 'f-int', t: 3, label: 't = 3 s', tag: 't = 3 s', tone: 'good' },
          ],
        },
      },
    },
    {
      label: '动线段碰壁折返（bounds）',
      input: {
        title: '',
        badge: '',
        caption: '',
        min: -5,
        max: 7,
        step: 1,
        motion: {
          bounds: [-4, 6],
          movers: [{ id: 'P', label: 'P', start: -4, speed: 3, tone: 'blue' }],
          segments: [
            { id: 'AB', label: 'A', labelB: 'B', startA: -1, startB: 1, speed: 2, midpointLabel: 'M', tone: 'teal' },
          ],
          liveDist: { from: 'P', to: 'AB:mid', label: 'PM' },
          tStart: 0,
          tEnd: 7.5,
          t: 0,
          freezes: [],
        },
      },
      hurryCmd: {
        call: 'axis.motion',
        value: {
          min: -5,
          max: 7,
          step: 1,
          bounds: [-4, 6],
          movers: [{ id: 'P', label: 'P', start: -4, speed: 3, tone: 'blue' }],
          segments: [
            { id: 'AB', label: 'A', labelB: 'B', startA: -1, startB: 1, speed: 2, midpointLabel: 'M', tone: 'teal' },
          ],
          liveDist: { from: 'P', to: 'AB:mid', label: 'PM' },
          tStart: 0,
          tEnd: 7.5,
          freezes: [
            { id: 'f-r', t: 2.5, label: '右壁折返', tag: 't = 2.5 s', tone: 'amber' },
            { id: 'f-l', t: 6.5, label: '左壁折返', tag: 't = 6.5 s', tone: 'good' },
          ],
        },
      },
    },
    {
      label: '变速区时间轴切段（speedZones）',
      input: {
        title: '',
        badge: '',
        caption: '',
        min: -5,
        max: 9,
        step: 1,
        motion: {
          movers: [{ id: 'Q', label: 'Q', start: -5, speed: 2, tone: 'blue' }],
          speedZones: [
            { id: 'fast', from: -1, to: 3, factor: 2, label: '2× 加速区', tone: 'amber' },
            { id: 'slow', from: 3, to: 6, factor: 0.5, label: '0.5× 减速区', tone: 'purple' },
          ],
          tStart: 0,
          tEnd: 7,
          t: 0,
          freezes: [],
        },
      },
      hurryCmd: {
        call: 'axis.motion',
        value: {
          min: -5,
          max: 9,
          step: 1,
          movers: [{ id: 'Q', label: 'Q', start: -5, speed: 2, tone: 'blue' }],
          speedZones: [
            { id: 'fast', from: -1, to: 3, factor: 2, label: '2× 加速区', tone: 'amber' },
            { id: 'slow', from: 3, to: 6, factor: 0.5, label: '0.5× 减速区', tone: 'purple' },
          ],
          tStart: 0,
          tEnd: 7,
          freezes: [
            { id: 'f-fast', t: 3, label: 'x = 3', tag: 't = 3 s', tone: 'amber' },
            { id: 'f-slow', t: 6, label: 'x = 6', tag: 't = 6 s', tone: 'good' },
          ],
        },
      },
    },
    {
      label: '既有对折/区间回归验证',
      input: {
        title: '',
        badge: '',
        caption: '',
        min: -6,
        max: 8,
        step: 1,
        fold: {
          center: 1,
          pairs: [{ id: 'r1', left: -4, right: 6, leftLabel: '-4', rightLabel: '6', tone: 'blue' }],
        },
      },
      hurryCmd: {
        call: 'axis.interval',
        value: {
          min: -2,
          max: 7,
          step: 1,
          intervals: [{ id: 'lo', from: 1, to: '+inf', fromOpen: true, label: 'x > 1', tone: 'blue' }],
          boundary: {
            fromAt: 2.5,
            toAt: 5,
            fixedFrom: 1,
            fixedFromOpen: true,
            open: true,
            openAtEnd: false,
            label: 'k',
            tone: 'amber',
          },
        },
      },
    },
  ];

  const STEPS = [
    {
      label: '整点覆盖滑行（含双态定格）',
      call: 'axis.motion',
      value: {
        min: -3,
        max: 7,
        step: 1,
        segments: [{ id: 'AB', label: 'A', labelB: 'B', startA: -2, startB: 1, speed: 1, tone: 'teal' }],
        tStart: 0,
        tEnd: 4.5,
        duration: 3200,
        countIntegers: true,
        hideCount: false,
        freezes: [
          { id: 'f-gap', t: 1.5, label: 't = 1.5 s', tag: 't = 1.5 s', tone: 'amber' },
          { id: 'f-int', t: 3, label: 't = 3 s', tag: 't = 3 s', tone: 'good' },
        ],
      },
    },
    {
      label: '整点覆盖（hideCount 防剧透）',
      call: 'axis.motion',
      value: {
        min: -3,
        max: 7,
        step: 1,
        segments: [{ id: 'AB', label: 'A', labelB: 'B', startA: -2, startB: 1, speed: 1, tone: 'teal' }],
        tStart: 0,
        tEnd: 3.6,
        duration: 2400,
        countIntegers: true,
        hideCount: true,
        freezes: [],
      },
    },
    {
      label: '动线段碰壁折返 + 实时距',
      call: 'axis.motion',
      value: {
        min: -5,
        max: 7,
        step: 1,
        bounds: [-4, 6],
        movers: [{ id: 'P', label: 'P', start: -4, speed: 3, tone: 'blue' }],
        segments: [
          { id: 'AB', label: 'A', labelB: 'B', startA: -1, startB: 1, speed: 2, midpointLabel: 'M', tone: 'teal' },
        ],
        liveDist: { from: 'P', to: 'AB:mid', label: 'PM' },
        tStart: 0,
        tEnd: 7.5,
        duration: 3800,
        freezes: [
          { id: 'f-r', t: 2.5, label: '右壁折返', tag: 't = 2.5 s', tone: 'amber' },
          { id: 'f-l', t: 6.5, label: '左壁折返', tag: 't = 6.5 s', tone: 'good' },
        ],
      },
    },
    {
      label: '变速区解析切段推演',
      call: 'axis.motion',
      value: {
        min: -5,
        max: 9,
        step: 1,
        movers: [{ id: 'Q', label: 'Q', start: -5, speed: 2, tone: 'blue' }],
        speedZones: [
          { id: 'fast', from: -1, to: 3, factor: 2, label: '2× 加速区', tone: 'amber' },
          { id: 'slow', from: 3, to: 6, factor: 0.5, label: '0.5× 减速区', tone: 'purple' },
        ],
        tStart: 0,
        tEnd: 7,
        duration: 3400,
        freezes: [
          { id: 'f-fast', t: 3, label: 'x = 3', tag: 't = 3 s', tone: 'amber' },
          { id: 'f-slow', t: 6, label: 'x = 6', tag: 't = 6 s', tone: 'good' },
        ],
      },
    },
    {
      label: '变速区 + 碰壁双叠加',
      call: 'axis.motion',
      value: {
        min: -5,
        max: 9,
        step: 1,
        bounds: [-5, 8],
        movers: [{ id: 'Q', label: 'Q', start: -5, speed: 2, tone: 'blue' }],
        speedZones: [
          { id: 'fast', from: -1, to: 3, factor: 2, label: '2× 加速区', tone: 'amber' },
          { id: 'slow', from: 3, to: 6, factor: 0.5, label: '0.5× 减速区', tone: 'purple' },
        ],
        tStart: 0,
        tEnd: 11,
        duration: 3800,
        freezes: [
          { id: 'f-wall', t: 7, label: '右壁折返', tag: 't = 7 s', tone: 'amber' },
          { id: 'f-ret', t: 11, label: 'x = 3', tag: 't = 11 s', tone: 'good' },
        ],
      },
    },
    {
      label: '回归：3D 对折（axis.fold）',
      call: 'axis.fold',
      value: {
        min: -6,
        max: 8,
        step: 1,
        center: 1,
        pairs: [{ id: 'r1', left: -4, right: 6, leftLabel: '-4', rightLabel: '6', tone: 'blue' }],
      },
    },
    {
      label: '回归：边界滑动（axis.interval）',
      call: 'axis.interval',
      value: {
        min: -2,
        max: 7,
        step: 1,
        intervals: [{ id: 'lo', from: 1, to: '+inf', fromOpen: true, label: 'x > 1', tone: 'blue' }],
        boundary: {
          fromAt: 2.5,
          toAt: 5,
          fixedFrom: 1,
          fixedFromOpen: true,
          open: true,
          openAtEnd: false,
          label: 'k',
          tone: 'amber',
        },
      },
    },
    {
      label: '回归：标点交互作答',
      call: 'answer.wait',
      value: {
        min: -4,
        max: 4,
        step: 1,
        answerMode: 'points',
        multi: true,
        prompt: '点击数轴标出满足 $|x - 1| = 2$ 的所有点：',
      },
    },
  ];

  function stamp() {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');
  }

  function addLog(tag, detail) {
    const line = document.createElement('div');
    const ts = document.createElement('span');
    ts.className = 't';
    ts.textContent = '[' + stamp() + '] ';
    line.append(ts, document.createTextNode(tag + (detail ? ' · ' + detail : '')));
    logEl.prepend(line);
    while (logEl.childNodes.length > 36) {
      logEl.removeChild(logEl.lastChild);
    }
  }

  function both() {
    return [mainComp, narrowComp].filter(Boolean);
  }

  function applyNarrowFit() {
    narrowBox.classList.toggle('is-tight', isTight);
    fitNormalBtn.setAttribute('aria-pressed', String(!isTight));
    fitTightBtn.setAttribute('aria-pressed', String(isTight));
    fitPill.textContent = isTight ? '紧凑 360 × 210' : '自适应高度';
    if (narrowComp) {
      narrowComp.fit(isTight ? { width: 360, height: 210 } : null);
    }
  }

  function mountInstances(initialInput, restoredState) {
    both().forEach((c) => c.stop());
    mainHost.replaceChildren();
    narrowHost.replaceChildren();

    const def = LessonComponents.get('number-line');
    const env = { mode };
    mainComp = def.create(mainHost, LessonComponents.util.clone(initialInput), env);
    narrowComp = def.create(narrowHost, LessonComponents.util.clone(initialInput), env);

    mainComp.on((ev) => addLog('主舞台事件', JSON.stringify(ev)));
    narrowComp.on((ev) => addLog('窄屏事件', JSON.stringify(ev)));

    if (restoredState) {
      both().forEach((c) => c.setState(LessonComponents.util.clone(restoredState)));
    }
    applyNarrowFit();
  }

  function runCommand(callName, value, opts) {
    const ctx = opts && opts.hurry ? { hurry: true } : undefined;
    addLog(opts && opts.hurry ? '瞬间终态 (hurry)' : '指令', callName);
    both().forEach((c) => c.call(callName, LessonComponents.util.clone(value), ctx));
  }

  function loadPreset(idx) {
    activePresetIdx = idx;
    const preset = PRESETS[idx];
    presetBox.querySelectorAll('button.chip').forEach((btn, i) => {
      btn.setAttribute('aria-pressed', String(i === idx));
    });
    both().forEach((c) => c.call('axis.load', LessonComponents.util.clone(preset.input)));
    applyNarrowFit();
    addLog('场景预设', preset.label);
  }

  function buildFinalSnapshot(idx) {
    const preset = PRESETS[idx] || PRESETS[0];
    const tmp = document.createElement('div');
    const inst = LessonComponents.get('number-line').create(
      tmp,
      LessonComponents.util.clone(preset.input),
      { mode }
    );
    inst.call(preset.hurryCmd.call, LessonComponents.util.clone(preset.hurryCmd.value), { hurry: true });
    const snap = inst.getState();
    inst.stop();
    return snap;
  }

  function buildChips() {
    PRESETS.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.textContent = p.label;
      btn.setAttribute('aria-pressed', String(idx === activePresetIdx));
      btn.addEventListener('click', () => loadPreset(idx));
      presetBox.append(btn);
    });

    STEPS.forEach((st) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.textContent = st.label;
      btn.addEventListener('click', () => runCommand(st.call, st.value));
      stepBox.append(btn);
    });

    const addStateBtn = (label, onClick, id) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      if (id) btn.id = id;
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      stateBox.append(btn);
      return btn;
    };

    addStateBtn('瞬间终态（hurry）', () => {
      const p = PRESETS[activePresetIdx] || PRESETS[0];
      runCommand(p.hurryCmd.call, p.hurryCmd.value, { hurry: true });
    });

    addStateBtn('直接摆成讲完的样子（setState）', () => {
      const snap = buildFinalSnapshot(activePresetIdx);
      both().forEach((c) => c.setState(LessonComponents.util.clone(snap)));
      applyNarrowFit();
      addLog('状态恢复 (setState)', PRESETS[activePresetIdx].label);
    });

    addStateBtn('立刻停（stop()）', () => {
      both().forEach((c) => c.stop());
      addLog('动作停止', 'stop() 已取消 rAF');
    });

    addStateBtn('标点高亮（point.highlight）', () => {
      runCommand('point.highlight', ['0', '3']);
    });

    addStateBtn('清除标注（point.clear）', () => {
      runCommand('point.clear', {});
    });

    const modeBtn = addStateBtn(
      '切换模式：讲解 → 练习',
      () => {
        const snap = mainComp ? mainComp.getState() : null;
        mode = mode === 'lecture' ? 'practice' : 'lecture';
        modePill.textContent = mode === 'lecture' ? '讲解模式' : '练习模式';
        modeBtn.textContent = mode === 'lecture' ? '切换模式：讲解 → 练习' : '切换模式：练习 → 讲解';
        modeBtn.setAttribute('aria-pressed', String(mode === 'practice'));
        mountInstances(PRESETS[activePresetIdx].input, snap);
        addLog('切换模式', modePill.textContent);
      },
      'toggle-mode'
    );
    modeBtn.setAttribute('aria-pressed', 'false');
  }

  toggleBoundaryBtn.addEventListener('click', () => {
    const next = document.body.getAttribute('data-boundary') === 'on' ? 'off' : 'on';
    document.body.setAttribute('data-boundary', next);
    toggleBoundaryBtn.setAttribute('aria-pressed', String(next === 'on'));
    toggleBoundaryBtn.textContent = next === 'on' ? '组件边界线：开' : '组件边界线：关';
  });

  fitNormalBtn.addEventListener('click', () => {
    isTight = false;
    applyNarrowFit();
    addLog('窄屏适配', '正常高度（360px 宽）');
  });

  fitTightBtn.addEventListener('click', () => {
    isTight = true;
    applyNarrowFit();
    addLog('窄屏适配', '紧凑高度（360 × 210）');
  });

  Promise.all([ThemeConstants.load(THEME_URL), LessonComponents.load(['number-line'], COMP_BASE)])
    .then(([theme]) => {
      ThemeConstants.apply(document.documentElement, theme);
      buildChips();
      mountInstances(PRESETS[0].input, null);
      addLog('就绪', '已加载 starlab 主题与 number-line（升级）');
    })
    .catch((err) => {
      addLog('加载失败', String(err && err.message ? err.message : err));
    });
})();
