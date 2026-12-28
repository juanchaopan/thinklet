"use strict";
// The scale ladder's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '音级梯 scale-ladder',
    about: '把一条音阶排成一架音级梯：每一级的高低按半音画，全音和半音一眼看得出；左边标级数，右边写音级名称或立起和弦柱。讲解里点一级会亮起来并用钢琴弹出来，并发出 point.tap；方向键上下走。工作流可以标出全音半音、逐级数上去、遮住和掀开音名、换成别的调或小调形式、立起和弦柱、射光找和弦、标出转位，或者弹一遍音阶和和弦。这条音阶是示例，不是书里的题。',
    component: 'scale-ladder',
    place: 'top',
    input: {
        tonic: 'Eb',
        scale: 'major',
        chords: [1, 2, 4, 5],
        words: { root: '根音', third: '三音', fifth: '五音' },
        playable: true,
        caption: '示例音级梯',
    },
    commands: [
        { label: '标全音半音', call: 'point.steps', value: true },
        { label: '从第 1 级数到第 5 级', call: 'count.run', value: { from: 1, to: 5 } },
        { label: '遮住第 6、7 级音名', call: 'mask.hide', value: { name: [6, 7] } },
        { label: '掀开第 6、7 级音名', call: 'mask.reveal', value: { name: [6, 7] } },
        { label: '标上 X、Y', call: 'point.label', value: { 6: 'X', 7: 'Y' } },
        { label: '聚光第 5 到 8 级', call: 'point.spotlight', value: [5, 6, 7, 8] },
        { label: '换成 C 和声小调', call: 'set.key', value: { tonic: 'C', scale: 'harmonic minor' } },
        { label: '换回降 E 大调', call: 'set.key', value: { tonic: 'Eb', scale: 'major' } },
        { label: '立起 I、II、IV、V 柱', call: 'chord.stand', value: [1, 2, 4, 5] },
        { label: '射光找含 1、3 级的和弦', call: 'chord.match', value: [1, 3] },
        { label: '标出 I 第一转位 Ib', call: 'chord.bass', value: { chord: 1, at: 3 } },
        { label: '依次弹 V → I', call: 'chord.play', value: [5, 1] },
        { label: '弹一遍音阶', call: 'play.run' },
        { label: '停', call: 'play.stop' },
        { label: '清掉指点', call: 'point.clear' },
    ],
});
