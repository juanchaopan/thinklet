import type { RegionSettings } from '@thinklet/contracts';
import { FIT_GAP } from './stage-styles';
import { unturned, type Wheel } from './wheel';

// How a scaled region shares out its room. Its controls stand in a box,
// one after another in a row or a column: each drawn at its own region's
// `width` (no wider than the container's, unless its region keeps its
// width), the box as wide as the widest of them. The region measures the
// row or column they make and scales all of it by one factor to fit, so
// along the flow each control takes room in proportion to its own length
// (two controls 100 and 80 tall in a column get 50 and 40 of 90) and
// across it each keeps its shape; one factor also keeps controls that must
// line up lined up.
//
//   fit contain  scaled as a whole to fit the width and the height, at
//                most the largest zoom
//   fit width    scaled to fill the width, between the zoom bounds; a
//                control taller than the region at that scale fits its view
//   fit height   scaled to fill the height, drawn as wide as the region
//                allows at that scale
//
// A control alone in a scaled region is given the room it has at the
// smallest zoom (at the zoom that fills the width, for fit width). Several
// controls that fit together are given no view. When they do not fit at
// the smallest zoom and the region says `overflow: wheel`, they turn as a
// wheel, which shows them one at a time, and each is given the room it has
// alone, so the wheel never shows one smaller than that. The region stays
// a wheel while it holds the same controls in the same room, since a
// control laid out for its view may then make them fit together and lose
// its view again; new content (StageLayout.anew) decides again.

/** Region settings by region name. */
export type RegionSettingsMap = Readonly<Partial<Record<string, RegionSettings>>>;

/** A scaled region of the area map and the box its controls stand in. */
export interface ContainerFit {
  readonly name: string;
  readonly region: HTMLElement;
  readonly box: HTMLElement;
  readonly wheel: Wheel;
  /** What the region held, and in how much room, when it last turned as a wheel; empty when it stands still. */
  held: string;
  /** The control a wheel turns to. */
  focused: string | null;
  /** The factor the box is scaled by now. */
  scale: number;
}

/** What fitting a region asks of the stage. */
export interface FitHooks {
  /** Gives a control its view, or none. */
  give(control: string, view: LessonSize | null): void;
  /** Tells the width a control is drawn at in the box. */
  drawnAt(control: string, width: number): void;
  /** What a wheel turns for a control. */
  itemOf(control: string): HTMLElement | null;
}

/** A scaled region's room and settings, as one fit sees them. */
interface Room {
  settings: RegionSettings;
  all: RegionSettingsMap;
  mode: 'contain' | 'width' | 'height';
  width: number;
  height: number;
  min: number;
  max: number;
  row: boolean;
  split: boolean;
}

/** The size of a row or a column of items, gaps included. */
interface Extent {
  width: number;
  height: number;
}

const FLEX: Readonly<Partial<Record<string, string>>> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
};

function isShown(element: Element): boolean {
  return getComputedStyle(element).display !== 'none';
}

/** Where a length stands in the room it has: at the start, in the middle or at the end. */
function offset(room: number, length: number, at: RegionSettings['align']): number {
  if (at === 'start') return 0;
  if (at === 'end') return room - length;
  return (room - length) / 2;
}

function clamp(room: Room, scale: number): number {
  return Math.max(room.min, Math.min(room.max, scale));
}

/** The control an item holds: an item is a control's slot, or a region holding one. */
function controlOf(item: HTMLElement): string | null {
  const slot = item.classList.contains('lx-slot')
    ? item
    : item.querySelector<HTMLElement>('.lx-slot');
  return slot?.dataset['ctl'] ?? null;
}

/** The size of the row or column the items make. */
function extent(items: readonly HTMLElement[], row: boolean): Extent {
  const sum = (lengths: number[]) =>
    lengths.reduce((total, length) => total + length, 0) + FIT_GAP * (lengths.length - 1);
  const widths = items.map((item) => item.offsetWidth);
  const heights = items.map((item) => item.offsetHeight);
  return row
    ? { width: sum(widths), height: Math.max(...heights) }
    : { width: Math.max(...widths), height: sum(heights) };
}

/** The room a region has, or null when it has none or is not scaled. */
function roomOf(container: ContainerFit, all: RegionSettingsMap): Room | null {
  const settings = all[container.name] ?? {};
  const mode = settings.fit;
  if (container.box.hidden || (mode !== 'contain' && mode !== 'width' && mode !== 'height')) {
    return null;
  }
  const width = container.region.clientWidth;
  const height = container.region.clientHeight;
  if (!width || !height) return null;
  const [min, max] = settings.zoom ?? [1, 1];
  const row = settings.flow === 'row';
  const split = (settings.regions ?? []).length > 0;
  return { settings, all, mode, width, height, min, max, row, split };
}

/**
 * The width the region draws its controls at, and the width each item is
 * drawn at: its region's, at most the container's unless its region keeps
 * its width.
 */
