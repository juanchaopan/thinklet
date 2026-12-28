"use strict";
// The statement's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '句子条 statement',
    about: '题目上编了号的几句话，每句下面是试卷原来的英文。句子里标出来的词，工作流指到时用紫色点亮，或者从左往右画一道下划线。点一个标出来的词或一句话，发出 point.tap。',
    component: 'statement',
    place: 'top',
    input: {
        lines: [
            {
                tag: '1',
                parts: [
                    { text: '这一段由' },
                    { text: '弦乐组', mark: 'strings', as: 'glow' },
                    { text: '开始演奏。' },
                ],
                gloss: 'The passage begins in the strings.',
            },
            {
                tag: '2',
                parts: [
                    { text: '旋律在第 3 小节转到' },
                    { text: '降 B 大调', mark: 'key', as: 'line' },
                    { text: '。' },
                ],
                gloss: 'The melody moves to B♭ major in bar 3.',
            },
        ],
    },
    commands: [
        { label: '点亮弦乐组', call: 'point.highlight', value: ['strings'] },
        { label: '画出调名', call: 'point.highlight', value: ['key'] },
        { label: '两个都指', call: 'point.highlight', value: ['strings', 'key'] },
        { label: '清掉', call: 'point.clear' },
        { label: '调名的位置', call: 'positions.rect', value: 'key' },
    ],
});
