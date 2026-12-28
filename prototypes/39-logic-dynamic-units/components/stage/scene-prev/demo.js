"use strict";
// The previous-scene button's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '上一幕 scene-prev',
    about: '字幕左边的圆形玻璃按钮，按下发出 back.press；引擎在能往回走的地方让它能按。',
    component: 'scene-prev',
    place: 'bottom-start',
    commands: [
        { label: '不能按', call: 'back.set', value: { enabled: false } },
        { label: '能按', call: 'back.set', value: { enabled: true } },
    ],
});