function widthsOf(
  room: Room,
  items: readonly HTMLElement[],
): { width: number; own: (item: HTMLElement) => number } {
  let width = Math.round(Math.min(room.width, room.settings.width ?? room.width));
  if (room.mode === 'height' && items.length > 0) {
    const scale = clamp(room, room.height / Math.max(1, extent(items, room.row).height));
    width = Math.round(Math.min(room.settings.width ?? Infinity, room.width / scale));
  }
  const own = (item: HTMLElement) => {
    const settings = room.split ? (room.all[item.dataset['region'] ?? ''] ?? {}) : {};
    if (settings.keepWidth && settings.width) return Math.round(settings.width);
    return Math.round(Math.min(width, settings.width ?? width));
  };
  return { width, own };
}

/** A region inside a container narrower than the widest one stands where the container aligns it. */
function sizePart(room: Room, item: HTMLElement, width: number, widest: number): void {
  const narrower = width < widest;
  item.style.width = room.row || narrower ? `${width}px` : '';
  item.style.alignSelf = narrower && !room.row ? (FLEX[room.settings.align ?? ''] ?? 'center') : '';
}

/** Draws the box as wide as the widest item and each item at its width, and tells the stage those widths. */
function drawWidths(
  room: Room,
  box: HTMLElement,
  items: readonly HTMLElement[],
  hooks: FitHooks,
): (item: HTMLElement) => number {
  const { width, own } = widthsOf(room, items);
  const widest = Math.max(width, ...items.map(own));
  box.style.width = room.row ? '' : `${widest}px`;
  for (const item of items) {
    const drawn = own(item);
    if (room.split) sizePart(room, item, drawn, widest);
    const control = controlOf(item);
    if (control !== null) hooks.drawnAt(control, drawn);
  }
  return own;
}

/** Gives a control the room it has alone in the region, at the smallest zoom (or the zoom that fills the width). */
function giveAlone(room: Room, item: HTMLElement, width: number, hooks: FitHooks): void {
  const control = controlOf(item);
  if (control === null) return;
  const zoom = room.mode === 'width' ? clamp(room, room.width / width) : room.min;
  hooks.give(control, { width, height: Math.floor(room.height / zoom) });
}

/** The factor that fits the row or column into the region by its mode. */
function scaleFor(room: Room, size: Extent): number {
  const across = room.width / size.width;
  if (room.mode === 'width') return Math.min(clamp(room, across), across);
  if (room.mode === 'height') return Math.min(clamp(room, room.height / size.height), across);
  return Math.min(room.max, across, room.height / size.height);
}

/** Turns the items as a wheel, each laid out for the room it has alone; returns the scale. */
function turn(
  room: Room,
  container: ContainerFit,
  items: readonly HTMLElement[],
  hooks: FitHooks & { own: (item: HTMLElement) => number },
): number {
  for (const item of items) giveAlone(room, item, hooks.own(item), hooks);
  const size = extent(items, room.row);
  const lengths = items.map((item) => (room.row ? item.offsetWidth : item.offsetHeight));
  const scale = Math.min(
    room.max,
    room.row ? room.height / size.height : room.width / size.width,
    (room.row ? room.width : room.height) / Math.max(1, ...lengths),
  );
  const x = offset(room.width, size.width * scale, room.settings.align);
  const box = container.box;
  box.style.height = `${(room.height / scale).toFixed(1)}px`;
  box.style.transform = `translate(${x.toFixed(1)}px,0) scale(${scale.toFixed(4)})`;
  container.wheel.on(true);
  const focused = container.focused === null ? null : hooks.itemOf(container.focused);
  const index = focused ? items.indexOf(focused) : -1;
  container.wheel.focus(index >= 0 ? index : container.wheel.focusIndex(), false);
  return scale;
}

/** Stands the items still in their flow, the box scaled and placed by the region's alignment. */
function stand(room: Room, container: ContainerFit, size: Extent, scale: number): void {
  container.wheel.on(false);
  for (const child of container.box.children) unturned(child as HTMLElement);
  const x = offset(room.width, size.width * scale, room.settings.align);
  const y = offset(room.height, size.height * scale, room.settings.valign);
  container.box.style.height = '';
  container.box.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${scale.toFixed(4)})`;
}

/** Sizes one scaled region by its settings and what it holds now. */
export function fitContainer(
  container: ContainerFit,
  all: RegionSettingsMap,
  hooks: FitHooks,
): void {
  const room = roomOf(container, all);
  if (!room) return;
  const items = ([...container.box.children] as HTMLElement[]).filter(isShown);
  const own = drawWidths(room, container.box, items, hooks);
  if (items.length === 0) {
    container.held = '';
    container.wheel.on(false);
    container.box.style.transform = '';
    return;
  }
  if (items.length === 1) giveAlone(room, items[0], own(items[0]), hooks);
  let scale = scaleFor(room, extent(items, room.row));
  const held = `${items.map(controlOf).join(',')}@${room.width}x${room.height}`;
  const wheel = items.length > 1 && room.settings.overflow === 'wheel';
  if (wheel && (scale < room.min || container.held === held)) {
    container.held = held;
    scale = turn(room, container, items, { ...hooks, own });
  } else {
    container.held = '';
    stand(room, container, extent(items, room.row), scale);
  }
  container.scale = scale;
  container.box.dataset['scale'] = scale.toFixed(3);
}
