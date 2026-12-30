import { render } from '@testing-library/angular';
import { ALE_ID, DOUDOU_ID, XIAOMI_ID } from '../../../testing/children';
import { JIANGUO_ID, LINYUE_ID, ZIHANG_ID } from '../../../testing/sample-data';
import { Avatar, avatarColor } from './avatar';

/** Fixed ids, one after another, to see how the colours spread. */
const MANY_IDS = Array.from(
  { length: 50 },
  (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
);

describe('avatarColor', () => {
  it('gives the parents of the design their colours', () => {
    expect(avatarColor(LINYUE_ID)).toContain('bg-av-terracotta-bg');
    expect(avatarColor(ZIHANG_ID)).toContain('bg-av-sapphire-bg');
    expect(avatarColor(JIANGUO_ID)).toContain('bg-av-emerald-bg');
  });

  it('gives the children of the design their colours by the same rule', () => {
    expect(avatarColor(XIAOMI_ID)).toContain('bg-av-plum-bg');
    expect(avatarColor(DOUDOU_ID)).toContain('bg-av-amber-bg');
    expect(avatarColor(ALE_ID)).toContain('bg-av-emerald-bg');
  });

  it('gives the same person the same colour every time', () => {
    expect(MANY_IDS.map(avatarColor)).toEqual(MANY_IDS.map(avatarColor));
  });

  it('uses all five colours across people', () => {
    expect([...new Set(MANY_IDS.map(avatarColor))]).toHaveLength(5);
  });
});

describe('Avatar', () => {
  it('shows the first character of the name, hidden from screen readers', async () => {
    const { container } = await render(Avatar, {
      inputs: { name: '林悦', personId: LINYUE_ID },
    });

    expect(container.textContent).toBe('林');
    expect(container.getAttribute('aria-hidden')).toBe('true');
    expect(container.getBoundingClientRect().width).toBe(36);
  });

  it('keeps a character made of several code points whole', async () => {
    const { container } = await render(Avatar, {
      inputs: { name: '👩‍👧小美', personId: LINYUE_ID },
    });

    expect(container.textContent).toBe('👩‍👧');
  });

  it("takes the person's own colour", async () => {
    const { container } = await render(Avatar, {
      inputs: { name: '周子航', personId: ZIHANG_ID },
    });

    expect(container.classList).toContain('bg-av-sapphire-bg');
    expect(container.classList).toContain('text-av-sapphire-ink');
  });

  it.each([
    ['small', 32],
    ['large', 40],
    ['bar', 32],
    ['profile', 64],
    ['greeting', 80],
    ['pick', 80],
  ] as const)('is %s at %i px', async (size, width) => {
    const { container } = await render(Avatar, {
      inputs: { name: '周子航', personId: ZIHANG_ID, size },
    });

    expect(container.getBoundingClientRect().width).toBe(width);
  });
});
