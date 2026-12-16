import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { expectScreenshotsAtEverySize } from '../../../../../../testing/screenshots';
import { lessonComponents } from '../../../engine/registry';
import {
  controlStage,
  drawControl,
  eventNames,
  removeStages,
  useComponentStyles,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import './stage-glass';
import '../close/close';
import '../scene-prev/scene-prev';
import '../scene-next/scene-next';
import '../replay/replay';

/** The round buttons of the stage: each component's interface and the words it says. */
const BUTTONS = [
  { name: 'close', face: 'leave', label: '回到书本' },
  { name: 'scene-prev', face: 'back', label: '上一幕' },
  { name: 'scene-next', face: 'forward', label: '下一幕' },
  { name: 'replay', face: 'restart', label: '从头再讲一遍' },
] as const;

function buttonOf(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector('button');
  if (button === null) throw new Error('The control drew no button');
  return button;
}

beforeAll(async () => {
  await useComponentStyles('stage/stage-glass/stage-glass.css');
});

afterEach(async () => {
  await removeStages();
});

describe('the stage glass', () => {
  it('registers the look and a round button for each scene and book control', () => {
    expect(lessonComponents.get('stage-glass')).toEqual({});
    for (const { name, face } of BUTTONS) {
      expect(lessonComponents.get(name)?.interfaces).toEqual([face]);
      expect(lessonComponents.get(name)?.fluid).toBe(true);
    }
  });

  it('presses each button once per click, by mouse or keyboard, and names it in Chinese', async () => {
    for (const { name, face, label } of BUTTONS) {
      const control = drawControl(name);
      control.instance.call(`${face}.set`, { shown: true });
      await userEvent.click(page.getByRole('button', { name: label }));
      buttonOf(control.host).focus();
      await userEvent.keyboard('{Enter}');
      expect(eventNames(control)).toEqual([`${face}.press`, `${face}.press`]);
      await removeStages();
    }
  });

  it('cannot be pressed disabled, calls to be pressed when ready, and hides when told', () => {
    const control = drawControl('scene-next');
    const button = buttonOf(control.host);

    control.instance.call('forward.set', { ready: true });
    expect(button.classList.contains('st-ready')).toBe(true);

    control.instance.call('forward.set', { enabled: false });
    button.click();
    expect(button.disabled).toBe(true);
    expect(button.classList.contains('st-ready')).toBe(false);
    expect(control.events).toEqual([]);

    control.instance.setState({ enabled: true, ready: false, shown: false });
    expect(button.hidden).toBe(true);
    expect(control.instance.getState()).toEqual({ enabled: true, ready: false, shown: false });
    expect(() => control.instance.call('back.set', {})).toThrow('forward: back.set');
  });

  it('shows replay only once the lecture has been heard, growing in', async () => {
    const control = drawControl('replay');
    const button = buttonOf(control.host);
    expect(button.hidden).toBe(true);

    control.instance.call('restart.set', { shown: true });

    expect(button.hidden).toBe(false);
    expect(button.getAnimations()).toHaveLength(1);
    control.instance.call('restart.set', { shown: false });
    await Promise.all(button.getAnimations().map((animation) => animation.finished));
    expect(button.hidden).toBe(true);
  });

  it('draws the round buttons on the stage, one ready and one disabled', async () => {
    const stage = controlStage();
    drawControl('close', {}, 'top-end', stage);
    const back = drawControl('scene-prev', {}, 'bottom-start', stage);
    const next = drawControl('scene-next', {}, 'bottom-end', stage);
    const replay = drawControl('replay', {}, 'center', stage);
    back.instance.setState({ enabled: false });
    next.instance.setState({ ready: true });
    replay.instance.setState({ shown: true });

    await expectNoAxeViolations(stage);
    await expectScreenshotsAtEverySize('stage-buttons');
  });
});
