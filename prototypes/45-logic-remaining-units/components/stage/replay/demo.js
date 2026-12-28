"use strict";
// The replay button's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '重播 replay',
    about: '讲题听完以后才出现的圆形玻璃按钮，按下发出 restart.press，从头再讲一遍。一开始它不在。',
    component: 'replay',
    place: 'bottom-end',
    commands: [
        { label: '讲完了，露出来', call: 'restart.set', value: { shown: true } },
        { label: '藏起来', call: 'restart.set', value: { shown: false } },
    ],
});
