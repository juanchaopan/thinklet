import type {
  ForEntry,
  ParamDeclarations,
  SceneEntry,
  SceneSpec,
  SequenceEntry,
  Step,
  WorkflowFile,
} from '@thinklet/contracts';
import { holds } from './conditions.js';
import { declaredTypes, locateParams, valuesOfType, type AddressOf } from './params.js';
import { resolve, valueOf, type Binding, type Scope } from './references.js';

// The sequence. A workflow's `sequence` is expanded into its scenes in
// order: a `for` entry repeats its entries for each element of a list, the
// element bound to its `as` name; an entry whose `when` does not hold is
// left out, and so is a scene whose own `when` does not hold in its scope.
// An entry with `segment` starts a segment (a practice's part); a `for`
// entry's `start` steps run as each element's first scene begins.

/** The names the engine gives a reference to start from, besides the item's parameters. */
export const CONTEXT_NAMES = ['item', 'book', 'paths'] as const;

/** An item of the book, as the page lists it. */
export interface BookItemContext {
  name: string;
  kind: 'lecture' | 'practice';
  no: string;
  title?: string;
  progress?: unknown;
}

/** A unit of the book, its lecture and practices in order. */
export interface BookUnitContext {
  no: string;
  title?: string;
  locked?: boolean;
  items: readonly BookItemContext[];
}

/**
 * Where an item stands: its name, its book's units, and, for a player,
 * how a path inside the item's folder becomes an address. Without
 * `address`, folders and files stay as the item writes them.
 */
export interface ItemContext {
  name: string;
  book: readonly BookUnitContext[];
  address?: AddressOf;
}

/** The book's units as references see them (`$book.units`): each item by its id, with progress where the page gives it. */
function unitsOf(book: readonly BookUnitContext[]): unknown[] {
  return book.map((unit) => ({
    no: unit.no,
    title: unit.title,
    ...(unit.locked ? { locked: true } : {}),
    items: unit.items.map((item) => ({
      id: item.name,
      kind: item.kind,
      no: item.no,
      title: item.title,
      ...(item.progress === undefined ? {} : { progress: item.progress }),
    })),
  }));
}

/** Every value of each declared type, by type and then by path (`$paths.<type>`). */
function pathsOf(declarations: ParamDeclarations, params: Record<string, unknown>): unknown {
  const paths: Record<string, unknown> = {};
  for (const type of declaredTypes(declarations)) {
    paths[type] = valuesOfType(declarations, params, type);
  }
  return paths;
}

/**
 * The scope an item's references start from: each of its parameters, by
 * its name and path; `$item` (its name and number in the book); `$book`
 * (the book's units); and `$paths` (every value of a declared type, by
 * path, e.g. `$paths.speech`). The names the engine gives come last, so a
 * parameter cannot hide them.
 */
export function itemScope(
  workflow: Pick<WorkflowFile, 'params'>,
  params: Readonly<Record<string, unknown>>,
  context: ItemContext,
): Scope {
  const located = context.address
    ? locateParams(workflow.params, params, context.address)
    : { ...params };
  const scope: Record<string, Binding> = {};
  for (const [name, value] of Object.entries(located)) scope[name] = { value, path: name };
  const me = context.book.flatMap((unit) => unit.items).find((item) => item.name === context.name);
  scope['item'] = { value: { name: context.name, no: me?.no }, path: null };
  scope['book'] = { value: { units: unitsOf(context.book) }, path: null };
  scope['paths'] = { value: pathsOf(workflow.params, located), path: null };
  return scope;
}

/** A scene of the expanded sequence. */
export interface ExpandedScene {
  /** Its place in the expanded sequence, from 0. */
  index: number;
  name: string;
  scene: SceneSpec;
  /** The names its references start from: the item's, the `for` names around it and its scene parameters. */
  scope: Scope;
  /** The segment it belongs to, from 0; -1 before the first segment. */
  segment: number;
  /** Steps to run as it begins: the `start` of the `for` element it opens. */
  start: Step[];
}

