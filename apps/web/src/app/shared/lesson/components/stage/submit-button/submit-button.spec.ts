import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { emulateReducedMotion } from '../../../../../../testing/pointer';
import { expectScreenshotsAtEverySize } from '../../../../../../testing/screenshots';
import {
  drawControl,
  eventNames,
  removeStages,
  useComponentStyles,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../stage-glass/stage-glass';
import './submit-button';

function pill(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('.st-pill');
  if (button === null) throw new Error('No submit button');
  return button;
}

beforeAll(async () => {
  await useComponentStyles(
    'stage/stage-glass/stage-glass.css',
    'stage/submit-button/submit-button.css',
  );
});

afterEach(async () => {
  await removeStages();
  await emulateReducedMotion(false);
});

describe('submit-button', () => {
  it('says 提交 and sends one press per click or key, nothing asked first', async () => {
    const control = drawControl('submit-button', {}, 'bottom-end');

    await userEvent.click(page.getByRole('button', { name: '提交' }));
    pill(control.host).focus();
    await userEvent.keyboard(' ');

    expect(eventNames(control)).toEqual(['submit.press', 'submit.press']);
    expect(control.instance.getState()).toEqual({ mode: 'submit', ready: false, enabled: true });
  });

  it('slides its word to the one for its use: 已提交, 看成绩, 看答案', async () => {
    const control = drawControl('submit-button', {}, 'bottom-end');
    const button = pill(control.host);
    const word = () => button.querySelector('.st-pill-word');

    control.instance.call('submit.set', { mode: 'sent', enabled: false });

    expect(word()?.classList.contains('st-pill-swap')).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('已提交');
    expect(button.disabled).toBe(true);
    await expect.poll(() => word()?.textContent).toBe('已提交');
    expect(word()?.classList.contains('st-pill-swap')).toBe(false);

    control.instance.call('submit.set', { mode: 'score', enabled: true });
    control.instance.stop();
    expect(word()?.textContent).toBe('看成绩');

    await emulateReducedMotion(true);
    control.instance.call('submit.set', { mode: 'reveal' });
    expect(word()?.textContent).toBe('看答案');
    control.instance.setState({ mode: 'nonsense' });
    expect(word()?.textContent).toBe('提交');
    expect(() => control.instance.call('card.show')).toThrow('submit-button: card.show');
  });

  it('calls to be pressed once every answer is given, and not while disabled', async () => {
    const control = drawControl('submit-button', {}, 'bottom-end');
    const button = pill(control.host);

    control.instance.setState({ ready: true });
    expect(button.classList.contains('st-ready')).toBe(true);
    await expectNoAxeViolations(control.host);
    await expectScreenshotsAtEverySize('submit-ready');

    control.instance.setState({ enabled: false });
    expect(button.classList.contains('st-ready')).toBe(false);
    button.click();
    expect(control.events).toEqual([]);
  });
});
