"use strict";
// The case-tree demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '分情况与检验树 case-tree',
    about: '用于分类讨论与候选解逐个检验：支持平滑展开分支与 SVG 连线、标记成立或矛盾分支、逐个筛选候选值并汇总结论。',
    component: 'case-tree',
    place: 'center',
    input: {
        title: '非负数之和为零',
        badge: '分类讨论',
        root: '$|x - 3| + (y + 2)^2 = 0$',
        branches: [
            {
                id: 'z1',
                cond: '$|x - 3| \\ge 0$',
                body: '$|x - 3| = 0$',
                keepLabel: '必为 0',
                hidden: true,
            },
            {
                id: 'z2',
                cond: '$(y + 2)^2 \\ge 0$',
                body: '$(y + 2)^2 = 0$',
                keepLabel: '必为 0',
                hidden: true,
            },
            {
                id: 'z3',
                cond: '若有一项 $> 0$',
                body: '另一项须 $< 0$',
                dropLabel: '不可能',
                hidden: true,
            },
        ],
    },
    commands: [
        {
            label: '展开三支',
            call: 'branch.open',
            value: { ids: ['z1', 'z2', 'z3'], caption: '利用绝对值与平方的非负性分类' },
        },
        { label: '标出必为 0', call: 'branch.keep', value: { ids: ['z1', 'z2'] } },
        { label: '标出矛盾支', call: 'branch.dismiss', value: { ids: ['z3'] } },
        { label: '亮出总结论', call: 'branch.summary', value: { text: '$x = 3$，$y = -2$' } },
        {
            label: '候选因数筛选',
            call: 'branch.load',
            value: {
                title: '正因数检验',
                root: '$(k - 1)x = 8$（$k > 3$）',
                branches: [
                    {
                        id: 'fac',
                        cond: '$k - 1$ 取 $8$ 的正因数',
                        body: '$k - 1 \\in \\{1, 2, 4, 8\\}$',
                        roots: [
                            { id: 'k2', label: '$k = 2$', hidden: true },
                            { id: 'k3', label: '$k = 3$', hidden: true },
                            { id: 'k5', label: '$k = 5$', hidden: true },
                            { id: 'k9', label: '$k = 9$', hidden: true },
                        ],
                    },
                ],
            },
        },
        {
            label: '划假留真',
            call: 'branch.test',
            value: { reveal: ['k2', 'k3', 'k5', 'k9'], keep: ['k5', 'k9'], dismiss: ['k2', 'k3'] },
        },
        { label: '清除标注', call: 'point.clear' },
    ],
});
