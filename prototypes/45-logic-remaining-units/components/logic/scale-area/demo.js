"use strict";
// Stage-1 design review demo for logic/scale-area.
// Loads starlab.yaml + LessonComponents.load(['scale-area'], '../../') and keeps
// the main (760px) and narrow (360px / 360x210 tight) instances in lockstep.
{
    const PRESETS = [
        {
            id: 'scale-factor',
            label: '比例尺 1D→2D 平方倍增',
            input: {
                kind: 'scale',
                layout: 'factor',
                direction: 'shrink',
                title: '',
                badge: '',
                readout: '',
                caption: '',
                factor: 3,
                gridK: 3,
                ratioLabel: '$1 : 3$',
                fromLabel: '图上',
                toLabel: '实际',
                unitEdgeLabel: '$1\\text{ cm}$',
                scaledEdgeLabel: '$3\\text{ m}$',
                unitAreaLabel: '$1\\text{ cm}^2$',
                scaledAreaLabel: '$9\\text{ m}^2$',
                unitTone: 'blue',
                scaledTone: 'teal',
                stretchProgress: 0,
            },
            donePatch: {
                stretchProgress: 1,
                readout: '',
            },
            runStep: {
                cmd: 'area.stretch',
                value: {
                    from: 0,
                    to: 1,
                    duration: 1350,
                },
            },
            spotlightIds: ['scaled', 'scaled-area'],
        },
        {
            id: 'scale-grid',
            label: '矩形等大正方形网格裁切',
            input: {
                kind: 'scale',
                layout: 'grid',
                title: '',
                badge: '',
                readout: '',
                caption: '',
                rows: 3,
                cols: 5,
                widthLabel: '$35\\text{ cm}$',
                heightLabel: '$21\\text{ cm}$',
                tileLabel: '$7\\text{ cm}$',
                gridTotalLabel: '$5 \\times 3 = 15$',
                unitTone: 'blue',
                scaledTone: 'teal',
                highlightTile: true,
                stretchProgress: 0,
            },
            donePatch: {
                stretchProgress: 1,
                readout: '',
            },
            runStep: {
                cmd: 'area.stretch',
                value: {
                    from: 0,
                    to: 1,
                    duration: 1350,
                },
            },
            spotlightIds: ['unit-tile', 'grid-total'],
        },
        {
            id: 'overlap-bridge',
            label: '双图形滑入重叠占比',
            input: {
                kind: 'overlap',
                title: '',
                badge: '',
                readout: '',
                caption: '',
                shapeA: {
                    id: 'shapeA',
                    shape: 'rect',
                    w: 224,
                    h: 118,
                    label: '甲',
                    fractionLabel: '$\\frac{2}{7}$',
                    nonOverlapLabel: '$1-\\frac{2}{7}=\\frac{5}{7}$',
                    tone: 'blue',
                },
                shapeB: {
                    id: 'shapeB',
                    shape: 'rect',
                    w: 190,
                    h: 118,
                    label: '乙',
                    fractionLabel: '$\\frac{2}{5}$',
                    nonOverlapLabel: '$1-\\frac{2}{5}=\\frac{3}{5}$',
                    tone: 'teal',
                },
                overlapId: 'overlap',
                overlapRatio: 0.36,
                overlapLabel: '$x$',
                overlapTone: 'amber',
                labelMode: 'fraction',
                overlapProgress: 0,
            },
            donePatch: {
                overlapProgress: 1,
                labelMode: 'both',
                readout: '',
            },
            runStep: {
                cmd: 'area.overlap',
                value: {
                    from: 0,
                    to: 1,
                    duration: 1100,
                    labelMode: 'fraction',
                },
            },
            spotlightIds: ['overlap'],
        },
        {
            id: 'split-tri-cross',
            label: '等高三角形切分与矩形十字分割',
            input: {
                kind: 'split',
                layout: 'triangle',
                title: '',
                badge: '',
                readout: '',
                caption: '',
                apexRatio: 0.36,
                apexLabel: 'A',
                baseLeftLabel: 'B',
                baseRightLabel: 'C',
                altitudeLabel: '$h$',
                baseSplits: [
                    { id: 'tri-1', weight: 3, baseLabel: '$3$', areaLabel: '$S_1$', divLabel: 'D', tone: 'blue' },
                    { id: 'tri-2', weight: 4, baseLabel: '$4$', areaLabel: '$S_2$', tone: 'teal' },
                ],
                cutProgress: 0,
            },
            donePatch: {
                cutProgress: 1,
                readout: '',
            },
            runStep: {
                cmd: 'area.cut',
                value: {
                    from: 0,
                    to: 1,
                    duration: 1250,
                },
            },
            spotlightIds: ['altitude', 'tri-1'],
        },
    ];

    const ENLARGE_STEP = {
        kind: 'scale',
        layout: 'factor',
        direction: 'enlarge',
        title: '',
        badge: '',
        readout: '',
        caption: '',
        factor: 4,
        gridK: 4,
        ratioLabel: '$4 : 1$',
        fromLabel: '零件',
        toLabel: '图纸',
        unitEdgeLabel: '$1\\text{ mm}$',
        scaledEdgeLabel: '$4\\text{ mm}$',
        unitAreaLabel: '$1\\text{ mm}^2$',
        scaledAreaLabel: '$16\\text{ mm}^2$',
        unitTone: 'blue',
        scaledTone: 'amber',
        duration: 1350,
    };

    const CROSS_CUT_STEP = {
        kind: 'split',
        layout: 'regions',
        title: '',
        badge: '',
        readout: '',
        caption: '',
        aspect: 1.72,
        regions: [
            { id: 'r1', points: [[0, 0], [42, 0], [42, 58], [0, 58]], label: '$12$', tone: 'blue', revealed: true },
            { id: 'r2', points: [[42, 0], [100, 0], [100, 58], [42, 58]], label: '$18$', tone: 'teal', revealed: true },
            { id: 'r3', points: [[0, 58], [42, 58], [42, 100], [0, 100]], label: '$8$', tone: 'amber', revealed: true },
            { id: 'r4', points: [[42, 58], [100, 58], [100, 100], [42, 100]], label: '$? = 12$', tone: 'good', revealed: true },
        ],
        cutLines: [
            { id: 'c-v', x1: 42, y1: 0, x2: 42, y2: 100, dashed: false, tone: 'ink' },
            { id: 'c-h', x1: 0, y1: 58, x2: 100, y2: 58, dashed: false, tone: 'ink' },
        ],
        braces: [
            { id: 'b-top-l', side: 'top', start: 0, end: 42, label: '$2$', tone: 'blue' },
            { id: 'b-top-r', side: 'top', start: 42, end: 100, label: '$3$', tone: 'teal' },
            { id: 'b-left-t', side: 'left', start: 0, end: 58, label: '$3$', tone: 'blue' },
            { id: 'b-left-b', side: 'left', start: 58, end: 100, label: '$2$', tone: 'amber' },
        ],
        duration: 1200,
    };

    const mainHolder = document.getElementById('main');
    const narrowHolder = document.getElementById('narrow');
    const narrowBox = document.getElementById('narrow-box');
    const modePill = document.getElementById('mode-pill');
    const logEl = document.getElementById('log');
    const presetChipsEl = document.getElementById('preset-chips');
    const stepChipsEl = document.getElementById('step-chips');
    const stateChipsEl = document.getElementById('state-chips');
    const toggleBoundaryBtn = document.getElementById('toggle-boundary');
    const fitNormalBtn = document.getElementById('fit-normal');
    const fitTightBtn = document.getElementById('fit-tight');

    let currentMode = 'teach';
    let currentPresetIdx = 0;
    let activeStep = null;
    let isTight = false;
    let mainInst = null;
    let narrowInst = null;
    let complementToggle = false;

    const nowStamp = () => {
        const d = new Date();
        return d.toTimeString().slice(0, 8);
    };

    const appendLog = (msg) => {
        const line = document.createElement('div');
        const t = document.createElement('span');
        t.className = 't';
        t.textContent = `[${nowStamp()}] `;
        line.append(t, document.createTextNode(msg));
        logEl.prepend(line);
        while (logEl.childNodes.length > 40)
            logEl.lastChild.remove();
    };

    const applyNarrowFit = () => {
        narrowBox.classList.toggle('is-tight', isTight);
        fitNormalBtn.setAttribute('aria-pressed', String(!isTight));
        fitTightBtn.setAttribute('aria-pressed', String(isTight));
        if (narrowInst !== null) {
            narrowInst.fit(isTight ? { width: 360, height: 210 } : null);
        }
    };

    const callBoth = (name, value, ctx) => {
        const p1 = mainInst.call(name, value, ctx);
        const p2 = narrowInst.call(name, value, ctx);
        return Promise.all([p1, p2]);
    };

    const mountInstances = (initialInput, restoredState) => {
        const def = LessonComponents.get('scale-area');
        if (mainInst !== null)
            mainInst.stop();
        if (narrowInst !== null)
            narrowInst.stop();
        mainHolder.replaceChildren();
        narrowHolder.replaceChildren();

        const env = { mode: currentMode };
        mainInst = def.create(mainHolder, LessonComponents.util.clone(initialInput), env);
        narrowInst = def.create(narrowHolder, LessonComponents.util.clone(initialInput), env);

        mainInst.on((ev) => {
            const box = mainInst.call('positions.rect', ev.id);
            const rectInfo = box ? ` rect(${Math.round(box.width)}×${Math.round(box.height)})` : '';
            appendLog(`事件 area.tap [主舞台] id="${ev.id}"${rectInfo}`);
        });
        narrowInst.on((ev) => {
            appendLog(`事件 area.tap [360px] id="${ev.id}"`);
        });

        if (restoredState !== null && restoredState !== undefined) {
            mainInst.setState(restoredState);
            narrowInst.setState(restoredState);
        }
        applyNarrowFit();
    };

    const makeChip = (label, onClick, opts = {}) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip';
        btn.textContent = label;
        if (opts.id)
            btn.id = opts.id;
        if (opts.pressed !== undefined)
            btn.setAttribute('aria-pressed', String(opts.pressed));
        btn.addEventListener('click', onClick);
        return btn;
    };

    const loadPreset = (idx) => {
        currentPresetIdx = idx;
        activeStep = null;
        complementToggle = false;
        const preset = PRESETS[idx];
        [...presetChipsEl.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === idx)));
        callBoth('area.load', LessonComponents.util.clone(preset.input));
        appendLog(`载入预设：${preset.label}（kind="${preset.input.kind}"）`);
    };

    const buildControls = () => {
        // Group 1: 场景预设
        PRESETS.forEach((preset, idx) => {
            presetChipsEl.append(
                makeChip(preset.label, () => loadPreset(idx), { pressed: idx === currentPresetIdx })
            );
        });

        // Group 2: 每步动画指令
        const steps = [
            {
                label: '播放当前场景动画',
                run: () => {
                    const p = PRESETS[currentPresetIdx];
                    appendLog(`执行 ${p.runStep.cmd}（${p.label}）`);
                    callBoth(p.runStep.cmd, LessonComponents.util.clone(p.runStep.value));
                },
            },
            {
                label: '零件放大 4:1 展开 (area.stretch)',
                run: () => {
                    activeStep = {
                        cmd: 'area.stretch',
                        value: ENLARGE_STEP,
                        donePatch: {
                            stretchProgress: 1,
                            readout: '',
                        },
                        label: '零件放大 4:1',
                    };
                    appendLog('执行 area.stretch（零件放大 4:1 -> 面积 ×16）');
                    callBoth('area.stretch', LessonComponents.util.clone(ENLARGE_STEP));
                },
            },
            {
                label: '矩形 35×21 裁正方形 (area.stretch)',
                run: () => {
                    currentPresetIdx = 1;
                    [...presetChipsEl.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === 1)));
                    appendLog('执行 area.stretch（矩形 35×21 裁切 15 个 7cm 正方形）');
                    callBoth('area.stretch', {
                        ...LessonComponents.util.clone(PRESETS[1].input),
                        ...LessonComponents.util.clone(PRESETS[1].runStep.value),
                    });
                },
            },
            {
                label: '双图形滑入重叠 x (area.overlap)',
                run: () => {
                    currentPresetIdx = 2;
                    complementToggle = false;
                    [...presetChipsEl.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === 2)));
                    appendLog('执行 area.overlap（甲、乙滑入形成重叠桥 x）');
                    callBoth('area.overlap', {
                        ...LessonComponents.util.clone(PRESETS[2].input),
                        ...LessonComponents.util.clone(PRESETS[2].runStep.value),
                    });
                },
            },
            {
                label: '切换未重叠 1−p 转化 (area.set)',
                run: () => {
                    if (mainInst.getState().kind !== 'overlap') {
                        currentPresetIdx = 2;
                        [...presetChipsEl.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === 2)));
                        callBoth('area.load', { ...LessonComponents.util.clone(PRESETS[2].input), overlapProgress: 1 });
                    }
                    complementToggle = !complementToggle;
                    const mode = complementToggle ? 'complement' : 'fraction';
                    callBoth('area.set', {
                        overlapProgress: 1,
                        labelMode: mode,
                        readout: '',
                    });
                    appendLog(`执行 area.set（labelMode="${mode}"）`);
                },
            },
            {
                label: '等高三角形落高切底 (area.cut)',
                run: () => {
                    currentPresetIdx = 3;
                    [...presetChipsEl.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === 3)));
                    appendLog('执行 area.cut（落公共高 h 并按 3:4 切底）');
                    callBoth('area.cut', {
                        ...LessonComponents.util.clone(PRESETS[3].input),
                        ...LessonComponents.util.clone(PRESETS[3].runStep.value),
                    });
                },
            },
            {
                label: '矩形十字分割比面积 (area.cut)',
                run: () => {
                    activeStep = {
                        cmd: 'area.cut',
                        value: CROSS_CUT_STEP,
                        donePatch: {
                            cutProgress: 1,
                            readout: '',
                        },
                        label: '矩形十字分割',
                    };
                    appendLog('执行 area.cut（矩形十字分割 12 / 18 / 8 / 12）');
                    callBoth('area.cut', LessonComponents.util.clone(CROSS_CUT_STEP));
                },
            },
            {
                label: '聚光关键区域 (point.spotlight)',
                run: () => {
                    const st = mainInst.getState();
                    let ids = PRESETS[currentPresetIdx].spotlightIds;
                    if (st.kind === 'split' && st.splitLayout === 'regions')
                        ids = ['r1', 'r4'];
                    else if (st.kind === 'overlap')
                        ids = ['overlap'];
                    callBoth('point.spotlight', { ids });
                    appendLog(`执行 point.spotlight ids=${JSON.stringify(ids)}`);
                },
            },
        ];
        steps.forEach((s) => stepChipsEl.append(makeChip(s.label, s.run)));

        // Group 3: 状态、标注与模式
        stateChipsEl.append(
            makeChip('瞬间终态（hurry）', () => {
                const target = activeStep ?? {
                    cmd: PRESETS[currentPresetIdx].runStep.cmd,
                    value: PRESETS[currentPresetIdx].runStep.value,
                };
                callBoth(target.cmd, LessonComponents.util.clone(target.value), { hurry: true });
                appendLog(`执行 ${target.cmd}（{ hurry: true } 瞬间到位）`);
            }),
            makeChip('直接摆成讲完的样子（setState）', () => {
                const target = activeStep ?? PRESETS[currentPresetIdx];
                const snap = {
                    ...mainInst.getState(),
                    ...LessonComponents.util.clone(target.donePatch),
                };
                mainInst.setState(snap);
                narrowInst.setState(snap);
                appendLog(`执行 setState（零动画恢复 ${target.label} 终态）`);
            }),
            makeChip('立刻停（stop()）', () => {
                mainInst.stop();
                narrowInst.stop();
                appendLog('执行 stop()：已取消动画帧并清理挂起 Promise');
            }),
            makeChip('清除标注（point.clear）', () => {
                callBoth('point.clear');
                appendLog('执行 point.clear');
            }),
            makeChip(
                '当前：讲题模式 → 切到练习模式',
                (ev) => {
                    const btn = ev.currentTarget;
                    const snap = mainInst.getState();
                    currentMode = currentMode === 'teach' ? 'practice' : 'teach';
                    const isPractice = currentMode === 'practice';
                    modePill.textContent = isPractice ? '练习模式（practice · 静默）' : '讲题模式（teach）';
                    btn.textContent = isPractice
                        ? '当前：练习模式 → 切到讲题模式'
                        : '当前：讲题模式 → 切到练习模式';
                    btn.setAttribute('aria-pressed', String(isPractice));
                    mountInstances(PRESETS[currentPresetIdx].input, snap);
                    appendLog(`切换模式：${currentMode}（已用 getState/setState 无损保留状态）`);
                },
                { id: 'toggle-mode', pressed: false }
            )
        );
    };

    toggleBoundaryBtn.addEventListener('click', () => {
        const next = document.body.dataset.boundary === 'on' ? 'off' : 'on';
        document.body.dataset.boundary = next;
        const on = next === 'on';
        toggleBoundaryBtn.setAttribute('aria-pressed', String(on));
        toggleBoundaryBtn.textContent = on ? '组件边界：开' : '组件边界：关';
    });

    fitNormalBtn.addEventListener('click', () => {
        isTight = false;
        applyNarrowFit();
        appendLog('窄屏模式：360px 常规高度（fit(null)）');
    });

    fitTightBtn.addEventListener('click', () => {
        isTight = true;
        applyNarrowFit();
        appendLog('窄屏模式：360×210 紧贴缩放（fit({ width: 360, height: 210 })）');
    });

    Promise.all([
        ThemeConstants.load('../../../content/themes/starlab.yaml'),
        LessonComponents.load(['scale-area'], '../../'),
    ])
        .then(([theme]) => {
            ThemeConstants.apply(document.documentElement, theme);
            document.querySelectorAll('.stage').forEach((el) => ThemeConstants.apply(el, theme));
            buildControls();
            mountInstances(PRESETS[0].input, null);
            appendLog('已加载 starlab.yaml 与 logic/scale-area，默认展示场景 1');
        })
        .catch((err) => {
            appendLog(`加载失败：${err && err.message ? err.message : String(err)}`);
        });
}
