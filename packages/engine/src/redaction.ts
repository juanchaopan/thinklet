import type { ItemFile, ParamDeclarations, ParamSpec } from '@thinklet/contracts';
import { typeOf } from './params.js';
import { isRecord } from './references.js';

// What only the backend sees. A practice's answers are parameters of the
// type `answers` (decision 0044): the backend scores with them, and the
// practice the browser gets has none of them, wherever the workflow
// declares them (at the top, in a list's elements, in a map's values).

/** The parameter type that only the backend sees. */
export const BACKEND_ONLY_TYPE = 'answers';

function redactValue(spec: ParamSpec, value: unknown): unknown {
  const type = typeOf(spec);
  if (type === 'list' && Array.isArray(value)) {
    return value.map((element: unknown) => redactFields(spec.each, element));
  }
  const of = spec.of;
  if (type === 'map' && of !== undefined && isRecord(value)) {
    const inner: ParamSpec = { type: of };
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, field]) =>
        typeOf(inner) === BACKEND_ONLY_TYPE ? [] : [[key, redactValue(inner, field)]],
      ),
    );
  }
  return value;
}

function redactFields(fields: ParamDeclarations | undefined, value: unknown): unknown {
  if (fields === undefined || !isRecord(value)) return value;
  const kept: Record<string, unknown> = {};
  for (const [name, field] of Object.entries(value)) {
    const spec = Object.hasOwn(fields, name) ? fields[name] : undefined;
    if (spec === undefined) kept[name] = field;
    else if (typeOf(spec) !== BACKEND_ONLY_TYPE) kept[name] = redactValue(spec, field);
  }
  return kept;
}

/** A copy of an item's parameters without any value only the backend sees. */
export function redactParams(
  declarations: ParamDeclarations,
  params: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return redactFields(declarations, params) as Record<string, unknown>;
}

/** A copy of an item without any parameter value only the backend sees, as the browser gets a practice. */
export function redactItem(declarations: ParamDeclarations, item: ItemFile): ItemFile {
  return item.params === undefined
    ? { ...item }
    : { ...item, params: redactParams(declarations, item.params) };
}

function relaxSpec(spec: ParamSpec): ParamSpec {
  if (typeOf(spec) === BACKEND_ONLY_TYPE) return { ...spec, required: false };
  return spec.each === undefined ? spec : { ...spec, each: relaxDeclarations(spec.each) };
}

/**
 * The declarations with every parameter only the backend sees made
 * optional, so the browser checks a practice it got without them.
 */
export function relaxDeclarations(declarations: ParamDeclarations): ParamDeclarations {
  return Object.fromEntries(
    Object.entries(declarations).map(([name, spec]) => [name, relaxSpec(spec)]),
  );
}
