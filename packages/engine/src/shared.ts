import { isRecord, valueAt } from './references.js';

// A book's shared files. `book.yaml` names each file under `shared/`, and
// an item takes a value from one by writing `{ shared: <name>.<path> }`
// where the value goes: what several items speak of is written once. The
// caller reads the files; these rules only put their values in place.

/** Whether a value is a reference to the book's shared files: `{ shared: <name>.<path> }` and nothing else. */
export function isSharedReference(value: unknown): value is { shared: string } {
  return isRecord(value) && Object.keys(value).length === 1 && typeof value['shared'] === 'string';
}

/** A value with its shared references put in place, and the references that name nothing. */
export interface SharedResult {
  value: unknown;
  problems: string[];
}

function replace(
  value: unknown,
  shared: Readonly<Record<string, unknown>>,
  path: string,
  problems: string[],
): unknown {
  if (Array.isArray(value)) {
    return value.map((element: unknown, index) =>
      replace(element, shared, path === '' ? String(index) : `${path}.${index}`, problems),
    );
  }
  if (!isRecord(value)) return value;
  if (isSharedReference(value)) {
    const found = valueAt(shared, value.shared);
    if (found === undefined) problems.push(`${path} 引用的共用资料 ${value.shared} 不存在`);
    return structuredClone(found);
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [
      key,
      replace(field, shared, path === '' ? key : `${path}.${key}`, problems),
    ]),
  );
}

/**
 * A copy of a value with every `{ shared: <name>.<path> }` in it replaced by
 * a copy of what that path holds in the shared file of that name (the
 * whole file when only the name is written). `shared` holds each file's
 * contents by its name. A reference that names nothing is reported with
 * where it is, and leaves nothing in its place.
 */
export function withShared(
  value: unknown,
  shared: Readonly<Record<string, unknown>>,
): SharedResult {
  const problems: string[] = [];
  return { value: replace(value, shared, '', problems), problems };
}
