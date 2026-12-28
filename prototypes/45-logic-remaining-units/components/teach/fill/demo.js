"use strict";
// The fill-in's demo page (demo.html lists the scripts it runs on).
{
    const beats = { item: 'beats', value: '3' };
    ComponentDemo.show({
        title: '填空 fill',
        about: '句子里的答题格，拍号的两个数字上下叠着；下面一排键：0 到 9、退格、下一格。点键或者在键盘上打字都能写，写满一格就跳到下一格。讲解里一格写满发出 answer.given。下面的按钮是工作流发来的命令。',
        component: 'fill',
        place: 'top',
        input: {
            shape: 'line',
            tag: '(b)',
            prompt: [
                { text: '这一段的拍号是' },
                {
                    stack: [
                        { id: 'top', size: 2, name: '拍号上面的数' },
                        { id: 'bottom', size: 2, name: '拍号下面的数' },
                    ],
                },
                { text: '，每小节有' },
                { field: { id: 'beats', size: 2, name: '拍数' } },
                { text: '拍。' },
            ],
        },
        commands: [
            { label: '写到拍数', call: 'answer.focus', value: 'beats' },
            { label: '演示写 3', call: 'answer.demo', value: beats },
            { label: '判对', call: 'answer.check', value: beats, context: {}, extra: true },
            { label: '判错', call: 'answer.check', value: beats, context: {}, extra: false },
            { label: '显示答案', call: 'answer.reveal', value: beats },
            { label: '点亮拍数', call: 'point.highlight', value: ['beats'] },
            { label: '只看拍号', call: 'point.spotlight', value: ['top', 'bottom'] },
            { label: '标上字母', call: 'point.label', value: { top: 'A', beats: 'B' } },
            { label: '清掉标记', call: 'point.clear' },
            { label: '锁住', call: 'answer.lock', value: true },
            { label: '解锁', call: 'answer.lock', value: false },
            { label: '擦掉拍数', call: 'answer.clear', value: { item: 'beats' } },
        ],
    });
}
