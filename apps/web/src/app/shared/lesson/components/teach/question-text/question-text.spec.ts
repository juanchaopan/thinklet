import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import {
  expectToolAtEverySize,
  expectWritingToFit,
  part,
  useTeachTools,
} from '../../../../../../testing/teach-tools';
import { lessonComponents } from '../../../engine/registry';
import { drawControl, removeStages } from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../teach-paper/teach-paper';
import './question-text';

const QUESTION = {
  text: '写出下面每个音程的度数，例如 3 度、5 度；B♭ 到 F 是几度？',
  gloss: 'Give the number of each of these intervals, e.g. 3rd, 5th.',
};

beforeAll(async () => {
  await useTeachTools('teach/question-text/question-text.css');
});

afterEach(async () => {
  await removeStages();
});

describe('question-text', () => {
  it('writes the question in Chinese, the paper’s words under it, and takes no command', async () => {
    const control = drawControl('question-text', QUESTION, 'top');
    const { host } = control;

    expect(part(host, '.tl-qx-text').lang).toBe('zh-CN');
    expect(part(host, '.tl-qx-text').querySelector('svg.tl-acc')).not.toBeNull();
    expect(part(host, '.tl-qx-gloss').lang).toBe('en');
    expect(part(host, '.tl-qx-gloss').textContent).toBe(QUESTION.gloss);
    expect(() => control.instance.call('point.highlight')).toThrow(
      'question-text: point.highlight',
    );
    await expectNoAxeViolations(host);
    await expectToolAtEverySize('question-text', () =>
      drawControl('question-text', QUESTION, 'top'),
    );
  });

  it('leaves out the gloss when the paper has none', () => {
    const control = drawControl('question-text', { text: '这是什么拍号？' }, 'top');

    expect(control.host.querySelector('.tl-qx-gloss')).toBeNull();
  });

  it('makes its writing smaller to fit a low room, not below its floor, and full size without a view', () => {
    const control = drawControl('question-text', QUESTION, 'top');

    expectWritingToFit(control, '.tl-qx', '--tl-qx-k', 0.72);
  });

  it('renders inline $...$ formulas with KaTeX when base/katex is loaded', async () => {
    await lessonComponents.load(['katex']);
    const control = drawControl(
      'question-text',
      { text: String.raw`求满足 $|x - 2| = \frac{3}{2}$ 的所有 $x$。` },
      'top',
    );

    expect(
      part(control.host, '.tl-qx-text').querySelectorAll('.tl-tex-inline .katex'),
    ).toHaveLength(2);
    await expectNoAxeViolations(control.host);
  });
});