/** A segment, by the label its `segment` gives. */
export interface Segment {
  label: string;
}

/** A workflow's sequence expanded for one item. */
export interface Expansion {
  scenes: ExpandedScene[];
  segments: Segment[];
}

/** A scene entry written as the scene's name alone. */
function sceneEntryOf(entry: string | SceneEntry): SceneEntry {
  return typeof entry === 'string' ? { scene: entry } : entry;
}

/** A segment's label: the text or number its `segment` names, else its number from 1. */
function labelOf(value: unknown, number: number): string {
  if (typeof value === 'number' || (typeof value === 'string' && value !== ''))
    return String(value);
  return String(number);
}

class Expander {
  readonly scenes: ExpandedScene[] = [];
  readonly segments: Segment[] = [];

  constructor(private readonly workflow: Pick<WorkflowFile, 'scenes'>) {}

  /**
   * Expands a list of entries. `start` waits for the first scene that
   * comes; an element of a `for` takes it whether or not one of its scenes
   * comes, as each element begins afresh.
   */
  visit(entries: readonly SequenceEntry[], scope: Scope, segment: number, start: Step[] | null) {
    let pending = start;
    for (const entry of entries) {
      if (typeof entry !== 'string' && !holds(entry.when, scope)) continue;
      if (typeof entry !== 'string' && 'for' in entry) {
        pending = this.visitFor(entry, scope, segment, pending);
      } else {
        pending = this.visitScene(sceneEntryOf(entry), scope, segment, pending);
      }
    }
  }

  private newSegment(label: unknown, scope: Scope): number {
    this.segments.push({ label: labelOf(valueOf(label, scope), this.segments.length + 1) });
    return this.segments.length - 1;
  }

  private visitFor(entry: ForEntry, scope: Scope, segment: number, start: Step[] | null) {
    const list = resolve(entry.for, scope);
    const elements: unknown[] = Array.isArray(list.value) ? list.value : [];
    let pending = start;
    elements.forEach((element, index) => {
      const path = list.path === null ? null : `${list.path}.${index}`;
      const inner = { ...scope, [entry.as ?? 'each']: { value: element, path } };
      const own = entry.segment === undefined ? segment : this.newSegment(entry.segment, inner);
      // Outer pending start steps run before the inner element's own start steps on its first scene.
      const combined = [...(pending ?? []), ...(entry.start ?? [])];
      this.visit(entry.sequence, inner, own, combined.length > 0 ? combined : null);
      pending = null;
    });
    return pending;
  }

  private visitScene(entry: SceneEntry, scope: Scope, segment: number, start: Step[] | null) {
    const scene = Object.hasOwn(this.workflow.scenes, entry.scene)
      ? this.workflow.scenes[entry.scene]
      : undefined;
    if (scene === undefined) return start;
    const inner: Record<string, Binding> = { ...scope };
    for (const [name, param] of Object.entries(scene.params ?? {})) {
      inner[name] = { value: param.default, path: null };
    }
    for (const [name, value] of Object.entries(entry.with ?? {})) {
      inner[name] = resolve(value, scope);
    }
    if (!holds(scene.when, inner)) return start;
    const own = entry.segment === undefined ? segment : this.newSegment(entry.segment, scope);
    this.scenes.push({
      index: this.scenes.length,
      name: entry.scene,
      scene,
      scope: inner,
      segment: own,
      start: start ?? [],
    });
    return null;
  }
}

/**
 * A workflow's scenes in order for an item whose references start from
 * `scope` (see `itemScope`), and its segments. A scene the workflow does not
 * define is left out; the content checks report it.
 */
export function expandSequence(
  workflow: Pick<WorkflowFile, 'scenes' | 'sequence'>,
  scope: Scope,
): Expansion {
  const expander = new Expander(workflow);
  expander.visit(workflow.sequence, scope, -1, null);
  return { scenes: expander.scenes, segments: expander.segments };
}
