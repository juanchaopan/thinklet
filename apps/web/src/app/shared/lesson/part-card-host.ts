import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PendingTasks,
  ViewEncapsulation,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import type { PracticePartProgress } from '@thinklet/contracts';
import { COMPONENTS_FOLDER, lessonComponents } from './engine/registry';

/** The stage component hosted on the page (lessons.md, 小题卡片). */
const PART_CARD_COMPONENT = 'part-card';

/** Minimal practice stage environment required to instantiate `part-card`. */
const CARD_ENVIRONMENT: LessonComponentEnvironment = {
  mode: 'practice',
  moveMs: 0,
  swap: (change: () => void) => {
    change();
  },
  lift: () => undefined,
};

/** SVG namespace used to create the page-host close icon without innerHTML. */
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Creates the 44×44 circular close button appended to `.st-pc-head` on standard pages. */
function createCloseButton(onClose: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tl-pc-close';
  button.setAttribute('aria-label', '关闭');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'm5.5 5.5 9 9m0-9-9 9');
  svg.append(path);
  button.append(svg);
  button.addEventListener('click', onClose);
  return button;
}

/** Cycles Tab focus within visible controls of the open card panel so focus stays inside the modal layer. */
function trapTabFocus(panel: HTMLElement | null, event: KeyboardEvent): void {
  if (event.key !== 'Tab' || panel === null) {
    return;
  }
  const focusable = Array.from(
    panel.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
  ).filter((element) => element.closest('[hidden]') === null);
  if (focusable.length === 0) {
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !panel.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Angular host for the stage `part-card` component on standard pages such as
 * the child's book contents page (lessons.md, 小题卡片; look.md, 小题卡片).
 *
 * Loads `part-card` and its declared needs from the published components
 * folder via `lessonComponents`, renders the real stage component inside a
 * fresh mount container per opening so document listeners clean up cleanly,
 * traps Tab focus while open, and restores focus to the trigger when closed
 * without picking a part. Place it outside any ancestor with a CSS transform
 * because `part-card` uses a `position: fixed` layer.
 *
 * Display-only: never calls any API.
 */
@Component({
  selector: 'app-part-card-host',
  host: {
    class: 'tl-page-part-card',
    '(keydown)': 'onKeydown($event)',
  },
  template: `<div #container></div>`,
  styleUrl: './part-card-host.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartCardHost {
  /** Whether the part card overlay is shown. */
  readonly open = input.required<boolean>();
  /** Heading shown at the top of the card, e.g. `练习 2 · 判断拍号`. */
  readonly title = input.required<string>();
  /** Each part's tag and latest result (`right`, `wrong`, `none`). */
  readonly parts = input.required<readonly PracticePartProgress[]>();
  /** Base URL of the published lesson components directory. */
  readonly base = input(`/${COMPONENTS_FOLDER}`);

  /** Emits the chosen part's tag when the child selects a chip. */
  readonly picked = output<string>();
  /** Emits when the card is dismissed via backdrop click, Escape, or load failure. */
  readonly dismissed = output();

  private readonly pendingTasks = inject(PendingTasks);
  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('container');

  private instance: LessonComponentInstance | null = null;
  private trigger: HTMLElement | null = null;
  private generation = 0;
  private shown = false;
  private destroyed = false;

  constructor() {
    effect(() => {
      const open = this.open();
      const title = this.title();
      const parts = this.parts();
      const base = this.base();
      untracked(() => {
        if (open) {
          void this.openCard(title, parts, base);
        } else {
          this.closeCard();
        }
      });
    });

    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.generation += 1;
      this.teardown();
    });
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.shown) {
      return;
    }
    const panel = this.container().nativeElement.querySelector<HTMLElement>('.st-layer-panel');
    trapTabFocus(panel, event);
  }

  private async openCard(
    title: string,
    parts: readonly PracticePartProgress[],
    base: string,
  ): Promise<void> {
    const run = ++this.generation;
    if (!this.shown && document.activeElement instanceof HTMLElement) {
      this.trigger = document.activeElement;
    }
    const done = this.pendingTasks.add();
    try {
      await lessonComponents.load([PART_CARD_COMPONENT], base);
    } catch {
      if (run === this.generation && !this.destroyed) {
        this.restoreFocus();
        this.dismissed.emit();
      }
      return;
    } finally {
      done();
    }
    if (run !== this.generation || this.destroyed || !this.open()) {
      return;
    }
    this.mountAndShow(title, parts);
  }

  private mountAndShow(title: string, parts: readonly PracticePartProgress[]): void {
    const create = lessonComponents.get(PART_CARD_COMPONENT)?.create;
    if (create === undefined) {
      this.restoreFocus();
      this.dismissed.emit();
      return;
    }
    this.teardown();
    const mount = document.createElement('div');
    this.container().nativeElement.replaceChildren(mount);
    const instance = create(mount, { title }, CARD_ENVIRONMENT);
    this.instance = instance;
    this.shown = true;
    const head = mount.querySelector<HTMLElement>('.st-pc-head');
    head?.append(
      createCloseButton(() => {
        if (instance !== this.instance || !this.shown) {
          return;
        }
        instance.call('card.hide');
        this.finishDismiss();
      }),
    );
    instance.on((event) => {
      if (instance === this.instance) {
        this.handleCardEvent(event, parts);
      }
    });
    instance.call('card.show', {
      items: parts.map(({ tag, result }) => ({ label: tag, state: result })),
    });
  }

  private handleCardEvent(
    event: LessonComponentEvent,
    parts: readonly PracticePartProgress[],
  ): void {
    if (event.name === 'card.pick') {
      this.shown = false;
      this.trigger = null;
      const chosen = parts.at(Number(event['index']));
      if (chosen !== undefined) {
        this.picked.emit(chosen.tag);
      }
      return;
    }
    if (event.name === 'card.close') {
      this.finishDismiss();
    }
  }

  private finishDismiss(): void {
    this.shown = false;
    this.restoreFocus();
    this.dismissed.emit();
  }

  private closeCard(): void {
    this.generation += 1;
    if (!this.shown) {
      return;
    }
    this.shown = false;
    this.instance?.call('card.hide');
    this.restoreFocus();
  }

  private teardown(): void {
    this.instance?.stop();
    this.instance = null;
    this.shown = false;
    this.container().nativeElement.replaceChildren();
  }

  private restoreFocus(): void {
    const target = this.trigger;
    this.trigger = null;
    if (target?.isConnected) {
      target.focus({ preventScroll: true });
    }
  }
}
