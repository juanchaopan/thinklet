"use strict";
// The part card's demo page (demo.html lists the scripts it runs on). On
// the page each stage holds its own layer, so the card covers its stage
// only; on a lesson's stage it covers the screen.
ComponentDemo.show({
    title: '小题卡 part-card',
    about: '练习的每个小题怎么样：做对了绿色带勾，做错了玫瑰色带叉，没做只有玻璃。点一个小题发出 card.pick，点外面或按 Esc 发出 card.close；网络断了时说“连上以后就交上”，按“再试一次”发出 card.retry。',
    component: 'part-card',
    input: { no: 3, title: '练习 1：音符的时值' },
    place: 'center',
    commands: [
        {
            label: '四个小题',
            call: 'card.show',
            value: {
                items: [
                    { label: '(a)', state: 'right' },
                    { label: '(b)', state: 'wrong' },
                    { label: '(c)', state: 'none' },
                    { label: '(d)', state: 'right' },
                ],
            },
        },
        {
            label: '八个小题',
            call: 'card.show',
            value: {
                items: ['(a)', '(b)', '(c)', '(d)', '(e)', '(f)', '(g)', '(h)'].map((label, index) => ({
                    label,
                    state: index % 3 === 0 ? 'wrong' : 'right',
                })),
            },
        },
        { label: '一个小题', call: 'card.show', value: { items: [{ label: '1', state: 'none' }] } },
        { label: '网络断了', call: 'card.show', value: { offline: true } },
        { label: '收起来', call: 'card.hide' },
    ],
});
