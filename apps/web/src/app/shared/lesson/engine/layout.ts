import type {
  LayoutSpec,
  Motion,
  MotionTarget,
  RegionSettings,
  ScreenSpec,
} from '@thinklet/contracts';
import { layoutRegions, variantSettings } from '@thinklet/engine';
import { fitContainer, type ContainerFit, type RegionSettingsMap } from './layout-fit';
import {
  FlightLayer,
  glide,
  rectOf,
  sized,
  stillMotion,
  type Lifted,
  type Placed,
  type Rect,
} from './motion';
import { addStageStyles } from './stage-styles';
import { unturned, Wheel } from './wheel';

// Stage layout. It carries out a workflow's `screens` and `layouts`: picks
// the variant of a layout whose screen condition holds, divides the stage
// into its regions (columns, rows and an area map, as a CSS grid), puts the
// one control a scene places in each region into it, sizes and aligns it by
// the region's settings, and paints the regions in the order they are
// written, each over those before it. Between two arrangements every
// control that stays glides from where it stood, one that comes in rises or
// grows out of a target, one that leaves fades or flies into a target, over
// every region in the flight layer (motion.ts). When the stage resizes across
// a screen condition, the matching variant is arranged in place without
// resetting any control.
//
// A region of the area map may be a container (`regions: [names]`): it
// lines its regions up in a row or a column (`flow`), each region holding
// one control. A scaled container shares out its room by its controls' own
// sizes (layout-fit.ts); in one that is not scaled, `grow` names the region
// that takes the free length and `shrink` the one that gives up length
// first. A region that holds nothing, or a control that hides itself, takes
// no room in its container, and a grid row or column sized `auto` closes
// when what it holds hides.
//
// The grid shares out its room the same way where its tracks say so. A
// track written `{ share: region }` takes a part of the length the other
// tracks leave, in proportion to that region's own length along it (its
// `width` for a column, its `height` for a row) while the region shows
// something, and none while it shows nothing; while no shared track along
// an axis shows anything, each takes its share as if it did, so what spans
// them keeps its room.
//
// A control is given its view (the most room it may take, in its own
// pixels) and lays itself out to stay inside it. A scaled control alone in
// its region is given the room it has at the smallest zoom; a control at
// its own size alone in a region of the area map is given the region's
// room, and keeps the last view while that region has none (its track
// closed while it hid); a stretched control is given none, its room is its
// size.
//
// Nothing here knows a workflow, a control or a component: controls are
// named slots the engine draws components on.

type Variant = LayoutSpec['variants'][number];

/** The variant of a layout the stage is laid out by. */
export interface PickedVariant {
  index: number;
  spec: Variant;
  regions: RegionSettingsMap;
  /** The regions of the area map, in the order they are painted. */
  order: readonly string[];
}

/** Which control each region holds: a name, a list whose first name counts, or nothing. */
export type Placement = Readonly<Partial<Record<string, string | readonly string[] | null>>>;

/** How an arrangement changes the stage: animated or at once, and how controls come in and leave. */
export interface ArrangeOptions {
  animate?: boolean;
  enter?: Readonly<Partial<Record<string, Motion>>>;
  exit?: Readonly<Partial<Record<string, Motion>>>;
}

/** What the stage asks of the engine that holds the controls. */
export interface StageLayoutOptions {
  layouts: Readonly<Partial<Record<string, LayoutSpec>>>;
  screens?: Readonly<Partial<Record<string, ScreenSpec>>>;
  /** Whether a control has something on stage now (drawn, and not taken off). */
  present(name: string): boolean;
  /** Whether a control follows its width by itself rather than being drawn again. */
  fluid(name: string): boolean;
  /** Draws a control again, at its slot's width, showing what it showed. */
  relayout(name: string): void;
  /** Tells a control the most room it may take, or null when its room is its size. */
  fit(name: string, view: LessonSize | null): void;
  /** Where an item inside a control stands on screen. */
  itemRect?(name: string, item: unknown): Rect | null;
  /** Tells that a control left, how, and whether it found its target. */
  trace?(name: string, motion: Motion, hit: boolean): void;
  /** Tells of a layout the browser cannot lay out. */
  problem?(text: string): void;
}

