import type {
  BookContentItem,
  BookContentsResponse,
  BookContentUnit,
  LessonItemResponse,
  PracticePartResult,
} from '@thinklet/contracts';
import type { AddressOf, BookItemContext, BookUnitContext, ItemKind } from '@thinklet/engine';
import type { LessonRole } from '../engine';

/** Thrown when a requested lesson item does not exist in the book's contents. */
export class MissingLessonItemError extends Error {
  readonly code = 'item_not_found' as const;

  constructor(name: string) {
    super(`Lesson item not found: ${name}`);
  }
}

/** True when an error represents a missing or stale-version lesson item (`item_not_found`). */
export function isItemNotFoundError(error: unknown): boolean {
  if (error instanceof MissingLessonItemError) {
    return true;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'item_not_found'
  );
}

/** One item located in a book's contents, with its unit, practice index and following item. */
export interface LocatedBookItem {
  readonly unit: BookContentUnit;
  readonly item: BookContentItem;
  /** 1-based practice index within the unit; 0 for lectures. */
  readonly practiceIndex: number;
  readonly nextItem: BookContentItem | null;
}

/** Everything the player host needs to prepare and run one item. */
export interface LoadedLessonItem {
  readonly name: string;
  readonly kind: ItemKind;
  readonly v: string;
  readonly payload: LessonItemResponse;
  readonly book: readonly BookUnitContext[];
  readonly located: LocatedBookItem;
  readonly submitted: boolean;
  readonly results?: Readonly<Record<string, PracticePartResult>>;
}

/** Options for loading one versioned item with a single stale-version contents refresh. */
export interface VersionedItemLoaderOptions {
  readonly name: string;
  readonly role: LessonRole;
  readonly currentContents: () => BookContentsResponse | null;
  readonly fetchContents: () => Promise<BookContentsResponse>;
  readonly fetchItem: (name: string, version: string) => Promise<LessonItemResponse>;
  readonly isStaleItem?: (error: unknown) => boolean;
  readonly itemNotFoundError?: () => unknown;
}

/** Configuration for a scope-aware, payload-cached player item loader. */
export interface ScopedLessonLoaderConfig<Scope> {
  readonly role: LessonRole;
  readonly scope: () => Scope | null;
  readonly scopeKey: (scope: Scope) => string;
  readonly currentContents: () => BookContentsResponse | null;
  readonly fetchContents: (scope: Scope) => Promise<BookContentsResponse>;
  readonly fetchItem: (scope: Scope, name: string, version: string) => Promise<LessonItemResponse>;
  readonly onFailure: (error: unknown) => null;
}

/** Builds an `AddressOf` resolver that prefixes item file URLs and appends `?v=<hash>`. */
export function itemFileAddress(filesPrefix: string, version: string): AddressOf {
  const base = filesPrefix.endsWith('/') ? filesPrefix : `${filesPrefix}/`;
  const query = `?v=${encodeURIComponent(version)}`;
  return (path, kind) => {
    const clean = path.replace(/^\/+/, '');
    if (clean === '' || clean === '.') {
      return `${base}${query}`;
    }
    const normalized = kind === 'folder' ? clean.replace(/\/?$/, '/') : clean;
    return `${base}${normalized}${query}`;
  };
}

/** Maps one book item's progress into the shape `question-menu` draws; parents see none. */
function progressOf(item: BookContentItem, role: LessonRole): unknown {
  if (role !== 'child') {
    return undefined;
  }
  if (item.kind === 'lecture') {
    return item.watched ? { done: true } : undefined;
  }
  const total = item.parts.length;
  if (total === 0) {
    return undefined;
  }
  const got = item.parts.filter((part) => part.result === 'right').length;
  return { done: got === total, got, total };
}

/** Converts book contents units from the API into the `$book.units` structure for `LessonProcess`. */
export function toBookUnits(
  units: readonly BookContentUnit[],
  role: LessonRole,
): BookUnitContext[] {
  return units.map((unit) => {
    let practices = 0;
    const items: BookItemContext[] = unit.items.map((item) => {
      if (item.kind === 'practice') {
        practices += 1;
      }
      const no = item.kind === 'practice' ? `${unit.number}-${practices}` : String(unit.number);
      const progress = unit.locked ? undefined : progressOf(item, role);
      return {
        name: item.name,
        kind: item.kind,
        no,
        title: unit.title,
        ...(progress === undefined ? {} : { progress }),
      };
    });
    return {
      no: String(unit.number),
      title: unit.title,
      ...(unit.locked ? { locked: true } : {}),
      items,
    };
  });
}

