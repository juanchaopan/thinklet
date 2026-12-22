import { stillMotion } from './motion';

// The wheel. It turns a row or a column of items that does not fit its view
// into a wheel: the item in focus stands in the middle at full size, the
// ones before and after shrink and fade with their distance from it, packed
// against each other. A finger, a mouse wheel or a mouse drag turns it; it
// comes to rest on the nearest item, gives a little past either end, and a
// flick carries it on. The items stay in the view's normal flow and the
// wheel only moves and scales them, so whatever owns them keeps laying them
// out. The view must be the items' offset parent (positioned) and clip what
// it holds.

/** The scale of an item zero to three places from the focus. */
const SCALES = [1, 0.8, 0.68, 0.6];
/** The opacity of an item zero to four places from the focus. */
const OPACITIES = [1, 0.82, 0.55, 0.3, 0];
/** How far a press moves before it is a drag rather than a tap. */
const DRAG_PX = 6;
/** How much of a drag past either end the wheel follows. */
const RUBBER = 0.35;
/** How far a flick carries on: its speed over this long. */
const FLICK_MS = 180;
/** A mouse wheel's travel that turns the wheel by one item. */
const WHEEL_PX = 140;
/** A line of mouse wheel travel, in pixels. */
const LINE_PX = 16;
/** How long after the last mouse wheel step the wheel comes to rest. */
const IDLE_MS = 140;
/** How far a mouse wheel may turn past either end. */
const OVERTURN = 0.3;
/** The distance between neighbouring middles when there is nothing to measure. */
const UNIT_PX = 80;
/** The shortest distance between neighbouring middles a drag follows. */
const MIN_UNIT_PX = 30;
/** How many recent moves of a drag tell its speed. */
const SAMPLES = 6;

/** A value read from a table at a distance, between its entries; the last one past its end. */
function fromTable(table: readonly number[], distance: number): number {
  const d = Math.abs(distance);
  const index = Math.floor(d);
  const last = table.length - 1;
  if (index >= last) return table[last];
  return table[index] + (table[index + 1] - table[index]) * (d - index);
}

/** The stage's motion curve, cubic-bezier(.6, 0, .25, 1), at a moment from 0 to 1. */
export function easeAt(t: number): number {
  const x = (u: number) => 3 * u * (1 - u) * (1 - u) * 0.6 + 3 * u * u * (1 - u) * 0.25 + u ** 3;
  const y = (u: number) => 3 * u * u * (1 - u) + u ** 3;
  let low = 0;
  let high = 1;
  let u = t;
  for (let step = 0; step < 24; step += 1) {
    u = (low + high) / 2;
    if (x(u) < t) low = u;
    else high = u;
  }
  return y(u);
}

/** Takes away what a wheel set on an item, leaving it in its natural flow. */
export function unturned(element: HTMLElement): void {
  element.style.transform = '';
  element.style.opacity = '';
  element.style.visibility = '';
  element.style.zIndex = '';
}

/** What a wheel turns, and what it tells when it comes to rest. */
export interface WheelOptions {
  /** Along which axis the items stand. */
  axis: 'x' | 'y';
  /** The items in their order. */
  items: () => HTMLElement[];
  /** Called with the index of the item in focus whenever the wheel comes to rest. */
  onTurn?: (index: number) => void;
}

/** An item's natural middle and length along the axis. */
interface Measured {
  element: HTMLElement;
  length: number;
  middle: number;
}

/** A turn on its way: from where, to where, since when and for how long. */
interface Turn {
  from: number;
  to: number;
  start: number;
  duration: number;
}

/** A press on the wheel, until it ends. */
interface Press {
  x: number;
  y: number;
  at: number;
  startPosition: number;
  unit: number;
  drag: boolean;
  pointer: number;
  samples: Array<{ time: number; at: number }>;
}

type Listener = [string, (event: Event) => void, AddEventListenerOptions?];

/** A row or a column of items turned as a wheel. */
export class Wheel {
  /** Along which axis the items stand. */
  axis: 'x' | 'y';
  /** Whether the items turn (on) or stand in their natural flow (off). */
  active = false;
  private position = 0;
  private turn: Turn | null = null;
  private press: Press | null = null;
  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners: Listener[];

