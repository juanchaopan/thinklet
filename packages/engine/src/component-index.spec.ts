import { describe, expect, it } from 'vitest';
import {
  buildComponentIndex,
  componentEntry,
  implementsInterface,
  withNeeds,
} from './component-index.js';
import { testComponents } from './fixtures/components.js';
import { COMPONENT_INDEX } from './generated/component-index.js';

const manifest = (implemented: string[], needs: string[] = []) => ({
  needs,
  implements: implemented,
  scripts: [],
  styles: [],
});

describe('buildComponentIndex', () => {
  it('gives each component of the catalog its category, interfaces and needs', () => {
    const built = buildComponentIndex(
      { base: ['beep'], teach: ['picker'] },
      { beep: manifest([]), picker: manifest(['answer'], ['beep']) },
    );
    expect(built).toEqual({
      index: {
        beep: { category: 'base', implements: [], needs: [] },
        picker: { category: 'teach', implements: ['answer'], needs: ['beep'] },
      },
      problems: [],
    });
  });

  it('reports a component with no manifest and a need the catalog does not list', () => {
    const built = buildComponentIndex(
      { teach: ['picker', 'board'] },
      { picker: manifest(['answer'], ['beep']) },
    );
    expect(built.problems).toEqual([
      '组件 board 没有清单 component.json',
      '组件 picker 要的组件 beep 不在目录里',
    ]);
  });
});

describe('the index', () => {
  it('finds a component and the interfaces it implements', () => {
    expect(componentEntry(testComponents, 'board')?.category).toBe('teach');
    expect(componentEntry(testComponents, 'toString')).toBeUndefined();
    expect(implementsInterface(testComponents, 'board', 'positions')).toBe(true);
    expect(implementsInterface(testComponents, 'slate', 'positions')).toBe(false);
    expect(implementsInterface(testComponents, 'nothing', 'show')).toBe(false);
  });

  it('puts the components a component needs before it, each once', () => {
    expect(withNeeds(testComponents, ['picker', 'voice', 'board', 'unknown'])).toEqual([
      'beep',
      'picker',
      'voice',
      'board',
      'unknown',
    ]);
  });

  it('registers anim-kit in base with no interfaces and no dependencies', () => {
    expect(componentEntry(COMPONENT_INDEX, 'anim-kit')).toEqual({
      category: 'base',
      implements: [],
      needs: [],
    });
  });

  it('keeps logic-compatible teach, feedback and logic components free of piano, abcjs, and music/*', () => {
    const resolved = withNeeds(COMPONENT_INDEX, [
      'statement',
      'question-text',
      'conclusion-stack',
      'feedback-sound',
      'katex',
      'expr-canvas',
      'short-division',
      'place-blocks',
      'case-tree',
      'equation-system',
      'logic-answer',
      'number-line',
      'geo-motion',
      'flow-chart',
      'relation-table',
      'segment-board',
      'angle-dial',
      'ratio-model',
      'scale-area',
    ]);
    expect(resolved).toContain('katex');
    expect(resolved).toContain('sound');
    expect(resolved).toContain('teach-paper');
    expect(resolved).toContain('anim-kit');
    expect(resolved).not.toContain('piano');
    expect(resolved).not.toContain('abcjs');
    expect(
      resolved.filter((name) => componentEntry(COMPONENT_INDEX, name)?.category === 'music'),
    ).toEqual([]);
  });
});
