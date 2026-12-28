"use strict";
// The circle of fifths' demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '五度圈 circle-of-fifths',
    about: '纸上一只木框的五度圈转盘：外圈是大调，内圈是关系小调，木框上刻着升降号个数，正中间的小圆牌用短谱画着当前调的调号。工作流可以一步一步走五度圈、框出一对关系大小调、遮住和掀开调名或调号、贴上标号、聚光，或换中间短谱的谱号。讲解里点调名或用方向键移动会弹主和弦并发出 point.tap。',
    component: 'circle-of-fifths',
    place: 'top',
    input: {
        key: 'C',
        clef: 'treble',
        playable: true,
        words: {
            major: '大调',
            minor: '关系小调',
            none: '没有升降号',
            sharps: '{n} 个升号',
            flats: '{n} 个降号',
        },
        caption: '示例五度圈',
    },
    commands: [
        { label: '从 C 走到 A 大调', call: 'count.run', value: { from: 'C', to: 'A' } },
        { label: '框出降 E 大调与 c 小调', call: 'point.highlight', value: { pair: 'Eb' } },
        { label: '聚光 D 大调与 b 小调', call: 'point.spotlight', value: ['D', 'b'] },
        { label: '取消聚光', call: 'point.spotlight', value: null },
        { label: '贴 A、B、C 标号', call: 'point.label', value: { G: 'A', e: 'B', Db: 'C' } },
        { label: '遮住小调和个数', call: 'mask.hide', value: ['minor', 'counts'] },
        { label: '掀开小调和个数', call: 'mask.reveal', value: ['minor', 'counts'] },
        { label: '换成低音谱号', call: 'set.clef', value: 'bass' },
        { label: '换成中音谱号', call: 'set.clef', value: 'alto' },
        { label: '换回高音谱号', call: 'set.clef', value: 'treble' },
        { label: '清掉指点', call: 'point.clear' },
    ],
});
