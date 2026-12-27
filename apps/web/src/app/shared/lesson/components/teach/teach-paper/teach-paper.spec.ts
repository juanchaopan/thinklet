import { nextFrames } from '../../../../../../testing/pointer';
import {
  expectToolAtEverySize,
  part,
  pause,
  useTeachTools,
  type Drawn,
} from '../../../../../../testing/teach-tools';
import { lessonComponents } from '../../../engine/registry';
import { controlStage, removeStages } from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import manifest from './component.json';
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

/** A sample note on A5 (MIDI 81) with diatonic neighbours B5 (83) and G5 (79). */
function sampleNote(overrides: Partial<TeachPlayable> = {}): TeachPlayable {
  return {
    midis: [81],
    up: 83,
    down: 79,
    ornament: null,
    graces: [],
    ...overrides,
  };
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

  it('resolves key signatures, bar accidentals, pitch names, graces and ornaments', () => {
    const signs = TeachPaper.signsOf({
      accidentals: [
        { note: 'f', acc: 'sharp' },
        { note: 'c', acc: 'natural' },
      ],
    });
    expect(signs).toEqual({ F: 'sharp' });

    const bar: TeachSigns = {};
    expect(TeachPaper.pitchOf({ pitch: 3 }, signs, bar)).toEqual({
      step: 3,
      midi: 66,
      name: 'F♯4',
    });
    expect(TeachPaper.pitchOf({ pitch: 3, accidental: 'natural' }, signs, bar)).toEqual({
      step: 3,
      midi: 65,
      name: 'F♮4',
    });
    expect(TeachPaper.midiOf({ pitch: 3 }, bar, signs)).toBe(65);
    expect(TeachPaper.pitchOf({ pitch: -1 }, signs)).toEqual({ step: -1, midi: 59, name: 'B3' });

    expect(TeachPaper.midiOfName('C5')).toBe(72);
    expect(TeachPaper.midiOfName('B♭3')).toBe(58);
    expect(TeachPaper.midiOfName('Bb3')).toBe(58);
    expect(TeachPaper.midiOfName('F#2')).toBe(42);
    expect(TeachPaper.midiOfName('not-a-note')).toBeNull();

    const item = {
      decoration: ['staccato', 'uppermordent'],
      gracenotes: [
        { pitch: 4, acciaccatura: true },
        { pitch: 3, accidental: 'natural' },
      ],
    };
    expect(TeachPaper.ornamentOf(item)).toBe('uppermordent');
    expect(TeachPaper.ornamentOf({ decoration: ['staccato'] })).toBeNull();
    expect(TeachPaper.gracesOf(item, signs)).toEqual([
      { midi: 67, crushed: true },
      { midi: 65, crushed: false },
    ]);
  });

  it('expands ornaments and grace notes in semiquaver mode', () => {
    const timing = { mode: 'semiquaver' as const, at: 0.5, length: 1, beat: 0.5 };

    const trill = TeachPaper.playSteps(sampleNote({ ornament: 'trill' }), timing);
    expect(trill.length).toBeGreaterThan(4);
    expect(trill[0]?.midis).toEqual([81]);
    expect(trill[1]?.midis).toEqual([83]);

    const turn = TeachPaper.playSteps(sampleNote({ ornament: 'turn' }), timing);
    expect(turn.map((step) => step.midis)).toEqual([[83], [81], [79], [81]]);

    const upper = TeachPaper.playSteps(sampleNote({ ornament: 'pralltriller' }), timing);
    expect(upper.map((step) => step.midis)).toEqual([[81], [83], [81]]);

    const lower = TeachPaper.playSteps(sampleNote({ ornament: 'mordent' }), timing);
    expect(lower.map((step) => step.midis)).toEqual([[81], [79], [81]]);

    const crushed = TeachPaper.playSteps(
      sampleNote({ graces: [{ midi: 80, crushed: true }] }),
      timing,
    );
    expect(crushed).toEqual([
      { midis: [80], at: 0.44, length: 0.06 },
      { midis: [81], at: 0.5, length: 1 },
    ]);

    const leaned = TeachPaper.playSteps(
      sampleNote({ graces: [{ midi: 80, crushed: false }] }),
      timing,
    );
    expect(leaned).toEqual([
      { midis: [80], at: 0.5, length: 0.5 },
      { midis: [81], at: 1, length: 0.5 },
    ]);

    expect(TeachPaper.playSteps(sampleNote({ midis: [60, 64] }), timing)).toEqual([
      { midis: [60, 64], at: 0.5, length: 1 },
    ]);
  });

  it('expands ornaments and grace notes in fit mode, unconstrained and compressed to host length', () => {
    const trill = TeachPaper.playSteps(sampleNote({ ornament: 'trill' }), {
      mode: 'fit',
      at: 0,
      length: null,
    });
    expect(trill).toHaveLength(13);
    expect(trill[1]?.at).toBeCloseTo(0.085, 5);
    expect(trill[12]?.length).toBe(0.7);

    const fittedTrill = TeachPaper.playSteps(sampleNote({ ornament: 'trill' }), {
      mode: 'fit',
      at: 1,
      length: 0.8,
    });
    const last = fittedTrill[12];
    expect((last?.at ?? 0) + (last?.length ?? 0)).toBeCloseTo(1.8, 5);

    const turn = TeachPaper.playSteps(sampleNote({ ornament: 'turn' }), {
      mode: 'fit',
      at: 0,
      length: null,
    });
    expect(turn.map((step) => step.midis)).toEqual([[83], [81], [79], [81]]);

    const mordent = TeachPaper.playSteps(sampleNote({ ornament: 'lowermordent' }), {
      mode: 'fit',
      at: 0,
      length: null,
    });
    expect(mordent.map((step) => step.midis)).toEqual([[81], [79], [81]]);

    const leaned = TeachPaper.playSteps(sampleNote({ graces: [{ midi: 80, crushed: false }] }), {
      mode: 'fit',
      at: 0,
      length: null,
    });
    expect(leaned).toEqual([
      { midis: [80], at: 0, length: 0.45 },
      { midis: [81], at: 0.45, length: 0.45 },
    ]);

    const plain = TeachPaper.playSteps(sampleNote({ midis: [60, 64] }), {
      mode: 'fit',
      at: 0.5,
      length: null,
    });
    expect(plain).toEqual([{ midis: [60, 64], at: 0.5, length: 0.9 }]);
  });

  it('draws a short stave with parsed notes and a signs-only stave without notes', () => {
    const holder = TeachPaper.element('div');
    document.body.append(holder);

    const full = TeachPaper.staff(holder, 'K:D\n!trill!d2 {/e}f2 |');
    expect(full).not.toBeNull();
    expect(full?.notes).toHaveLength(2);
    expect(full?.notes[0]?.ornament).toBe('trill');
    expect(full?.notes[1]?.graces).toEqual([{ midi: 76, crushed: true }]);

    const signsOnly = TeachPaper.staff(holder, 'K:D\nd2 |', true);
    expect(signsOnly?.notes).toEqual([]);
    expect(signsOnly?.svg.querySelector('.abcjs-notehead')).toBeNull();
    holder.remove();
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

  it('has no abcjs dependency, falls back cleanly without ABCJS, and renders inline $...$ via KaTeX when loaded', async () => {
    expect(manifest.needs).not.toContain('abcjs');

    const originalAbcjs = (globalThis as { ABCJS?: unknown }).ABCJS;
    Reflect.deleteProperty(globalThis, 'ABCJS');
    const plainBox = document.createElement('p');
    const staffHolder = document.createElement('div');
    try {
      TeachPaper.write(plainBox, 'B♭ 与 F♯');
      expect(plainBox.querySelector('svg.tl-acc')).toBeNull();
      expect(plainBox.textContent).toBe('B♭ 与 F♯');
      expect(TeachPaper.staff(staffHolder, 'K:C\nC')).toBeNull();
    } finally {
      (globalThis as { ABCJS?: unknown }).ABCJS = originalAbcjs;
    }

    await lessonComponents.load(['katex']);
    const mixed = document.createElement('p');
    document.body.append(mixed);
    try {
      TeachPaper.write(mixed, String.raw`当 $x = \frac{1}{2}$ 时，音名 B♭ 保持不变。`);
      expect(mixed.querySelectorAll('.tl-tex-inline .katex')).toHaveLength(1);
      expect(mixed.querySelectorAll('svg.tl-acc')).toHaveLength(1);
    } finally {
      mixed.remove();
    }
  });
});