/** The stage laid out now: by which layout, with which placement and variant. */
export interface Arranged {
  layout: string;
  place: Placement;
  variant: PickedVariant;
}

const SCALED = new Set(['contain', 'width', 'height']);
const FLEX: Readonly<Partial<Record<string, string>>> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
};
/** A grid axis, its CSS property, and the region setting that is a region's own length along it. */
const AXES = [
  { key: 'columns', css: 'gridTemplateColumns', own: 'width' },
  { key: 'rows', css: 'gridTemplateRows', own: 'height' },
] as const;
type Axis = (typeof AXES)[number];
/** How long a screen that keeps changing size waits before controls are drawn again at their widths. */
const RELAYOUT_MS = 220;

function list(value: string | readonly string[] | null | undefined): string[] {
  if (value === null || value === undefined) return [];
  return typeof value === 'string' ? [value] : [...value];
}

function isShown(element: Element): boolean {
  return getComputedStyle(element).display !== 'none';
}

/** The grid cell of a region laid over others: one region's area, or from the first one's start lines to the last one's end lines. */
function cellOver(over: RegionSettings['over']): string {
  const regions = list(over);
  if (regions.length === 0) return '';
  const first = regions[0];
  const last = regions[regions.length - 1];
  if (regions.length === 1) return first;
  return `${first}-start / ${first}-start / ${last}-end / ${last}-end`;
}

/** Whether a named screen condition holds for a stage of a size. */
export function screenHolds(screen: ScreenSpec, width: number, height: number): boolean {
  const aspect = width / Math.max(1, height);
  const within = (value: number, min?: number, max?: number) =>
    !(min !== undefined && value < min) && !(max !== undefined && value > max);
  return (
    within(width, screen.minWidth, screen.maxWidth) &&
    within(height, screen.minHeight, screen.maxHeight) &&
    within(aspect, screen.minAspect, screen.maxAspect)
  );
}

/** Where a region of the area map that is not scaled stands what it holds, along its flow and across it. */
function placeItems(element: HTMLElement, settings: RegionSettings, row: boolean): void {
  const loose = (settings.fit ?? 'none') === 'none';
  const across = FLEX[settings.align ?? 'center'] ?? 'center';
  const down = FLEX[settings.valign ?? 'center'] ?? 'center';
  element.style.justifyContent = loose ? (row ? across : down) : '';
  element.style.alignItems = loose ? (row ? down : across) : '';
}

/** A region at most `maxWidth` wide, centred in its cell. */
function narrowTo(element: HTMLElement, maxWidth: number | undefined): void {
  const narrow = maxWidth !== undefined;
  element.style.maxWidth = narrow ? `${maxWidth}px` : '';
  element.style.width = narrow ? '100%' : '';
  element.style.justifySelf = narrow ? 'center' : '';
}

/** Makes a control's slot: what moves (the mover) and, inside it, the host its component is drawn on. */
function makeSlot(name: string): HTMLElement {
  const slot = document.createElement('div');
  slot.className = 'lx-slot';
  slot.dataset['ctl'] = name;
  const mover = document.createElement('div');
  mover.className = 'lx-mover';
  const host = document.createElement('div');
  host.className = 'lx-host';
  mover.append(host);
  slot.append(mover);
  return slot;
}

/** A stage laid out by a workflow's layouts. */
export class StageLayout {
  /** The lit frame the regions stand in. */
  readonly frame: HTMLElement;
  /** Where controls placed nowhere wait, still laid out, so they can be drawn before they come in. */
  readonly wings: HTMLElement;
  /** The flight layer, over every region. */
  readonly flights: FlightLayer;
  private readonly regions = new Map<string, HTMLElement>();
  private readonly containers = new Map<string, ContainerFit>();
  private readonly slots = new Map<string, HTMLElement>();
  private readonly views = new Map<string, string>();
  private readonly drawn = new Map<string, number>();
  private readonly observer: ResizeObserver;
  /** The region each control on stage stands in. */
  private where = new Map<string, string>();
  /** The region of the area map each region on stage is in. */
  private tops = new Map<string, string>();
  private current: Arranged | null = null;
  private tracksNow = '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private resizeFrame: number | undefined;

