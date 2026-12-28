"use strict";
// The sound component's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '声音 sound',
    about: '整页共用的声音底座：唤醒手机音频、按钮按下时的“嗒”声、实时合成的通用反馈提示音，以及轻巧的交互动画音效。它自己不画东西。',
    actions: [
        {
            label: '嗒一声',
            run: () => {
                Sound.tap();
                return Sound.status();
            },
        },
        {
            label: '提示音：答对',
            run: () => {
                Sound.chime('right');
                return 'right';
            },
        },
        {
            label: '提示音：答错',
            run: () => {
                Sound.chime('wrong');
                return 'wrong';
            },
        },
        {
            label: '提示音：全对',
            run: () => {
                Sound.chime('all');
                return 'all';
            },
        },
        {
            label: '提示音：部分答对',
            run: () => {
                Sound.chime('some');
                return 'some';
            },
        },
        {
            label: '动效音：消去',
            run: () => {
                Sound.cue('cancel');
                return 'cancel';
            },
        },
        { label: '声音输出的状态', run: () => Sound.status() },
    ],
});
