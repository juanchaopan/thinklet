/* ============================================================
   Theme constants. A theme is a file of constants (colours) that
   components and the stage use by name and never hard-code; swapping
   the theme changes how things look, never their size or behaviour.
   Each constant means one thing of its own, whatever component uses
   it: a component picks the constants whose meaning fits what it draws.
   This is the contract: the names a theme must give, each set on the
   stage (or a component page) as the CSS custom property --th-<name>.
   An alpha variant of a constant is written where it is used, with
   color-mix(in srgb, var(--th-<name>) <n>%, transparent).

   ThemeConstants.NAMES        every name a theme gives
   ThemeConstants.check(t)     problems with a theme file, [] when none
   ThemeConstants.apply(el, t) sets the theme's constants on el
   ThemeConstants.load(url)    reads a theme file (YAML)
   ============================================================ */
var ThemeConstants = (function () {
  var NAMES = [
    // Light falling on a surface, warm light, shadow, a worn edge, black.
    'light', 'light-warm', 'shade', 'edge', 'dark',
    // Paper: its two tones, its back; a printed sheet's two tones; ivory.
    'paper-a', 'paper-b', 'paper-back', 'sheet-a', 'sheet-b', 'ivory',
    // Ink on paper: writing, softer marks, the strongest marks, stave
    // lines, captions.
    'ink', 'ink-soft', 'ink-strong', 'staff', 'caption',
    // What is lit or confirmed, its ink, and what is wrong.
    'accent', 'accent-ink', 'wrong',
    // Materials: light wood in two tones and the ink burnt into it; ebony.
    'wood-a', 'wood-b', 'wood-ink', 'ebony',
    // A speech bubble and its writing.
    'bubble', 'bubble-ink',
    // Dark glass: its body, its lit part, writing and light on it, a
    // button set in it and its lit state, the ground under a picture set
    // in it, a warning on it and its writing.
    'glass', 'glass-hi', 'glass-ink', 'glass-accent', 'button', 'button-hi', 'glass-photo', 'alert', 'alert-ink',
    // On dark glass, what the child got right (a fill and its writing)
    // and what the child got wrong (a fill and its writing).
    'glass-right', 'glass-right-ink', 'glass-wrong', 'glass-wrong-ink',
    // The room around the stage, the lit frame and its glows and shadow.
    'backdrop-a', 'backdrop-b', 'backdrop-c', 'frame', 'frame-glow-a', 'frame-glow-b', 'frame-glow-c', 'frame-shade'
  ];

  function check(t) {
    var out = [], c = (t && t.constants) || {};
    NAMES.forEach(function (n) { if (c[n] === undefined) out.push('主题缺少常量 ' + n); });
    Object.keys(c).forEach(function (n) { if (NAMES.indexOf(n) < 0) out.push('主题里的 ' + n + ' 不是主题常量'); });
    return out;
  }
  function apply(el, t) {
    var c = (t && t.constants) || {};
    NAMES.forEach(function (n) { if (c[n] !== undefined) el.style.setProperty('--th-' + n, String(c[n])); });
  }
  function load(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.text(); }).then(function (text) { return jsyaml.load(text); });
  }

  return { NAMES: NAMES, check: check, apply: apply, load: load };
})();