  constructor(
    readonly stage: HTMLElement,
    private readonly options: StageLayoutOptions,
  ) {
    addStageStyles();
    stage.classList.add('lx-stage');
    this.frame = document.createElement('div');
    this.frame.className = 'lx-frame';
    this.wings = document.createElement('div');
    this.wings.className = 'lx-wings';
    this.wings.setAttribute('aria-hidden', 'true');
    this.wings.inert = true;
    const flights = document.createElement('div');
    flights.className = 'lx-fx';
    this.flights = new FlightLayer(flights, (target) => this.rectOf(target));
    this.frame.append(this.wings, flights);
    stage.append(this.frame);
    this.observer = new ResizeObserver(() => {
      if (this.resizeFrame !== undefined) return;
      this.resizeFrame = requestAnimationFrame(() => {
        this.resizeFrame = undefined;
        this.fit();
      });
    });
    this.observer.observe(this.frame);
    void document.fonts.ready.then(() => {
      this.fit();
    });
  }

  /** The layout, placement and variant the stage stands in now. */
  get arranged(): Arranged | null {
    return this.current;
  }

  /** Makes a control's slot, waiting in the wings. */
  addSlot(name: string): HTMLElement {
    const slot = makeSlot(name);
    this.slots.set(name, slot);
    this.wings.append(slot);
    return slot;
  }

  /** A control's slot. */
  slot(name: string): HTMLElement | null {
    return this.slots.get(name) ?? null;
  }

  /**
   * A fresh host for a control's component, in place of the one before (a
   * component drawn before still listens on its own host); the control is
   * given its view again.
   */
  mountHost(name: string): HTMLElement {
    const slot = this.slots.get(name) ?? this.addSlot(name);
    const host = document.createElement('div');
    host.className = 'lx-host';
    slot.querySelector('.lx-host')?.replaceWith(host);
    this.forget(name);
    return host;
  }

  /** Remembers the width a control's component was just drawn at, so it is drawn again when its region gives another. */
  markDrawn(name: string): void {
    const slot = this.slots.get(name);
    if (slot) slot.dataset['w'] = String(slot.clientWidth);
  }

  /** A layout's variants with the layout's region settings folded into each. */
  variants(name: string): PickedVariant[] {
    const layout = this.options.layouts[name];
    if (layout === undefined) throw new Error(`没有排法 ${name}`);
    return layout.variants.map((spec, index) => ({
      index,
      spec,
      regions: variantSettings(layout, spec),
      order: layoutRegions(layout, spec).order,
    }));
  }

  /** The variant of a layout for the stage's size: the first whose screen condition holds, else the last. */
  pick(name: string): PickedVariant {
    const variants = this.variants(name);
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    const holds = variants.find((variant) => {
      if (variant.spec.when === undefined) return true;
      const screen = this.options.screens?.[variant.spec.when] ?? {};
      return screenHolds(screen, width, height);
    });
    return holds ?? variants[variants.length - 1];
  }

  /**
   * Lays the stage out by a layout and a placement (region → control) and
   * moves what changed. A control placed nowhere waits in the wings.
   */
  arrange(layout: string, place: Placement, how: ArrangeOptions = {}): void {
    const move = how.animate === true && !stillMotion();
    const before = move ? this.rects() : new Map<string, Placed>();
    const variant = this.pick(layout);
    const arranged = { layout, place, variant };
    this.current = arranged;
    this.tracksNow = '';
    this.drawAreas(layout, variant);
    const holders = this.buildRegions(variant);
    const placed = this.placeControls(holders, place);
    const entering = [...placed.keys()].filter((name) => !this.where.has(name));
    this.where = placed;
    this.share(arranged, true);
    this.fit(entering);
    if (!move) return;
    this.goOut(before, how.exit ?? {});
    this.comeIn(before, how.enter ?? {});
  }

  /** One control leaves the stage now; the others close up. */
  leave(name: string, motion: Motion = { kind: 'fade' }): void {
    const current = this.current;
    if (!current || !this.where.has(name)) return;
    const place: Record<string, string[]> = {};
    for (const [region, held] of Object.entries(current.place)) {
      place[region] = list(held).filter((control) => control !== name);
    }
    this.arrange(current.layout, place, { animate: true, exit: { [name]: motion } });
  }

