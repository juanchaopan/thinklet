import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { lessonComponents } from '../../../engine/registry';
import { removeStages } from '../../../engine/testing/stage-controls';

beforeAll(async () => {
  await lessonComponents.load(['katex']);
});

afterEach(async () => {
  await removeStages();
  vi.restoreAllMocks();
});

describe('katex', () => {
  it('registers with a preload hook and preloads core KaTeX fonts without external requests', async () => {
    const def = lessonComponents.get('katex');
    expect(def?.interfaces).toBeUndefined();
    expect(typeof def?.preload).toBe('function');

    const progress = vi.fn();
    await def?.preload?.(progress);
    expect(progress).toHaveBeenCalled();

    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const external = resources.filter((entry) => {
      if (!entry.name.startsWith('http')) return false;
      return new URL(entry.name).origin !== window.location.origin;
    });
    expect(external).toEqual([]);
  });

  it('renders fractions, powers, absolute values, inequalities, overlines and systems into .katex', async () => {
    const host = document.createElement('div');
    host.style.cssText = 'padding: 16px; color: #1b1713; background: #fbf8f1;';
    document.body.append(host);
    try {
      const formulas = [
        String.raw`\frac{3}{4} + 2^3`,
        String.raw`|x - 3| \le 5`,
        String.raw`\overline{ab} = 10a + b`,
        String.raw`\begin{cases} x + y = 7 \\ x - y = 1 \end{cases}`,
      ];
      for (const tex of formulas) {
        const box = document.createElement('div');
        LessonKatex?.render(tex, box, true);
        host.append(box);
      }
      expect(host.querySelectorAll('.katex')).toHaveLength(formulas.length);
      expect(host.querySelectorAll('.tl-tex-fallback')).toHaveLength(0);
      await expectNoAxeViolations(host);
    } finally {
      host.remove();
    }
  });

  it('renders mixed Chinese text with inline $...$ spans and preserves escaped dollars', () => {
    const host = document.createElement('p');
    document.body.append(host);
    try {
      LessonKatex?.renderRichText(host, String.raw`若 $x = \frac{1}{2}$，预算 \$5，则 $2x = 1$。`);
      expect(host.querySelectorAll('.tl-tex-inline .katex')).toHaveLength(2);
      expect(host.textContent).toContain('若 ');
      expect(host.textContent).toContain('预算 $5');
    } finally {
      host.remove();
    }
  });

  it('falls back safely to plain text on invalid LaTeX without injecting HTML', () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const invalid = String.raw`\frac{1}{<img src=x onerror=alert(1)>`;
      LessonKatex?.render(invalid, host, false);

      expect(host.querySelector('.katex')).toBeNull();
      expect(host.querySelector('img')).toBeNull();
      expect(host.querySelector('.tl-tex-fallback')?.textContent).toBe(invalid);
    } finally {
      host.remove();
    }
  });

  it('blocks untrusted LaTeX commands such as \\href and \\includegraphics from creating links or images', () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      for (const untrusted of [
        String.raw`\href{javascript:alert(1)}{x}`,
        String.raw`\includegraphics{https://example.com/a.png}`,
      ]) {
        const box = document.createElement('div');
        LessonKatex?.render(untrusted, box, false);
        host.append(box);
      }
      expect(host.querySelector('a')).toBeNull();
      expect(host.querySelector('img')).toBeNull();
    } finally {
      host.remove();
    }
  });
});
