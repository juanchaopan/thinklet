"use strict";
// The narration's demo page (demo.html lists the scripts it runs on). Its
// recordings are two made-up tones in demo/, with a manifest as an item's
// narration folder has one. Every stage says the line it is told, so the
// page plays it three times over; on a lesson's stage there is one band.
ComponentDemo.show({
    title: '字幕 narration',
    about: '讲题底下的字幕条：老师头像、正在说的这句话、能拖的进度线、暂停和语速。头像的光圈跟着声音的大小变。录不出来的一句停在那里，等孩子点 ▶ 再听。',
    component: 'narration',
    input: { folder: 'demo/', buttons: ['pause', 'rate'] },
    place: 'bottom',
    commands: [
        { label: '说第一句', call: 'narrate.say', value: 'demo.first' },
        { label: '说第二句', call: 'narrate.say', value: 'demo.second' },
        { label: '没有录音的一句', call: 'narrate.say', value: '这一句没有录音，停在这里等孩子。' },
        { label: '轮到你了', call: 'narrate.turn', value: true },
        { label: '不轮到', call: 'narrate.turn', value: false },
        { label: '标一句话', call: 'narrate.flag', value: '讲完了' },
        { label: '去掉标的话', call: 'narrate.flag', value: null },
        { label: '暂停', call: 'narrate.pause' },
        { label: '继续', call: 'narrate.resume' },
        { label: '慢一点', call: 'narrate.rate', value: 0.8 },
        { label: '静音', call: 'narrate.mute', value: true },
        { label: '有声音', call: 'narrate.mute', value: false },
        { label: '等它能走', call: 'narrate.wait' },
        { label: '清空', call: 'narrate.clear' },
    ],
});
