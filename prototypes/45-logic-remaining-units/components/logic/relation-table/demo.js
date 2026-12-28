"use strict";
// The relation-table demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '动态数量关系表 relation-table',
    about: '用于年龄与调配问题的时间/增减推移、等量与不变量连线括号，以及分段工程问题的总量 1 进度条联动。',
    component: 'relation-table',
    place: 'center',
    input: {
        title: '父子年龄推移表',
        badge: '年龄差不变',
        cornerLabel: '人物',
        columns: [
            { id: 'now', label: '今年', tone: 'blue' },
            { id: 'later', label: '$x$ 年后', tone: 'teal', hidden: true },
        ],
        rows: [
            {
                id: 'father',
                label: '爸爸',
                tone: 'blue',
                cells: {
                    now: { tex: '38', note: '岁' },
                    later: { tex: '38 + x', hidden: true },
                },
            },
            {
                id: 'son',
                label: '小明',
                tone: 'teal',
                cells: {
                    now: { tex: '10', note: '岁' },
                    later: { tex: '10 + x', hidden: true },
                },
            },
        ],
        caption: '先观察今年的年龄，再一起推移到 $x$ 年后',
    },
    commands: [
        {
            label: '推移到 x 年后',
            call: 'table.shift',
            value: {
                fromCol: 'now',
                toCol: 'later',
                badge: '$+x$',
                updates: {
                    father: { tex: '38 + x' },
                    son: { tex: '10 + x' },
                },
            },
        },
        {
            label: '连线标出倍数关系',
            call: 'table.link',
            value: {
                links: [
                    {
                        id: 'age-ratio',
                        from: 'father:later',
                        to: 'son:later',
                        label: '$\\times 3$',
                        kind: 'ratio',
                        tone: 'amber',
                    },
                ],
            },
        },
        {
            label: '追加年龄差不变量',
            call: 'table.link',
            value: {
                append: true,
                links: [
                    {
                        id: 'age-diff',
                        from: 'father:now',
                        to: 'son:now',
                        label: '差 $= 28$',
                        kind: 'diff',
                        tone: 'blue',
                    },
                ],
            },
        },
        {
            label: '切换：分段工程问题',
            call: 'table.load',
            value: {
                title: '工程合作与单干',
                badge: '总量看作 1',
                cornerLabel: '阶段',
                columns: [
                    { id: 'rate', label: '工效' },
                    { id: 'time', label: '时间' },
                    { id: 'work', label: '工作量', tone: 'green' },
                ],
                rows: [
                    {
                        id: 's1',
                        label: '甲先干',
                        tone: 'blue',
                        barSegmentId: 'seg1',
                        cells: {
                            rate: { tex: '\\frac{1}{12}' },
                            time: { tex: '3\\text{ 天}' },
                            work: { tex: '\\frac{3}{12}' },
                        },
                    },
                    {
                        id: 's2',
                        label: '甲乙合干',
                        tone: 'teal',
                        barSegmentId: 'seg2',
                        cells: {
                            rate: { tex: '\\frac{1}{12}+\\frac{1}{8}' },
                            time: { tex: 'x\\text{ 天}' },
                            work: { tex: '\\frac{5}{24}x' },
                        },
                    },
                ],
                bar: {
                    title: '总工程量进度条',
                    totalLabel: '工作总量 $= 1$',
                    segments: [
                        {
                            id: 'seg1',
                            rowId: 's1',
                            label: '甲先干',
                            formula: '$\\frac{3}{12}$',
                            ratio: 0.25,
                            tone: 'blue',
                        },
                        {
                            id: 'seg2',
                            rowId: 's2',
                            label: '甲乙合干',
                            formula: '$\\frac{5}{24}x$',
                            ratio: 0.75,
                            tone: 'teal',
                        },
                    ],
                },
                caption: '分段填入进度条，合起来正好等于工作总量 $1$',
            },
        },
        {
            label: '填充第 1 段（甲先干）',
            call: 'table.progress',
            value: { segmentIds: ['seg1'] },
        },
        {
            label: '填满第 2 段并列等式',
            call: 'table.progress',
            value: {
                segmentIds: ['seg2'],
                summary: '$\\frac{3}{12} + \\frac{5}{24}x = 1$',
            },
        },
    ],
});