  /**
   * A target's rect on screen: a control, a region, or an item inside a
   * control; null when it shows nothing (a control hiding itself has no size).
   */
  rectOf(target: MotionTarget | null | undefined): Rect | null {
    if (target === null || target === undefined) return null;
    if (typeof target === 'string') return this.namedRect(target);
    const item = this.options.itemRect?.(target.control, target.item) ?? null;
    return sized(item) ?? this.namedRect(target.control);
  }

  /** The region of the area map a region is in. */
  topOf(region: string): string | null {
    return this.tops.get(region) ?? null;
  }

  /** The region a control stands in, or null when it is placed nowhere. */
  regionOf(name: string): string | null {
    return this.where.get(name) ?? null;
  }

  /** How much a region's container is scaled now. */
  scaleOf(region: string): number {
    return this.containerOf(region)?.scale ?? 1;
  }

  /** Whether a region's container turns as a wheel now. */
  turnsAsWheel(region: string): boolean {
    return this.containerOf(region)?.wheel.active ?? false;
  }

  /** Turns a wheel to a control, and keeps it there while the wheel turns. */
  focus(name: string): void {
    const region = this.where.get(name);
    const container = region === undefined ? undefined : this.containerOf(region);
    if (!container) return;
    container.focused = name;
    const item = this.itemOf(name);
    if (!container.wheel.active || !item) return;
    const index = container.wheel.items().indexOf(item);
    if (index >= 0) container.wheel.focus(index);
  }

  /** Puts an element in the flight layer where its origin stands (motion.ts). */
  lift(element: HTMLElement, origin: HTMLElement): Lifted {
    return this.flights.lift(element, origin);
  }

  /** New content in a control on stage crossfades in its place; returns what the change returns. */
  crossfade<T>(name: string, change: () => T): T {
    const mover = this.mover(name);
    if (!mover || !this.where.has(name)) return change();
    return this.flights.crossfade(mover, change);
  }

  /** A control drawn afresh is given its view again. */
  forget(name: string): void {
    this.views.delete(name);
  }

  /**
   * New content on stage in the controls it holds (another page of a
   * practice): no container stays a wheel for what it held before, and the
   * controls of one that turns as a wheel lose the views it gave them, so
   * they are measured as they lie together.
   */
  anew(): void {
    for (const [control, region] of this.where) {
      const container = this.containerOf(region);
      if (this.tops.get(region) !== region && container?.wheel.active) this.give(control, null);
    }
    for (const container of this.containers.values()) container.held = '';
    this.fit();
  }

  /**
   * Sizes every region again; `now` lists controls whose drawing width
   * must be right at once (they are about to come in). When the stage size
   * matches another variant than the one currently laid out, re-arranges for
   * that variant in place. The shared tracks first follow what their regions
   * show; controls their change moved glide to their new places.
   */
  fit(now: readonly string[] = []): void {
    const current = this.current;
    if (!current) return;
    if (this.pick(current.layout).index !== current.variant.index) {
      this.arrange(current.layout, current.place);
      return;
    }
    const viewed = new Set<string>();
    const moved = this.share(current, false);
    this.fitContainers(current.variant.regions, now, viewed);
    this.viewLoose(current.variant.regions, viewed);
    for (const control of [...this.views.keys()]) {
      if (!viewed.has(control)) this.give(control, null);
    }
    if (moved) this.glideFrom(moved);
  }

  /** Lets go of the screen and of every wheel. */
  destroy(): void {
    this.observer.disconnect();
    if (this.resizeFrame !== undefined) {
      cancelAnimationFrame(this.resizeFrame);
      this.resizeFrame = undefined;
    }
    clearTimeout(this.timer);
    for (const container of this.containers.values()) container.wheel.destroy();
  }