/** Null-safe projection of `BookContentsResponse` to `LessonPlayer`'s `book` input. */
export function bookUnitsFor(
  contents: BookContentsResponse | null,
  role: LessonRole,
): BookUnitContext[] | null {
  return contents === null ? null : toBookUnits(contents.units, role);
}

/** Finds an item in a book's units, together with its practice index and the next item in the book. */
export function locateBookItem(
  units: readonly BookContentUnit[],
  name: string,
): LocatedBookItem | null {
  const entries: Array<{
    unit: BookContentUnit;
    item: BookContentItem;
    practiceIndex: number;
  }> = [];
  for (const unit of units) {
    let practices = 0;
    for (const item of unit.items) {
      if (item.kind === 'practice') {
        practices += 1;
      }
      entries.push({ unit, item, practiceIndex: item.kind === 'practice' ? practices : 0 });
    }
  }
  const index = entries.findIndex((entry) => entry.item.name === name);
  if (index < 0) {
    return null;
  }
  const match = entries[index];
  // Skip locked units when choosing the prefetch target so background preload never fires 403s.
  const following = entries.slice(index + 1).find((entry) => !entry.unit.locked)?.item;
  return {
    unit: match.unit,
    item: match.item,
    practiceIndex: match.practiceIndex,
    nextItem: following ?? null,
  };
}

/** Null-safe item lookup inside a `BookContentsResponse`. */
export function locateBookItemIn(
  contents: BookContentsResponse | null,
  name: string,
): LocatedBookItem | null {
  return contents === null ? null : locateBookItem(contents.units, name);
}

/** Page title segment (without the product suffix) for a lecture or practice. */
export function lessonPageTitle(located: LocatedBookItem): string {
  if (located.item.kind === 'lecture') {
    return `讲题 ${located.unit.number} · ${located.unit.title}`;
  }
  return `练习 ${located.unit.number}-${located.practiceIndex} · ${located.unit.title}`;
}

/** Maps a practice item's parts list to the tag-keyed record expected by `PracticeProcess`. */
export function practiceResultsMap(
  item: BookContentItem,
): Record<string, PracticePartResult> | undefined {
  if (item.kind !== 'practice') {
    return undefined;
  }
  return Object.fromEntries(item.parts.map((part) => [part.tag, part.result]));
}

/**
 * Computes the effective starting part tag for preparation caching, matching
 * `PracticeProcess.startSceneIndex()` so returning to a practice after progress
 * changes prepares the new starting page rather than hitting a stale entry.
 */
export function effectiveStartPart(
  item: BookContentItem,
  role: LessonRole,
  explicitPart?: string,
): string {
  if (explicitPart !== undefined) {
    return explicitPart;
  }
  if (item.kind !== 'practice' || role !== 'child') {
    return '';
  }
  const firstOpen = item.parts.find((part) => part.result !== 'right');
  return firstOpen?.tag ?? item.parts.at(0)?.tag ?? '';
}

/** Assembles a `LoadedLessonItem` from resolved book contents and item payload. */
export function buildLoadedLessonItem(
  contents: BookContentsResponse,
  located: LocatedBookItem,
  payload: LessonItemResponse,
  role: LessonRole,
): LoadedLessonItem {
  const results = role === 'child' ? practiceResultsMap(located.item) : undefined;
  return {
    name: located.item.name,
    kind: located.item.kind,
    v: located.item.v,
    payload,
    book: toBookUnits(contents.units, role),
    located,
    submitted: role === 'child' && located.item.kind === 'practice' && located.item.submitted,
    ...(results === undefined ? {} : { results }),
  };
}

/**
 * Loads one item using its hash from the book's contents; if the item is
 * missing from cached contents or the backend answers `404 item_not_found`
 * for a stale hash, refreshes contents once and retries with the fresh hash.
 */
