import {
  lessonInputsSchema,
  type ItemFile,
  type SceneSpec,
  type WorkflowFile,
} from '@thinklet/contracts';
import {
  componentEntry,
  implementsInterface,
  withNeeds,
  type ComponentIndex,
} from '../component-index.js';
import { narrationFolders, spokenLines } from '../narration.js';
import { own } from '../own.js';
import { checkParams, valuesOfType } from '../params.js';
import { relaxDeclarations } from '../redaction.js';
import { isRecord, resolveInputs, valueOf, type Scope } from '../references.js';
import { pagePoints, pointsOf } from '../scoring.js';
import { expandSequence, itemScope, type Expansion, type ItemContext } from '../sequence.js';
import type { Folder } from './files.js';
import { checkNarration } from './narration.js';
import { inFile, parseWith, type ContentProblem } from './problems.js';
import { nameCandidates, workflowUses } from './uses.js';
import { placementsOf } from './workflow.js';

// An item checked against its workflow and the components: the
// placeholders it chooses components for, its parameters, the components
// of every placeholder that comes on stage and the interfaces they
// implement, each component's resolved inputs against its schema, a
// practice's parts and their answer points, the files and folders it
// names, the values a caller's parsers read, and its narration.

/** Whether an item is a unit's lecture or one of its practices. */
export type ItemKind = 'lecture' | 'practice';

/** The interfaces an item of each kind cannot run without, with what they are on stage. */
export const KIND_INTERFACES: Readonly<Record<ItemKind, Readonly<Record<string, string>>>> = {
  lecture: { narrate: '字幕' },
  practice: { submit: '提交', card: '小题卡片' },
};

/** The interface a page's answer placeholder implements. */
export const ANSWER_INTERFACE = 'answer';

/** The interface a placeholder implements when a motion targets an item inside it. */
export const POSITIONS_INTERFACE = 'positions';

/** Reads values of one parameter type, such as a score, and says what cannot be read; empty when all can. */
export type ValueParser = (value: unknown) => readonly string[];

/** What an item is checked with. */
export interface ItemCheck {
  /** The item file's path, for the problems. */
  file: string;
  kind: ItemKind;
  /** The item, its shared values in place. */
  item: ItemFile;
  workflow: WorkflowFile;
  components: ComponentIndex;
  /** Where the item stands in its book. */
  context?: ItemContext;
  /** The item's folder; without it, the files the item names and its narration are not checked. */
  folder?: Folder;
  /** Parsers by parameter type. */
  parsers?: Readonly<Record<string, ValueParser>>;
  /**
   * Whether the item came without the values only the backend sees, as
   * the browser gets a child's practice: those parameters may be missing,
   * and a page's answer points are counted without their answers.
   */
  redacted?: boolean;
}

/** An item checked. */
export interface ItemReport {
  problems: ContentProblem[];
  /** The components of its placeholders that come on stage, with the components they need, in loading order. */
  components: string[];
  /** The labels of its segments in order: a practice's parts. */
  parts: string[];
}

/** The component on a placeholder: the item's choice, else the workflow's default. */
function componentOf(check: ItemCheck, name: string): string | undefined {
  return own(check.item.components, name) ?? own(check.workflow.controls, name)?.component;
}

function chosenProblems(check: ItemCheck): string[] {
  const { workflow, components: index } = check;
  return Object.entries(check.item.components ?? {}).flatMap(([name, component]) => {
    const at = `components.${name}`;
    const control = own(workflow.controls, name);
    if (control === undefined) return [`${at} 不是流程 ${check.item.workflow} 声明的占位`];
    const entry = componentEntry(index, component);
    if (entry === undefined) return [`${at} 选的组件 ${component} 不在组件目录里`];
    return (control.needs ?? [])
      .filter((face) => !entry.implements.includes(face))
      .map((face) => `${at} 选的组件 ${component} 没有实现占位要的接口 ${face}`);
  });
}

/** The problems of the item's parameters; a redacted item may lack the values only the backend sees. */
function paramProblems(check: ItemCheck): string[] {
  const declarations = check.workflow.params;
  return checkParams(
    check.redacted === true ? relaxDeclarations(declarations) : declarations,
    check.item.params ?? {},
  );
}

/**
 * The placeholders that come on stage for this item: placed in a scene
 * of its sequence with something to show there, or answered on.
 */
function onStage(workflow: WorkflowFile, expansion: Expansion): Set<string> {
  const names = new Set<string>();
  for (const { scene, scope } of expansion.scenes) {
    const placed = Object.values(placementsOf(workflow, scene)).flat();
    for (const written of placed) {
      const name = valueOf(written, scope);
      const control = typeof name === 'string' ? own(workflow.controls, name) : undefined;
      if (control && !resolveInputs(control.inputs, scope).absent) names.add(name as string);
    }
    const answered = scene.answer && valueOf(scene.answer.control, scope);
    if (typeof answered === 'string') names.add(answered);
  }
  return names;
}