  private fitContainers(
    settings: RegionSettingsMap,
    now: readonly string[],
    viewed: Set<string>,
  ): void {
    const hooks = {
      give: (control: string, view: LessonSize | null) => {
        this.give(control, view);
        viewed.add(control);
      },
      drawnAt: (control: string, width: number) => {
        this.checkWidth(control, width, now);
      },
      itemOf: (control: string) => this.itemOf(control),
    };
    for (const [name, container] of this.containers) {
      const region = this.regions.get(name);
      if (!region || region.hidden || region.parentNode !== this.frame) continue;
      fitContainer(container, settings, hooks);
    }
  }

  private containerOf(region: string): ContainerFit | undefined {
    return this.containers.get(this.tops.get(region) ?? region);
  }

  private mover(control: string): HTMLElement | null {
    return this.slots.get(control)?.querySelector<HTMLElement>('.lx-mover') ?? null;
  }

  /** A control's or a region's rect on screen, null when it shows nothing. */
  private namedRect(name: string): Rect | null {
    if (this.where.has(name)) {
      const slot = this.slots.get(name);
      if (slot) return sized(rectOf(this.mover(name) ?? slot));
    }
    const region = this.regions.get(name);
    return region && !region.hidden ? sized(rectOf(region)) : null;
  }

  /** Sets the grid's area map; tells when the browser cannot take it. */
  private drawAreas(layout: string, variant: PickedVariant): void {
    this.frame.style.gridTemplateAreas = variant.spec.areas
      .map((row) => `"${row.trim().split(/\s+/).join(' ')}"`)
      .join(' ');
    if (!this.frame.style.gridTemplateAreas) {
      this.options.problem?.(`排法 ${layout} 的区域图不是合法的网格写法`);
    }
  }

  /** A region's element, made the first time it is asked for. */
  private region(name: string): HTMLElement {
    let element = this.regions.get(name);
    if (!element) {
      element = document.createElement('div');
      element.className = 'lx-region';
      element.dataset['region'] = name;
      this.regions.set(name, element);
    }
    return element;
  }

  /**
   * Puts the variant's regions on the frame in paint order, its
   * containers' regions in them, and hides every other region; returns what
   * each region that holds a control holds it in.
   */
  private buildRegions(variant: PickedVariant): Map<string, HTMLElement> {
    const holders = new Map<string, HTMLElement>();
    this.tops = new Map();
    variant.order.forEach((name, index) => {
      const settings = variant.regions[name] ?? {};
      const element = this.region(name);
      if (element.parentNode !== this.frame) this.frame.insertBefore(element, this.wings);
      this.dress(element, name, settings, index + 1);
      this.observer.observe(element);
      this.tops.set(name, name);
      const box = this.holderOf(name, element, settings);
      const parts = settings.regions ?? [];
      if (parts.length === 0) holders.set(name, box);
      parts.forEach((part, order) => {
        const partElement = this.region(part);
        this.dressPart(partElement, variant.regions[part] ?? {}, order, settings);
        box.append(partElement);
        holders.set(part, partElement);
        this.tops.set(part, name);
      });
    });
    for (const [name, element] of this.regions) element.hidden = !this.tops.has(name);
    return holders;
  }

  /** What a region of the area map holds its controls or regions in: itself, or the scaled box inside it. */
  private holderOf(name: string, element: HTMLElement, settings: RegionSettings): HTMLElement {
    const existing = this.containers.get(name);
    if (!SCALED.has(settings.fit ?? 'none')) {
      if (existing) existing.box.hidden = true;
      return element;
    }
    const container = existing ?? this.makeContainer(name, element);
    container.box.hidden = false;
    container.box.dataset['flow'] = settings.flow === 'row' ? 'row' : 'column';
    container.wheel.axis = settings.flow === 'row' ? 'x' : 'y';
    return container.box;
  }

  private makeContainer(name: string, element: HTMLElement): ContainerFit {
    const box = document.createElement('div');
    box.className = 'lx-fit';
    element.append(box);
    const wheel = new Wheel(box, {
      axis: 'y',
      items: () => ([...box.children] as HTMLElement[]).filter(isShown),
    });
    const container = { name, region: element, box, wheel, held: '', focused: null, scale: 1 };
    this.containers.set(name, container);
    this.observer.observe(box);
    return container;
  }

