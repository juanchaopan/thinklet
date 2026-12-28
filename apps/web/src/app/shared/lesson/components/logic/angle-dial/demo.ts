// The angle-dial demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
  title: '动态角与旋转仪表板 angle-dial',
  about:
    '用于六十进制角度竖式与退位换算、旋转射线边界折返与联动角平分线、方位角罗盘、时钟双针追及以及双三角板旋转重叠推演。',
  component: 'angle-dial',
  place: 'center',
  input: {
    kind: 'rays',
    title: '旋转射线与联动角平分线',
    badge: '双平分线不变角',
    protractor: 'semi',
    rays: [
      { id: 'OA', deg: 0, label: '$OA$', tone: 'ink', fixed: true },
      { id: 'OC', deg: 180, label: '$OC$', tone: 'ink', fixed: true },
      {
        id: 'OB',
        deg: 50,
        startDeg: 50,
        omega: 10,
        bounds: [15, 165],
        label: '$OB$',
        tone: 'blue',
      },
    ],
    bisectors: [
      { id: 'OM', fromRay: 'OA', toRay: 'OB', ratio: 0.5, label: '$OM$', tone: 'teal' },
      { id: 'ON', fromRay: 'OB', toRay: 'OC', ratio: 0.5, label: '$ON$', tone: 'amber' },
    ],
    angles: [
      {
        id: 'ang-mon',
        fromRay: 'OM',
        toRay: 'ON',
        radius: 64,
        label: '$\\angle MON = 90^\\circ$',
        tone: 'good',
      },
    ],
    caption: '射线 $OB$ 在 $OA$ 与 $OC$ 间摆动，$\\angle MON$ 恒为 $90^\\circ$',
  },
  commands: [
    {
      label: '射线旋转与折返定格',
      call: 'dial.rotate',
      value: {
        tStart: 0,
        tEnd: 14,
        showTimer: true,
        freezes: [{ id: 'f1', t: 7, rayIds: ['OB'], label: '$t=7\\text{ s}$', tone: 'amber' }],
        caption: '观察双角平分线夹角在边界折返时保持不变',
      },
    },
    {
      label: '六十进制借位减法',
      call: 'dial.dmsStep',
      value: {
        title: '度分秒退位减法',
        badge: '六十进制',
        dmsMode: 'op',
        operator: '-',
        rows: [
          { id: 'r0', deg: 90, min: 0, sec: 0, tone: 'blue' },
          { id: 'r1', deg: 34, min: 25, sec: 0, tone: 'teal' },
        ],
        action: 'borrow',
        rowIndex: 0,
        from: 'deg',
        to: 'min',
        caption: "借 $1^\\circ = 60'$ 到分列再相减",
      },
    },
    {
      label: '方位角罗盘夹角',
      call: 'dial.rotate',
      value: {
        kind: 'compass',
        title: '航海方位角罗盘',
        badge: '方位角',
        vectors: [
          { id: 'OA', from: 'N', toward: 'E', deg: 35, label: '$OA$', tone: 'blue' },
          { id: 'OB', from: 'S', toward: 'E', deg: 25, label: '$OB$', tone: 'teal' },
        ],
        angles: [
          {
            id: 'aob',
            fromVector: 'OA',
            toVector: 'OB',
            radius: 58,
            label: '$120^\\circ$',
            tone: 'good',
          },
        ],
        caption:
          '北偏东 $35^\\circ$ 与南偏东 $25^\\circ$ 夹角为 $180^\\circ - 35^\\circ - 25^\\circ = 120^\\circ$',
      },
    },
    {
      label: '时钟双针追及定格',
      call: 'dial.rotate',
      value: {
        kind: 'clock',
        title: '4 点后首次与二次成直角',
        badge: '时钟追及',
        timeMin: 240,
        fromMin: 240,
        toMin: 280,
        showClockReadout: true,
        showSpeeds: true,
        freezes: [
          { id: 'c1', atMin: 245.45, label: '追前 $90^\\circ$', tone: 'teal' },
          { id: 'c2', atMin: 278.18, label: '追后 $90^\\circ$', tone: 'amber' },
        ],
        caption: '分针每分钟追近 $5.5^\\circ$，追前追后各成一次直角',
      },
    },
    {
      label: '双三角板旋转重叠',
      call: 'dial.rotate',
      value: {
        kind: 'setSquare',
        title: '直角三角板共顶点旋转',
        badge: '重叠互补',
        squares: [
          { id: 'sq1', variant: '45-45-90', corner: 90, deg: 10, label: '板 1', tone: 'blue' },
          { id: 'sq2', variant: '30-60-90', corner: 90, deg: 55, label: '板 2', tone: 'teal' },
        ],
        angles: [
          {
            id: 'ang-ov',
            role: 'overlap',
            radius: 52,
            label: '重叠 ${deg}^\\circ$',
            tone: 'amber',
          },
          {
            id: 'ang-tot',
            role: 'total',
            radius: 92,
            label: '总张角 ${deg}^\\circ$',
            tone: 'good',
          },
        ],
        squareId: 'sq2',
        fromDeg: 35,
        toDeg: 75,
        caption: '总张角与重叠角之和恒为 $90^\\circ + 90^\\circ = 180^\\circ$',
      },
    },
  ],
});
