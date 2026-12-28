"use strict";
// The part switch's demo page (demo.html lists the scripts it runs on).
{
    const labels = ['读题', '(a)', '(b)', '(c)', '(d)', '(e)', '(f)', '(g)', '(h)', '(i)'];
    const parts = labels.map((label, index) => ({ label, enabled: index < 6 }));
    ComponentDemo.show({
        title: '分段切换 part-switch',
        about: '顶上一排小题的标号，紫色圆片滑到当前这一段；还不能去的变暗。标号放不下时这一排在条里滑动，当前的一段到中间，手指能拖。点一段发出 parts.pick。',
        component: 'part-switch',
        input: { items: parts, current: 0 },
        place: 'top',
        commands: [
            { label: '到 (a)', call: 'parts.set', value: { current: 1 } },
            { label: '到 (e)', call: 'parts.set', value: { current: 5 } },
            {
                label: '交了和对错',
                call: 'parts.set',
                value: {
                    items: parts.map((part, index) => ({
                        ...part,
                        enabled: true,
                        done: index > 0 && index < 4,
                        tick: index === 4,
                        mark: index === 1 ? 'right' : index === 2 ? 'wrong' : null,
                    })),
                },
            },
            {
                label: '只有三段',
                call: 'parts.set',
                value: { items: parts.slice(0, 3), current: 0 },
            },
            { label: '只有一段', call: 'parts.set', value: { items: parts.slice(0, 1), current: 0 } },
        ],
    });
}
