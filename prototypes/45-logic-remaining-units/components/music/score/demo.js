"use strict";
// The score's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '五线谱 score',
    about: '一张印出来的谱：讲解里点一个音，它亮一下、用钢琴弹出来（颤音、回音、倚音照实际弹法弹），并发出 point.tap；方向键在音之间走，回车听这个音。右上角的按钮播放整段，亮光跟着音走。工作流可以只画几个声部和几小节、聚光一个小节、点亮音和调号、在音上写字、数两个音之间的线和间，或者播放其中几小节。练习里谱不出声，点音只有按下的声音。这段谱是示例，不是书里的题。',
    component: 'score',
    place: 'top',
    input: {
        abc: [
            'X:1',
            'M:3/4',
            'L:1/8',
            'Q:1/4=84',
            '%%score {RH | LH}',
            'V:RH clef=treble',
            'V:LH clef=bass',
            'K:G',
            '[V:RH] G2 B2 d2 | !trill!c4 B2 | {/B}A2 G2 F2 | G4 z2 | e2 d2 c2 | !turn!B4 A2 | G6 |]',
            '[V:LH] G,,6 | A,,6 | D,6 | G,,4 z2 | C,2 E,2 G,2 | D,6 | G,,6 |]',
        ].join('\n'),
        playable: true,
        barNumbers: true,
        brackets: [
            { bar: 4, label: 1 },
            { from: { bar: 5, chord: 0 }, to: { bar: 5, chord: 2 }, label: 2, above: true },
        ],
        caption: '示例谱',
    },
    commands: [
        { label: '播放整段', call: 'play.run' },
        { label: '播放第 2–3 小节', call: 'play.run', value: { bars: [2, 3] } },
        { label: '停', call: 'play.stop' },
        { label: '只看右手第 1–2 小节', call: 'point.focus', value: { voices: ['RH'], bars: [1, 2] } },
        { label: '画回整张谱', call: 'point.focus' },
        { label: '聚光第 2 小节', call: 'point.spotlight', value: { bar: 2 } },
        {
            label: '点亮第 1 小节第 3 个音',
            call: 'point.highlight',
            value: { bar: 1, voice: 'RH', notes: [2] },
        },
        { label: '点亮第 5 小节第 1 个和弦', call: 'point.highlight', value: { bar: 5, chord: 0 } },
        {
            label: '点亮调号',
            call: 'point.highlight',
            value: { bar: 1, voice: 'RH', notes: [0], key: true },
        },
        {
            label: '写上 A、B',
            call: 'point.label',
            value: [
                { bar: 1, voice: 'RH', notes: [0], label: 'A' },
                { bar: 5, voice: 'RH', notes: [0], label: 'B' },
            ],
        },
        {
            label: '数第 1 小节两个音之间的线和间',
            call: 'count.run',
            value: { bar: 1, voice: 'RH', notes: [0, 2] },
        },
        { label: '清掉指点', call: 'point.clear' },
    ],
});
