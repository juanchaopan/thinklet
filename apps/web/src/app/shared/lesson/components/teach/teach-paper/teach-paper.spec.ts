import { nextFrames } from '../../../../../../testing/pointer';
import {
  expectToolAtEverySize,
  part,
  pause,
  useTeachTools,
  type Drawn,
} from '../../../../../../testing/teach-tools';
import { controlStage, removeStages } from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import './teach-paper';

/** A sheet of the paper with words, a letter and a seal, on its own stage. */
function sheet(seal: TeachSeal | null): Drawn {
  const stage = controlStage();
  const host = document.createElement('div');
  host.style.cssText = 'position: absolute; top: 16px; left: 16px; right: 16px';
  stage.append(host);
  TeachPaper.ui(host);
  const paper = TeachPaper.element('div', 'tl-sheet tl-grain');
  paper.style.cssText = 'position: relative; padding: 18px 24px; font: 600 24px/1.5 var(--tl-text)';
  TeachPaper.write(paper, 'F♯ 小调和 A 大调用同一个调号；B♭ 大调有两个降号，C♮ 还原。');
  TeachPaper.badge(paper, 'A', false);
  TeachPaper.seal(paper, seal, false);
  host.append(paper);
  return { host };
}

beforeAll(async () => {
  await useTeachTools();
});

afterEach(async () => {
  await removeStages();
});

describe('teach-paper', () => {
  it('writes accidentals as the score library draws them, and other characters as text', () => {
    const into = document.createElement('p');
    document.body.append(into);

    TeachPaper.write(into, 'C♯ D♭ E♮ F𝄪 G𝄫 and A#');

    expect(into.querySelectorAll('svg.tl-acc')).toHaveLength(5);
    expect(into.textContent).toBe('C D E F G and A#');
    into.remove();
  });

  it('puts one seal and one letter on a corner, the new in place of the old', () => {
    const on = TeachPaper.element('div', 'tl-sheet', '一张纸');

    TeachPaper.seal(on, 'right', true);
    TeachPaper.seal(on, 'wrong', false);
    TeachPaper.badge(on, 'B', true);

    expect(on.querySelectorAll('.tl-seal')).toHaveLength(1);
    expect(on.querySelector('.tl-seal')?.className).toBe('tl-seal-wrong tl-seal');
    expect(part(on, '.tl-badge').textContent).toBe('B');
    expect(part(on, '.tl-badge').classList.contains('tl-pop')).toBe(true);
    TeachPaper.seal(on, null, false);
    TeachPaper.badge(on, null, false);
    expect(on.querySelector('.tl-seal, .tl-badge')).toBeNull();
  });

  it('draws a state at once, the entrances taken off, and lets things move again two frames later', async () => {
    const host = TeachPaper.element('div');
    host.append(TeachPaper.element('span', 'tl-write'), TeachPaper.element('span', 'tl-pop'));

    TeachPaper.hold(host);

    expect(host.classList.contains('tl-still')).toBe(true);
    expect(host.querySelector('.tl-write, .tl-pop')).toBeNull();
    await nextFrames();
    await nextFrames();
    expect(host.classList.contains('tl-still')).toBe(false);
  });

  it('sinks what is pressed and ripples where, each for a moment', async () => {
    const layer = TeachPaper.element('div', 'tl-layer');
    document.body.append(layer);
    const key = TeachPaper.element('button');

    TeachPaper.sink(key, 40);
    TeachPaper.ripple(layer, 10, 20);
    expect(key.classList.contains('tl-down')).toBe(true);
    expect(layer.querySelectorAll('.tl-ripple')).toHaveLength(1);
    await pause(700);

    expect(key.classList.contains('tl-down')).toBe(false);
    expect(layer.querySelector('.tl-ripple')).toBeNull();
    layer.remove();
  });

  it('finds the element nearest a press within reach, and the place of what is drawn', () => {
    const one = TeachPaper.element('div');
    const two = TeachPaper.element('div');
    for (const [made, left] of [
      [one, 0],
      [two, 100],
    ] as const) {
      made.style.cssText = `position: fixed; top: 0; left: ${left}px; width: 50px; height: 50px`;
      document.body.append(made);
    }

    expect(TeachPaper.nearest([one, two], 20, 10, 8)).toBe(one);
    expect(TeachPaper.nearest([one, two], 55, 10, 8)).toBe(one);
    expect(TeachPaper.nearest([one, two], 95, 10, 8)).toBe(two);
    expect(TeachPaper.nearest([one, two], 75, 10, 8)).toBeNull();
    expect(TeachPaper.rect(two)).toEqual({ left: 100, top: 0, width: 50, height: 50 });
    expect(TeachPaper.rect(TeachPaper.element('div'))).toBeNull();
    expect(TeachPaper.rect(undefined)).toBeNull();
    one.remove();
    two.remove();
  });

  it('reads the words, records and texts the inputs give, whatever their type', () => {
    expect(TeachPaper.text(3)).toBe('3');
    expect(TeachPaper.text(null)).toBe('');
    expect(TeachPaper.record(['a'])).toEqual({});
    expect(TeachPaper.words({ a: 'A', b: 2, c: {} })).toEqual({ a: 'A', b: '2', c: '' });
    expect(TeachPaper.still()).toBe(false);
  });

  it('makes a host one of the tools, and looks like paper with ink, a letter and a seal', async () => {
    const drawn = sheet('right');

    expect(drawn.host.classList.contains('tl-ui')).toBe(true);
    await expectToolAtEverySize('teach-paper-right', () => sheet('right'));
    await expectToolAtEverySize('teach-paper-wrong', () => sheet('wrong'));
  });
});