  constructor(
    private readonly view: HTMLElement,
    private readonly options: WheelOptions,
  ) {
    this.axis = options.axis;
    this.listeners = [
      ['pointerdown', (event) => this.onDown(event as PointerEvent)],
      ['pointermove', (event) => this.onMove(event as PointerEvent)],
      ['pointerup', (event) => this.onUp(event as PointerEvent)],
      ['pointercancel', (event) => this.onUp(event as PointerEvent)],
      ['wheel', (event) => this.onWheel(event as WheelEvent), { passive: false }],
    ];
    for (const [type, listener, listenerOptions] of this.listeners) {
      view.addEventListener(type, listener, listenerOptions);
    }
  }

  /** The items shown, in their order. */
  items(): HTMLElement[] {
    return this.options.items().filter((element) => !element.hidden);
  }

  /** The index of the item in focus. */
  focusIndex(): number {
    return Math.max(0, Math.min(this.last(), Math.round(this.position)));
  }

  /** Turns the wheel on (the items move) or off (they stand in their natural flow). */
  on(active: boolean): void {
    if (active === this.active) {
      if (active) this.layout();
      return;
    }
    this.active = active;
    this.view.classList.toggle('wheel-on', active);
    if (!active) {
      this.turn = null;
      this.items().forEach(unturned);
      return;
    }
    this.position = Math.max(0, Math.min(this.last(), this.position));
    this.layout();
  }

  /** Turns to an item, gliding unless told not to or the system asks for less motion. */
  focus(index: number, animated = true): void {
    const to = Math.max(0, Math.min(this.last(), index));
    if (!this.active || !animated || stillMotion() || Math.abs(to - this.position) < 0.001) {
      this.turn = null;
      this.position = to;
      this.layout();
      this.options.onTurn?.(this.focusIndex());
      return;
    }
    const distance = Math.abs(to - this.position);
    this.turn = {
      from: this.position,
      to,
      start: performance.now(),
      duration: Math.min(620, 260 + 140 * distance),
    };
    this.kick();
  }

  /** Places every item by where the wheel stands; measures them again first. */
  layout(): void {
    if (!this.active) return;
    const items = this.measure();
    if (items.length === 0) return;
    const middles = this.middles(items);
    const translate = this.axis === 'y' ? 'translateY' : 'translateX';
    items.forEach((item, index) => {
      const distance = index - this.position;
      const shift = (middles[index] - item.middle).toFixed(1);
      const scale = fromTable(SCALES, distance).toFixed(4);
      const opacity = fromTable(OPACITIES, distance);
      const style = item.element.style;
      style.transformOrigin = 'center';
      style.transform = `${translate}(${shift}px) scale(${scale})`;
      style.opacity = opacity.toFixed(3);
      style.visibility = opacity < 0.02 ? 'hidden' : '';
      style.zIndex = String(100 - Math.round(Math.abs(distance) * 10));
    });
  }

  /** Stops the wheel and lets go of the view. */
  destroy(): void {
    this.on(false);
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    for (const [type, listener] of this.listeners) this.view.removeEventListener(type, listener);
  }

  private last(): number {
    return Math.max(0, this.items().length - 1);
  }

  /** Each item's natural middle and length, read from the flow (transforms do not change offsets). */
  private measure(): Measured[] {
    const y = this.axis === 'y';
    return this.items().map((element) => {
      const length = y ? element.offsetHeight : element.offsetWidth;
      const at = y ? element.offsetTop : element.offsetLeft;
      return { element, length, middle: at + length / 2 };
    });
  }

  /** Where each item's middle stands: the focus in the view's middle, the others packed by their scale. */
  private middles(items: readonly Measured[]): number[] {
    const count = items.length;
    const scales = items.map((_, index) => fromTable(SCALES, index - this.position));
    const apart = (index: number) => {
      const a = items[index];
      const b = items[index + 1];
      const gap = Math.max(0, b.middle - a.middle - (a.length + b.length) / 2);
      const sa = scales[index];
      const sb = scales[index + 1];
      return (a.length * sa + b.length * sb) / 2 + (gap * (sa + sb)) / 2;
    };
    const centre = (this.axis === 'y' ? this.view.clientHeight : this.view.clientWidth) / 2;
    const first = Math.max(0, Math.min(count - 1, Math.floor(this.position)));
    const middles = items.map(() => 0);
    middles[first] = centre - (this.position - first) * (first < count - 1 ? apart(first) : 0);
    for (let index = first + 1; index < count; index += 1) {
      middles[index] = middles[index - 1] + apart(index - 1);
    }
    for (let index = first - 1; index >= 0; index -= 1) {
      middles[index] = middles[index + 1] - apart(index);
    }
    return middles;
  }

