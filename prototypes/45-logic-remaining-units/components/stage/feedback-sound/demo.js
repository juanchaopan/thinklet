"use strict";
// The feedback sound's demo page (demo.html lists the scripts it runs on).
// Every stage plays the sound it is told, so the page plays it three times
// over, a little apart; on a lesson's stage there is one.
ComponentDemo.show({
    title: '提示音 feedback-sound',
    about: '练习的提示音和关掉它的喇叭按钮：做对了两个音往上，做错了两个音轻轻往下，全对一串上行琶音，没全对一个平静的和弦。关掉以后整页都不响。',
    component: 'feedback-sound',
    place: 'top-end',
    commands: [
        { label: '做对了', call: 'feedback.play', value: { kind: 'right' } },
        { label: '做错了', call: 'feedback.play', value: { kind: 'wrong' } },
        { label: '全对', call: 'feedback.play', value: { kind: 'all' } },
        { label: '没全对', call: 'feedback.play', value: { kind: 'some' } },
        { label: '关掉', call: 'feedback.set', value: { muted: true } },
        { label: '打开', call: 'feedback.set', value: { muted: false } },
    ],
});