  /** A region of the area map: its cell, its layer, how what it holds stands in it. */
  private dress(element: HTMLElement, name: string, settings: RegionSettings, layer: number): void {
    const fit = settings.fit ?? 'none';
    const row = settings.flow ? settings.flow === 'row' : (settings.regions ?? []).length === 0;
    element.classList.remove('lx-part', 'lx-grow', 'lx-shrink');
    element.hidden = false;
    element.style.gridArea = cellOver(settings.over) || name;
    element.style.zIndex = String(layer);
    element.dataset['fit'] = fit;
    element.dataset['flow'] = row ? 'row' : 'column';
    element.toggleAttribute('data-scaled', SCALED.has(fit));
    placeItems(element, settings, row);
    narrowTo(element, settings.maxWidth);
  }

  /**
   * A region inside a container: its layer there, whether it takes the
   * free length or gives up length first, and, in a container that is not
   * scaled, where its control stands from side to side.
   */
  private dressPart(
    element: HTMLElement,
    settings: RegionSettings,
    order: number,
    container: RegionSettings,
  ): void {
    const name = element.dataset['region'];
    const grows = container.grow === name ? ' lx-grow' : '';
    const shrinks = container.shrink === name ? ' lx-shrink' : '';
    element.className = `lx-region lx-part${grows}${shrinks}`;
    element.removeAttribute('data-scaled');
    element.removeAttribute('data-fit');
    element.removeAttribute('data-flow');
    element.hidden = false;
    element.style.cssText = '';
    element.style.zIndex = String(order + 1);
    const align = FLEX[settings.align ?? ''];
    if (!SCALED.has(container.fit ?? 'none') && align) element.style.alignItems = align;
  }

  /** Puts each placed control in its region and every other one in the wings; returns where each stands. */
  private placeControls(holders: Map<string, HTMLElement>, place: Placement): Map<string, string> {
    const placed = new Map<string, string>();
    for (const [region, holder] of holders) {
      const control = list(place[region]).at(0);
      const slot = control === undefined ? undefined : this.slots.get(control);
      if (control === undefined || !slot || placed.has(control)) continue;
      if (!this.options.present(control)) continue;
      placed.set(control, region);
      unturned(slot);
      holder.append(slot);
      this.observer.observe(slot);
    }
    for (const [control, slot] of this.slots) {
      if (placed.has(control) || slot.parentNode === this.wings) continue;
      unturned(slot);
      this.wings.append(slot);
    }
    return placed;
  }

  /** Controls that left go out, fading or flying into their targets. */
  private goOut(before: Map<string, Placed>, exit: NonNullable<ArrangeOptions['exit']>): void {
    for (const [control, was] of before) {
      const mover = this.mover(control);
      if (this.where.has(control) || !mover) continue;
      const motion = exit[control] ?? { kind: 'fade' };
      const hit = this.flights.goOut(mover, was, motion);
      if (motion.kind !== 'cut') this.options.trace?.(control, motion, hit);
    }
  }

  /** Controls that stay glide to where they stand now; new ones come in, one after another. */
  private comeIn(before: Map<string, Placed>, enter: NonNullable<ArrangeOptions['enter']>): void {
    const after = this.rects();
    let order = 0;
    for (const [control, now] of after) {
      const mover = this.mover(control);
      if (!mover) continue;
      const was = before.get(control);
      if (was) glide(mover, was.rect, now.rect);
      else this.flights.comeIn(mover, enter[control] ?? { kind: 'rise' }, order++);
    }
  }

  /** Where each control on stage stands on screen now. */
  private rects(): Map<string, Placed> {
    const rects = new Map<string, Placed>();
    for (const control of this.where.keys()) {
      const mover = this.mover(control);
      if (mover?.offsetWidth) rects.set(control, { rect: rectOf(mover), width: mover.offsetWidth });
    }
    return rects;
  }

  /** Whether a region of the area map shows anything: a control in it, or in one of its regions, that does not hide itself. */
  private shows(name: string): boolean {
    const element = this.regions.get(name);
    if (!element || element.hidden || element.parentNode !== this.frame) return false;
    return [...element.querySelectorAll('.lx-slot')].some(isShown);
  }

