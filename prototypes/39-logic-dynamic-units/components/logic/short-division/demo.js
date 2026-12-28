"use strict";
// The short-division demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '短除梯子 short-division',
    about: '支持两数短除、三数短除（除不动原样照抄虚线箭头）与字母模型短除，逐层下落展开并标出最大公因数、L 形最小公倍数和底商互质检验。',
    component: 'short-division',
    place: 'center',
    input: {
        headers: ['甲数', '乙数', '丙数'],
        rows: [
            { id: 's1', divisor: '2', values: ['18', '24', '30'], note: '三数同除 2' },
            { id: 's2', divisor: '3', values: ['9', '12', '15'], note: '三数同除 3' },
        ],
        bottom: ['3', '4', '5'],
        progressive: true,
    },
    commands: [
        { label: '下一步落层', call: 'ladder.step' },
        {
            label: '亮最大公因数',
            call: 'ladder.gcd',
            value: { formula: String.raw `最大公因数 $= 2 \times 3 = 6$` },
        },
        {
            label: 'L 形亮最小公倍数',
            call: 'ladder.lcm',
            value: { formula: String.raw `最小公倍数 $= 2 \times 3 \times 3 \times 4 \times 5 = 360$` },
        },
        {
            label: '检验两两互质',
            call: 'ladder.coprime',
            value: { ok: true, label: '✓ 两两互质' },
        },
        { label: '聚光除数', call: 'point.spotlight', value: ['s1-div', 's2-div'] },
        { label: '清除', call: 'point.clear' },
    ],
});
