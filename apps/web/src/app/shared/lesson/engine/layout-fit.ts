import type { RegionSettings } from '@thinklet/contracts';
import { FIT_GAP } from './stage-styles';
import { unturned, type Wheel } from './wheel';

// How a scaled region distributes its available room. Its controls stand in a
// box, one after another in a row or column: each is drawn at its own region's
// width (capped at the container's unless its region keeps its width), with the
// box as wide as the widest item. The region measures the resulting row or
// column and scales the whole group by one factor so each item takes space in
// proportion to its own length along the flow while keeping its shape across
// it; a single factor also keeps aligned controls lined up.
//
//   fit contain  scaled as a whole to fit both width and height, up to the
//                largest zoom
//   fit width    scaled to fill the width within the zoom bounds; a control
//                taller than the region at that scale adapts to its view
//   fit height   scaled to fill the height, drawn as wide as the region
//                permits at that scale
//
// A lone control in a scaled region receives the room available at the smallest
// zoom (or at the width-filling zoom for fit width). Multiple controls that fit
// together receive no view. When they overflow at the smallest zoom and the
// region sets `overflow: wheel`, they turn as a wheel showing one item at a
// time, each given the room it has alone. The region stays in wheel mode while
// holding the same controls in the same room, because adapting to individual
// views could otherwise let them fit together and drop the wheel; fresh content
// (StageLayout.anew) resets this choice.

/** Region settings keyed by region name. */
export type RegionSettingsMap = Readonly<Partial<Record<string, RegionSettings>>>;

/** A scaled area-map region and the inner box that holds its controls. */
export interface ContainerFit {
  readonly name: string;
  readonly region: HTMLElement;
  readonly box: HTMLElement;
  readonly wheel: Wheel;
  /** Signature of the controls and room size during active wheel mode; empty while static. */
  held: string;
  /** The control a wheel turns to when active. */
  focused: string | null;
  /** The current scale factor applied to the box. */
  scale: number;
}

/** Stage callbacks used while fitting a scaled region. */
export interface FitHooks {
  /** Assigns a control its available view, or null when unconstrained. */
  give(control: string, view: LessonSize | null): void;
  /** Reports the CSS width at which a control is drawn inside the box. */
  drawnAt(control: string, width: number): void;
  /** Returns the wheel item element representing a control. */
  itemOf(control: string): HTMLElement | null;
}

/** Resolved geometry and settings for one scaled region fit pass. */
interface Room {
  readonly settings: RegionSettings;
  readonly all: RegionSettingsMap;
  readonly mode: 'contain' | 'width' | 'height';
  readonly width: number;
  readonly height: number;
  readonly min: number;
  readonly max: number;
  readonly row: boolean;
  readonly split: boolean;
}

/** Measured bounding extent of a row or column of items, including gaps. */
interface Extent {
  readonly width: number;
  readonly height: number;
}

type WidthOf = (item: HTMLElement) => number;

/** Shared state for placing the visible items of one scaled container. */
interface FitSession {
  readonly room: Room;
  readonly container: ContainerFit;
  readonly items: readonly HTMLElement[];
  readonly own: WidthOf;
  readonly hooks: FitHooks;
}

const FLEX_ALIGN: Readonly<Partial<Record<string, string>>> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
};

function isShown(element: Element): boolean {
  return getComputedStyle(element).display !== 'none';
}

/** Computes the start offset of a length inside available room for an alignment mode. */
function offset(room: number, length: number, align: RegionSettings['align']): number {
  if (align === 'start') return 0;
  if (align === 'end') return room - length;
  return (room - length) / 2;
}

function clampScale(room: Room, scale: number): number {
  return Math.max(room.min, Math.min(room.max, scale));
}

/** Extracts the control name from an item (either a slot itself or a sub-region holding one). */
function controlOf(item: HTMLElement): string | null {
  const slot = item.classList.contains('lx-slot')
    ? item
    : item.querySelector<HTMLElement>('.lx-slot');
  return slot?.dataset['ctl'] ?? null;
}

/** Measures the combined width and height of visible items along the container's flow axis. */
function extent(items: readonly HTMLElement[], row: boolean): Extent {
  const totalAlong = (lengths: readonly number[]) =>
    lengths.reduce((total, length) => total + length, 0) + FIT_GAP * (lengths.length - 1);
  const widths = items.map((item) => item.offsetWidth);
  const heights = items.map((item) => item.offsetHeight);
  return row
    ? { width: totalAlong(widths), height: Math.max(...heights) }
    : { width: Math.max(...widths), height: totalAlong(heights) };
}