  /**
   * A variant's tracks along one axis as CSS: a size as written; a shared
   * track a fraction as large as its region's own length while the region
   * shows something and none while it shows nothing; while none of the
   * shared tracks shows anything, each as large as its region's own length.
   */
  private tracks(variant: PickedVariant, axis: Axis): string {
    const own = (region: string) => variant.regions[region]?.[axis.own] ?? 0;
    const tracks = variant.spec[axis.key];
    const shared = tracks.flatMap((track) => (typeof track === 'string' ? [] : [track.share]));
    const none = !shared.some((region) => own(region) > 0 && this.shows(region));
    return tracks
      .map((track) => {
        if (typeof track === 'string') return track;
        const length = own(track.share);
        const takes = length > 0 && (none || this.shows(track.share));
        return `minmax(0, ${takes ? length : 0}fr)`;
      })
      .join(' ');
  }

  /**
   * Sets the grid's columns and rows by what the shared tracks' regions
   * show now. When they change, returns where every control stood before,
   * so the controls that move can glide; `report` tells of tracks the
   * browser cannot take.
   */
  private share(current: Arranged, report: boolean): Map<string, Placed> | null {
    const css = AXES.map((axis) => this.tracks(current.variant, axis));
    const key = css.join('|');
    if (key === this.tracksNow) return null;
    const before = this.tracksNow && !stillMotion() ? this.rects() : null;
    this.tracksNow = key;
    AXES.forEach((axis, index) => {
      this.frame.style[axis.css] = css[index];
    });
    const refused = AXES.some((axis, index) => css[index] && !this.frame.style[axis.css]);
    if (report && refused) {
      this.options.problem?.(`排法 ${current.layout} 的行或列不是合法的网格写法`);
    }
    return before;
  }

  /** Controls a change of the shared tracks moved glide from where they stood; one that showed nothing has nowhere to glide from. */
  private glideFrom(before: Map<string, Placed>): void {
    for (const [control, now] of this.rects()) {
      const was = before.get(control);
      const mover = this.mover(control);
      if (was && was.rect.width >= 1 && mover) glide(mover, was.rect, now.rect);
    }
  }

  /**
   * Each control at its own size alone in a region of the area map is
   * given that region's room, or keeps the view it had while the region
   * has none.
   */
  private viewLoose(settings: RegionSettingsMap, viewed: Set<string>): void {
    for (const [control, region] of this.where) {
      const element = this.regions.get(region);
      const fit = settings[region]?.fit ?? 'none';
      if (this.tops.get(region) !== region || fit !== 'none' || !element || element.hidden) {
        continue;
      }
      viewed.add(control);
      if (element.clientWidth && element.clientHeight) {
        this.give(control, { width: element.clientWidth, height: element.clientHeight });
      }
    }
  }

  /** Gives a control its view when it differs from the last one it was given. */
  private give(control: string, view: LessonSize | null): void {
    const key = view ? `${view.width}x${view.height}` : '';
    if ((this.views.get(control) ?? '') === key) return;
    if (key) this.views.set(control, key);
    else this.views.delete(control);
    this.options.fit(control, view);
  }

  /** What a wheel turns for a control: its region inside a container, or its slot. */
  private itemOf(control: string): HTMLElement | null {
    const region = this.where.get(control);
    if (region === undefined) return null;
    const item =
      this.tops.get(region) === region ? this.slots.get(control) : this.regions.get(region);
    return item ?? null;
  }

  /**
   * A control drawn at another width than its region gives it is drawn
   * again at that width: at once when it is about to come in, a moment
   * later while the screen is still changing size. A fluid control follows
   * its width by itself.
   */
  private checkWidth(control: string, width: number, now: readonly string[]): void {
    const slot = this.slots.get(control);
    if (!slot || this.options.fluid(control)) return;
    this.drawn.set(control, width);
    if (Math.abs(Number(slot.dataset['w'] ?? 0) - width) <= 2) return;
    if (now.includes(control)) {
      this.options.relayout(control);
      return;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      for (const [name, drawnAt] of this.drawn) {
        const placed = this.where.has(name) ? this.slots.get(name) : undefined;
        if (placed && Math.abs(Number(placed.dataset['w'] ?? 0) - drawnAt) > 2) {
          this.options.relayout(name);
        }
      }
    }, RELAYOUT_MS);
  }
}
