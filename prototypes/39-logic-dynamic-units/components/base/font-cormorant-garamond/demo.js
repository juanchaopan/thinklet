"use strict";
// The serif face's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '衬线字体 font-cormorant-garamond',
    about: '题目原文和标号用的衬线体 Cormorant Garamond，正体和斜体。开始时加载它的每种字重，再按按钮写几行。',
    actions: [
        {
            label: '写几行字',
            run: (into) => {
                into.replaceChildren();
                for (const style of ['normal', 'italic']) {
                    const line = document.createElement('p');
                    line.style.font = `${style} 600 30px "Cormorant Garamond"`;
                    line.style.margin = '0 0 8px';
                    line.textContent = 'Give the meaning of each term: (a) (b) (c) 1 2 3';
                    into.append(line);
                }
                return document.fonts.check('600 30px "Cormorant Garamond"');
            },
        },
    ],
});