/** Placeholder names referenced by placements or `answer` in one expanded scene. */
function sceneControlNames(workflow: WorkflowFile, scene: SceneSpec, scope: Scope): Set<string> {
  const names = new Set<string>();
  for (const written of Object.values(placementsOf(workflow, scene)).flat()) {
    const name = valueOf(written, scope);
    if (typeof name === 'string') names.add(name);
  }
  const answered = scene.answer && valueOf(scene.answer.control, scope);
  if (typeof answered === 'string') names.add(answered);
  return names;
}

/** Validates one placeholder's resolved inputs against its component's schema, if any. */
function controlInputProblems(check: ItemCheck, name: string, scope: Scope): string[] {
  const control = own(check.workflow.controls, name);
  if (control === undefined) return [];
  const resolved = resolveInputs(control.inputs, scope);
  if (resolved.absent) return [];
  const component = componentOf(check, name);
  const schema = component === undefined ? null : lessonInputsSchema(component);
  if (schema === null) return [];
  const parsed = parseWith(schema, resolved.value, '输入');
  if (parsed.ok) return [];
  return parsed.problems.map(
    (problem) => `占位 ${name}（组件 ${component}）的输入不对：${problem}`,
  );
}

/**
 * Checks each mounted placeholder's resolved inputs against its component's
 * input schema from `@thinklet/contracts` in every expanded scene.
 */
function inputProblems(check: ItemCheck, expansion: Expansion): string[] {
  return expansion.scenes.flatMap(({ scene, scope }) =>
    [...sceneControlNames(check.workflow, scene, scope)].flatMap((name) =>
      controlInputProblems(check, name, scope),
    ),
  );
}

function stageProblems(check: ItemCheck, used: ReadonlySet<string>): string[] {
  const problems = [...used]
    .filter((name) => componentOf(check, name) === undefined)
    .map((name) => `占位 ${name} 会上台，要在 components 里给它选一个组件`);
  const faces = new Set(
    [...used].flatMap((name) => {
      const component = componentOf(check, name);
      return component === undefined
        ? []
        : (componentEntry(check.components, component)?.implements ?? []);
    }),
  );
  const word = check.kind === 'lecture' ? '讲题' : '练习';
  for (const [face, what] of Object.entries(KIND_INTERFACES[check.kind])) {
    if (!faces.has(face))
      problems.push(`${word}要有一个上台的占位，它的组件实现 ${face}（${what}）`);
  }
  return problems;
}

/** The component of a placeholder when it is in the index and does not implement an interface; null otherwise. */
function lacks(check: ItemCheck, name: string, face: string): string | null {
  const component = componentOf(check, name);
  if (component === undefined || componentEntry(check.components, component) === undefined) {
    return null;
  }
  return implementsInterface(check.components, component, face) ? null : component;
}

function answerProblems(check: ItemCheck, expansion: Expansion): string[] {
  return expansion.scenes.flatMap(({ name: scene, scene: spec, scope }) => {
    const control = spec.answer && valueOf(spec.answer.control, scope);
    if (typeof control !== 'string') return [];
    const component = lacks(check, control, ANSWER_INTERFACE);
    return component === null
      ? []
      : [`幕 ${scene} 作答的占位 ${control} 的组件 ${component} 没有实现 ${ANSWER_INTERFACE}`];
  });
}

function positionProblems(check: ItemCheck): string[] {
  const candidates = nameCandidates(check.workflow);
  return workflowUses(check.workflow)
    .filter((use) => use.positions === true)
    .flatMap((use) =>
      candidates(use).flatMap((name) => {
        const component = lacks(check, name, POSITIONS_INTERFACE);
        return component === null
          ? []
          : [
              `${use.where} 指向占位 ${name} 里的一项，它的组件 ${component} 没有实现 ${POSITIONS_INTERFACE}`,
            ];
      }),
    );
}

function duplicates(values: readonly string[]): string[] {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}

/**
 * A practice's parts: there are some, their labels differ, and each has
 * answer points with ids of their own. A redacted practice's points are
 * counted without their answers.
 */
function partProblems(check: ItemCheck, expansion: Expansion): string[] {
  if (expansion.segments.length === 0) {
    return ['练习没有小题：流程的 sequence 里要用 segment 分出小题'];
  }
  const points = check.redacted === true ? pagePoints : pointsOf;
  const labels = expansion.segments.map((segment) => segment.label);
  const problems = duplicates(labels).map((label) => `小题的标号 ${label} 重复了`);
  labels.forEach((label, index) => {
    const ids = expansion.scenes
      .filter((scene) => scene.segment === index)
      .flatMap((scene) => points(scene).map((point) => point.id));
    if (ids.length === 0) {
      problems.push(`小题 ${label} 没有作答点：要有一幕写 answer，给出算对的答案`);
    }
    for (const id of duplicates(ids)) problems.push(`小题 ${label} 的作答点 ${id} 重复了`);
  });
  return problems;
}

/** Finds the index of the next unescaped `$` at or after `from`, or -1 when none exists. */
function findUnescapedDollar(text: string, from: number): number {
  for (let index = from; index < text.length; index++) {
    if (text[index] === '\\' && text[index + 1] === '$') {
      index++;
      continue;
    }
    if (text[index] === '$') return index;
  }
  return -1;
}

