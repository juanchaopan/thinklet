/**
 * The constants every theme gives, by name. Each means one thing of its
 * own, whatever component uses it: a component picks the constants whose
 * meaning fits what it draws, and never writes a colour itself, so a theme
 * changes how things look and never their size or behaviour. The player
 * sets each on the stage as the CSS custom property `--th-<name>`; an alpha
 * variant is written where it is used, with
 * `color-mix(in srgb, var(--th-<name>) <n>%, transparent)`.
 */
export const THEME_CONSTANT_NAMES = [
  // Light falling on a surface, warm light, shadow, a worn edge, black.
  'light',
  'light-warm',
  'shade',
  'edge',
  'dark',
  // Paper: its two tones, its back; a printed sheet's two tones; ivory.
  'paper-a',
  'paper-b',
  'paper-back',
  'sheet-a',
  'sheet-b',
  'ivory',
  // Ink on paper: writing, softer marks, the strongest marks, stave lines,
  // captions.
  'ink',
  'ink-soft',
  'ink-strong',
  'staff',
  'caption',
  // What is lit or confirmed, its ink, and what is wrong.
  'accent',
  'accent-ink',
  'wrong',
  // Materials: light wood in two tones and the ink burnt into it; ebony.
  'wood-a',
  'wood-b',
  'wood-ink',
  'ebony',
  // A speech bubble and its writing.
  'bubble',
  'bubble-ink',
  // Dark glass: its body, its lit part, writing and light on it, a button
  // set in it and its lit state, the ground under a picture set in it, a
  // warning on it and its writing.
  'glass',
  'glass-hi',
  'glass-ink',
  'glass-accent',
  'button',
  'button-hi',
  'glass-photo',
  'alert',
  'alert-ink',
  // On dark glass, what the child got right (a fill and its writing) and
  // what the child got wrong (a fill and its writing).
  'glass-right',
  'glass-right-ink',
  'glass-wrong',
  'glass-wrong-ink',
  // The room around the stage, the lit frame and its glows and shadow.
  'backdrop-a',
  'backdrop-b',
  'backdrop-c',
  'frame',
  'frame-glow-a',
  'frame-glow-b',
  'frame-glow-c',
  'frame-shade',
] as const;

/** The name of one theme constant. */
export type ThemeConstantName = (typeof THEME_CONSTANT_NAMES)[number];
