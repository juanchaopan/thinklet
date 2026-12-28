"use strict";
// The anim-kit component's demo page (demo.html lists the scripts it runs on).
ComponentDemo.show({
    title: '动画工具 anim-kit',
    about: '供动效组件共用的无界面工具：缓动与二次贝塞尔插值、抵消舞台缩放后的坐标测量，以及 SVG 箭头标记生成。它自己不画东西。',
    actions: [
        {
            label: '缓动与插值采样',
            run: () => ({
                clamp01: [AnimKit.clamp01(-0.2), AnimKit.clamp01(0.5), AnimKit.clamp01(1.4)],
                easeOut: [AnimKit.easeOut(0), AnimKit.easeOut(0.5), AnimKit.easeOut(1)],
                easeInOut: [AnimKit.easeInOut(0), AnimKit.easeInOut(0.5), AnimKit.easeInOut(1)],
                lerp: AnimKit.lerp(10, 90, 0.25),
                quad: AnimKit.quad(0, 60, 100, 0.5),
                px: AnimKit.px(42.36),
            }),
        },
        {
            label: '缩放容器坐标测量',
            run: (into) => {
                const stage = document.createElement('div');
                stage.style.cssText =
                    'position:relative;width:240px;height:96px;border:1px dashed #94a3b8;transform:scale(0.8);transform-origin:top left;';
                const box = document.createElement('div');
                box.style.cssText =
                    'position:absolute;left:30px;top:20px;width:80px;height:40px;background:#dbeafe;border-radius:6px;';
                stage.append(box);
                into.replaceChildren(stage);
                const scale = AnimKit.stageScale(stage);
                return {
                    scale: { sx: Number(scale.sx.toFixed(2)), sy: Number(scale.sy.toFixed(2)) },
                    box: AnimKit.measureIn(box, scale),
                };
            },
        },
        {
            label: '生成 SVG 箭头标记',
            run: (into) => {
                const svgNs = 'http://www.w3.org/2000/svg';
                const svg = document.createElementNS(svgNs, 'svg');
                svg.setAttribute('width', '240');
                svg.setAttribute('height', '64');
                svg.setAttribute('viewBox', '0 0 240 64');
                const defs = AnimKit.arrowDefs([
                    ['demo-arrow-blue', '#2563eb'],
                    ['demo-arrow-amber', '#d97706'],
                ]);
                svg.append(defs);
                const curve = document.createElementNS(svgNs, 'path');
                curve.setAttribute('d', 'M 16 48 Q 120 8 220 44');
                curve.setAttribute('fill', 'none');
                curve.setAttribute('stroke', '#2563eb');
                curve.setAttribute('stroke-width', '2.4');
                curve.setAttribute('marker-end', 'url(#demo-arrow-blue)');
                svg.append(curve);
                into.replaceChildren(svg);
                return [...defs.children].map((node) => node.getAttribute('id'));
            },
        },
    ],
});
