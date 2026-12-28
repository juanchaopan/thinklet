"use strict";
// The close button's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '关闭 close',
    about: '右上角的圆形玻璃按钮，按下发出 leave.press，由播放器回到书本。',
    component: 'close',
    place: 'top-end',
    commands: [
        { label: '不能按', call: 'leave.set', value: { enabled: false } },
        { label: '能按', call: 'leave.set', value: { enabled: true } },
        { label: '藏起来', call: 'leave.set', value: { shown: false } },
        { label: '露出来', call: 'leave.set', value: { shown: true } },
    ],
});
