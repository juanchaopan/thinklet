"use strict";
// The handwriting face's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '手写字体 font-caveat',
    about: '孩子写的字用的手写体 Caveat。开始时加载它的每种字重，再按按钮写几行。',
    actions: [
        {
            label: '写几行字',
            run: (into) => {
                into.replaceChildren();
                for (const weight of [400, 500, 600, 700]) {
                    const line = document.createElement('p');
                    line.style.font = `${weight} 32px Caveat`;
                    line.style.margin = '0 0 8px';
                    line.textContent = `allegro · crescendo · 3/4 · ${weight}`;
                    into.append(line);
                }
                return document.fonts.check('32px Caveat');
            },
        },
    ],
});
