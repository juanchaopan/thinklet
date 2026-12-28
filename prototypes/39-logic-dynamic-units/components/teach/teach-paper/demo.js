"use strict";
// The teach paper's demo page (demo.html lists the scripts it runs on).
{
    /** The sheet the last press drew, for the presses after it. */
    const sheetIn = (into) => into.querySelector('.tl-sheet');
    ComponentDemo.show({
        title: '纸面 teach-paper',
        about: '答题工具共用的纸面：带纹理的暖色纸、墨色的字（升降号按乐谱库画的样子写在字里）、角上的印章和字母。按按钮画一张纸，再盖上对或错的印章。',
        actions: [
            {
                label: '画一张纸',
                run: (into) => {
                    into.replaceChildren();
                    TeachPaper.ui(into);
                    const sheet = TeachPaper.element('div', 'tl-sheet tl-grain');
                    sheet.style.cssText =
                        'max-width: 560px; padding: 18px 24px; font: 600 24px/1.5 var(--tl-text)';
                    TeachPaper.write(sheet, 'F♯ 小调和 A 大调用同一个调号；B♭ 大调有两个降号，C♮ 还原。');
                    TeachPaper.badge(sheet, 'A', true);
                    into.append(sheet);
                    return TeachPaper.rect(sheet) !== null;
                },
            },
            {
                label: '盖上对的印章',
                run: (into) => {
                    const sheet = sheetIn(into);
                    if (sheet !== null)
                        TeachPaper.seal(sheet, 'right', true);
                    return sheet !== null;
                },
            },
            {
                label: '盖上错的印章',
                run: (into) => {
                    const sheet = sheetIn(into);
                    if (sheet !== null)
                        TeachPaper.seal(sheet, 'wrong', true);
                    return sheet !== null;
                },
            },
        ],
    });
}
