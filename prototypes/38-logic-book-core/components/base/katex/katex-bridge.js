/* ============================================================
   KaTeX local math renderer (base/katex). Zero third-party requests;
   exposes global LessonMath for rendering LaTeX formulas (`tex`) and
   mixed Chinese/math text (`$...$`) across teach/ and logic/ components.
   ============================================================ */
var LessonMath = (function () {
  function esc(t) {
    return String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function render(tex, display) {
    var src = String(tex === undefined || tex === null ? '' : tex);
    if (!window.katex) return '<span class="lm-tex-fallback">' + esc(src) + '</span>';
    try {
      return window.katex.renderToString(src, {
        displayMode: !!display,
        throwOnError: false,
        strict: false,
        output: 'html'
      });
    } catch (e) {
      return '<span class="lm-tex-fallback">' + esc(src) + '</span>';
    }
  }

  // Renders plain text with inline $...$ LaTeX segments into safe HTML.
  function richHtml(text) {
    var s = String(text === undefined || text === null ? '' : text);
    if (s.indexOf('$') < 0) return esc(s);
    var out = '', re = /\$([^$]+)\$/g, last = 0, m;
    while ((m = re.exec(s)) !== null) {
      if (m.index > last) out += esc(s.slice(last, m.index));
      out += '<span class="lm-inline">' + render(m[1], false) + '</span>';
      last = m.index + m[0].length;
    }
    if (last < s.length) out += esc(s.slice(last));
    return out;
  }

  function preload(progress) {
    if (progress) progress(0.2, '加载公式字体');
    if (!document.fonts || !document.fonts.load) {
      if (progress) progress(1, '公式字体就绪');
      return Promise.resolve();
    }
    var loads = [
      document.fonts.load('400 18px KaTeX_Main'),
      document.fonts.load('italic 400 18px KaTeX_Math'),
      document.fonts.load('700 18px KaTeX_Main'),
      document.fonts.load('400 18px KaTeX_Size1')
    ];
    return Promise.all(loads.map(function (p) { return p.catch(function () {}); })).then(function () {
      if (progress) progress(1, '公式字体就绪');
    });
  }

  if (window.LessonComponents) {
    LessonComponents.register('katex', { preload: preload });
  }
  return { render: render, richHtml: richHtml, esc: esc };
})();
