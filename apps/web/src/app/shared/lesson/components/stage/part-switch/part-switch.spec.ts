import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { nextFrames } from '../../../../../../testing/pointer';
import { expectScreenshotsAtEverySize } from '../../../../../../testing/screenshots';
import { VIEWPORTS } from '../../../../../../testing/viewports';
import {
  drawControl,
  removeStages,
  useComponentStyles,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../stage-glass/stage-glass';
import './part-switch';

const LABELS = ['读题', '(a)', '(b)', '(c)', '(d)', '(e)', '(f)', '(g)', '(h)', '(i)'];

/** Parts with these labels; those from `locked` on cannot be gone to yet. */
function parts(count: number, locked = count): Array<{ label: string; enabled: boolean }> {
  return LABELS.slice(0, count).map((label, index) => ({ label, enabled: index < locked }));
}

function segments(host: HTMLElement): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>('.st-ps-seg')];
}

function pointer(type: string, x: number): PointerEvent {
  return new PointerEvent(type, { pointerId: 1, clientX: x, clientY: 30, bubbles: true });
}

beforeAll(async () => {
  await useComponentStyles(
    'base/font-cormorant-garamond/font-cormorant-garamond.css',
    'stage/stage-glass/stage-glass.css',
    'stage/part-switch/part-switch.css',
  );
});

afterEach(async () => {
  await removeStages();
});

describe('part-switch', () => {
  it('picks a part the child may go to, not the current one or one locked', async () => {
    const control = drawControl('part-switch', { items: parts(4, 3), current: 0 }, 'top');
    const tabs = segments(control.host);

    expect(page.getByRole('tablist', { name: '小题' }).element()).toBeDefined();
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
      'false',
    ]);
    await userEvent.click(page.getByRole('tab', { name: '(b)' }));
    tabs[0]?.click();
    tabs[3]?.click();

    expect(tabs[3]?.disabled).toBe(true);
    expect(control.events).toEqual([{ name: 'parts.pick', index: 2 }]);
    expect(() => control.instance.call('title.set')).toThrow('part-switch: title.set');
  });

  it('moves the focus along the parts with the arrow keys, past the locked ones', async () => {
    const control = drawControl('part-switch', { items: parts(5, 4), current: 1 }, 'top');
    const tabs = segments(control.host);
    tabs[1]?.focus();

    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(document.activeElement).toBe(tabs[3]);
    await userEvent.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(tabs[2]);
    await userEvent.keyboard('{Enter}');

    expect(control.events).toEqual([{ name: 'parts.pick', index: 2 }]);
  });

  it('marks parts handed in, right before, right and wrong, in what it says too', async () => {
    const control = drawControl('part-switch', { items: parts(5), current: 0 }, 'top');

    control.instance.call('parts.set', {
      items: [
        { label: '读题' },
        { label: '(a)', done: true },
        { label: '(b)', tick: true },
        { label: '(c)', done: true, mark: 'right' },
        { label: '(d)', mark: 'wrong' },
      ],
      current: 1,
    });

    const tabs = segments(control.host);
    expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual([
      '读题',
      '(a)，交了',
      '(b)，以前做对了',
      '(c)，做对了',
      '(d)，做错了',
    ]);
    expect(tabs.map((tab) => tab.querySelector('.st-ps-seal')?.className ?? '')).toEqual([
      '',
      '',
      'st-ps-seal st-ps-tick st-ps-pop',
      'st-ps-seal st-ps-right st-ps-pop',
      'st-ps-seal st-ps-wrong st-ps-pop',
    ]);
    expect(control.instance.getState()).toMatchObject({ current: 1 });
    await expectNoAxeViolations(control.host);
    await expectScreenshotsAtEverySize('part-switch-marks');
  });

  it('is not shown with one part', () => {
    const control = drawControl('part-switch', { items: parts(1) }, 'top');
    expect(control.host.querySelector<HTMLElement>('.st-ps')?.hidden).toBe(true);
    control.instance.setState({ items: parts(2), current: 1 });
    expect(control.host.querySelector<HTMLElement>('.st-ps')?.hidden).toBe(false);
  });

  it('slides its row to bring the current part to the middle when the labels do not fit, and a swipe picks nothing', async () => {
    await page.viewport(VIEWPORTS.phone.width, VIEWPORTS.phone.height);
    const control = drawControl('part-switch', { items: parts(10), current: 8 }, 'top');
    await nextFrames();
    const bar = control.host.querySelector<HTMLElement>('.st-ps');
    const row = control.host.querySelector<HTMLElement>('.st-ps-row');
    if (bar === null || row === null) throw new Error('No bar');

    expect(row.style.transform).toMatch(/^translateX\(-\d/);
    expect(bar.classList.contains('st-cut-start')).toBe(true);
    await expectScreenshotsAtEverySize('part-switch-slid', undefined, { sizes: ['phone'] });

    const before = row.style.transform;
    const tab = segments(control.host)[5];
    tab?.dispatchEvent(pointer('pointerdown', 200));
    tab?.dispatchEvent(pointer('pointermove', 260));
    tab?.dispatchEvent(pointer('pointerup', 260));
    tab?.click();

    expect(row.style.transform).not.toBe(before);
    expect(control.events).toEqual([]);
  });
});
