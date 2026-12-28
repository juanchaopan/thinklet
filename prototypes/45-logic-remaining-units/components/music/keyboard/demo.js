"use strict";
// The keyboard's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '键盘 keyboard',
    about: '一排钢琴键：讲解里点一个键，它按下去、亮起来、用钢琴弹出来，并发出 point.tap；方向键在键之间走，回车弹这个键。工作流可以点亮几个键并写上音名或 A、B、C，或者从一个键往另一个键一个一个数半音，数到的键标上数字。键盘始终是一排；地方不够时键保持手指点得到的宽度，这一排左右滑动。练习里键盘不出声，点键只有按下的声音。',
    component: 'keyboard',
    place: 'top',
    input: { from: 'C3', to: 'B5', names: 'C', caption: '示例键盘' },
    commands: [
        { label: '点亮 E♭4 和 G4', call: 'point.highlight', value: ['E♭4', 'G4'] },
        {
            label: '标上 A、B、C',
            call: 'point.highlight',
            value: [
                { pitch: 'C4', label: 'A' },
                { pitch: 'F♯4', label: 'B' },
                { pitch: 'B𝄫4', label: 'C' },
            ],
        },
        { label: '数 C4 到 G4 的半音', call: 'count.run', value: { from: 'C4', to: 'G4' } },
        { label: '数 A4 往下到 F♯4', call: 'count.run', value: { from: 'A4', to: 'F♯4' } },
        { label: '清掉指点', call: 'point.clear' },
    ],
});
