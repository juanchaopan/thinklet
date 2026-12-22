import type {
  ForEntry,
  ParamDeclarations,
  SceneEntry,
  SequenceEntry,
  WorkflowFile,
} from '@thinklet/contracts';
import { declaredAt, elementOf, type Declared } from '../params.js';
import { isRecord, isReference, namesOf } from '../references.js';
import { CONTEXT_NAMES } from '../sequence.js';

// The references of a workflow, checked without an item: every `$name.path`
// in the sequence, in the scenes it reaches and in the placeholders'
// inputs and state starts from a name bound where it is used, and its path
// follows what the parameters declare. The sequence's scenes exist, and a
// `for` name hides no parameter and no name the engine gives.

/** What each name of a scope is declared as. */
type StaticScope = Readonly<Record<string, Declared>>;

const ANY: Declared = { kind: 'any' };
const TEXT = { type: 'text' };

/** `$item` and `$book` as the engine gives them; `$paths` holds values of any type. */
const CONTEXT: StaticScope = {
  item: { kind: 'fields', fields: { name: TEXT, no: TEXT } },
  book: {
    kind: 'fields',
    fields: {
      units: {
        type: 'list',
        each: {
          no: TEXT,
          title: TEXT,
          items: {
            type: 'list',
            each: { id: TEXT, kind: TEXT, no: TEXT, title: TEXT, progress: {} },
          },
        },
      },
    },
  },
  paths: ANY,
};

/** A reference found in a file, and where in it. */
interface Found {
  reference: string;
  at: string;
}

/** Why a reference leads nowhere in a scope: its name is not bound, or its path is not declared. */
type Miss = 'unbound' | 'undeclared';

function pathTo(path: string, name: string | number): string {
  return path === '' ? String(name) : `${path}.${name}`;
}

/** Every reference in a value: strings that start with `$`, and condition keys that do. */
function referencesIn(value: unknown, at = '', found: Found[] = []): Found[] {
  if (isReference(value)) found.push({ reference: value, at });
  if (Array.isArray(value))
    value.forEach((element, index) => referencesIn(element, pathTo(at, index), found));
  if (isRecord(value)) {
    for (const [key, field] of Object.entries(value)) {
      if (isReference(key)) found.push({ reference: key, at: pathTo(at, key) });
      referencesIn(field, pathTo(at, key), found);
    }
  }
  return found;
}

/** What a reference leads to in a scope, or why it leads nowhere. */
function follow(reference: string, scope: StaticScope): Declared | Miss {
  const { name, path } = namesOf(reference);
  const start = Object.hasOwn(scope, name) ? scope[name] : undefined;
  if (start === undefined) return 'unbound';
  return declaredAt(start, path) ?? 'undeclared';
}

/** A problem with a reference, saying where it is and why it leads nowhere. */
function problemOf(found: Found, where: string, miss: Miss): string {
  const at = found.at === '' ? '' : ` 的 ${found.at}`;
  const why =
    miss === 'unbound' ? `没有 $${namesOf(found.reference).name} 这个名字` : '路径不是流程声明的';
  return `${where}${at} 引用的 ${found.reference}：${why}`;
}

class ReferenceCheck {
  readonly problems = new Set<string>();
  /** The scope of every scene the sequence reaches. */
  readonly sceneScopes: StaticScope[] = [];
  private readonly taken: Set<string>;

  constructor(private readonly workflow: WorkflowFile) {
    this.taken = new Set([...CONTEXT_NAMES, ...Object.keys(workflow.params)]);
  }

  check(value: unknown, where: string, scope: StaticScope): void {
    for (const found of referencesIn(value)) {
      const result = follow(found.reference, scope);
      if (typeof result === 'string') this.problems.add(problemOf(found, where, result));
    }
  }

  sequence(entries: readonly SequenceEntry[], scope: StaticScope, where: string): void {
    entries.forEach((entry, index) => {
      const here = `${where}第 ${index + 1} 项`;
      if (typeof entry !== 'string' && 'for' in entry) this.forEntry(entry, scope, here);
      else this.sceneEntry(typeof entry === 'string' ? { scene: entry } : entry, scope, here);
    });
  }

  private forEntry(entry: ForEntry, scope: StaticScope, where: string): void {
    this.check({ for: entry.for, when: entry.when }, where, scope);
    const as = entry.as ?? 'each';
    if (this.taken.has(as)) {
      this.problems.add(`${where}的 for 用的名字 ${as} 已经是 $${as}，会把它遮住，换一个名字`);
    }
    const list = follow(entry.for, scope);
    const element = typeof list === 'string' ? ANY : elementOf(list);
    if (element === null) this.problems.add(`${where}的 for 引用的 ${entry.for} 不是列表`);
    const inner = { ...scope, [as]: element ?? ANY };
    this.check({ segment: entry.segment, start: entry.start }, where, inner);
    this.sequence(entry.sequence, inner, `${where}的 sequence `);
  }

  private sceneEntry(entry: SceneEntry, scope: StaticScope, where: string): void {
    this.check({ when: entry.when, segment: entry.segment, with: entry.with }, where, scope);
    const scene = Object.hasOwn(this.workflow.scenes, entry.scene)
      ? this.workflow.scenes[entry.scene]
      : undefined;
    if (scene === undefined) {
      this.problems.add(`${where}的幕 ${entry.scene} 不存在`);
      return;
    }
    const inner: Record<string, Declared> = { ...scope };
    for (const name of [...Object.keys(scene.params ?? {}), ...Object.keys(entry.with ?? {})]) {
      inner[name] = ANY;
    }
    this.sceneScopes.push(inner);
    this.check({ ...scene, params: undefined }, `幕 ${entry.scene}`, inner);
  }

  /**
   * A placeholder's inputs and state are taken in every scene, so each of
   * their references must lead somewhere in one of the scenes' scopes. The
   * problem reported is the one from a scope that binds the name, if any.
   */
  controls(base: StaticScope): void {
    const scopes = this.sceneScopes.length > 0 ? this.sceneScopes : [base];
    for (const [name, control] of Object.entries(this.workflow.controls)) {
      for (const found of referencesIn({ inputs: control.inputs, state: control.state })) {
        const results = scopes.map((scope) => follow(found.reference, scope));
        if (results.some((result) => typeof result !== 'string')) continue;
        const miss = results.includes('undeclared') ? 'undeclared' : 'unbound';
        this.problems.add(problemOf(found, `占位 ${name}`, miss));
      }
    }
  }
}

/** The scope a workflow's references start from: its parameters, then the names the engine gives, as `itemScope` binds them. */
function baseScope(params: ParamDeclarations): StaticScope {
  const scope: Record<string, Declared> = {};
  for (const [name, spec] of Object.entries(params)) scope[name] = { kind: 'spec', spec };
  return { ...scope, ...CONTEXT };
}

/** The problems of a workflow's references, each saying where; empty when there are none. */
export function checkReferences(workflow: WorkflowFile): string[] {
  const check = new ReferenceCheck(workflow);
  const base = baseScope(workflow.params);
  check.sequence(workflow.sequence, base, '顺序');
  check.controls(base);
  return [...check.problems];
}