  /** Runs the turn on its way, a frame at a time. */
  private kick(): void {
    if (this.frame) return;
    const tick = (now: number) => {
      this.frame = 0;
      const turn = this.turn;
      if (!turn) return;
      const t = Math.min(1, (now - turn.start) / turn.duration);
      this.position = turn.from + (turn.to - turn.from) * easeAt(t);
      this.layout();
      if (t >= 1) {
        this.turn = null;
        this.options.onTurn?.(this.focusIndex());
        return;
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** The distance between neighbouring middles near the focus, so the wheel follows the hand one for one. */
  private unit(): number {
    const items = this.measure();
    if (items.length < 2) return UNIT_PX;
    const focus = this.focusIndex();
    const a = items[Math.max(0, focus - 1)];
    const b = items[Math.min(items.length - 1, Math.max(1, focus))];
    return Math.max(MIN_UNIT_PX, Math.abs(b.middle - a.middle) * fromTable(SCALES, 0.5) || UNIT_PX);
  }

  private along(event: PointerEvent): number {
    return this.axis === 'y' ? event.clientY : event.clientX;
  }

  /** How much larger the view is drawn than its own pixels, along the axis. */
  private drawnScale(): number {
    const rect = this.view.getBoundingClientRect();
    const scale =
      this.axis === 'y'
        ? rect.height / (this.view.offsetHeight || 1)
        : rect.width / (this.view.offsetWidth || 1);
    return scale || 1;
  }

  private onDown(event: PointerEvent): void {
    if (!this.active || event.button > 0) return;
    this.turn = null;
    const at = this.along(event);
    this.press = {
      x: event.clientX,
      y: event.clientY,
      at,
      startPosition: this.position,
      unit: this.unit() * this.drawnScale(),
      drag: false,
      pointer: event.pointerId,
      samples: [{ time: performance.now(), at }],
    };
  }

  private onMove(event: PointerEvent): void {
    const press = this.press;
    if (!press) return;
    if (!press.drag && this.movedFar(press, event)) {
      press.drag = true;
      try {
        this.view.setPointerCapture(press.pointer);
      } catch {
        // The pointer is already gone; the drag goes on while its moves reach the view.
      }
    }
    if (!press.drag) return;
    event.preventDefault();
    const last = this.last();
    let position = press.startPosition - (this.along(event) - press.at) / press.unit;
    if (position < 0) position *= RUBBER;
    else if (position > last) position = last + (position - last) * RUBBER;
    this.position = position;
    press.samples.push({ time: performance.now(), at: this.along(event) });
    if (press.samples.length > SAMPLES) press.samples.shift();
    this.layout();
  }

  private movedFar(press: Press, event: PointerEvent): boolean {
    return (
      Math.abs(event.clientX - press.x) > DRAG_PX || Math.abs(event.clientY - press.y) > DRAG_PX
    );
  }

  /** A drag ends in a glide to the nearest item (further for a flick) and swallows the click it would make; a tap goes through. */
  private onUp(event: PointerEvent): void {
    const press = this.press;
    if (press?.pointer !== event.pointerId) return;
    this.press = null;
    if (!press.drag) return;
    const first = press.samples[0];
    const last = press.samples[press.samples.length - 1];
    const speed =
      last.time > first.time ? -(last.at - first.at) / (last.time - first.time) / press.unit : 0;
    this.focus(Math.round(this.position + speed * FLICK_MS));
    const view = this.view;
    const swallow = (click: Event) => {
      click.stopPropagation();
      click.preventDefault();
      view.removeEventListener('click', swallow, true);
    };
    view.addEventListener('click', swallow, true);
    setTimeout(() => {
      view.removeEventListener('click', swallow, true);
    }, 0);
  }

  private onWheel(event: WheelEvent): void {
    if (!this.active) return;
    event.preventDefault();
    let delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= LINE_PX;
    this.turn = null;
    this.position = Math.max(
      -OVERTURN,
      Math.min(this.last() + OVERTURN, this.position + delta / WHEEL_PX),
    );
    this.layout();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.focus(Math.round(this.position));
    }, IDLE_MS);
  }
}
