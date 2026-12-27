// The expr-canvas demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
  title: '算式变形画布 expr-canvas',
  about:
    '单行动态算式、等式与不等式画布：支持拆项、提公因数、移项飞越变号、合并同类项、相反项抵消、分配律展开与系数作除数（含除负数变号），点击任意一项发出 expr.tap。',
  component: 'expr-canvas',
  place: 'center',
  input: {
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
  },
  commands: [
    {
      label: '分配律展开',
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
      },
    },
    {
      label: '移项变号',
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
      },
    },
    {
      label: '合并同类项',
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
      },
    },
    {
      label: '不等式除负数变号',
      call: 'transform.load',
      value: {
        history: ['7 - 2x > 13'],
        tokens: [
          { id: 'cn2', tex: '-2', tone: 'amber' },
          { id: 'ux', tex: 'x' },
          { id: 'gt', tex: '>', role: 'rel' },
          { id: 'r6', tex: '6', tone: 'blue' },
        ],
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
          { id: 'qval', tex: String.raw`\frac{6}{-2}`, tone: 'teal' },
        ],
      },
    },
    { label: '点亮首项', call: 'point.highlight', value: ['ux'] },
    { label: '清除高亮', call: 'point.clear' },
  ],
});
