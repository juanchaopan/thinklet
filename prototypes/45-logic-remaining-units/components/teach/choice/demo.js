"use strict";
// The choice's demo page (demo.html lists the scripts it runs on).
{
    const picked = { item: null, value: 'b' };
    ComponentDemo.show({
        title: '选项 choice',
        about: '一列带勾选框的选项：文字、术语、一小段五线谱、拍号、一个一个写出来的调号。点一个选项打勾（讲解里有音符的选项会弹出来），发出 answer.given；排除的选项划上红线，不能再勾。下面的按钮是工作流发来的命令。',
        component: 'choice',
        place: 'center',
        input: {
            shape: 'list',
            tag: '(a)',
            prompt: [{ text: '哪一个是' }, { term: 'D major' }, { text: '的调号？' }],
            options: [
                { id: 'a', parts: [{ text: '两个升号' }, { term: 'two sharps' }] },
                { id: 'b', parts: [{ abc: 'K:C clef=treble\n^f ^c', signs: true }], name: '升 F、升 C' },
                { id: 'c', parts: [{ abc: 'M:3/4\nK:C\nx' }], name: '四三拍' },
                { id: 'd', parts: [{ abc: 'K:D\nD F A d' }], name: 'D 大调主和弦的音' },
            ],
        },
        commands: [
            { label: '点亮 B', call: 'point.highlight', value: ['b'] },
            { label: '只看 C', call: 'point.spotlight', value: ['c'] },
            { label: '标上字母', call: 'point.label', value: { a: 'A', b: 'B', c: 'C', d: 'D' } },
            { label: '清掉标记', call: 'point.clear' },
            { label: '排除 D', call: 'strike', value: ['d'] },
            { label: '演示选 B', call: 'answer.demo', value: picked },
            { label: '判对', call: 'answer.check', value: picked, context: {}, extra: true },
            { label: '判错', call: 'answer.check', value: picked, context: {}, extra: false },
            { label: '显示答案', call: 'answer.reveal', value: { item: null, value: 'a' } },
            { label: '锁住', call: 'answer.lock', value: true },
            { label: '解锁', call: 'answer.lock', value: false },
            { label: '擦掉', call: 'answer.clear', value: { item: null } },
        ],
    });
}
