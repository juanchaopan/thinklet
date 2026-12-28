"use strict";
// The note place's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '写音 note-place',
    about: '在一小段谱上写一个音：点谱上的线或间，音就写在那里，拖动能挪，下面的键加升降号，黑键擦掉；讲解里停下来 0.9 秒没再动才发出 answer.given，给的是加上调号以后的音名，所以调号里已有的升降号写不写都一样。工作流可以判对错、替孩子写、在旁边亮出正确的音、锁住、点亮、写字，或者从给出的音一线一间数上去。这段谱是示例，不是书里的题。',
    component: 'note-place',
    place: 'top',
    input: {
        clef: 'bass',
        key: 'A',
        columns: [{ given: 'E3' }, { id: 'a', under: '上方三度' }],
        tag: '(a)',
        range: ['C2', 'C4'],
    },
    commands: [
        { label: '判对', call: 'answer.check', value: { item: null }, extra: true },
        { label: '判错', call: 'answer.check', value: { item: null }, extra: false },
        { label: '替孩子写 G3', call: 'answer.demo', value: { item: null, value: 'G3' } },
        { label: '亮出正确的音 G♯3', call: 'answer.reveal', value: { item: null, value: 'G♯3' } },
        { label: '擦掉', call: 'answer.clear', value: { item: null } },
        { label: '锁住', call: 'answer.lock', value: true },
        { label: '解锁', call: 'answer.lock', value: false },
        { label: '从 E3 数到 G3', call: 'count.run', value: { id: 'a', to: 'G3' } },
        { label: '点亮给出的音', call: 'point.highlight', value: ['given0'] },
        { label: '写上 3', call: 'point.label', value: { a: '3' } },
        { label: '清掉指点', call: 'point.clear' },
    ],
});
