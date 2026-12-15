import type { Motion, MotionTarget } from '@thinklet/contracts';

// How things move on the stage, so the eye can follow every change: a
// control that stays glides from where it stood to where it stands, one
// that comes in rises into place or grows out of a target, one that leaves
// fades where it stood or flies into a target and shrinks to its size, and
// new content in a control crossfades in its place. What flies from one
// region to another moves in the flight layer, over every region: the copy
// of a control that leaves, and whatever a control lifts there while it
// flies. When the system asks for less motion nothing moves: every change
// is shown at once.

/** How long a control glides to its new place. */
export const MOVE_MS = 520;
/** How long a control that leaves fades. */
export const FADE_MS = 300;
/** How long a control that leaves flies into its target. */
export const FLY_MS = 700;
/** How long after a change the first control that comes in starts rising. */
export const ENTER_DELAY_MS = 140;
/** How much later each next control that comes in starts rising. */
export const STAGGER_MS = 110;
/** The stage's motion curve: slow to start, slower to settle. */
export const EASE = 'cubic-bezier(.6, 0, .25, 1)';
/** How long old content fades out of a control, and new content rises in, a little later. */
const SWAP_OUT_MS = 300;
const SWAP_IN_MS = 420;
const SWAP_IN_DELAY_MS = 180;

/** A rectangle on screen, in CSS pixels. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where a control stood: its rect on screen and its own width before any scaling. */
export interface Placed {
  rect: Rect;
  width: number;
}

/** Finds where a motion's target stands on screen, null when it shows nothing. */
export type FindTarget = (target: MotionTarget) => Rect | null;

/** Something lifted into the flight layer: align() follows its origin again, drop() takes it away. */
export interface Lifted {
  align(): void;
  drop(): void;
}

/** Whether the system asks for less motion; then every change is shown at once. */
export function stillMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** An element's rect on screen. */
export function rectOf(element: Element): Rect {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left, top, width, height };
}

/** A rect something can fly to: one with a size. */
export function sized(rect: Rect | null): Rect | null {
  return rect && (rect.width > 0 || rect.height > 0) ? rect : null;
}

function fixed(value: number, digits = 1): string {
  return value.toFixed(digits);
}

/** A control still on stage glides from its old rect to its new one. */
export function glide(mover: HTMLElement, before: Rect, after: Rect): void {
  const still =
    Math.abs(after.left - before.left) < 0.5 &&
    Math.abs(after.top - before.top) < 0.5 &&
    Math.abs(after.width - before.width) < 0.5;
  if (still) return;
  const scale = after.width / (mover.offsetWidth || 1) || 1;
  const dx = (before.left - after.left) / scale;
  const dy = (before.top - after.top) / scale;
  const from = `translate(${fixed(dx)}px,${fixed(dy)}px) scale(${fixed(before.width / after.width, 4)})`;
  mover.animate(
    [
      { transformOrigin: '0 0', transform: from },
      { transformOrigin: '0 0', transform: 'none' },
    ],
    { duration: MOVE_MS, easing: EASE },
  );
}

/** The key frames of a copy flying from where it stood into a target, shrinking to fit it. */
function flight(from: Rect, to: Rect, scale: number): Keyframe[] {
  const fit = Math.min(to.width / from.width, to.height / from.height);
  const dx = to.left + to.width / 2 - (from.left + (from.width * fit) / 2);
  const dy = to.top + to.height / 2 - (from.top + (from.height * fit) / 2);
  const there = `translate(${fixed(dx)}px,${fixed(dy)}px) scale(${fixed(scale * fit, 4)})`;
  return [
    { transform: `scale(${fixed(scale, 4)})`, opacity: 1 },
    { transform: there, opacity: 0.85, offset: 0.8 },
    { transform: there, opacity: 0 },
  ];
}

/** The flight layer over every region of the stage, and the motions that pass through it. */
export class FlightLayer {
  /** `find` says where a motion's target stands on screen. */
  constructor(
    readonly element: HTMLElement,
    private readonly find: FindTarget,
  ) {}

