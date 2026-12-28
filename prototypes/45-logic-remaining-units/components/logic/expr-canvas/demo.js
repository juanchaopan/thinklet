"use strict";
// The expr-canvas demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '算式变形画布 expr-canvas',
    about: '默认草稿纸竖排逐行叠式（layout: stack），关系符号纵向对齐，变形时上一行安静保留、下一行在下方原地长出；支持双向平移淡出边、无原生滚动条，也可切换旧版单行模式（layout: single）。点击当前行任意一项发出 expr.tap。',
    component: 'expr-canvas',
    place: 'center',
    input: {
        title: '解一元一次方程',
        badge: '竖排叠式',
        tokens: [
            { id: 'c3', tex: '3', tone: 'blue' },
            { id: 'lpar', tex: '(' },
            { id: 'varx', tex: 'x' },
            { id: 'm2', tex: '-2' },
            { id: 'rpar', tex: ')' },
            { id: 'eqs', tex: '=', role: 'rel' },
            { id: 'rx', tex: 'x' },
            { id: 'p4', tex: '+4' },
        ],
        caption: '按顺序点击下方按钮，观察等号对齐与逐行下落动画',
    },
    commands: [
        {
            label: '1. 分配律展开',
            call: 'transform.distribute',
            value: {
                factorId: 'c3',
                targets: ['varx', 'm2'],
                historyTex: '3(x-2)=x+4',
                nextTokens: [
                    { id: 't3x', tex: '3x', tone: 'blue' },
                    { id: 't6n', tex: '-6', tone: 'amber' },
                    { id: 'eqs', tex: '=', role: 'rel' },
                    { id: 'rx', tex: 'x' },
                    { id: 'p4', tex: '+4' },
                ],
                caption: '3 分别乘进括号里的每一项',
            },
        },
        {
            label: '2. 移项变号',
            call: 'transform.move',
            value: {
                fly: [
                    { id: 't6n', toId: 'p6', toTex: '+6', tone: 'amber', arc: 'up', badge: '-6 → +6' },
                    { id: 'rx', toId: 'nx', toTex: '-x', tone: 'blue', arc: 'down', badge: '+x → -x' },
                ],
                historyTex: '3x-6=x+4',
                nextTokens: [
                    { id: 't3x', tex: '3x', tone: 'blue' },
                    { id: 'nx', tex: '-x', tone: 'blue' },
                    { id: 'eqs', tex: '=', role: 'rel' },
                    { id: 'p4', tex: '4' },
                    { id: 'p6', tex: '+6', tone: 'amber' },
                ],
                caption: '跨过等号要变号，等号列保持对齐',
            },
        },
        {
            label: '3. 合并同类项',
            call: 'transform.merge',
            value: {
                groups: [
                    { ids: ['t3x', 'nx'], toId: 'l2x', tone: 'blue' },
                    { ids: ['p4', 'p6'], toId: 'r10', tone: 'teal' },
                ],
                historyTex: '3x-x=4+6',
                nextTokens: [
                    { id: 'l2x', tex: '2x', tone: 'teal' },
                    { id: 'eqs', tex: '=', role: 'rel' },
                    { id: 'r10', tex: '10', tone: 'teal' },
                ],
                caption: '合并得到 2x = 10',
            },
        },
        {
            label: '不等式除负数变号',
            call: 'transform.load',
            value: {
                title: '解不等式',
                badge: '除负数变号',
                history: ['7 - 2x > 13'],
                tokens: [
                    { id: 'cn2', tex: '-2', tone: 'amber' },
                    { id: 'ux', tex: 'x' },
                    { id: 'gt', tex: '>', role: 'rel' },
                    { id: 'r6', tex: '6', tone: 'blue' },
                ],
                caption: '两边同除以负数 -2',
            },
        },
        {
            label: '执行除负数',
            call: 'transform.divide',
            value: {
                coeffId: 'cn2',
                numId: 'r6',
                flipRel: { id: 'gt', toTex: '<', badge: '除负数变号' },
                historyTex: '-2x > 6',
                nextTokens: [
                    { id: 'ux', tex: 'x' },
                    { id: 'gt', tex: '<', role: 'rel', tone: 'amber' },
                    { id: 'qval', tex: String.raw `\frac{6}{-2}`, tone: 'teal' },
                ],
                caption: '不等号由 > 翻转为 <',
            },
        },
        {
            label: '切换单行模式 (single)',
            call: 'transform.load',
            value: {
                layout: 'single',
                badge: '单行模式',
            },
        },
        {
            label: '恢复竖排叠式 (stack)',
            call: 'transform.load',
            value: {
                layout: 'stack',
                badge: '竖排叠式',
            },
        },
        { label: '点亮首项', call: 'point.highlight', value: ['ux'] },
        { label: '清除高亮', call: 'point.clear' },
    ],
});
