import type { RegionSettings } from '@thinklet/contracts';
import { holdAnimationsAt } from '../../../../testing/animations';
import { emulateReducedMotion } from '../../../../testing/pointer';
import { expectScreenshotsAtEverySize } from '../../../../testing/screenshots';
import { ENTER_DELAY_MS, FADE_MS, FLY_MS, MOVE_MS, STAGGER_MS } from './motion';
import { oneVariant, testStage, type TestStage, type TestStageOptions } from './testing/test-stage';

let current: TestStage | undefined;

function stageWith(options: TestStageOptions): TestStage {
  current?.remove();
  current = testStage(options);
  return current;
}

/** A region that scales what it holds, drawn at a width, to fit. */
function scaled(width: number): RegionSettings {
  return { fit: 'contain', width, zoom: [0.3, 1] };
}

/** Two regions side by side over the frame, and a board across the bottom. */
const SIDES = {
  sides: oneVariant(
    ['minmax(0, 1fr)', 'minmax(0, 1fr)'],
    ['minmax(0, 1fr)', 'minmax(0, 120px)'],
    ['left right', 'board board'],
    { left: scaled(220), right: scaled(220), board: scaled(300) },
  ),
};

/** Four blocks the motion tests move about. */
function sidesStage(): TestStage {
  return stageWith({
    layouts: SIDES,
    blocks: {
      a: { height: 160, label: '甲' },
      b: { height: 160, label: '乙' },
      c: { height: 160, label: '丙' },
      board: { height: 90, label: '结论' },
    },
  });
}

function moverOf(stage: TestStage, name: string): HTMLElement {
  const mover = stage.layout.slot(name)?.querySelector<HTMLElement>('.lx-mover');
  if (!mover) throw new Error(`No mover for ${name}`);
  return mover;
}

function ghosts(stage: TestStage): HTMLElement[] {
  return [...stage.layout.flights.element.querySelectorAll<HTMLElement>('.lx-ghost')];
}

function timingOf(animation: Animation): ComputedEffectTiming {
  const effect = animation.effect;
  if (!effect) throw new Error('An animation without an effect');
  return effect.getComputedTiming();
}

function keyframesOf(animation: Animation): ComputedKeyframe[] {
  const effect = animation.effect;
  if (!(effect instanceof KeyframeEffect)) throw new Error('Not a keyframe effect');
  return effect.getKeyframes();
}

afterEach(() => {
  for (const animation of document.getAnimations()) animation.cancel();
  current?.remove();
  current = undefined;
});

