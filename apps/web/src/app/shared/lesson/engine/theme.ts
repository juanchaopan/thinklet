import { THEME_CONSTANT_NAMES, type ThemeFile } from '@thinklet/contracts';

// A theme is a set of constants (colours) that the components and the stage
// use by name and never write themselves, so swapping the theme changes how
// things look, never their size or behaviour. The player gets the theme as
// JSON with the item and sets each constant on the stage as the CSS custom
// property --th-<name>; everything inside the stage reads it from there.

/** The CSS custom property a theme constant is set as. */
export function themeProperty(name: string): string {
  return `--th-${name}`;
}

/** Sets every constant of a theme on an element. */
export function applyTheme(element: HTMLElement, theme: ThemeFile): void {
  for (const name of THEME_CONSTANT_NAMES) {
    element.style.setProperty(themeProperty(name), theme.constants[name]);
  }
}
