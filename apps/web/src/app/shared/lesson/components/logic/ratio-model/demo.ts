// The ratio-model demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
  title: '比例条与烧杯浓度板 ratio-model',
  about:
    '用于连比公共项桥接、设 k 法、单位“1”百分数增减、反比例联动条，以及物理烧杯加溶质/加水稀释/双杯混合与浓度防剧透建模。',
  component: 'ratio-model',
  place: 'center',
  input: {
    kind: 'bars',
    pairs: {
      pairALabel: '比 ①',
      pairBLabel: '比 ②',
      sharedId: 'B',
      sharedLabel: '乙',
      pairA: [
        { id: 'A', label: '甲', parts: 3, tone: 'blue' },
        { id: 'B', label: '乙', parts: 4, tone: 'amber' },
      ],
      pairB: [
        { id: 'B2', label: '乙', parts: 6, tone: 'amber' },
        { id: 'C', label: '丙', parts: 5, tone: 'teal' },
      ],
    },
  },
  commands: [
    {
      label: '通分桥接合并',
      call: 'ratio.bridge',
      value: { duration: 1750 },
    },
    {
      label: '设 k 法贴片',
      call: 'ratio.tagK',
      value: { symbol: 'k', sumLabel: '$31k$' },
    },
    {
      label: '涨价 +25%',
      call: 'ratio.scaleBar',
      value: {
        mode: 'percent',
        unitLabel: '$100\\%$',
        deltaPercent: 25,
        bars: [
          { id: 'base', label: '原价', parts: 100, percent: 100, tone: 'blue', role: 'base' },
          { id: 'target', label: '现价', parts: 100, percent: 100, tone: 'teal', role: 'target' },
        ],
      },
    },
    {
      label: '降价 -20%',
      call: 'ratio.scaleBar',
      value: { mode: 'percent', deltaPercent: -20 },
    },
    {
      label: '反比例 速度×1.5',
      call: 'ratio.scaleBar',
      value: {
        mode: 'inverse',
        factor: 1.5,
        inverseProductLabel: '$v \\times t = 24$',
        bars: [
          { id: 'speed', label: '速度 $v$', parts: 4, baseParts: 4, tone: 'blue', role: 'direct' },
          { id: 'time', label: '时间 $t$', parts: 6, baseParts: 6, tone: 'amber', role: 'inverse' },
        ],
      },
    },
    {
      label: '加糖 +30g',
      call: 'ratio.pour',
      value: {
        action: 'addSolute',
        beakerId: 'cup',
        amount: 30,
        hidePercent: true,
        soluteName: '糖',
        solventName: '水',
        solutionName: '糖水',
        unit: 'g',
        beakers: [{ id: 'cup', label: '糖水杯', solute: 24, total: 120, capacity: 220 }],
      },
    },
    {
      label: '加水稀释 +50g',
      call: 'ratio.pour',
      value: { action: 'addSolvent', beakerId: 'cup', amount: 50 },
    },
    {
      label: '双杯倒入混合',
      call: 'ratio.pour',
      value: {
        action: 'mix',
        fromIds: ['A', 'B'],
        toId: 'mix',
        hidePercent: true,
        soluteName: '盐',
        solventName: '水',
        solutionName: '盐水',
        unit: 'g',
        beakers: [
          { id: 'A', label: 'A 杯', solute: 18, total: 120, capacity: 160, tone: 'blue' },
          { id: 'B', label: 'B 杯', solute: 32, total: 80, capacity: 160, tone: 'teal' },
          { id: 'mix', label: '混合杯', solute: 0, total: 0, capacity: 240, tone: 'amber' },
        ],
      },
    },
    {
      label: '揭晓浓度 %',
      call: 'ratio.set',
      value: { hidePercent: false },
    },
  ],
});
