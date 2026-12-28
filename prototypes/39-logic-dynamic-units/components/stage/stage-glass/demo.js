"use strict";
// The stage glass's demo page (demo.html lists the scripts it runs on). The
// look draws nothing by itself, so the page draws its parts into a box:
// the round buttons with every icon, a button calling to be pressed, a
// number in a ring, a tag, and a layer over the box.
{
    const ICONS = ['close', 'prev', 'next', 'replay', 'list', 'down'];
    /** A row of the parts in the box, made one of the stage controls. */
    const row = (into) => {
        into.replaceChildren();
        StageGlass.ui(into);
        const parts = StageGlass.element('div');
        parts.style.display = 'flex';
        parts.style.flexWrap = 'wrap';
        parts.style.alignItems = 'center';
        parts.style.gap = '12px';
        into.append(parts);
        return parts;
    };
    const buttons = (into) => {
        const parts = row(into);
        for (const name of ICONS) {
            const button = StageGlass.element('button', 'st-btn st-glass');
            button.type = 'button';
            button.setAttribute('aria-label', name);
            StageGlass.icon(button, name);
            parts.append(button);
        }
        const ready = StageGlass.element('button', 'st-btn st-glass st-ready');
        ready.type = 'button';
        ready.setAttribute('aria-label', '等孩子按');
        StageGlass.icon(ready, 'next');
        const tag = StageGlass.element('span', 'st-glass');
        tag.style.padding = '8px 14px';
        tag.style.borderRadius = '14px';
        tag.append(StageGlass.label('(a)'), ' ', StageGlass.label('读题'));
        parts.append(ready, StageGlass.element('span', 'st-no', '12'), tag);
        return `${ICONS.length + 1} 个按钮`;
    };
    const layer = (into) => {
        const parts = row(into);
        const opened = StageGlass.layer(parts, '一层', () => {
            opened.show(false, true);
        });
        opened.panel.style.padding = '24px';
        opened.panel.append(StageGlass.element('p', '', '点外面或按 Esc 收起'));
        opened.show(true, true);
        return '铺了一层';
    };
    ComponentDemo.show({
        title: '舞台玻璃 stage-glass',
        about: '舞台上每个控件用的外观：深色玻璃、暖白的字、紫色的光、没有字的圆形图标按钮、圈里的题号、衬线斜体的标号，以及铺在整个舞台上的一层。它自己不画东西。',
        actions: [
            { label: '画出按钮和标号', run: buttons },
            { label: '铺一层', run: layer },
        ],
    });
}
