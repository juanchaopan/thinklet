import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { expectScreenshotsAtEverySize } from '../../../../../../testing/screenshots';
import {
  drawControl,
  eventNames,
  removeStages,
  useComponentStyles,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../stage-glass/stage-glass';
import './part-card';

/** A practice of four parts: right, wrong, not done, right. */
const FOUR = {
  items: [
    { label: '(a)', state: 'right' },
    { label: '(b)', state: 'wrong' },
    { label: '(c)', state: 'none' },
    { label: '(d)', state: 'right' },
  ],
};

const INPUT = { no: 3, title: '练习 1：音符的时值' };

/** Eight parts, every one right. */
const EIGHT = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((label) => ({ label, state: 'right' }));

function layerOf(host: HTMLElement): HTMLElement {
  const layer = host.querySelector<HTMLElement>('.st-layer');
  if (layer === null) throw new Error('No layer');
  return layer;
}

/** The column count the card gave its chips. */
function columnsOf(host: HTMLElement): string | undefined {
  const panel = layerOf(host).querySelector<HTMLElement>('.st-layer-panel');
  return panel?.style.getPropertyValue('--st-pc-cols');
}

beforeAll(async () => {
  await useComponentStyles(
    'base/font-cormorant-garamond/font-cormorant-garamond.css',
    'stage/stage-glass/stage-glass.css',
    'stage/part-card/part-card.css',
  );
});

afterEach(async () => {
  await removeStages();
});

describe('part-card', () => {
  it('says how each part stands by colour and sign, its state in each chip’s name', async () => {
    const card = drawControl('part-card', INPUT);
    expect(layerOf(card.host).hidden).toBe(true);

    card.instance.call('card.show', FOUR);

    const dialog = page.getByRole('dialog', { name: '3 练习 1：音符的时值' });
    await expect.element(dialog).toBeVisible();
    const chips = [...card.host.querySelectorAll<HTMLElement>('.st-pc-chip')];
    expect(chips.map((chip) => chip.getAttribute('aria-label'))).toEqual([
      '(a)，做对了',
      '(b)，做错了',
      '(c)，没做',
      '(d)，做对了',
    ]);
    const signed = chips.map((chip) => chip.querySelector('svg') !== null);
    expect(signed).toEqual([true, true, false, true]);
    expect(document.activeElement).toBe(chips[0]);
    expect(card.instance.getState()).toEqual({ open: true, offline: false, ...FOUR });
    await expectNoAxeViolations(layerOf(card.host));
    await expectScreenshotsAtEverySize('part-card-four');
  });

  it('picks the part tapped and closes; a tap outside or Esc closes without a pick', async () => {
    const card = drawControl('part-card', INPUT);
    card.instance.call('card.show', FOUR);

    await userEvent.click(page.getByRole('button', { name: '(b)，做错了' }));
    expect(card.events).toEqual([{ name: 'card.pick', index: 1 }]);
    expect(card.instance.getState()).toMatchObject({ open: false });

    card.instance.call('card.show', FOUR);
    await userEvent.keyboard('{Escape}');
    card.instance.setState({ ...FOUR, open: true });
    layerOf(card.host).querySelector<HTMLElement>('.st-layer-shade')?.click();
    card.instance.call('card.hide');

    expect(eventNames(card)).toEqual(['card.pick', 'card.close', 'card.close']);
  });

  it('stands its chips in up to five columns and never narrower than three', () => {
    const card = drawControl('part-card', { title: '练习' });

    card.instance.call('card.show', { items: [{ label: '1', state: 'none' }] });
    expect(columnsOf(card.host)).toBe('3');
    card.instance.call('card.show', { items: EIGHT });
    expect(columnsOf(card.host)).toBe('5');
    expect(card.host.querySelectorAll('.st-pc-chip')).toHaveLength(8);
  });

  it('says the network is down, with 再试一次, until everything is sent', async () => {
    const card = drawControl('part-card', INPUT);
    card.instance.call('card.show', { offline: true });

    const retry = page.getByRole('button', { name: '再试一次' });
    await expect.element(retry).toHaveFocus();
    await expect.element(page.getByText('网络断了，连上以后就交上')).toBeVisible();
    await expectScreenshotsAtEverySize('part-card-offline');
    await userEvent.click(retry);

    expect(eventNames(card)).toEqual(['card.retry']);
    card.instance.stop();
    expect(layerOf(card.host).hidden).toBe(true);
    expect(() => card.instance.call('card.flip')).toThrow('part-card: card.flip');
  });
});
