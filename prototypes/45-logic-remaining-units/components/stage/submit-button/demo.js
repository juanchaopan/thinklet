"use strict";
// The submit button's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '提交 submit-button',
    about: '练习里的玻璃长按钮，按下发出 submit.press。这一页的答案都填了时它变成紫色、外面一圈光在呼吸；上面的字随用处换：提交、已提交、看成绩、看答案。',
    component: 'submit-button',
    place: 'bottom-end',
    commands: [
        { label: '提交', call: 'submit.set', value: { mode: 'submit', ready: false, enabled: true } },
        { label: '都填了', call: 'submit.set', value: { mode: 'submit', ready: true } },
        { label: '已提交', call: 'submit.set', value: { mode: 'sent', ready: false, enabled: false } },
        { label: '看成绩', call: 'submit.set', value: { mode: 'score', ready: false, enabled: true } },
        { label: '看答案', call: 'submit.set', value: { mode: 'reveal', enabled: true } },
    ],
});