/** Resolves a container's measurable room and scaling settings, or null when unscaled or hidden. */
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
 * Computes the base drawing width for a region and a lookup for each item's
 * own width (its sub-region width, capped at the base width unless keepWidth
 * is set).
 */
function widthsOf(room: Room, items: readonly HTMLElement[]): { width: number; own: WidthOf } {
  let width = Math.round(Math.min(room.width, room.settings.width ?? room.width));
  if (room.mode === 'height' && items.length > 0) {
    const scale = clampScale(room, room.height / Math.max(1, extent(items, room.row).height));
    width = Math.round(Math.min(room.settings.width ?? Infinity, room.width / scale));
  }
  const own: WidthOf = (item) => {
    const settings = room.split ? (room.all[item.dataset['region'] ?? ''] ?? {}) : {};
    if (settings.keepWidth && settings.width) return Math.round(settings.width);
    return Math.round(Math.min(width, settings.width ?? width));
  };
  return { width, own };
}

/** Sizes a sub-region inside a split container and aligns narrower items across a column. */
function sizePart(room: Room, item: HTMLElement, width: number, widest: number): void {
  const narrower = width < widest;
  item.style.width = room.row || narrower ? `${width}px` : '';
  item.style.alignSelf =
    narrower && !room.row ? (FLEX_ALIGN[room.settings.align ?? ''] ?? 'center') : '';
}

/** Applies box and item widths and notifies the stage of each control's drawn width. */
function drawWidths(
  room: Room,
  box: HTMLElement,
  items: readonly HTMLElement[],
  hooks: FitHooks,
): WidthOf {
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

/** Grants a control the view available to it alone at the smallest zoom (or width-filling zoom). */
function giveAlone(room: Room, item: HTMLElement, width: number, hooks: FitHooks): void {
  const control = controlOf(item);
  if (control === null) return;
  const zoom = room.mode === 'width' ? clampScale(room, room.width / width) : room.min;
  hooks.give(control, { width, height: Math.floor(room.height / zoom) });
}

/** Computes the static scale factor for the measured extent according to the region's fit mode. */
function scaleFor(room: Room, size: Extent): number {
  const across = room.width / size.width;
  if (room.mode === 'width') return Math.min(clampScale(room, across), across);
  if (room.mode === 'height') return Math.min(clampScale(room, room.height / size.height), across);
  return Math.min(room.max, across, room.height / size.height);
}

/** Builds the identity key that keeps a wheel active while controls and room stay unchanged. */
function heldKey(items: readonly HTMLElement[], room: Room): string {
  return `${items.map(controlOf).join(',')}@${room.width}x${room.height}`;
}

/** Activates wheel mode, giving each item its lone view and returning the resulting scale. */
function turnAsWheel({ room, container, items, own, hooks }: FitSession): number {
  for (const item of items) giveAlone(room, item, own(item), hooks);
  const size = extent(items, room.row);
  const lengths = items.map((item) => (room.row ? item.offsetWidth : item.offsetHeight));
  const cross = room.row ? room.height / size.height : room.width / size.width;
  const along = (room.row ? room.width : room.height) / Math.max(1, ...lengths);
  const scale = Math.min(room.max, cross, along);
  const x = offset(room.width, size.width * scale, room.settings.align);
  container.box.style.height = `${(room.height / scale).toFixed(1)}px`;
  container.box.style.transform = `translate(${x.toFixed(1)}px,0) scale(${scale.toFixed(4)})`;
  container.wheel.on(true);
  const focused = container.focused === null ? null : hooks.itemOf(container.focused);
  const index = focused ? items.indexOf(focused) : -1;
  container.wheel.focus(index >= 0 ? index : container.wheel.focusIndex(), false);
  return scale;
}

/** Places items statically in their flow, disabling any wheel transform and aligning the box. */
function standStill(room: Room, container: ContainerFit, size: Extent, scale: number): void {
  container.wheel.on(false);
  for (const child of container.box.children) unturned(child as HTMLElement);
  const x = offset(room.width, size.width * scale, room.settings.align);
  const y = offset(room.height, size.height * scale, room.settings.valign);
  container.box.style.height = '';
  container.box.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${scale.toFixed(4)})`;
}

/** Sizes one scaled region from its settings and visible items. */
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
  const size = extent(items, room.row);
  let scale = scaleFor(room, size);
  const held = heldKey(items, room);
  const asWheel = items.length > 1 && room.settings.overflow === 'wheel';
  if (asWheel && (scale < room.min || container.held === held)) {
    container.held = held;
    scale = turnAsWheel({ room, container, items, own, hooks });
  } else {
    container.held = '';
    standStill(room, container, size, scale);
  }
  container.scale = scale;
  container.box.dataset['scale'] = scale.toFixed(3);
}
