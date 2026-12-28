"use strict";
// The conclusion board's demo page (demo.html lists the scripts it runs on).
{
    const part = 'parts.0.conclusions';
    /** Where the demo's conclusions are reached on screen, for the ones that fly in. */
    const from = { left: 120, top: 260, width: 160, height: 60 };
    ComponentDemo.show({
        title: '结论板 conclusion-stack',
        about: '讲题时一步步得出的结论排在一块深色玻璃上。先留出下一条的虚线框，再把它推上来：带着来处时从那里飞进虚线框，不带时在原地显出来。由别的结论得出的那条，上边挂着那几步的编号，在焦点上时有线连过去。点一条结论，发出 go.origin，讲题回到开始推它的那一幕。这些结论是示例，不是书里的题。',
        component: 'conclusion-stack',
        place: 'top',
        input: {
            items: {
                [`${part}.unit`]: { parts: [{ text: '按八分音符数' }] },
                [`${part}.count`]: { parts: [{ text: '一小节有 6 个八分音符' }] },
                [`${part}.group`]: { parts: [{ text: '三个一组' }, { op: '→' }, { text: '复拍子' }] },
                [`${part}.answer`]: {
                    parts: [{ abc: 'M:6/8\nx' }, { op: '=' }, { term: 'six-eight' }, { gloss: 'compound' }],
                    from: ['count', 'group'],
                    final: true,
                },
            },
        },
        commands: [
            { label: '留出第 1 条', call: 'conclude.expect', context: { ref: `${part}.unit` } },
            { label: '推上第 1 条（原地）', call: 'conclude.push', context: { ref: `${part}.unit` } },
            {
                label: '推上第 2 条（飞来）',
                call: 'conclude.push',
                context: { ref: `${part}.count`, from },
            },
            { label: '留出答案', call: 'conclude.expect', context: { ref: `${part}.answer` } },
            {
                label: '直接摆成前三条',
                call: 'conclude.set',
                value: [`${part}.unit`, `${part}.count`, `${part}.group`],
            },
            {
                label: '推上答案（飞来）',
                call: 'conclude.push',
                context: { ref: `${part}.answer`, from },
            },
            { label: '亮起第 2 条', call: 'point.highlight', value: [`${part}.count`] },
            { label: '只看答案', call: 'point.spotlight', value: [`${part}.answer`] },
            { label: '清掉指点', call: 'point.clear' },
            { label: '遮住答案', call: 'mask.hide', value: [`${part}.answer`] },
            { label: '揭开答案', call: 'mask.reveal', value: [`${part}.answer`] },
            { label: '答案的位置', call: 'positions.rect', value: `${part}.answer` },
            { label: '清空（换小题）', call: 'conclude.set', value: [] },
        ],
    });
}
