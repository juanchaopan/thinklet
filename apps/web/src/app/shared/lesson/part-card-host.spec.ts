import { Component, signal } from '@angular/core';
import { render, screen } from '@testing-library/angular';
import type { PracticePartProgress } from '@thinklet/contracts';
import { page, userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../testing/accessibility';
import { lessonComponents } from './engine/registry';
import { PartCardHost } from './part-card-host';

const SAMPLE_PARTS: readonly PracticePartProgress[] = [
  { tag: '(a)', result: 'right' },
  { tag: '(b)', result: 'wrong' },
  { tag: '(c)', result: 'none' },
];

const SECOND_PARTS: readonly PracticePartProgress[] = [
  { tag: '(a)', result: 'none' },
  { tag: '(b)', result: 'right' },
];

@Component({
  imports: [PartCardHost],
  template: `
    <button type="button" (click)="openFirst()">打开练习 2</button>
    <button type="button" (click)="openSecond()">打开练习 1</button>
    <app-part-card-host
      [open]="open()"
      [title]="title()"
      [parts]="parts()"
      (picked)="onPicked($event)"
      (dismissed)="onDismissed()"
    />
  `,
})
class TestPartCardPage {
  readonly open = signal(false);
  readonly title = signal('练习 2 · 基础节拍');
  readonly parts = signal<readonly PracticePartProgress[]>(SAMPLE_PARTS);
  readonly pickedTags: string[] = [];
  dismissCount = 0;

  openFirst(): void {
    this.title.set('练习 2 · 基础节拍');
    this.parts.set(SAMPLE_PARTS);
    this.open.set(true);
  }

  openSecond(): void {
    this.title.set('练习 1 · 数拍子和时值');
    this.parts.set(SECOND_PARTS);
    this.open.set(true);
  }

  onPicked(tag: string): void {
    this.pickedTags.push(tag);
    this.open.set(false);
  }

  onDismissed(): void {
    this.dismissCount += 1;
    this.open.set(false);
  }
}

/** Renders the test page and clicks the trigger button to open the 3-part card. */
async function openSampleCard() {
  const rendered = await render(TestPartCardPage);
  const trigger = screen.getByRole('button', { name: '打开练习 2' });
  await userEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', { name: '练习 2 · 基础节拍' });
  return { ...rendered, trigger, dialog };
}

/** Returns the three chip buttons of `SAMPLE_PARTS` in order. */
function sampleChips(): readonly [HTMLElement, HTMLElement, HTMLElement] {
  return [
    screen.getByRole('button', { name: '(a)，做对了' }),
    screen.getByRole('button', { name: '(b)，做错了' }),
    screen.getByRole('button', { name: '(c)，没做' }),
  ];
}

describe('PartCardHost', () => {
  it('loads the stage part-card component, shows part states, picks a part and passes axe', async () => {
    const { fixture, dialog } = await openSampleCard();
    expect(dialog.hidden).toBe(false);
    const [chipA, chipB, chipC] = sampleChips();
    expect(document.activeElement).toBe(chipA);
    expect(chipA.querySelector('svg')).not.toBeNull();
    expect(chipB.querySelector('svg')).not.toBeNull();
    expect(chipC.querySelector('svg')).toBeNull();
    await expectNoAxeViolations(dialog);

    await userEvent.click(chipB);
    expect(fixture.componentInstance.pickedTags).toEqual(['(b)']);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('dismisses on Escape, backdrop click, or close button and restores focus to the trigger', async () => {
    const { fixture, trigger } = await openSampleCard();

    const dismissWays = [
      () => userEvent.keyboard('{Escape}'),
      () => {
        const shade = document.querySelector<HTMLElement>('.st-layer-shade');
        if (!shade) {
          throw new Error('No backdrop shade rendered');
        }
        shade.click();
        return Promise.resolve();
      },
      () => userEvent.click(screen.getByRole('button', { name: '关闭' })),
    ];

    for (const [index, dismiss] of dismissWays.entries()) {
      if (index > 0) {
        await userEvent.click(trigger);
        await screen.findByRole('dialog', { name: '练习 2 · 基础节拍' });
      }
      await dismiss();
      expect(fixture.componentInstance.dismissCount).toBe(index + 1);
      expect(fixture.componentInstance.open()).toBe(false);
      expect(document.activeElement).toBe(trigger);
      await vi.waitFor(() => {
        expect(screen.queryByRole('dialog', { name: '练习 2 · 基础节拍' })).toBeNull();
      });
    }
  });

  it('traps Tab focus inside the open part card panel', async () => {
    await openSampleCard();
    const closeButton = screen.getByRole('button', { name: '关闭' });
    const [chipA, chipB, chipC] = sampleChips();
    expect(document.activeElement).toBe(chipA);

    await userEvent.tab();
    expect(document.activeElement).toBe(chipB);
    await userEvent.tab();
    expect(document.activeElement).toBe(chipC);
    await userEvent.tab();
    expect(document.activeElement).toBe(closeButton);
    await userEvent.tab();
    expect(document.activeElement).toBe(chipA);
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(closeButton);
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(chipC);
  });

  it('re-opens cleanly with a new title and parts and cleans up on destroy', async () => {
    const { fixture } = await openSampleCard();
    await userEvent.keyboard('{Escape}');

    await userEvent.click(screen.getByRole('button', { name: '打开练习 1' }));
    await expect.element(page.getByRole('dialog', { name: '练习 1 · 数拍子和时值' })).toBeVisible();
    expect(screen.getByRole('button', { name: '(a)，没做' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '(b)，做对了' })).toBeTruthy();

    fixture.destroy();
    expect(document.querySelector('.st-layer')).toBeNull();
  });

  it('hides cleanly and restores focus when closed externally or when loading fails', async () => {
    const { fixture, trigger } = await openSampleCard();

    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(trigger);

    const loadSpy = vi.spyOn(lessonComponents, 'load').mockRejectedValueOnce(new Error('offline'));
    try {
      await userEvent.click(trigger);
      await vi.waitFor(() => {
        expect(fixture.componentInstance.dismissCount).toBe(1);
      });
      expect(fixture.componentInstance.open()).toBe(false);
      expect(document.activeElement).toBe(trigger);
    } finally {
      loadSpy.mockRestore();
    }
  });
});
