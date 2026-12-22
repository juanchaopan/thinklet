import type {
  MotionTarget,
  SceneSpec,
  SequenceEntry,
  Step,
  WorkflowFile,
} from '@thinklet/contracts';
import { own } from '../own.js';
import { isReference, namesOf } from '../references.js';

// Where a workflow names its placeholders and motion targets: the
// placeholders a scene's steps call, take answers from, send off or bring
// back, the targets things fly to and from, and the placeholder a page is
// answered on. A name written as a reference to a scene parameter stands
// for the parameter's default and for each value the sequence gives it
// with `with`.

/** A name a workflow writes for a placeholder or a motion target, and where. */
export interface Use {
  name: string;
  where: string;
  /** A placeholder, or a target: a placeholder or a region. */
  kind: 'control' | 'target';
  /** The placeholder must give the positions of its items: a target inside it. */
  positions?: boolean;
  /** The scene it is written in, if any: its parameters can stand for the name. */
  scene?: string;
}

function targetUses(target: MotionTarget | undefined, where: string): Use[] {
  if (target === undefined) return [];
  if (typeof target === 'string') return [{ name: target, where, kind: 'target' }];
  return [{ name: target.control, where: `${where}.control`, kind: 'control', positions: true }];
}

function stepUses(step: Step, at: string): Use[] {
  if ('do' in step) {
    return [
      { name: step.do.control, where: `${at}.do.control`, kind: 'control' },
      ...targetUses(step.do.from, `${at}.do.from`),
    ];
  }
  if ('together' in step) return stepsUses(step.together, `${at}.together`);
  if ('await' in step) {
    const wrong = step.await.wrong ?? [];
    return [
      { name: step.await.control, where: `${at}.await.control`, kind: 'control' },
      ...stepsUses(step.await.right, `${at}.await.right`),
      ...wrong.flatMap((turn, index) => stepsUses(turn.steps, `${at}.await.wrong.${index}.steps`)),
    ];
  }
  const key = 'exit' in step ? 'exit' : 'enter';
  const name = 'exit' in step ? step.exit : step.enter;
  return [
    { name, where: `${at}.${key}`, kind: 'control' },
    ...targetUses(step.motion?.to, `${at}.motion.to`),
    ...targetUses(step.motion?.from, `${at}.motion.from`),
  ];
}

function stepsUses(steps: readonly Step[] | undefined, where: string): Use[] {
  return (steps ?? []).flatMap((step, index) => stepUses(step, `${where}.${index}`));
}

/** The names a scene writes, besides its placements. */
function sceneUses(scene: SceneSpec): Use[] {
  const motions = (key: 'enter' | 'exit') =>
    Object.entries(scene[key] ?? {}).flatMap(([name, motion]) => [
      { name, where: `${key}.${name}`, kind: 'control' as const },
      ...targetUses(motion.to, `${key}.${name}.to`),
      ...targetUses(motion.from, `${key}.${name}.from`),
    ]);
  const answer: Use[] = scene.answer
    ? [{ name: scene.answer.control, where: 'answer.control', kind: 'control' }]
    : [];
  return [
    ...motions('enter'),
    ...motions('exit'),
    ...answer,
    ...stepsUses(scene.leave, 'leave'),
    ...stepsUses(scene.steps, 'steps'),
  ];
}

/** The `start` steps of a sequence's `for` entries, with where each list is. */
function startUses(entries: readonly SequenceEntry[], where: string): Use[] {
  return entries.flatMap((entry, index) => {
    if (typeof entry === 'string' || !('for' in entry)) return [];
    const here = `${where}第 ${index + 1} 项`;
    return [
      ...stepsUses(entry.start, `${here}的 start`),
      ...startUses(entry.sequence, `${here}的 sequence `),
    ];
  });
}

/**
 * Every name a workflow writes for a placeholder or a target outside its
 * placements: in each scene (`where` starts with the scene) and in the
 * sequence's `start` steps.
 */
export function workflowUses(workflow: Pick<WorkflowFile, 'scenes' | 'sequence'>): Use[] {
  const scenes = Object.entries(workflow.scenes).flatMap(([name, scene]) =>
    sceneUses(scene).map((use) => ({ ...use, where: `幕 ${name} 的 ${use.where}`, scene: name })),
  );
  return [...scenes, ...startUses(workflow.sequence, '顺序')];
}

/** The key of a scene's parameter among the values `with` gives. */
function givenKey(scene: string, param: string): string {
  return `${scene}\u0000${param}`;
}

/** The values the sequence gives each scene's parameters with `with`, by scene and parameter. */
function givenValues(
  entries: readonly SequenceEntry[],
  found = new Map<string, unknown[]>(),
): Map<string, unknown[]> {
  for (const entry of entries) {
    if (typeof entry === 'string') continue;
    if ('for' in entry) {
      givenValues(entry.sequence, found);
      continue;
    }
    for (const [name, value] of Object.entries(entry.with ?? {})) {
      const key = givenKey(entry.scene, name);
      found.set(key, [...(found.get(key) ?? []), value]);
    }
  }
  return found;
}

/**
 * What a name can stand for: the name itself, or, for a reference to a
 * parameter of its scene, the parameter's default and the values `with`
 * gives it that are names. A reference to anything else (a `for` name, a
 * parameter of the item) stands for nothing known before an item is
 * expanded.
 */
export function nameCandidates(
  workflow: Pick<WorkflowFile, 'scenes' | 'sequence'>,
): (use: Pick<Use, 'name' | 'scene'>) => string[] {
  const given = givenValues(workflow.sequence);
  return (use) => {
    if (!isReference(use.name)) return [use.name];
    const { name, path } = namesOf(use.name);
    const scene = use.scene === undefined ? undefined : own(workflow.scenes, use.scene);
    const param = own(scene?.params, name);
    if (param === undefined || path.length > 0 || use.scene === undefined) return [];
    const values = [param.default, ...(given.get(givenKey(use.scene, name)) ?? [])];
    return values.filter(
      (value): value is string => typeof value === 'string' && !isReference(value),
    );
  };
}
