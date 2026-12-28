"use strict";
// The equation-system demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '方程组联立板 equation-system',
    about: '用于二元一次方程组加减消元、结构对齐与整体换元回代：支持左花括号联立、推演连线飞入、对应槽位高亮与解的印章。',
    component: 'equation-system',
    place: 'center',
    input: {
        title: '同构方程组整体换元',
        badge: '结构对齐',
        equations: [
            {
                id: 's1',
                tag: '①',
                parts: [
                    { tex: '3' },
                    { tex: 'u', slot: 'u1', group: 'a' },
                    { tex: '+ 2' },
                    { tex: 'v', slot: 'v1', group: 'b' },
                    { tex: '= 16' },
                ],
                note: '已知 $u=4, v=2$',
            },
            {
                id: 's2',
                tag: '②',
                parts: [
                    { tex: '3' },
                    { tex: '(a-1)', slot: 'a1', group: 'a' },
                    { tex: '+ 2' },
                    { tex: '(b+2)', slot: 'b1', group: 'b' },
                    { tex: '= 16' },
                ],
            },
        ],
        substitution: {
            title: '整体换元对应',
            pairs: [
                { id: 'r1', from: 'u', to: 'a-1', value: 4, result: 'a = 5', group: 'a', hidden: true },
                { id: 'r2', from: 'v', to: 'b+2', value: 2, result: 'b = 0', group: 'b', hidden: true },
            ],
        },
    },
    commands: [
        {
            label: '对齐位置',
            call: 'system.align',
            value: {
                links: [
                    { from: 'u1', to: 'a1', group: 'a', label: '同位' },
                    { from: 'v1', to: 'b1', group: 'b', label: '同位' },
                ],
            },
        },
        {
            label: '整体回代',
            call: 'system.substitute',
            value: { reveal: ['r1', 'r2'], fromSlot: 'u1' },
        },
        {
            label: '盖章亮解',
            call: 'system.verdict',
            value: { tex: 'a = 5,\\quad b = 0', keepIds: ['r1', 'r2'] },
        },
        { label: '重置', call: 'system.clear' },
    ],
});
