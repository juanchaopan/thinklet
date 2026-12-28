"use strict";
// The fact card's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '说明卡 fact-card',
    about: '一张说明卡：类别、名称和几行字段；一行可以是文字、一小段谱或者一条从 A0 到 C8 的音域。讲解里点一行，它亮一下、发出声音、显示它的注释，并发出 point.tap。工作流可以点亮、遮住、在旁边写一句说法判断对错，或者把一段旋律的音域放到音域条上看够不够得着。这张卡片是示例，不是书里的题。',
    component: 'fact-card',
    place: 'top',
    input: {
        entries: {
            horn: {
                head: '圆号',
                tag: '乐器',
                rows: [
                    { field: 'family', label: '哪一族', text: '铜管组', note: '用嘴唇振动发声' },
                    { field: 'clef', label: '谱号', text: '高音谱号，很低时用低音谱号' },
                    { field: 'transpose', label: '移调', text: 'F 调，比记谱低纯五度' },
                    { field: 'call', label: '一段号角', abc: "L:1/8\nK:F\nc2 f2 a2 !trill!c'2" },
                    { field: 'range', label: '音域', range: ['B1', 'F5'] },
                ],
            },
        },
        entry: 'horn',
        playable: true,
        caption: '示例卡片',
    },
    commands: [
        { label: '点亮谱号', call: 'point.highlight', value: ['clef'] },
        { label: '只看音域', call: 'point.spotlight', value: ['range'] },
        { label: '标上字母', call: 'point.label', value: { family: 'a', transpose: 'b' } },
        { label: '清掉指点', call: 'point.clear' },
        { label: '遮住名称和移调', call: 'mask.hide', value: ['head', 'transpose'] },
        { label: '揭开', call: 'mask.reveal', value: ['head', 'transpose'] },
        {
            label: '说法：属于木管组',
            call: 'claim.check',
            value: { field: 'family', text: '属于木管组', holds: false },
        },
        {
            label: '说法：要移调',
            call: 'claim.check',
            value: { field: 'transpose', text: '要移调', holds: true },
        },
        {
            label: '一段旋律 C3–A4',
            call: 'claim.check',
            value: { field: 'range', low: 'C3', high: 'A4' },
        },
        {
            label: '一段旋律 A1–G5',
            call: 'claim.check',
            value: { field: 'range', low: 'A1', high: 'G5' },
        },
        { label: '清掉说法', call: 'claim.clear' },
    ],
});
