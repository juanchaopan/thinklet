"use strict";
// The place-blocks demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '数位与分块板 place-blocks',
    about: '用于数位切分、奇偶位弧线分组、重复节打包和上下界夹逼：支持切开、分组飞入、打包合并、夹逼锁整数部分与保留/划掉标记。',
    component: 'place-blocks',
    place: 'center',
    input: {
        source: { label: '示例数', tex: '358416' },
        blocks: [
            { id: 'p1', tex: '3', tag: '万位上', tone: 'blue', compact: true },
            { id: 'p2', tex: '5', tag: '万位', tone: 'amber', compact: true },
            { id: 'p3', tex: '8', tag: '千位', tone: 'blue', compact: true },
            { id: 'p4', tex: '4', tag: '百位', tone: 'amber', compact: true },
            { id: 'p5', tex: '1', tag: '十位', tone: 'blue', compact: true },
            { id: 'p6', tex: '6', tag: '个位', tone: 'amber', compact: true },
        ],
    },
    commands: [
        {
            label: '奇偶位弧线分组',
            call: 'blocks.group',
            value: {
                groups: [
                    {
                        id: 'g-odd',
                        from: ['p1', 'p3', 'p5'],
                        tex: '3 + 8 + 1 = 12',
                        tag: '奇位之和',
                        tone: 'blue',
                    },
                    {
                        id: 'g-even',
                        from: ['p2', 'p4', 'p6'],
                        tex: '5 + 4 + 6 = 15',
                        tag: '偶位之和',
                        tone: 'amber',
                        op: '-',
                    },
                ],
                caption: '奇位向上飞入左桶，偶位向下飞入右桶',
            },
        },
        {
            label: '切开看末三位',
            call: 'blocks.load',
            value: {
                source: { label: '示例数', tex: '25648' },
                blocks: [
                    { id: 'head', tex: '25000', tag: '整千部分', tone: 'blue' },
                    { id: 'tail', tex: '648', tag: '后三位', tone: 'amber' },
                ],
            },
        },
        {
            label: '执行切开',
            call: 'blocks.slice',
            value: { cutAfter: 0, cutLabel: '切开', caption: '$25000$ 是 $8$ 的倍数，只需检查 $648$' },
        },
        {
            label: '保留与划掉',
            call: 'blocks.check',
            value: { keep: ['tail'], dismiss: ['head'] },
        },
        {
            label: '夹逼演示',
            call: 'blocks.bound',
            value: {
                low: '2',
                target: 'S',
                high: '2.8',
                lowNote: '统一缩小下界',
                highNote: '统一放大上界',
                verdict: '整数部分 $= 2$',
                showLow: true,
                showHigh: true,
                showVerdict: true,
            },
        },
        { label: '清除标注', call: 'point.clear' },
    ],
});
