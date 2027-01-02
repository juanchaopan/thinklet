import {
  isFolderPath,
  speechValueSchema,
  type ParamDeclarations,
  type ParamSpec,
  type ParamType,
} from '@thinklet/contracts';
import { holds } from './conditions.js';
import { isRecord, type Binding } from './references.js';

// Parameters. A workflow declares its formal parameters: each has a type,
// and may be required always or when a sibling field has one of some
// values; a list declares the fields of each element (`each`), a map the
// type of every value (`of`). An item passes the actual parameters. These
// rules know only that vocabulary, never a workflow's parameters.

/** A parameter's type name: one the vocabulary gives, an interface's, `oneOf`, or `any` when none is declared. */
export function typeOf(spec: ParamSpec | undefined): string {
  const type = spec?.type;
  if (type === undefined) return 'any';
  return typeof type === 'string' ? type : 'oneOf';
}

/** Checks a value of each type the vocabulary gives; an interface's type with no check here takes any value. */
const ACCEPTS: Readonly<Partial<Record<string, (value: unknown) => boolean>>> = {
  text: (value) => typeof value === 'string',
  number: (value) => typeof value === 'number' && Number.isFinite(value),
  boolean: (value) => typeof value === 'boolean',
  list: (value) => Array.isArray(value),
  map: isRecord,
  folder: isFolderPath,
  file: isFolderPath,
  speech: (value) => speechValueSchema.safeParse(value).success,
};

/** What a value of a type should be, as a problem says it, where the type's name alone does not say it. */
const WANTED: Readonly<Partial<Record<string, string>>> = {
  folder: '这道题文件夹里的一个文件夹（相对路径，不写网址）',
  file: '这道题文件夹里的一个文件（相对路径，不写网址）',
  speech: ' speech（非空字符串或 { text, say?, tone?, focus? }）',
};

/** The spec of a value written as a bare type (a map's `of`). */
function specOfType(type: ParamType): ParamSpec {
  return { type };
}

/** A dotted path one name further down. */
function pathTo(path: string, name: string | number): string {
  return path === '' ? String(name) : `${path}.${name}`;
}

/** The declared spec of a field, if it is declared. */
function fieldOf(fields: ParamDeclarations, name: string): ParamSpec | undefined {
  return Object.hasOwn(fields, name) ? fields[name] : undefined;
}

/**
 * Whether a field is required: always (`true`), or when sibling fields of
 * the same object have one of the listed values (`{ $kind: [a, b] }`).
 */
export function isRequired(spec: ParamSpec, siblings: Readonly<Record<string, unknown>>): boolean {
  const required = spec.required;
  if (required === true) return true;
  if (!isRecord(required)) return false;
  const scope: Record<string, Binding> = {};
  for (const [name, value] of Object.entries(siblings)) scope[name] = { value, path: null };
  return holds(required, scope);
}

function checkValue(spec: ParamSpec, value: unknown, path: string, problems: string[]): void {
  const type = typeOf(spec);
  if (typeof spec.type === 'object') {
    const choices = spec.type.oneOf;
    if (!choices.some((choice) => choice === value)) {
      problems.push(`${path} 应该是 ${choices.join('、')} 之一`);
    }
    return;
  }
  const accepts = ACCEPTS[type];
  if (accepts && !accepts(value)) {
    problems.push(`${path} 应该是${WANTED[type] ?? ` ${type}`}`);
    return;
  }
  if (type === 'list') {
    (value as unknown[]).forEach((element, index) => {
      checkFields(spec.each, element, pathTo(path, index), problems);
    });
  }
  if (type === 'map' && spec.of !== undefined) {
    const of = specOfType(spec.of);
    for (const [key, field] of Object.entries(value as Record<string, unknown>)) {
      checkValue(of, field, pathTo(path, key), problems);
    }
  }
}

function checkFields(
  fields: ParamDeclarations | undefined,
  value: unknown,
  path: string,
  problems: string[],
): void {
  if (fields === undefined) return;
  if (!isRecord(value)) {
    problems.push(`${path} 应该是一组字段`);
    return;
  }
  for (const [name, spec] of Object.entries(fields)) {
    const field = value[name];
    if (field !== undefined) checkValue(spec, field, pathTo(path, name), problems);
    else if (isRequired(spec, value)) problems.push(`缺少必填的参数 ${pathTo(path, name)}`);
  }
  for (const name of Object.keys(value)) {
    if (!Object.hasOwn(fields, name)) problems.push(`${pathTo(path, name)} 不是流程声明的参数`);
  }
}

/**
 * The problems of an item's actual parameters against its workflow's
 * formal ones, each saying where; empty when there are none.
 */
export function checkParams(
  declarations: ParamDeclarations,
  params: Readonly<Record<string, unknown>>,
): string[] {
  const problems: string[] = [];
  checkFields(declarations, params, '', problems);
  return problems;
}

/** Called for each declared value by its path; returns whether to look inside it. */
type Visit = (spec: ParamSpec, value: unknown, path: string) => boolean;

function visitFields(
  fields: ParamDeclarations | undefined,
  value: unknown,
  path: string,
  visit: Visit,
) {
  if (fields === undefined || !isRecord(value)) return;
  for (const [name, spec] of Object.entries(fields)) {
    visitValue(spec, value[name], pathTo(path, name), visit);
  }
}

