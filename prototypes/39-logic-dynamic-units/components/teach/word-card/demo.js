"use strict";
// The word card's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '词卡 word-card',
    about: '一排词卡，一个词一张。工作流可以把一个词切成几部分，写出每部分从哪个词来、是什么意思；也可以把它和另一种语言里的同源词对起来，不一样的部分亮起来；还可以点亮词尾、盖上语言的印章，或者只留一张卡在前面。点一张卡或它的一部分，发出 point.tap。这些词是示例，不是书里的题。',
    component: 'word-card',
    place: 'top',
    input: {
        words: [
            {
                id: 'a',
                tag: '(a)',
                text: 'crescendo',
                parts: [
                    { text: 'cresc', from: 'crescere', gloss: '长大' },
                    { text: 'endo', gloss: '正在' },
                ],
            },
            {
                id: 'b',
                tag: '(b)',
                text: 'lent',
                kin: { parts: ['lento'], note: '法语里少了词尾' },
            },
        ],
    },
    commands: [
        { label: '切开 (a)', call: 'word.split', value: 'a' },
        { label: '对上 (b) 的同源词', call: 'word.kin', value: 'b' },
        { label: '点亮 (a) 的词尾', call: 'point.highlight', value: [{ id: 'a', at: 'endo' }] },
        { label: '盖上语言', call: 'point.label', value: { a: '意大利语', b: '法语' } },
        { label: '只看 (b)', call: 'point.spotlight', value: 'b' },
        { label: '清掉指点', call: 'point.clear' },
    ],
});
