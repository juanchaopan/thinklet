"use strict";
// The question title's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '题目标题 question-title',
    about: '题号和标题像墨水写在舞台上，后面一个折叠记号；点它在标题下面展开题目的中文和原文。地方不够时标题缩小，再不够就省略；家长预览时标题后面有木色的“预览”。',
    component: 'question-title',
    input: {
        no: '2.1',
        title: '写出下面每个术语的意思',
        text: '写出下面每个音乐术语的中文意思，每个写一行。',
        gloss: 'Give the meaning of each of the following musical terms.',
    },
    place: 'top',
    commands: [
        { label: '展开', call: 'title.set', value: { open: true } },
        { label: '收起', call: 'title.set', value: { open: false } },
        { label: '家长预览', call: 'title.set', value: { preview: true } },
        { label: '不是预览', call: 'title.set', value: { preview: false } },
    ],
});
