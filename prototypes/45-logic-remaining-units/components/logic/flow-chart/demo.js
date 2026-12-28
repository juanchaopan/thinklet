"use strict";
// The flow-chart demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '动态流程图推演板 flow-chart',
    about: '用于循环运算机器的正向数据球多轮流转、菱形判断分叉、以及从输出值逆向倒推并验算舍去不合条件分支。',
    component: 'flow-chart',
    place: 'center',
    input: {
        title: '循环计算机器',
        badge: '正向循环',
        nodes: [
            { id: 'in', kind: 'start', col: 0, row: 0, label: '输入 $x$' },
            { id: 'op', kind: 'op', col: 1, row: 0, label: '$3x - 2$', inverse: '$(y+2)\\div 3$' },
            { id: 'cond', kind: 'cond', col: 2, row: 0, label: '$> 10$?' },
            { id: 'out', kind: 'end', col: 3, row: 0, label: '输出 $y$' },
        ],
        edges: [
            { id: 'e1', from: 'in', to: 'op' },
            { id: 'e2', from: 'op', to: 'cond' },
            { id: 'e3', from: 'cond', to: 'out', label: '是', branch: 'yes' },
            { id: 'e4', from: 'cond', to: 'op', label: '否，再算一次', branch: 'loop', bend: 'bottom' },
        ],
        caption: '输入 $x=2$，观察数据球如何绕回循环并输出结果',
    },
    commands: [
        {
            label: '第 1 轮正向流转',
            call: 'flow.run',
            value: {
                startValue: '$2$',
                clearTrace: true,
                roundLabel: '第 1 轮',
                steps: [
                    { edgeId: 'e1', toNode: 'op', value: '$4$' },
                    { edgeId: 'e2', toNode: 'cond', value: '$4$', verdict: 'no' },
                    { edgeId: 'e4', toNode: 'op', value: '$4$' },
                ],
                caption: '第 1 轮得到 $4 \\le 10$，沿回环进入下一轮',
            },
        },
        {
            label: '第 2 轮继续流转（保留记录）',
            call: 'flow.run',
            value: {
                startValue: '$4$',
                clearTrace: false,
                roundLabel: '第 2 轮',
                steps: [
                    { edgeId: 'e1', toNode: 'op', value: '$10$' },
                    { edgeId: 'e2', toNode: 'cond', value: '$10$', verdict: 'no' },
                    { edgeId: 'e4', toNode: 'op', value: '$10$' },
                    {
                        edgeId: 'e2',
                        toNode: 'cond',
                        value: '$28$',
                        verdict: 'yes',
                        roundLabel: '第 3 轮',
                        traceText: '$10 \\to 28$',
                    },
                    { edgeId: 'e3', toNode: 'out', value: '$28$' },
                ],
                caption: '第 3 轮算出 $28 > 10$，从“是”出口输出 $28$',
            },
        },
        {
            label: '逆向倒推：分支验算',
            call: 'flow.load',
            value: {
                title: '分段程序机 · 逆向倒推',
                badge: '多路径验算',
                nodes: [
                    { id: 'in', kind: 'start', col: 0, row: 1, label: '输入 $x$' },
                    { id: 'cond', kind: 'cond', col: 1, row: 1, label: '$x$ 为奇数?' },
                    {
                        id: 'op1',
                        kind: 'op',
                        col: 2,
                        row: 0,
                        label: '$3x + 1$',
                        inverse: '$(y-1)\\div 3$',
                        tone: 'blue',
                    },
                    {
                        id: 'op2',
                        kind: 'op',
                        col: 2,
                        row: 2,
                        label: '$x \\div 2$',
                        inverse: '$2y$',
                        tone: 'wood',
                    },
                    { id: 'out', kind: 'end', col: 3, row: 1, label: '输出 $y=10$' },
                ],
                edges: [
                    { id: 'e0', from: 'in', to: 'cond' },
                    { id: 'ey', from: 'cond', to: 'op1', label: '是', branch: 'yes' },
                    { id: 'en', from: 'cond', to: 'op2', label: '否', branch: 'no' },
                    { id: 'eo1', from: 'op1', to: 'out' },
                    { id: 'eo2', from: 'op2', to: 'out' },
                ],
                caption: '已知输出 $y=10$，从输出端沿两条分支分别倒推并核验奇偶条件',
            },
        },
        {
            label: '倒推两条路径',
            call: 'flow.backtrack',
            value: {
                targetValue: '$10$',
                paths: [
                    {
                        id: 'p-odd',
                        label: '奇数分支',
                        valid: true,
                        result: '$x = 3$',
                        checkNote: '$3$ 是奇数，满足条件',
                        edges: [
                            { edgeId: 'eo1', fromNode: 'op1', value: '$3$' },
                            { edgeId: 'ey', fromNode: 'cond', value: '$3$' },
                            { edgeId: 'e0', fromNode: 'in', value: '$3$' },
                        ],
                    },
                    {
                        id: 'p-even',
                        label: '偶数分支（不合例）',
                        valid: false,
                        result: '$x = 5$',
                        checkNote: '检验不满足分支前提，舍去',
                        edges: [
                            { edgeId: 'eo2', fromNode: 'op2', value: '$5$' },
                            { edgeId: 'en', fromNode: 'cond', value: '$5$' },
                        ],
                    },
                ],
                caption: '合法路径标绿保留，不合条件分支划红线舍去',
            },
        },
        {
            label: '清空推演痕迹',
            call: 'flow.clearTrace',
            value: {},
        },
    ],
});
