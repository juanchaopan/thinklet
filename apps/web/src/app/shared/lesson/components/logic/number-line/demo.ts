// The number-line demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
  title: '动态数轴与区间推演板 number-line',
  about:
    '用于符号数轴、距离和滑动、零点分区、不等式区间端点验证、动点多解定格、3D 对折、多边形滚动周期以及点/区间交互作答。',
  component: 'number-line',
  place: 'center',
  input: {
    title: '绝对值距离和',
    badge: '距离滑动',
    min: -4,
    max: 6,
    step: 1,
    caption: '拖动或滑动观察距离和的变化规律',
  },
  commands: [
    {
      label: '距离和滑动',
      call: 'axis.slide',
      value: {
        targets: [
          { at: -1, label: '-1', tone: 'blue' },
          { at: 3, label: '3', tone: 'teal' },
        ],
        from: -3.5,
        to: 5.5,
        pauseAt: 1,
        expr: '$|x+1|+|x-3|$',
        caption: '在 $[-1, 3]$ 上平底谷取得最小值 $4$',
      },
    },
    {
      label: '零点分段',
      call: 'axis.zones',
      value: {
        min: -5,
        max: 6,
        step: 1,
        cuts: [
          { at: -2, label: 'x = -2', tone: 'amber' },
          { at: 3, label: 'x = 3', tone: 'teal' },
        ],
        regions: [
          {
            from: '-inf',
            to: -2,
            label: '左区 x < -2',
            tone: 'amber',
            signs: [
              { expr: 'x+2', sign: '-' },
              { expr: 'x-3', sign: '-' },
            ],
          },
          {
            from: -2,
            to: 3,
            label: '中区 -2 ≤ x ≤ 3',
            tone: 'blue',
            signs: [
              { expr: 'x+2', sign: '+' },
              { expr: 'x-3', sign: '-' },
            ],
          },
          {
            from: 3,
            to: '+inf',
            label: '右区 x > 3',
            tone: 'teal',
            signs: [
              { expr: 'x+2', sign: '+' },
              { expr: 'x-3', sign: '+' },
            ],
          },
        ],
        caption: '两个零点把数轴切分为三个区间',
      },
    },
    {
      label: '边界滑动验证',
      call: 'axis.interval',
      value: {
        min: -2,
        max: 6,
        step: 1,
        intervals: [
          { id: 'lo', from: 0, to: '+inf', fromOpen: true, label: 'x > 0', tone: 'blue' },
        ],
        boundary: {
          fromAt: 2.2,
          toAt: 4,
          fixedFrom: 0,
          fixedFromOpen: true,
          open: true,
          openAtEnd: false,
          label: 'a',
          tone: 'amber',
        },
        caption: '观察右端点 $a$ 从空心到实心时整数解个数变化',
      },
    },
    {
      label: '数轴 3D 对折',
      call: 'axis.fold',
      value: {
        min: -6,
        max: 8,
        step: 1,
        center: 1,
        pairs: [{ id: 'p1', left: -3, right: 5, leftLabel: '-3', rightLabel: '5', tone: 'blue' }],
        caption: '沿折痕 $c = 1$ 对折，$-3$ 与 $5$ 完全重合',
      },
    },
    {
      label: '正方形滚动',
      call: 'axis.roll',
      value: {
        min: -1,
        max: 6,
        step: 1,
        shape: 'square',
        vertices: ['A', 'B', 'C', 'D'],
        startAt: 0,
        steps: 4,
        caption: '每滚 $4$ 步回到同一顶点，$T = 4$',
      },
    },
    {
      label: '标点作答模式',
      call: 'answer.wait',
      value: {
        min: -4,
        max: 4,
        step: 1,
        answerMode: 'points',
        multi: true,
        prompt: '请点击数轴标出 $|x| = 2$ 的所有解：',
      },
    },
  ],
});
