"use strict";
// The logic-answer demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '逻辑多态作答 logic-answer',
    about: '用于逻辑讲题与练习的单选、无序多选集合、积木槽位填入、4×4 计算器数字分数键盘及无序多解集合输入。',
    component: 'logic-answer',
    place: 'center',
    input: {
        shape: 'chips',
        tag: '单选',
        prompt: '下面四个四位数里，哪一个能同时被 $4$ 和 $9$ 整除？',
        options: [
            { id: 'A', text: 'A. $3516$' },
            { id: 'B', text: 'B. $3528$' },
            { id: 'C', text: 'C. $3542$' },
            { id: 'D', text: 'D. $3560$' },
        ],
    },
    commands: [
        { label: '划掉干扰项', call: 'strike.mark', value: ['C', 'D'] },
        { label: '聚光 B 项', call: 'point.spotlight', value: ['B'] },
        { label: '清除聚光', call: 'point.clear' },
        { label: '老师演示选 B', call: 'answer.demo', value: { item: null, value: 'B' } },
        { label: '亮出正确答案', call: 'answer.reveal', value: { item: null, value: 'B' } },
        { label: '锁定作答', call: 'answer.lock', value: true },
        { label: '解锁并清空', call: 'answer.lock', value: false },
        { label: '清空作答', call: 'answer.clear' },
    ],
});
