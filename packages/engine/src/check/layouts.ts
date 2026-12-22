import type { LayoutSpec, RegionSettings, WorkflowFile } from '@thinklet/contracts';
import { own } from '../own.js';

// Layouts. A layout's concrete variants each lay the stage out as a grid:
// an area map whose rows have as many cells as there are columns, each
// region a rectangle of cells, the tracks written as CSS grid sizes, and a
// shared track naming a region of the map that says its own length along
// it. A region may hold other regions (a container) or lie over other
// regions' cells (`over`). The variants are tried in order by their
// screen condition, and the last one, written without one, takes every
// screen the others leave.

/** A layout's concrete variant. */
type Variant = LayoutSpec['variants'][number];

/** A variant's region settings: the layout's, with what the variant writes for each region over them. */
export function variantSettings(
  layout: LayoutSpec,
  variant: Variant,
): Record<string, RegionSettings> {
  const settings: Record<string, RegionSettings> = { ...layout.regions };
  for (const [name, mine] of Object.entries(variant.regions ?? {})) {
    settings[name] = { ...own(settings, name), ...mine };
  }
  return settings;
}

/** The names of an area map's cells, row by row; `.` is an empty cell. */
function cellsOf(variant: Variant): string[][] {
  return variant.areas.map((row) => row.trim().split(/\s+/));
}

/** The regions a variant puts on stage, and of them those that hold placeholders and those that hold regions. */
export interface VariantRegions {
  /** The regions on stage, in the order they are painted. */
  order: string[];
  /** Regions a placeholder can be placed in. */
  leaves: Set<string>;
  /** Containers, which hold regions rather than a placeholder. */
  containers: Set<string>;
}

/**
 * The regions of a variant: those of its area map, and those laid over
 * regions of the map, painted in the order the settings write them, each
 * over those before it, then the map's other regions. A container's
 * regions are on stage inside it.
 */
export function layoutRegions(layout: LayoutSpec, variant: Variant): VariantRegions {
  const settings = variantSettings(layout, variant);
  const named = new Set(
    cellsOf(variant)
      .flat()
      .filter((cell) => cell !== '.'),
  );
  const inMap = [...named];
  const parts = new Set(Object.values(settings).flatMap((region) => region.regions ?? []));
  for (const [name, region] of Object.entries(settings)) {
    const over = [region.over ?? []].flat();
    if (over.length > 0 && over.every((under) => named.has(under))) named.add(name);
  }
  const painted = Object.keys(settings).filter((name) => named.has(name) && !parts.has(name));
  const order = [...painted, ...inMap.filter((name) => !painted.includes(name))];
  const leaves = new Set<string>();
  const containers = new Set<string>();
  for (const name of order) {
    const inner = own(settings, name)?.regions ?? [];
    if (inner.length === 0) leaves.add(name);
    else containers.add(name);
    for (const part of inner) leaves.add(part);
  }
  return { order, leaves, containers };
}

const BREADTH =
  /^(?:auto|min-content|max-content|0|\d+(?:\.\d+)?(?:px|fr|%|em|rem|vw|vh|vmin|vmax|dvw|dvh|svw|svh))$/;

/** Whether a track is a CSS grid size: a breadth, `minmax(a, b)` or `fit-content(a)`. */
export function isTrack(text: string): boolean {
  const track = text.trim();
  const minmax = /^minmax\(([^,()]+),([^,()]+)\)$/.exec(track);
  if (minmax) return [minmax[1], minmax[2]].every((part) => BREADTH.test(part.trim()));
  const fit = /^fit-content\(([^()]+)\)$/.exec(track);
  if (fit) return BREADTH.test(fit[1].trim()) && !track.includes('fr');
  return BREADTH.test(track);
}

/** Whether a name's cells fill the rectangle they span. */
function isRectangle(rows: readonly string[][], name: string): boolean {
  const cells = rows.flatMap((row, y) =>
    row.flatMap((cell, x) => (cell === name ? [{ x, y }] : [])),
  );
  const xs = cells.map((cell) => cell.x);
  const ys = cells.map((cell) => cell.y);
  const spanX = Math.max(...xs) - Math.min(...xs) + 1;
  const spanY = Math.max(...ys) - Math.min(...ys) + 1;
  return spanX * spanY === cells.length;
}

