"use strict";
// The next-scene button's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '下一幕 scene-next',
    about: '字幕右边的圆形玻璃按钮，按下发出 forward.press。一幕讲完等孩子时它变成紫色，外面一圈光在呼吸；后面没有幕时它不在。',
    component: 'scene-next',
    place: 'bottom-end',
    commands: [
        { label: '等孩子按', call: 'forward.set', value: { enabled: true, ready: true } },
        { label: '平常', call: 'forward.set', value: { ready: false } },
        { label: '不能按', call: 'forward.set', value: { enabled: false } },
        { label: '藏起来', call: 'forward.set', value: { shown: false } },
        { label: '露出来', call: 'forward.set', value: { shown: true, enabled: true } },
    ],
});
