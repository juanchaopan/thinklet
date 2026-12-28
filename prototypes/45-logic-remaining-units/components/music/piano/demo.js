"use strict";
// The piano's demo page (demo.html lists the scripts it runs on). 开始
// downloads and decodes its samples, then the buttons play.
{
    const SCALE = [60, 62, 64, 65, 67, 69, 71, 72];
    ComponentDemo.show({
        title: '钢琴 piano',
        about: '采样钢琴，C2 到 C7 每隔三个半音一个采样，中间的音由最近的采样变调得到。它自己不画东西。',
        actions: [
            {
                label: '弹 C 大调音阶',
                run: () => {
                    SCALE.forEach((midi, index) => Piano.play(midi, index * 0.3, 0.5, 0.6));
                    return Piano.status();
                },
            },
            {
                label: '弹一个和弦',
                run: () => {
                    for (const midi of [48, 60, 64, 67])
                        Piano.play(midi, 0, 1.6, 0.5);
                    return Piano.status();
                },
            },
            { label: '钢琴的状态', run: () => Piano.status() },
        ],
    });
}
