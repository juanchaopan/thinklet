"use strict";
// The question menu's demo page (demo.html lists the scripts it runs on).
// The book is made up for the page: units with a lecture and a few
// practices, some begun.
{
    const titles = ['音符和休止符', '拍号和小节', '音阶和调号', '音程', '和弦', '音乐术语', '乐器'];
    const units = titles.map((title, index) => ({
        no: index + 1,
        title,
        items: [
            { id: `u${index + 1}-lecture`, kind: 'lecture', progress: { done: index < 2 } },
            ...Array.from({ length: index === 5 ? 0 : 3 }, (_, at) => ({
                id: `u${index + 1}-practice-${at + 1}`,
                kind: 'practice',
                progress: index < 3 ? { got: (index + at) % 5, total: 4 + (at % 2) } : null,
            })),
        ],
    }));
    ComponentDemo.show({
        title: '换题 question-menu',
        about: '列表图标的圆形玻璃按钮，按下在舞台上铺一层，按单元列出书里的题；只展开当前这道题的单元，点别的单元展开它、收起原来的。做过的题按做对的比例填绿色。选一道别的题发出 questions.pick。',
        component: 'question-menu',
        input: { units, current: 'u2-practice-1' },
        place: 'top-end',
        commands: [
            { label: '换到第 3 单元的讲题', call: 'questions.set', value: { current: 'u3-lecture' } },
            {
                label: '只有一道题',
                call: 'questions.set',
                value: {
                    units: units.slice(0, 1).map((unit) => ({ ...unit, items: unit.items.slice(0, 1) })),
                    current: 'u1-lecture',
                },
            },
            { label: '整本书', call: 'questions.set', value: { units, current: 'u2-practice-1' } },
        ],
    });
}