export async function loadVersionedLessonItem(
  options: VersionedItemLoaderOptions,
): Promise<LoadedLessonItem> {
  const isStaleItem = options.isStaleItem ?? isItemNotFoundError;
  const itemNotFoundError =
    options.itemNotFoundError ?? (() => new MissingLessonItemError(options.name));
  let contents = options.currentContents() ?? (await options.fetchContents());
  let located = locateBookItem(contents.units, options.name);
  let refreshed = false;
  if (located === null) {
    contents = await options.fetchContents();
    refreshed = true;
    located = locateBookItem(contents.units, options.name);
  }
  if (located === null) {
    throw itemNotFoundError();
  }
  try {
    const payload = await options.fetchItem(located.item.name, located.item.v);
    return buildLoadedLessonItem(contents, located, payload, options.role);
  } catch (error) {
    if (refreshed || !isStaleItem(error)) {
      throw error;
    }
    const freshContents = await options.fetchContents();
    const freshLocated = locateBookItem(freshContents.units, options.name);
    if (freshLocated === null) {
      throw error;
    }
    const payload = await options.fetchItem(freshLocated.item.name, freshLocated.item.v);
    return buildLoadedLessonItem(freshContents, freshLocated, payload, options.role);
  }
}

/** Whether a `403 unit_locked` during item loading indicates mid-session revocation vs direct locked access. */
export function unitLockedReason(
  activeItem: string | null,
  contents: BookContentsResponse | null,
  located: LocatedBookItem | null,
): 'locked' | 'revoked' {
  const revoked =
    activeItem !== null && (contents?.unlocked === true || located?.unit.locked === false);
  return revoked ? 'revoked' : 'locked';
}

/** True when a background ahead fetch targets an item inside a unit already known to be locked. */
function isLockedAhead(contents: BookContentsResponse | null, name: string): boolean {
  return contents !== null && locateBookItem(contents.units, name)?.unit.locked === true;
}

/**
 * Creates a cached `loadItem` callback for `LessonPlayer` with stale-version
 * refresh, foreground failure delegation, and a `clear()` hook for book resets.
 */
export function createScopedLessonLoader<Scope>(config: ScopedLessonLoaderConfig<Scope>): {
  readonly loadItem: (
    name: string,
    options: { readonly ahead: boolean },
  ) => Promise<LoadedLessonItem | null>;
  readonly clear: () => void;
} {
  const payloadCache = new Map<string, LessonItemResponse>();
  const fetchCached = async (
    scope: Scope,
    itemName: string,
    version: string,
  ): Promise<LessonItemResponse> => {
    const key = `${config.scopeKey(scope)}\0${itemName}\0${version}`;
    const cached = payloadCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const payload = await config.fetchItem(scope, itemName, version);
    payloadCache.set(key, payload);
    return payload;
  };
  return {
    loadItem: async (name, { ahead }) => {
      const scope = config.scope();
      if (scope === null || (ahead && isLockedAhead(config.currentContents(), name))) {
        return null;
      }
      try {
        return await loadVersionedLessonItem({
          name,
          role: config.role,
          currentContents: config.currentContents,
          fetchContents: () => config.fetchContents(scope),
          fetchItem: (itemName, version) => fetchCached(scope, itemName, version),
        });
      } catch (error) {
        if (ahead) {
          throw error;
        }
        return config.onFailure(error);
      }
    },
    clear: () => {
      payloadCache.clear();
    },
  };
}

/** Requests fullscreen inside a user gesture, ignoring unsupported or blocked environments. */
export function requestFullscreenSafely(target: HTMLElement): void {
  if (document.fullscreenElement !== null || typeof target.requestFullscreen !== 'function') {
    return;
  }
  try {
    const request: unknown = target.requestFullscreen();
    if (request instanceof Promise) {
      void request.catch(() => undefined);
    }
  } catch {
    // Fullscreen is optional when blocked or unsupported by the browser.
  }
}

/** Exits fullscreen if active, ignoring browser rejections. */
export async function exitFullscreenSafely(): Promise<void> {
  if (document.fullscreenElement === null || typeof document.exitFullscreen !== 'function') {
    return;
  }
  try {
    await document.exitFullscreen();
  } catch {
    // Ignore rejection if the document already left fullscreen.
  }
}
