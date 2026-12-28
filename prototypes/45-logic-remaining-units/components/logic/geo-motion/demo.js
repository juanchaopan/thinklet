"use strict";
// The geo-motion demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '动态几何与运动画板 geo-motion',
    about: '用于角度扫动与多解虚影射线、拼图等边括号、等长折绳盈亏对比、以及直线/流水/环形跑道多时刻定格推演。',
    component: 'geo-motion',
    place: 'center',
    input: {
        kind: 'angle',
        title: '旋转角与多解射线',
        badge: '角度推演',
        vertex: { x: 240, y: 214, label: 'P' },
        rays: [
            { id: 'PA', deg: 0, label: '$PA$', tone: 'ink', fixed: true },
            { id: 'PB', deg: 50, label: '$PB$', tone: 'blue' },
        ],
        caption: '绕顶点 $P$ 旋转射线并标出两种位置',
    },
    commands: [
        {
            label: '扫出双解虚影',
            call: 'scene.sweep',
            value: {
                rayId: 'PB',
                fromDeg: 50,
                toDeg: 120,
                baseDeg: 0,
                ghosts: [
                    {
                        id: 'g-in',
                        deg: 25,
                        label: '$PC_1$',
                        tone: 'teal',
                        arcFromDeg: 0,
                        arcLabel: '$25^\\circ$',
                    },
                    {
                        id: 'g-out',
                        deg: 95,
                        label: '$PC_2$',
                        tone: 'amber',
                        arcFromDeg: 50,
                        arcLabel: '$45^\\circ$',
                    },
                ],
                caption: '内侧与外侧各存在一条满足条件的射线',
            },
        },
        {
            label: '拼图聚拢与等边括号',
            call: 'scene.assemble',
            value: {
                title: '矩形拼图',
                badge: '等边关系',
                pieces: [
                    { id: 's1', x: 0, y: 0, w: 3, h: 2, label: '$a$', tone: 'blue' },
                    { id: 's2', x: 3, y: 0, w: 2, h: 2, label: '$b$', tone: 'teal' },
                ],
                caption: '滑入拼合后比较上下对边长度',
            },
        },
        {
            label: '弹出等边括号',
            call: 'scene.brace',
            value: {
                braces: [
                    { id: 'upper', side: 'top', label: '$a+b$', tone: 'blue', equalGroup: 'len' },
                    { id: 'lower', side: 'bottom', label: '$10$', tone: 'amber', equalGroup: 'len' },
                ],
                caption: '上下对边相等，列出 $a + b = 10$',
            },
        },
        {
            label: '折绳盈亏对比',
            call: 'scene.foldCompare',
            value: {
                title: '折绳测柱高',
                badge: '盈亏对齐',
                refLen: 8,
                refLabel: '柱高 $H$',
                unit: '米',
                cases: [
                    { id: 'k2', label: '对折', folds: 2, unitExpr: '$\\frac{L}{2}$', diff: 3, tone: 'blue' },
                    { id: 'k3', label: '三折', folds: 3, unitExpr: '$\\frac{L}{3}$', diff: -2, tone: 'teal' },
                ],
                showBracket: true,
                caption: '两种折法首尾相减，总差 $= 3 + 2 = 5$ 米',
            },
        },
        {
            label: '环形跑道追及',
            call: 'scene.run',
            value: {
                title: '环形操场追及',
                badge: '多时刻定格',
                shape: 'loop',
                length: 300,
                unit: 'm',
                timeUnit: 's',
                movers: [
                    { id: 'runnerA', label: '小明', startPos: 0, speed: 6, tone: 'blue' },
                    { id: 'runnerB', label: '小红', startPos: 90, speed: 4, tone: 'amber' },
                ],
                tStart: 0,
                tEnd: 45,
                freezes: [{ id: 'meet', t: 45, label: '追上 · $t=45\\text{ s}$', tone: 'good' }],
                caption: '速度差为 $2\\text{ m/s}$，用时 $45\\text{ s}$ 追上',
            },
        },
    ],
});