/** The problems of an area map: row lengths, its size against the tracks, and regions that are not rectangles. */
function areaProblems(variant: Variant, where: string): string[] {
  const rows = cellsOf(variant);
  const problems: string[] = [];
  const widths = new Set(rows.map((row) => row.length));
  if (widths.size > 1) problems.push(`${where}的区域图每行的格数不同`);
  const width = rows[0]?.length ?? 0;
  if (widths.size === 1 && width !== variant.columns.length) {
    problems.push(`${where}的区域图每行 ${width} 格，columns 写了 ${variant.columns.length} 列`);
  }
  if (rows.length !== variant.rows.length) {
    problems.push(`${where}的区域图有 ${rows.length} 行，rows 写了 ${variant.rows.length} 行`);
  }
  for (const name of new Set(rows.flat())) {
    if (name !== '.' && !isRectangle(rows, name)) {
      problems.push(`${where}的区域 ${name} 在区域图里不是一个矩形`);
    }
  }
  return problems;
}

const AXES = [
  { key: 'columns', own: 'width', word: '列' },
  { key: 'rows', own: 'height', word: '行' },
] as const;

/** The problems of a variant's tracks: each a grid size, or a share of a region of the map that says its own length. */
function trackProblems(layout: LayoutSpec, variant: Variant, where: string): string[] {
  const settings = variantSettings(layout, variant);
  const inMap = new Set(cellsOf(variant).flat());
  const problems: string[] = [];
  for (const axis of AXES) {
    variant[axis.key].forEach((track, index) => {
      const at = `${where}的第 ${index + 1} ${axis.word}`;
      if (typeof track === 'string') {
        if (!isTrack(track)) problems.push(`${at} ${track} 不是合法的网格写法`);
      } else if (!inMap.has(track.share)) {
        problems.push(`${at}按比例分，要写区域图里的一个区域（share: 区域名）`);
      } else if (own(settings, track.share)?.[axis.own] === undefined) {
        problems.push(`${at}按区域 ${track.share} 的比例分，这个区域要写它自己的 ${axis.own}`);
      }
    });
  }
  return problems;
}

/**
 * The problems of a container's own regions: it does not hold itself, and
 * grows and shrinks one of them. A variant may empty a container
 * (`regions: []`), leaving its other settings with nothing to act on.
 */
function containerProblems(name: string, region: RegionSettings, at: string): string[] {
  const inner = region.regions ?? [];
  if (inner.length === 0) return [];
  const problems = inner.includes(name) ? [`${at} 不能放进它自己`] : [];
  for (const key of ['grow', 'shrink'] as const) {
    const part = region[key];
    if (part !== undefined && !inner.includes(part)) {
      problems.push(`${at} 的 ${key} 要是它里面的一个区域`);
    }
  }
  return problems;
}

/** The problems of a variant's region settings. */
function regionProblems(layout: LayoutSpec, variant: Variant, where: string): string[] {
  const inMap = new Set(cellsOf(variant).flat());
  return Object.entries(variantSettings(layout, variant)).flatMap(([name, region]) => {
    const at = `${where}的区域 ${name}`;
    const over = [region.over ?? []].flat();
    const problems = containerProblems(name, region, at);
    if (over.length > 1 && over.some((under) => !inMap.has(under))) {
      problems.push(`${at} 盖在几个区域上，每个都要是区域图里的区域`);
    }
    if (region.keepWidth === true && region.width === undefined) {
      problems.push(`${at} 写了 keepWidth，要写它自己的 width`);
    }
    return problems;
  });
}

/** The problems of one layout's variants, each saying which variant. */
function layoutProblems(name: string, layout: LayoutSpec, screens: ReadonlySet<string>): string[] {
  const last = layout.variants.length - 1;
  return layout.variants.flatMap((variant, index) => {
    const where = `排法 ${name} 第 ${index + 1} 种`;
    const problems = [
      ...areaProblems(variant, where),
      ...trackProblems(layout, variant, where),
      ...regionProblems(layout, variant, where),
    ];
    if (variant.when !== undefined && !screens.has(variant.when)) {
      problems.push(`${where}用的屏幕 ${variant.when} 没有定义`);
    }
    if (index === last && variant.when !== undefined) {
      problems.push(`排法 ${name} 的最后一种具体排法不写条件，兜底`);
    }
    if (index < last && variant.when === undefined) {
      problems.push(`${where}没写条件，后面的具体排法用不到；只有最后一种不写条件`);
    }
    return problems;
  });
}

/** The problems of a workflow's layouts, each saying which layout and variant. */
export function checkLayouts(workflow: Pick<WorkflowFile, 'layouts' | 'screens'>): string[] {
  const screens = new Set(Object.keys(workflow.screens ?? {}));
  return Object.entries(workflow.layouts).flatMap(([name, layout]) =>
    layoutProblems(name, layout, screens),
  );
}
