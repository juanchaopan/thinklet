"use strict";
// Stage-1 design review driver for logic/segment-board.
// Loads starlab.yaml theme constants and mounts synchronized main & 360px narrow
// instances via LessonComponents.load(['segment-board'], '../../').
{
    const mainHost = document.getElementById('main');
    const narrowHost = document.getElementById('narrow');
    const narrowBox = document.getElementById('narrow-box');
    const logEl = document.getElementById('log');
    const modePill = document.getElementById('mode-pill');
    const boundaryBtn = document.getElementById('toggle-boundary');
    const modeBtn = document.getElementById('toggle-mode');
    const fitTightBtn = document.getElementById('fit-tight');
    const fitNormalBtn = document.getElementById('fit-normal');

    let instances = [];
    let currentMode = 'lecture';
    let currentPreset = 'line';
    let lastCommand = { name: 'segment.ghost', value: null };
    let tightFit = false;

    const nowTag = () => {
        const d = new Date();
        return `${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(d.getMilliseconds()).padStart(3, '0')}`;
    };

    const appendLog = (msg) => {
        const line = document.createElement('div');
        const ts = document.createElement('span');
        ts.className = 't';
        ts.textContent = `[${nowTag()}] `;
        line.append(ts, document.createTextNode(msg));
        logEl.prepend(line);
        while (logEl.childNodes.length > 40) {
            logEl.lastChild?.remove();
        }
    };

    // Four original Stage-1 presets — all with empty title/badge/readout/caption by default
    const PRESETS = {
        line: {
            kind: 'line',
            title: '',
            badge: '',
            readout: '',
            caption: '',
            lineStyle: 'line',
            min: -2,
            max: 24,
            unit: 'cm',
            points: [
                { id: 'pt-A', pos: 0, label: '$A$', tone: 'ink' },
                { id: 'pt-M', pos: 8, label: '$M$', tone: 'blue', style: 'mid' },
                { id: 'pt-B', pos: 16, label: '$B$', tone: 'ink' },
            ],
            braces: [
                { id: 'br-AB', from: 0, to: 16, label: '$AB = 16\\text{ cm}$', side: 'bottom', level: 0, tone: 'blue' },
            ],
        },
        polyline: {
            kind: 'polyline',
            title: '',
            badge: '',
            readout: '',
            caption: '',
            unit: 'm',
            showCornerRing: true,
            stagger: true,
            segments: [
                { id: 'seg-ab', length: 45, angleDeg: 0, label: '$45\\text{ m}$', tone: 'blue' },
                { id: 'seg-bc', length: 60, angleDeg: -68, label: '$60\\text{ m}$', tone: 'teal' },
                { id: 'seg-cd', length: 75, angleDeg: 14, label: '$75\\text{ m}$', tone: 'purple' },
            ],
            vertices: [
                { id: 'v-A', label: '$A$', tone: 'ink' },
                { id: 'v-B', label: '$B$', tone: 'amber' },
                { id: 'v-C', label: '$C$', tone: 'amber' },
                { id: 'v-D', label: '$D$', tone: 'ink' },
            ],
            markers: [
                { id: 'lamp-1', dist: 30, label: '', tone: 'amber', kind: 'lamp' },
                { id: 'lamp-2', dist: 60, label: '', tone: 'amber', kind: 'lamp' },
                { id: 'mk-mid', dist: 90, label: '$M$', tone: 'good', kind: 'mid', side: 'top' },
                { id: 'lamp-3', dist: 120, label: '', tone: 'amber', kind: 'lamp' },
                { id: 'lamp-4', dist: 150, label: '', tone: 'amber', kind: 'lamp' },
            ],
            straightBraces: [
                { id: 'sb-left', fromDist: 0, toDist: 90, label: '$90\\text{ m}$', side: 'bottom', level: 0, tone: 'good' },
                { id: 'sb-right', fromDist: 90, toDist: 180, label: '$90\\text{ m}$', side: 'bottom', level: 0, tone: 'blue' },
            ],
        },
        ropeFold: {
            kind: 'ropeFold',
            title: '',
            badge: '',
            readout: '',
            caption: '',
            unit: 'cm',
            totalLength: 28,
            upperLen: 14,
            lowerLen: 14,
            foldEnd: 'right',
            cutAt: 5,
            showScissors: true,
        },
        ticks: {
            kind: 'ticks',
            title: '',
            badge: '',
            readout: '',
            caption: '',
            length: 60,
            unit: 'cm',
            showEndpoints: true,
            showSegments: true,
            dedupe: true,
            overlayProgress: 1,
            groups: [
                { id: 'grp-6', divisions: 6, label: '$6$等分', tone: 'blue', showFractions: true },
                { id: 'grp-10', divisions: 10, label: '$10$等分', tone: 'teal', showFractions: true },
            ],
        },
    };

    const COMMANDS = {
        count: {
            name: 'segment.count',
            value: {
                title: '',
                badge: '',
                readout: '',
                caption: '',
                lineStyle: 'segment',
                min: 0,
                max: 16,
                points: [
                    { id: 'pt-A', pos: 0, label: '$A$', tone: 'ink' },
                    { id: 'pt-P', pos: 5, label: '$P$', tone: 'blue' },
                    { id: 'pt-Q', pos: 11, label: '$Q$', tone: 'teal' },
                    { id: 'pt-B', pos: 16, label: '$B$', tone: 'ink' },
                ],
                braces: [],
                ghosts: [],
                duration: 2100,
            },
        },
        divide: {
            name: 'segment.divide',
            value: {
                title: '',
                badge: '',
                readout: '',
                caption: '',
                lineStyle: 'segment',
                min: 0,
                max: 16,
                points: [
                    { id: 'pt-A', pos: 0, label: '$A$', tone: 'ink' },
                    { id: 'pt-B', pos: 16, label: '$B$', tone: 'ink' },
                ],
                braces: [],
                ghosts: [],
                from: 0,
                to: 16,
                unitVar: 'k',
                side: 'top',
                parts: [
                    { id: 'part-3k', ratio: 3, label: '$3k = 6\\text{ cm}$', tone: 'blue' },
                    { id: 'part-5k', ratio: 5, label: '$5k = 10\\text{ cm}$', tone: 'teal' },
                ],
                totalBrace: { id: 'div-tot', label: '$8k = 16\\text{ cm}$', side: 'bottom', level: 0, tone: 'amber' },
                duration: 1350,
            },
        },
        ghost1: {
            name: 'segment.ghost',
            value: {
                ...PRESETS.line,
                keepGhosts: false,
                fromPos: 16,
                toPos: 10,
                tone: 'teal',
                ghosts: [
                    {
                        id: 'gh-in',
                        pos: 10,
                        label: '$C_1$',
                        tone: 'teal',
                        spanFrom: 10,
                        spanTo: 16,
                        braceFrom: 8,
                        braceTo: 13,
                        braceLabel: '$5\\text{ cm}$',
                        midPos: 13,
                        midLabel: '$N_1$',
                        side: 'top',
                        level: 0,
                    },
                ],
                readout: '',
                duration: 1100,
            },
        },
        ghost2: {
            name: 'segment.ghost',
            value: {
                title: '',
                badge: '',
                readout: '',
                caption: '',
                keepGhosts: true,
                fromPos: 16,
                toPos: 22,
                tone: 'amber',
                ghosts: [
                    {
                        id: 'gh-out',
                        pos: 22,
                        label: '$C_2$',
                        tone: 'amber',
                        spanFrom: 16,
                        spanTo: 22,
                        braceFrom: 8,
                        braceTo: 19,
                        braceLabel: '$11\\text{ cm}$',
                        midPos: 19,
                        midLabel: '$N_2$',
                        side: 'top',
                        level: 1,
                    },
                ],
                duration: 1100,
            },
        },
        'unfold-poly': {
            name: 'segment.unfold',
            value: {
                ...PRESETS.polyline,
                from: 0,
                to: 1,
                duration: 1600,
            },
        },
        'unfold-rope': {
            name: 'segment.unfold',
            value: {
                ...PRESETS.ropeFold,
                from: 0,
                to: 1,
                duration: 1800,
            },
        },
        overlay: {
            name: 'segment.overlay',
            value: {
                ...PRESETS.ticks,
                duration: 1850,
            },
        },
    };

    const HIGHLIGHT_TARGETS = {
        line: ['pt-M', 'gh-in', 'gh-out', 'part-3k'],
        polyline: ['v-B', 'v-C', 'mk-mid'],
        ropeFold: ['piece-merged', 'cut-mark'],
        ticks: ['overlap-1-2'],
    };

    const clone = (x) => JSON.parse(JSON.stringify(x));

    const applyFit = () => {
        if (instances.length < 2) return;
        const narrow = instances[1];
        if (tightFit) {
            narrowBox.classList.add('is-tight');
            narrow.fit({ width: 360, height: 210 });
        } else {
            narrowBox.classList.remove('is-tight');
            narrow.fit(null);
        }
    };

    const mountInstances = (initialState, restoreSnapshot = false) => {
        for (const inst of instances) inst.stop();
        mainHost.replaceChildren();
        narrowHost.replaceChildren();
        const def = LessonComponents.get('segment-board');
        const env = { mode: currentMode };
        const mainInst = def.create(mainHost, restoreSnapshot ? {} : clone(initialState), env);
        const narrowInst = def.create(narrowHost, restoreSnapshot ? {} : clone(initialState), env);
        if (restoreSnapshot) {
            mainInst.setState(clone(initialState));
            narrowInst.setState(clone(initialState));
        }
        mainInst.on((ev) => appendLog(`主舞台事件 ${JSON.stringify(ev)}`));
        narrowInst.on((ev) => appendLog(`窄屏事件 ${JSON.stringify(ev)}`));
        instances = [mainInst, narrowInst];
        applyFit();
    };

    const syncPresetButtons = (key) => {
        for (const btn of document.querySelectorAll('#preset-chips [data-preset]')) {
            btn.setAttribute('aria-pressed', btn.dataset['preset'] === key ? 'true' : 'false');
        }
    };

    const runAll = (name, value, ctx) => {
        lastCommand = { name, value };
        appendLog(`call('${name}', ${ctx?.hurry ? '{ hurry: true }' : 'animated'})`);
        return Promise.all(instances.map((inst) => inst.call(name, clone(value), ctx)));
    };

    const loadPreset = (key) => {
        currentPreset = key;
        syncPresetButtons(key);
        const spec = PRESETS[key];
        lastCommand = {
            name: key === 'polyline' ? 'segment.unfold' : key === 'ropeFold' ? 'segment.unfold' : key === 'ticks' ? 'segment.overlay' : 'segment.ghost',
            value: key === 'polyline'
                ? COMMANDS['unfold-poly'].value
                : key === 'ropeFold'
                    ? COMMANDS['unfold-rope'].value
                    : key === 'ticks'
                        ? COMMANDS.overlay.value
                        : COMMANDS.ghost1.value,
        };
        appendLog(`loadPreset('${key}')`);
        for (const inst of instances) {
            inst.call('segment.load', clone(spec));
        }
        applyFit();
    };

    const buildCompletedSnapshot = () => {
        // Build a fully finished "讲完的样子" snapshot for the active preset
        if (currentPreset === 'polyline') {
            return {
                ...clone(PRESETS.polyline),
                unfoldProgress: 1,
                readout: '',
            };
        }
        if (currentPreset === 'ropeFold') {
            return {
                ...clone(PRESETS.ropeFold),
                rope: {
                    totalLength: 28,
                    upperLen: 14,
                    lowerLen: 14,
                    foldEnd: 'right',
                    cutAt: 5,
                    showScissors: true,
                    pieceLabels: [],
                    unfoldProgress: 1,
                },
                readout: '',
            };
        }
        if (currentPreset === 'ticks') {
            return {
                ...clone(PRESETS.ticks),
                ticks: {
                    length: 60,
                    barLabel: '',
                    groups: clone(PRESETS.ticks.groups),
                    showEndpoints: true,
                    showSegments: true,
                    dedupe: true,
                    overlayProgress: 1,
                },
                readout: '',
            };
        }
        // line preset with both ghosts settled
        return {
            ...clone(PRESETS.line),
            ghosts: [
                { ...COMMANDS.ghost1.value.ghosts[0], revealed: true, progress: 1, justPopped: false },
                { ...COMMANDS.ghost2.value.ghosts[0], revealed: true, progress: 1, justPopped: false },
            ],
            readout: '',
        };
    };

    const bindUI = () => {
        boundaryBtn.addEventListener('click', () => {
            const on = document.body.dataset['boundary'] !== 'on';
            document.body.dataset['boundary'] = on ? 'on' : 'off';
            boundaryBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });

        fitTightBtn.addEventListener('click', () => {
            tightFit = true;
            fitTightBtn.setAttribute('aria-pressed', 'true');
            fitNormalBtn.setAttribute('aria-pressed', 'false');
            applyFit();
            appendLog('narrow.fit({ width: 360, height: 210 })');
        });

        fitNormalBtn.addEventListener('click', () => {
            tightFit = false;
            fitTightBtn.setAttribute('aria-pressed', 'false');
            fitNormalBtn.setAttribute('aria-pressed', 'true');
            applyFit();
            appendLog('narrow.fit(null)');
        });

        document.getElementById('preset-chips').addEventListener('click', (ev) => {
            const btn = ev.target.closest('button[data-preset]');
            if (!btn) return;
            loadPreset(btn.dataset['preset']);
        });

        document.getElementById('cmd-chips').addEventListener('click', (ev) => {
            const btn = ev.target.closest('button[data-cmd]');
            if (!btn) return;
            const key = btn.dataset['cmd'];
            const spec = COMMANDS[key];
            if (!spec) return;
            if (key === 'unfold-poly') {
                currentPreset = 'polyline';
                syncPresetButtons('polyline');
            } else if (key === 'unfold-rope') {
                currentPreset = 'ropeFold';
                syncPresetButtons('ropeFold');
            } else if (key === 'overlay') {
                currentPreset = 'ticks';
                syncPresetButtons('ticks');
            } else {
                currentPreset = 'line';
                syncPresetButtons('line');
            }
            if (key === 'ghost2' && instances[0]?.getState().kind !== 'line') {
                for (const inst of instances) {
                    inst.call('segment.ghost', clone(COMMANDS.ghost1.value), { hurry: true });
                }
            }
            void runAll(spec.name, spec.value, { hurry: false });
        });

        document.getElementById('ctrl-chips').addEventListener('click', (ev) => {
            const btn = ev.target.closest('button[data-ctrl]');
            if (!btn) return;
            const action = btn.dataset['ctrl'];
            if (action === 'hurry') {
                const cmd = lastCommand.value !== null ? lastCommand : COMMANDS.ghost1;
                void runAll(cmd.name, cmd.value, { hurry: true });
            } else if (action === 'setstate') {
                const snap = buildCompletedSnapshot();
                for (const inst of instances) inst.setState(snap);
                applyFit();
                appendLog('setState(讲完终态快照) — 无动画瞬时还原');
            } else if (action === 'stop') {
                for (const inst of instances) inst.stop();
                appendLog('stop() — 已取消所有 rAF 与定时器');
            } else if (action === 'highlight') {
                const ids = HIGHLIGHT_TARGETS[currentPreset] ?? ['pt-M'];
                for (const inst of instances) inst.call('point.highlight', ids);
                appendLog(`point.highlight(${JSON.stringify(ids)})`);
            } else if (action === 'spotlight') {
                const ids = (HIGHLIGHT_TARGETS[currentPreset] ?? ['pt-M']).slice(0, 2);
                for (const inst of instances) inst.call('point.spotlight', ids);
                appendLog(`point.spotlight(${JSON.stringify(ids)})`);
            } else if (action === 'clear') {
                for (const inst of instances) inst.call('point.clear');
                appendLog('point.clear()');
            }
        });

        modeBtn.addEventListener('click', () => {
            currentMode = currentMode === 'lecture' ? 'practice' : 'lecture';
            const isPractice = currentMode === 'practice';
            modeBtn.setAttribute('aria-pressed', isPractice ? 'true' : 'false');
            modeBtn.textContent = isPractice ? '切换回讲解模式（lecture）' : '切换到练习模式（practice）';
            modePill.textContent = isPractice ? '练习模式（practice · 静默）' : '讲解模式（lecture）';
            const snap = instances[0] ? instances[0].getState() : PRESETS[currentPreset];
            mountInstances(snap, Boolean(instances[0]));
            appendLog(`切换模式 -> ${currentMode}（已保留当前状态重建实例）`);
        });
    };

    const boot = async () => {
        try {
            const theme = await ThemeConstants.load('../../../content/themes/starlab.yaml');
            ThemeConstants.apply(document.documentElement, theme);
            await LessonComponents.load(['segment-board'], '../../');
            bindUI();
            mountInstances(PRESETS.line);
            appendLog('segment-board 加载完成（主舞台 + 360px 窄屏已同步挂载）');
        } catch (err) {
            appendLog(`加载失败：${err instanceof Error ? err.message : String(err)}`);
        }
    };

    void boot();
}
