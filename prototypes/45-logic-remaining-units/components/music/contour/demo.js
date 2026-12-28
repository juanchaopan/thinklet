"use strict";
// The contour's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '走向图 contour',
    about: '一条带纹理的纸条，把几个音画成走向线：横着按时值排，竖着一个字母一行，虚线标出参照的音。工作流可以先标出参照行、把音一个一个落下来连成紫线并弹一遍、亮起离开参照行的音并写字、在下面铺上琥珀色样子线，或者按原速再弹一遍。讲解里点一个音会用钢琴弹出它并发出 point.tap，方向键在音之间走。这组音和样子线都是示例，不是书里的题。',
    component: 'contour',
    place: 'top',
    input: {
        main: 'G4',
        grid: 0.25,
        notes: [
            { pitch: 'A4', len: 0.25 },
            { pitch: 'G4', len: 0.25 },
            { pitch: 'F#4', len: 0.25 },
            { pitch: 'G4', len: 0.25 },
        ],
        shapes: {
            upper: {
                name: '上折的样子',
                steps: [
                    [0, 1],
                    [1, 1],
                    [0, 6],
                ],
            },
            around: {
                name: '绕一圈的样子',
                steps: [
                    [1, 1],
                    [0, 1],
                    [-1, 1],
                    [0, 1],
                ],
            },
            shake: {
                name: '来回震动的样子',
                steps: [
                    [1, 1],
                    [0, 1],
                    [1, 1],
                    [0, 1],
                    [1, 1],
                    [0, 1],
                ],
            },
        },
    },
    commands: [
        { label: '标出本音 G', call: 'point.label', value: { line: '本音 G' } },
        { label: '画走向', call: 'trace.draw', value: true },
        { label: '写上“上”“下”', call: 'point.label', value: { 0: '上', 2: '下' } },
        { label: '亮起绕出去的音', call: 'point.highlight', value: [0, 2] },
        { label: '铺上“上折的样子”', call: 'trace.ghost', value: 'upper' },
        { label: '铺上“绕一圈的样子”', call: 'trace.ghost', value: 'around' },
        { label: '撤掉样子线', call: 'trace.ghost', value: null },
        { label: '按原速弹一遍', call: 'play.run', value: true },
        { label: '停', call: 'play.stop' },
        { label: '清掉指点', call: 'point.clear' },
    ],
});
