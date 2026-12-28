"use strict";
// KaTeX local math renderer (draws nothing). The build copies katex.min.js,
// katex.min.css, LICENSE and all .woff2 font files from the pinned katex npm
// package into this folder (vendor.json). Components that render formulas
// declare "katex" in their needs and use global LessonKatex; preload loads
// core KaTeX font faces behind the loading screen so layout measurements
// stay stable from the first frame.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
    const PRELOAD_FAMILIES = new Set(['KaTeX_Main', 'KaTeX_Math', 'KaTeX_Size1', 'KaTeX_AMS']);
    /** Renders safe plain-text fallback when KaTeX is unavailable or rejects invalid syntax. */
    const renderFallback = (tex, target) => {
        const span = document.createElement('span');
        span.className = 'tl-tex-fallback';
        span.textContent = tex;
        target.replaceChildren(span);
    };
    /** Renders a LaTeX expression into `target` using KaTeX HTML output, with safe fallback. */
    const render = (tex, target, displayMode = false) => {
        const library = globalThis.katex;
        if (library === undefined) {
            renderFallback(tex, target);
            return;
        }
        try {
            library.render(tex, target, {
                displayMode,
                throwOnError: true,
                strict: false,
                output: 'html',
                trust: false,
                maxExpand: 1000,
                maxSize: 20,
            });
        }
        catch {
            renderFallback(tex, target);
        }
    };
    /** Creates a span container and renders a LaTeX expression inside it. */
    const renderToNode = (tex, displayMode = false) => {
        const span = document.createElement('span');
        span.className = displayMode ? 'tl-tex tl-tex-display' : 'tl-tex';
        render(tex, span, displayMode);
        return span;
    };
    /** Finds the next unescaped `$...$` pair starting at `from`, skipping `\$` pairs. */
    const nextInlineSpan = (text, from) => {
        let open = -1;
        for (let index = from; index < text.length; index += 1) {
            if (text[index] === '\\' && text[index + 1] === '$') {
                index += 1;
                continue;
            }
            if (text[index] !== '$')
                continue;
            if (open < 0)
                open = index;
            else
                return [open, index];
        }
        return null;
    };
    /** Appends plain text with `\$` unescaped via the caller's writer or a plain text node. */
    const appendPlain = (target, chunk, writePlain) => {
        if (chunk === '')
            return;
        const unescaped = chunk.replaceAll('\\$', '$');
        if (writePlain !== undefined)
            writePlain(target, unescaped);
        else
            target.append(document.createTextNode(unescaped));
    };
    /**
     * Appends `text` into `target`, rendering unescaped inline `$...$` spans
     * via KaTeX and passing surrounding plain segments to `writePlain`.
     */
    const renderRichText = (target, text, writePlain) => {
        if (!text.includes('$')) {
            appendPlain(target, text, writePlain);
            return;
        }
        let cursor = 0;
        for (let span = nextInlineSpan(text, 0); span !== null; span = nextInlineSpan(text, cursor)) {
            const [open, close] = span;
            appendPlain(target, text.slice(cursor, open), writePlain);
            if (close > open + 1) {
                const inline = document.createElement('span');
                inline.className = 'tl-tex-inline';
                render(text.slice(open + 1, close), inline, false);
                target.append(inline);
            }
            else {
                appendPlain(target, '$$', writePlain);
            }
            cursor = close + 1;
        }
        appendPlain(target, text.slice(cursor), writePlain);
    };
    /** Preloads core KaTeX font faces declared by katex.min.css without failing on missing faces. */
    const preload = async (progress) => {
        const faces = [...document.fonts].filter((face) => PRELOAD_FAMILIES.has(face.family.replace(/["']/g, '')));
        if (faces.length === 0) {
            progress?.(1, '公式字体');
            return;
        }
        let done = 0;
        progress?.(0, '公式字体');
        await Promise.all(faces.map(async (face) => {
            try {
                await face.load();
            }
            catch {
                // Leave missing faces on fallback without blocking the stage.
            }
            done += 1;
            progress?.(done / faces.length, '公式字体');
        }));
    };
    const api = {
        render,
        renderToNode,
        renderRichText,
        preload,
    };
    globalThis.LessonKatex = api;
    LessonComponents.register('katex', { preload });
}
