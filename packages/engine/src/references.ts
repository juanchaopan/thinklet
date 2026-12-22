// References. A file takes a value with `$name.path`: the name is bound in
// a scope (an item's parameter, a `for` name, a scene parameter or a name
// the engine gives), and the path walks down from its value: `parts.0.lines`.
// A map key may itself hold dots (`lines.read.question` with the key
// `read.question`); each step takes the longest run of names that is a key.

/**
 * A name bound in a scope: its value, and the value's path among the
 * item's parameters, or null when the value is not one of them. The path
 * is the value's id: components and recordings know a value by it.
 */
export interface Binding {
  value: unknown;
  path: string | null;
}

/** The names a reference can start from. */
export type Scope = Readonly<Record<string, Binding>>;

/** Whether a value is a reference (`$name.path`). */
export function isReference(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('$');
}

/** Whether a value is an object that holds named fields. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A reference's first name, the one a scope binds, and the names of its path. */
export function namesOf(reference: string): { name: string; path: string[] } {
  const [name = '', ...path] = reference.slice(1).split('.');
  return { name, path };
}

/** The value at a path's names, and the path written with the keys actually used. */
interface Walked {
  value: unknown;
  path: string;
}

/** The number of names, from `from`, that make the longest key `container` holds; 0 when none does. */
function longestKey(container: object, names: readonly string[], from: number): number {
  for (let to = names.length; to > from; to--) {
    if (Object.hasOwn(container, names.slice(from, to).join('.'))) return to - from;
  }
  return 0;
}

/** Walks a path's names down from a value. */
export function walk(root: unknown, names: readonly string[]): Walked {
  let current = root;
  const used: string[] = [];
  for (let at = 0; at < names.length;) {
    const took =
      typeof current === 'object' && current !== null ? longestKey(current, names, at) : 0;
    if (took === 0) return { value: undefined, path: [...used, ...names.slice(at)].join('.') };
    const key = names.slice(at, at + took).join('.');
    current = (current as Record<string, unknown>)[key];
    used.push(key);
    at += took;
  }
  return { value: current, path: used.join('.') };
}

/** The value at a dotted path inside a value. */
export function valueAt(root: unknown, path: string): unknown {
  return walk(root, path === '' ? [] : path.split('.')).value;
}

/**
 * What a reference names in a scope, with its path among the item's
 * parameters. A value that is not a reference is itself, with no path; a
 * reference whose name is not bound, or whose path leads nowhere, names
 * nothing (`undefined`).
 */
export function resolve(reference: unknown, scope: Scope): Binding {
  if (!isReference(reference)) return { value: reference, path: null };
  const { name, path } = namesOf(reference);
  const binding = Object.hasOwn(scope, name) ? scope[name] : undefined;
  if (binding === undefined) return { value: undefined, path: null };
  const walked = walk(binding.value, path);
  if (binding.path === null) return { value: walked.value, path: null };
  return { value: walked.value, path: [binding.path, walked.path].filter(Boolean).join('.') };
}

/** A value as a file means it: what a reference names, any other value itself. */
export function valueOf(value: unknown, scope: Scope): unknown {
  return resolve(value, scope).value;
}

/**
 * A placeholder's inputs in a scope: a reference to the whole inputs, or
 * fields each a constant or a reference; a field whose reference names
 * nothing is left out. When the inputs hold references and none of them
 * names anything, the placeholder has nothing to show in this scope
 * (`absent`) and is not on stage.
 */
export function resolveInputs(spec: unknown, scope: Scope): { value: unknown; absent: boolean } {
  if (isReference(spec)) {
    const value = valueOf(spec, scope);
    return { value: value ?? {}, absent: value === undefined };
  }
  const value: Record<string, unknown> = {};
  let references = 0;
  let missing = 0;
  for (const [key, field] of Object.entries(isRecord(spec) ? spec : {})) {
    const resolved = valueOf(field, scope);
    if (isReference(field)) references++;
    if (resolved !== undefined) value[key] = resolved;
    else if (isReference(field)) missing++;
  }
  return { value, absent: references > 0 && missing === references };
}