function visitValue(spec: ParamSpec, value: unknown, path: string, visit: Visit): void {
  if (value === undefined || value === null || !visit(spec, value, path)) return;
  const type = typeOf(spec);
  if (type === 'list' && Array.isArray(value)) {
    value.forEach((element, index) => {
      visitFields(spec.each, element, pathTo(path, index), visit);
    });
  }
  if (type === 'map' && spec.of !== undefined && isRecord(value)) {
    const of = specOfType(spec.of);
    for (const [key, field] of Object.entries(value)) {
      visitValue(of, field, pathTo(path, key), visit);
    }
  }
}

/** Every value of one declared type among an item's parameters, by its path. */
export function valuesOfType(
  declarations: ParamDeclarations,
  params: Readonly<Record<string, unknown>>,
  type: string,
): Record<string, unknown> {
  const found: Record<string, unknown> = {};
  visitFields(declarations, params, '', (spec, value, path) => {
    if (typeOf(spec) !== type) return true;
    found[path] = value;
    return false;
  });
  return found;
}

/** Every type the declarations name, a map's `of` and a list's fields included. */
export function declaredTypes(declarations: ParamDeclarations | undefined): Set<string> {
  const types = new Set<string>();
  for (const spec of Object.values(declarations ?? {})) {
    types.add(typeOf(spec));
    if (spec.of !== undefined) types.add(typeOf(specOfType(spec.of)));
    for (const type of declaredTypes(spec.each)) types.add(type);
  }
  return types;
}

/** Turns a path inside an item's folder into the address a component fetches it from. */
export type AddressOf = (path: string, kind: 'folder' | 'file') => string;

function locateValue(spec: ParamSpec, value: unknown, address: AddressOf): unknown {
  const type = typeOf(spec);
  if (typeof value === 'string' && type === 'folder') {
    return address(value.replace(/\/?$/, '/'), 'folder');
  }
  if (typeof value === 'string' && type === 'file') return address(value, 'file');
  if (type === 'list' && Array.isArray(value)) {
    return value.map((element: unknown) => locateFields(spec.each, element, address));
  }
  if (type === 'map' && spec.of !== undefined && isRecord(value)) {
    const of = specOfType(spec.of);
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [key, locateValue(of, field, address)]),
    );
  }
  return value;
}

function locateFields(
  fields: ParamDeclarations | undefined,
  value: unknown,
  address: AddressOf,
): unknown {
  if (fields === undefined || !isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, field]) => {
      const spec = fieldOf(fields, name);
      return [name, spec === undefined ? field : locateValue(spec, field, address)];
    }),
  );
}

/**
 * A copy of an item's parameters with every folder (written with a
 * trailing `/`) and file turned into an address, so a component fetches it
 * wherever the item lives.
 */
export function locateParams(
  declarations: ParamDeclarations,
  params: Readonly<Record<string, unknown>>,
  address: AddressOf,
): Record<string, unknown> {
  return locateFields(declarations, params, address) as Record<string, unknown>;
}

/**
 * What a reference's path can lead to, as the declarations say: any value,
 * a value of a declared spec, or an object of declared fields.
 */
export type Declared =
  | { kind: 'any' }
  | { kind: 'spec'; spec: ParamSpec }
  | { kind: 'fields'; fields: ParamDeclarations };

/** Types whose values hold nothing a path can walk into. */
const LEAF_TYPES = new Set(['text', 'number', 'boolean', 'folder', 'file', 'oneOf']);

const ANY: Declared = { kind: 'any' };

/**
 * What an element of a declared value is: a list's `each` fields, any
 * value for a list with no `each` or a value of open shape, or null when
 * the value is not a list.
 */
export function elementOf(declared: Declared): Declared | null {
  if (declared.kind !== 'spec') return declared.kind === 'any' ? ANY : null;
  const type = typeOf(declared.spec);
  if (type === 'list') {
    const each = declared.spec.each;
    return each === undefined ? ANY : { kind: 'fields', fields: each };
  }
  return LEAF_TYPES.has(type) || type === 'map' ? null : ANY;
}

/**
 * Follows the rest of a path past one step whose key may hold dots: the
 * longest key first, as references walk values, then shorter ones.
 */
function followKeys(
  specAt: (key: string) => ParamSpec | undefined,
  names: readonly string[],
  at: number,
): Declared | null {
  for (let to = names.length; to > at; to--) {
    const spec = specAt(names.slice(at, to).join('.'));
    const found = spec === undefined ? null : declaredAt({ kind: 'spec', spec }, names, to);
    if (found) return found;
  }
  return null;
}

function followSpec(spec: ParamSpec, names: readonly string[], at: number): Declared | null {
  const type = typeOf(spec);
  if (LEAF_TYPES.has(type)) return null;
  if (type === 'list') {
    const element = elementOf({ kind: 'spec', spec });
    return element && /^\d+$/.test(names[at] ?? '') ? declaredAt(element, names, at + 1) : null;
  }
  const of = spec.of;
  if (type === 'map' && of !== undefined) return followKeys(() => specOfType(of), names, at);
  return ANY;
}

/**
 * What the names of a path, from `at`, lead to as the declarations say, or
 * null when a step is not declared: a field that is not one, an element of
 * something that is not a list, or a step into a text, number, boolean,
 * folder, file or one of a few values. An interface's own types, maps with
 * no `of` and values with no type are open to any path.
 */
export function declaredAt(start: Declared, names: readonly string[], at = 0): Declared | null {
  if (at >= names.length || start.kind === 'any') return start;
  if (start.kind === 'fields') {
    const fields = start.fields;
    return followKeys((key) => fieldOf(fields, key), names, at);
  }
  return followSpec(start.spec, names, at);
}
