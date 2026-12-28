"use strict";
// The beat grid's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '节拍格 beat-grid',
    about: '一小节节奏按时间比例排开：每个音或休止符站在它开始的地方，下面一条色带有多长就响多久，底下是按拍子分格的木尺。讲解里点一个音，它亮一下、按实际时值弹出来，并发出 point.tap；点木尺发出那一拍；方向键在音之间走。工作流可以先打问号再给出拍号、把尺子再细分、一格一格数、点亮音、在音上写字、聚光几个音、换成另一小节，或者带着拍点播放。这小节是示例，不是书里的题。',
    component: 'beat-grid',
    place: 'top',
    input: {
        abc: 'L:1/16\nK:C\nB4 B2B2 (3B2B2B2 z2B2 |',
        meter: '?',
        playable: true,
        caption: '示例小节',
    },
    commands: [
        { label: '给出拍号 4/4', call: 'meter.show', value: '4/4' },
        { label: '换成 12/16', call: 'meter.show', value: '12/16' },
        { label: '换成 7/8，按 3+2+2 分', call: 'meter.show', value: { sig: '7/8', group: [3, 2, 2] } },
        { label: '尺上标出每个十六分音符', call: 'meter.subdivide', value: '1/16' },
        { label: '一个一个数八分音符', call: 'count.run', value: '1/8' },
        { label: '点亮第 2、3 个音', call: 'point.highlight', value: { notes: [1, 2] } },
        {
            label: '写上 1、2',
            call: 'point.label',
            value: [
                { notes: [0], label: '1' },
                { notes: [3], label: '2' },
            ],
        },
        { label: '聚光三连音', call: 'point.spotlight', value: { notes: [3, 5] } },
        { label: '清掉指点', call: 'point.clear' },
        { label: '换成另一小节', call: 'set', value: 'L:1/8\nK:G\nd3 c B2 |' },
        { label: '播放', call: 'play.run' },
        { label: '停', call: 'play.stop' },
    ],
});
