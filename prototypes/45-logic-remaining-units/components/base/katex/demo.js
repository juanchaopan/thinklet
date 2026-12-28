"use strict";
// Local KaTeX math renderer demo page (demo.html lists the scripts it runs on).
{
    const SAMPLES = [
        { label: '分数与乘方', tex: String.raw `\frac{3}{4} + 2^3 - \frac{5^2}{10}` },
        { label: '绝对值与不等式', tex: String.raw `|x - 3| \le 5 \iff -2 \le x \le 8` },
        { label: '位值横线数', tex: String.raw `\overline{ab} = 10a + b` },
        {
            label: '方程组',
            tex: String.raw `\begin{cases} 2x + y = 11 \\ x - y = 1 \end{cases}`,
        },
    ];
    const MIXED = String.raw `当 $a = \frac{2}{3}$、$b = -4$ 时，求 $|a + b|$ 与 $\overline{xy}$ 的值。`;
    const showSamples = (into) => {
        into.replaceChildren();
        const api = globalThis.LessonKatex;
        if (api === undefined)
            return 'LessonKatex 未加载';
        const list = document.createElement('div');
        list.style.cssText = 'display: grid; gap: 14px; font-size: 20px;';
        for (const sample of SAMPLES) {
            const row = document.createElement('div');
            const label = document.createElement('div');
            label.style.cssText = 'font-size: 13px; opacity: 0.72; margin-bottom: 4px;';
            label.textContent = sample.label;
            const formula = document.createElement('div');
            api.render(sample.tex, formula, true);
            row.append(label, formula);
            list.append(row);
        }
        const mixed = document.createElement('p');
        mixed.style.cssText = 'margin: 4px 0 0; line-height: 1.7;';
        api.renderRichText(mixed, MIXED);
        list.append(mixed);
        into.append(list);
        return `已渲染 ${SAMPLES.length} 条公式与 1 段混排文本`;
    };
    ComponentDemo.show({
        title: '公式排版 katex',
        about: '把 LaTeX 公式同步排版成纯 HTML 与本地 .woff2 字体的基础组件，零外网请求。支持独立公式与中文内联 $...$ 混排。',
        actions: [
            {
                label: '渲染示例公式',
                run: showSamples,
            },
            {
                label: '预加载核心字体',
                run: async () => {
                    const api = globalThis.LessonKatex;
                    if (api === undefined)
                        return 'LessonKatex 未加载';
                    await api.preload();
                    return '核心公式字体已就绪';
                },
            },
        ],
    });
}
