import { valueAt } from '../references.js';

// Problems found in content files, each with the file it is in, and the
// problems of a file that does not fit its schema, said in the words the
// people who write the files read.

/** A problem with a content file: the file's path from the content root, and what is wrong where in it. */
export interface ContentProblem {
  file: string;
  message: string;
}

/** A problem as one line: the file, then what is wrong. */
export function formatProblem(problem: ContentProblem): string {
  return `${problem.file}：${problem.message}`;
}

/** Problems of one file, from messages that say where in it. */
export function inFile(file: string, messages: readonly string[]): ContentProblem[] {
  return messages.map((message) => ({ file, message }));
}

/** An issue a schema reports, as much of it as the messages use. */
export interface SchemaIssue {
  code: string;
  path: readonly PropertyKey[];
  message: string;
  keys?: readonly string[];
  values?: readonly unknown[];
  expected?: unknown;
  minimum?: unknown;
  maximum?: unknown;
  origin?: unknown;
  errors?: ReadonlyArray<readonly SchemaIssue[]>;
}

/** A schema that checks a value and says what does not fit. */
export interface Schema<T> {
  safeParse(
    value: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: readonly SchemaIssue[] } };
}

/** A value checked against a schema: the value it reads as, or what does not fit. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; problems: string[] };

const KINDS: Readonly<Record<string, string>> = {
  string: '文字',
  number: '数',
  boolean: ' true 或 false',
  object: '一组字段',
  array: '列表',
};

/** Where an issue is: the checked value, the label for its root, and the full path of the issue in it. */
interface At {
  root: unknown;
  rootLabel: string;
  path: readonly PropertyKey[];
  where: string;
}

function pathOf(path: readonly PropertyKey[]): string {
  return path.map(String).join('.');
}

/** The branch of a union that got furthest: its deepest issue is deepest, then it has the fewest issues. */
function furthest(branches: ReadonlyArray<readonly SchemaIssue[]>): readonly SchemaIssue[] {
  const depth = (issues: readonly SchemaIssue[]) =>
    Math.max(0, ...issues.map((issue) => issue.path.length));
  return [...branches].sort((a, b) => depth(b) - depth(a) || a.length - b.length)[0] ?? [];
}

function wrongType(issue: SchemaIssue, at: At): string[] {
  if (valueAt(at.root, pathOf(at.path)) === undefined) return [`缺少 ${at.where}`];
  const expected = String(issue.expected);
  return [`${at.where} 应该是${KINDS[expected] ?? ` ${expected}`}`];
}

function tooSmall(issue: SchemaIssue, at: At): string[] {
  const empty = issue.minimum === 1 && (issue.origin === 'array' || issue.origin === 'string');
  return [empty ? `${at.where} 不能是空的` : `${at.where} 不能小于 ${String(issue.minimum)}`];
}

function custom(issue: SchemaIssue, at: At): string[] {
  if (issue.message === 'outside_folder') {
    return [`${at.where} 要写所在文件夹里的相对路径，不写网址、不从根开始、不跳出文件夹`];
  }
  return [`${at.where} ${issue.message === 'duplicate' ? '重复了' : issue.message}`];
}

/** What each kind of issue says. */
const MESSAGES: Readonly<Record<string, (issue: SchemaIssue, at: At) => string[]>> = {
  invalid_type: wrongType,
  unrecognized_keys: (issue, at) => [`${at.where} 里不该有 ${(issue.keys ?? []).join('、')}`],
  invalid_value: (issue, at) => [
    `${at.where} 应该是 ${(issue.values ?? []).map(String).join('、')} 之一`,
  ],
  too_small: tooSmall,
  too_big: (issue, at) => [`${at.where} 不能超过 ${String(issue.maximum)}`],
  invalid_union: (issue, at) =>
    furthest(issue.errors ?? []).flatMap((inner) =>
      describe(inner, at.root, at.path, at.rootLabel),
    ),
  custom,
};

function describe(
  issue: SchemaIssue,
  root: unknown,
  prefix: readonly PropertyKey[],
  rootLabel: string,
): string[] {
  const path = [...prefix, ...issue.path];
  const at = { root, rootLabel, path, where: path.length === 0 ? rootLabel : pathOf(path) };
  const message = Object.hasOwn(MESSAGES, issue.code) ? MESSAGES[issue.code] : undefined;
  return message ? message(issue, at) : [`${at.where} 的写法不对`];
}

/** A value checked against a schema, with what does not fit said path by path. */
export function parseWith<T>(schema: Schema<T>, value: unknown, rootLabel = '整个文件'): Parsed<T> {
  const result = schema.safeParse(value);
  if (result.success) return { ok: true, value: result.data };
  const problems = result.error.issues.flatMap((issue) => describe(issue, value, [], rootLabel));
  return { ok: false, problems: [...new Set(problems)] };
}