/** Extracts inline `$...$` LaTeX spans from a string, skipping escaped `\$`. */
function extractInlineTex(text: string): string[] {
  if (!text.includes('$')) return [];
  const spans: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const open = findUnescapedDollar(text, cursor);
    if (open < 0) break;
    const close = findUnescapedDollar(text, open + 1);
    if (close < 0) break;
    if (close > open + 1) spans.push(text.slice(open + 1, close));
    cursor = close + 1;
  }
  return spans;
}

/** Validates one string parameter value as raw LaTeX (`tex` / `*Tex`) or inline `$...$` spans. */
function checkTexString(
  value: string,
  path: string,
  key: string | undefined,
  parseTex: ValueParser,
): string[] {
  if (key === 'tex' || key?.endsWith('Tex') === true) {
    return parseTex(value).map((problem) => `参数 ${path} 读不出来：${problem}`);
  }
  return extractInlineTex(value).flatMap((formula) =>
    parseTex(formula).map((problem) => `参数 ${path} 的公式读不出来：${problem}`),
  );
}

/**
 * Validates embedded LaTeX formulas (`tex` / `*Tex` object fields and inline
 * `$...$` spans in strings) whenever the caller provides a `tex` parser,
 * skipping paths already validated by `valuesOfType(..., 'tex')` or declared
 * as non-formula formats (`abc`, `file`, `folder`).
 */
function embeddedTexProblems(check: ItemCheck): string[] {
  const parseTex = own(check.parsers, 'tex');
  if (parseTex === undefined) return [];
  const params = check.item.params ?? {};
  const skipPaths = new Set<string>([
    ...Object.keys(valuesOfType(check.workflow.params, params, 'tex')),
    ...Object.keys(valuesOfType(check.workflow.params, params, 'abc')),
    ...Object.keys(valuesOfType(check.workflow.params, params, 'file')),
    ...Object.keys(valuesOfType(check.workflow.params, params, 'folder')),
  ]);
  const problems: string[] = [];
  const childPath = (base: string, step: string | number) =>
    base === '' ? String(step) : `${base}.${step}`;
  const visit = (value: unknown, path: string, key?: string): void => {
    if (path !== '' && skipPaths.has(path)) return;
    if (typeof value === 'string') {
      problems.push(...checkTexString(value, path, key, parseTex));
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((element, index) => visit(element, childPath(path, index)));
      return;
    }
    if (isRecord(value)) {
      for (const [childKey, childValue] of Object.entries(value)) {
        visit(childValue, childPath(path, childKey), childKey);
      }
    }
  };
  visit(params, '');
  return problems;
}

function parserProblems(check: ItemCheck): string[] {
  const params = check.item.params ?? {};
  const declared = Object.entries(check.parsers ?? {}).flatMap(([type, parse]) =>
    Object.entries(valuesOfType(check.workflow.params, params, type)).flatMap(([path, value]) =>
      parse(value).map((problem) => `参数 ${path} 读不出来：${problem}`),
    ),
  );
  return [...declared, ...embeddedTexProblems(check)];
}

function fileProblems(check: ItemCheck, folder: Folder): string[] {
  const params = check.item.params ?? {};
  const named = (kind: 'file' | 'folder') =>
    Object.entries(valuesOfType(check.workflow.params, params, kind)).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    );
  return [
    ...named('file')
      .filter(([, path]) => !folder.has(path))
      .map(([at, path]) => `参数 ${at} 写的文件 ${path} 不在题目文件夹里`),
    ...named('folder')
      .filter(([, path]) => !folder.hasFolder(path))
      .map(([at, path]) => `参数 ${at} 写的文件夹 ${path} 不在题目文件夹里，或者是空的`),
  ];
}

function folderProblems(check: ItemCheck, folder: Folder): ContentProblem[] {
  const params = check.item.params ?? {};
  const lines = spokenLines(check.workflow.params, params);
  const folders = narrationFolders(check.workflow, params).map((path) => folder.folder(path));
  return [
    ...inFile(check.file, fileProblems(check, folder)),
    ...checkNarration(lines, folders, check.file),
  ];
}

/** The problems of an item, with the components it puts on stage and its parts. */
export function checkItem(check: ItemCheck): ItemReport {
  const { workflow, item } = check;
  const params = item.params ?? {};
  const scope = itemScope(workflow, params, check.context ?? { name: '', book: [] });
  const expansion = expandSequence(workflow, scope);
  const used = onStage(workflow, expansion);
  const messages = [
    ...chosenProblems(check),
    ...paramProblems(check),
    ...stageProblems(check, used),
    ...inputProblems(check, expansion),
    ...answerProblems(check, expansion),
    ...positionProblems(check),
    ...(check.kind === 'practice' ? partProblems(check, expansion) : []),
    ...parserProblems(check),
  ];
  const problems = [
    ...inFile(check.file, [...new Set(messages)]),
    ...(check.folder ? folderProblems(check, check.folder) : []),
  ];
  const components = [...used].flatMap((name) => componentOf(check, name) ?? []);
  return {
    problems,
    components: withNeeds(check.components, new Set(components)),
    parts: expansion.segments.map((segment) => segment.label),
  };
}