  /** A control coming in rises into place, after those before it, or grows out of the target it flies from. */
  comeIn(mover: HTMLElement, motion: Motion, order: number): void {
    if (motion.kind === 'cut') return;
    const from = motion.kind === 'fly' && motion.from !== undefined ? this.find(motion.from) : null;
    const after = rectOf(mover);
    if (from && after.width) {
      const start = {
        left: from.left + from.width / 2 - after.width * 0.05,
        top: from.top + from.height / 2 - after.height * 0.05,
        width: after.width * 0.1,
        height: after.height * 0.1,
      };
      glide(mover, start, after);
      mover.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1 }], {
        duration: MOVE_MS,
        easing: 'linear',
      });
      return;
    }
    mover.animate(
      [
        { opacity: 0, transform: 'translateY(16px)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: MOVE_MS,
        delay: ENTER_DELAY_MS + order * STAGGER_MS,
        easing: EASE,
        fill: 'backwards',
      },
    );
  }

  /**
   * A control that has left: a copy of it, where it stood, fades there or
   * flies into its target and shrinks to the target's size. Returns whether
   * it flew; a target that shows nothing is no target, and the copy fades.
   */
  goOut(mover: HTMLElement, before: Placed, motion: Motion): boolean {
    if (motion.kind === 'cut') return false;
    const ghost = this.ghostOf(mover, before);
    const scale = before.rect.width / (before.width || 1);
    const target = motion.kind === 'fly' && motion.to !== undefined ? this.find(motion.to) : null;
    const animation = target
      ? ghost.animate(flight(before.rect, target, scale), {
          duration: FLY_MS,
          easing: EASE,
          fill: 'forwards',
        })
      : ghost.animate(
          [{ opacity: 1 }, { opacity: 0, transform: `scale(${fixed(scale * 0.96, 4)})` }],
          { duration: FADE_MS, easing: 'ease-in', fill: 'forwards' },
        );
    animation.onfinish = () => {
      ghost.remove();
    };
    return target !== null;
  }

  /**
   * Puts an element in the flight layer, in a box standing where its
   * origin stands, at the origin's place and scale, so the element keeps
   * the origin's own pixels while it flies over every region.
   */
  lift(element: HTMLElement, origin: HTMLElement): Lifted {
    const layer = this.element;
    const box = document.createElement('div');
    box.className = 'lx-lift';
    box.setAttribute('aria-hidden', 'true');
    box.append(element);
    layer.append(box);
    const align = () => {
      const frame = layer.getBoundingClientRect();
      const rect = origin.getBoundingClientRect();
      const width = origin.offsetWidth || 1;
      const scale = rect.width / width || 1;
      box.style.width = `${width}px`;
      box.style.height = `${origin.offsetHeight}px`;
      box.style.transform = `translate(${fixed(rect.left - frame.left)}px,${fixed(rect.top - frame.top)}px) scale(${fixed(scale, 4)})`;
    };
    align();
    return {
      align,
      drop: () => {
        box.remove();
      },
    };
  }

  /**
   * New content in a control on stage: the old drawing lifts a little and
   * fades where it stood, the new one rises into place a moment later.
   * Returns what the change returns.
   */
  crossfade<T>(mover: HTMLElement, change: () => T): T {
    if (stillMotion() || !mover.offsetWidth) return change();
    const rect = rectOf(mover);
    const ghost = this.ghostOf(mover, { rect, width: mover.offsetWidth });
    const scale = fixed(rect.width / mover.offsetWidth, 4);
    const result = change();
    const fading = ghost.animate(
      [
        { opacity: 1, transform: `scale(${scale})` },
        { opacity: 0, transform: `translateY(-10px) scale(${scale})` },
      ],
      { duration: SWAP_OUT_MS, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' },
    );
    fading.onfinish = () => {
      ghost.remove();
    };
    mover.animate(
      [
        { opacity: 0, transform: 'translateY(12px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: SWAP_IN_MS, delay: SWAP_IN_DELAY_MS, easing: EASE, fill: 'backwards' },
    );
    return result;
  }

  /** A copy of a mover in the flight layer, standing where the mover stood, at its scale. */
  private ghostOf(mover: HTMLElement, before: Placed): HTMLElement {
    const frame = rectOf(this.element);
    const ghost = mover.cloneNode(true) as HTMLElement;
    ghost.classList.add('lx-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.removeAttribute('id');
    ghost.inert = true;
    ghost.style.left = `${before.rect.left - frame.left}px`;
    ghost.style.top = `${before.rect.top - frame.top}px`;
    ghost.style.width = `${before.width}px`;
    ghost.style.transform = `scale(${fixed(before.rect.width / (before.width || 1), 4)})`;
    this.element.append(ghost);
    return ghost;
  }
}