describe('a change of arrangement', () => {
  it('glides what stays, raises what comes in after a moment, and fades what leaves', () => {
    const stage = sidesStage();
    stage.layout.arrange('sides', { left: 'a', right: 'b' });

    stage.layout.arrange('sides', { left: 'c', right: 'a' }, { animate: true });

    const [glide] = moverOf(stage, 'a').getAnimations();
    expect(timingOf(glide).duration).toBe(MOVE_MS);
    expect(String(keyframesOf(glide)[0]['transform'])).toMatch(/^translate\(-/);
    const [rise] = moverOf(stage, 'c').getAnimations();
    expect(timingOf(rise).delay).toBe(ENTER_DELAY_MS);
    expect(keyframesOf(rise)[0]).toMatchObject({ opacity: '0', transform: 'translateY(16px)' });
    const [ghost] = ghosts(stage);
    expect(ghost.textContent).toBe('乙');
    expect(timingOf(ghost.getAnimations()[0]).duration).toBe(FADE_MS);
    expect(stage.traces).toEqual([{ name: 'b', motion: { kind: 'fade' }, hit: false }]);
  });

  it('raises the controls that come in one after another', () => {
    const stage = sidesStage();
    stage.layout.arrange('sides', {});

    stage.layout.arrange('sides', { left: 'a', right: 'b' }, { animate: true });

    const delays = ['a', 'b'].map(
      (name) => timingOf(moverOf(stage, name).getAnimations()[0]).delay,
    );
    expect(delays).toEqual([ENTER_DELAY_MS, ENTER_DELAY_MS + STAGGER_MS]);
  });

  it('flies a control that leaves into its target, over every region, and shrinks it there', () => {
    const stage = sidesStage();
    stage.layout.arrange('sides', { left: 'a', right: 'b', board: 'board' });

    stage.layout.arrange(
      'sides',
      { left: 'a', board: 'board' },
      { animate: true, exit: { b: { kind: 'fly', to: 'board' } } },
    );

    const [ghost] = ghosts(stage);
    const flight = ghost.getAnimations()[0];
    expect(timingOf(flight).duration).toBe(FLY_MS);
    const last = keyframesOf(flight).at(-1);
    expect(last).toMatchObject({ opacity: '0' });
    expect(String(last?.['transform'])).toMatch(/^translate\(/);
    expect(getComputedStyle(stage.layout.flights.element).zIndex).toBe('1001');
    expect(stage.traces).toEqual([{ name: 'b', motion: { kind: 'fly', to: 'board' }, hit: true }]);
  });

  it('fades a control whose target shows nothing, and flies one into an item of a control', () => {
    const stage = sidesStage();
    const dot = document.createElement('i');
    dot.className = 'dot';
    dot.style.cssText = 'display:block;width:20px;height:20px';
    stage.block('board').element.append(dot);
    stage.layout.arrange('sides', { left: 'a', right: 'b', board: 'board' });

    stage.layout.arrange(
      'sides',
      { board: 'board' },
      {
        animate: true,
        exit: {
          a: { kind: 'fly', to: 'c' },
          b: { kind: 'fly', to: { control: 'board', item: '.dot' } },
        },
      },
    );

    expect(stage.traces.map((trace) => [trace.name, trace.hit])).toEqual([
      ['a', false],
      ['b', true],
    ]);
  });

  it('grows a control that comes in out of the target it flies from', () => {
    const stage = sidesStage();
    stage.layout.arrange('sides', { board: 'board' });

    stage.layout.arrange(
      'sides',
      { left: 'a', board: 'board' },
      { animate: true, enter: { a: { kind: 'fly', from: 'board' } } },
    );

    const animations = moverOf(stage, 'a').getAnimations();
    expect(animations).toHaveLength(2);
    expect(String(keyframesOf(animations[0])[0]['transform'])).toMatch(/scale\(0\.1/);
  });

  it('cuts what is told to, and moves nothing when the system asks for less motion', async () => {
    const stage = sidesStage();
    stage.layout.arrange('sides', { left: 'a', right: 'b' });
    stage.layout.arrange(
      'sides',
      { left: 'a', right: 'c' },
      { animate: true, enter: { c: { kind: 'cut' } }, exit: { b: { kind: 'cut' } } },
    );
    expect(document.getAnimations()).toEqual([]);
    expect(stage.traces).toEqual([]);

    await emulateReducedMotion(true);
    stage.layout.arrange('sides', { left: 'c', right: 'b' }, { animate: true });

    expect(document.getAnimations()).toEqual([]);
    expect(ghosts(stage)).toEqual([]);
    expect(stage.layout.regionOf('b')).toBe('right');
  });

  it('lets one control leave now while the others stay where the layout puts them', () => {
    const stage = sidesStage();
    stage.layout.arrange('sides', { left: 'a', right: 'b', board: 'board' });

    stage.layout.leave('b', { kind: 'fly', to: 'board' });
    stage.layout.leave('b');

    expect(stage.layout.regionOf('b')).toBeNull();
    expect(stage.layout.arranged?.place).toEqual({ left: ['a'], right: [], board: ['board'] });
    expect(stage.traces).toEqual([{ name: 'b', motion: { kind: 'fly', to: 'board' }, hit: true }]);
  });
});

describe('the flight layer', () => {
  it('lifts an element over every region where its origin stands, follows it and drops it', () => {
    const stage = sidesStage();
    stage.layout.arrange('sides', { left: 'a', right: 'b' });
    const origin = stage.block('a').element;
    const flying = document.createElement('b');
    flying.textContent = '飞';

    const lifted = stage.layout.lift(flying, origin);

    const box = flying.parentElement;
    if (!box) throw new Error('Nothing was lifted');
    expect(box.className).toBe('lx-lift');
    expect(box.parentElement).toBe(stage.layout.flights.element);
    const rect = box.getBoundingClientRect();
    const at = origin.getBoundingClientRect();
    expect(rect.left).toBeCloseTo(at.left, 0);
    expect(rect.top).toBeCloseTo(at.top, 0);
    expect(rect.width).toBeCloseTo(at.width, 0);

    stage.layout.arrange('sides', { left: 'b', right: 'a' });
    lifted.align();
    expect(box.getBoundingClientRect().left).toBeCloseTo(origin.getBoundingClientRect().left, 0);

    lifted.drop();
    expect(box.isConnected).toBe(false);
  });

  it('crossfades new content in a control on stage, and changes it at once otherwise', async () => {
    const stage = sidesStage();
    stage.layout.arrange('sides', { left: 'a' });

    const result = stage.layout.crossfade('a', () => {
      stage.block('a').element.textContent = '丁';
      return 'changed';
    });

    expect(result).toBe('changed');
    expect(ghosts(stage).map((ghost) => ghost.textContent)).toEqual(['甲']);
    expect(moverOf(stage, 'a').getAnimations()).toHaveLength(1);
    expect(stage.layout.crossfade('b', () => 'offstage')).toBe('offstage');

    await emulateReducedMotion(true);
    expect(stage.layout.crossfade('a', () => 'still')).toBe('still');
    expect(ghosts(stage)).toHaveLength(1);
  });
});

describe('key frames', () => {
  it.each([0, 260, MOVE_MS])(
    'shows a change of arrangement %i ms in: one glides, one rises, one flies to the board',
    async (time) => {
      await expectScreenshotsAtEverySize(`stage-change-${time}ms`, undefined, {
        prepare: () => {
          const stage = sidesStage();
          stage.layout.arrange('sides', { left: 'a', right: 'b', board: 'board' });
          stage.layout.arrange(
            'sides',
            { left: 'c', right: 'a', board: 'board' },
            { animate: true, exit: { b: { kind: 'fly', to: 'board' } } },
          );
          holdAnimationsAt(time);
          return Promise.resolve();
        },
      });
    },
  );
});
