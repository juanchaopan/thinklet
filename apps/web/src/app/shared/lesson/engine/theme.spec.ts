import { THEME_CONSTANT_NAMES, type ThemeFile } from '@thinklet/contracts';
import { applyTheme, themeProperty } from './theme';

/** A theme written for this test: each constant a different grey. */
function testTheme(): ThemeFile {
  return {
    constants: Object.fromEntries(
      THEME_CONSTANT_NAMES.map((name, index) => [name, `rgb(${index}, ${index}, ${index})`]),
    ) as ThemeFile['constants'],
  };
}

describe('applyTheme', () => {
  it('sets every theme constant on the element as --th-<name>', () => {
    const stage = document.createElement('div');

    applyTheme(stage, testTheme());

    THEME_CONSTANT_NAMES.forEach((name, index) => {
      expect(stage.style.getPropertyValue(themeProperty(name))).toBe(
        `rgb(${index}, ${index}, ${index})`,
      );
    });
    expect(themeProperty('ink')).toBe('--th-ink');
  });

  it('is what the elements inside the stage read', () => {
    const stage = document.createElement('div');
    const ink = document.createElement('span');
    ink.style.color = 'var(--th-ink)';
    stage.append(ink);
    document.body.append(stage);
    try {
      applyTheme(stage, testTheme());
      const index = THEME_CONSTANT_NAMES.indexOf('ink');
      expect(getComputedStyle(ink).color).toBe(`rgb(${index}, ${index}, ${index})`);
    } finally {
      stage.remove();
    }
  });
});
