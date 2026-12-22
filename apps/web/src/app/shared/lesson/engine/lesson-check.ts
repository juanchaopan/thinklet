import {
  themeFileSchema,
  type ItemFile,
  type ThemeFile,
  type WorkflowFile,
} from '@thinklet/contracts';
import {
  checkItem,
  checkWorkflow,
  formatProblem,
  itemFilePath,
  own,
  parseWith,
  type AddressOf,
  type BookUnitContext,
  type ComponentIndex,
  type ItemContext,
  type ItemKind,
} from '@thinklet/engine';
import { lessonComponents } from './registry';

// The check an item passes before it comes on stage, by the rules of
// packages/engine: its theme, its workflow, and the item against both and
// against the components the registry has loaded, so a component that is
// missing or lacks an interface a placeholder needs keeps the item off the
// stage instead of failing halfway. A child's practice comes without its
// answers (only the backend sees them) and is checked as it came.

/** Who is in front of the stage: the child, or a parent previewing the item, for whom nothing is recorded. */
export type LessonRole = 'child' | 'parent';

/** What an item's course is made from. */
export interface ProcessOptions {
  /** The item, its workflow and its theme, as the backend sent them. */
  item: ItemFile;
  workflow: WorkflowFile;
  theme: ThemeFile;
  /** The item's name in its book. */
  name: string;
  /** The book's units in order with the page's progress; references read them as `$book`. */
  book?: readonly BookUnitContext[];
  /** Turns a path inside the item's folder into the address a component fetches it from. */
  address?: AddressOf;
  role?: LessonRole;
  /** The registry the components are loaded in; the page's own by default. */
  registry?: LessonComponentRegistry;
  /**
   * Whether the child has handed in at least one part of the item before,
   * blank ones included, as the book's contents say; a part's result alone
   * cannot tell a blank hand-in from none.
   */
  submitted?: boolean;
}

/** The component on a placeholder: the item's choice, else the workflow's default. */
export function componentOf(
  workflow: WorkflowFile,
  item: ItemFile,
  name: string,
): string | undefined {
  return own(item.components, name) ?? own(workflow.controls, name)?.component;
}

/** Every component an item's placeholders name, each once: the page loads these, and what they need, before the item opens. */
export function itemComponents(workflow: WorkflowFile, item: ItemFile): string[] {
  const names = Object.keys(workflow.controls).flatMap(
    (name) => componentOf(workflow, item, name) ?? [],
  );
  return [...new Set(names)];
}

/** Where an item stands: its name, its book, and how its files are fetched. */
export function contextOf(options: ProcessOptions, book = options.book ?? []): ItemContext {
  const context: ItemContext = { name: options.name, book };
  if (options.address) context.address = options.address;
  return context;
}

/** The components a registry has, as the checks know them. */
function registeredIndex(registry: LessonComponentRegistry): ComponentIndex {
  return Object.fromEntries(
    registry.names().map((name) => [
      name,
      {
        category: registry.categoryOf(name) ?? '',
        implements: registry.get(name)?.interfaces ?? [],
        needs: registry.needsOf(name),
      },
    ]),
  );
}

/** Placeholders whose component draws nothing on the stage. */
function drawingProblems(options: ProcessOptions, registry: LessonComponentRegistry): string[] {
  return Object.keys(options.workflow.controls).flatMap((name) => {
    const component = componentOf(options.workflow, options.item, name) ?? '';
    const definition = registry.get(component);
    return definition && !definition.create
      ? [`占位 ${name} 的组件 ${component} 不在舞台上画东西，不能放进占位`]
      : [];
  });
}

/** What keeps an item of a kind off the stage, each problem saying where; none when it can start. */
export function lessonProblems(options: ProcessOptions, kind: ItemKind): string[] {
  const registry = options.registry ?? lessonComponents;
  const index = registeredIndex(registry);
  const { workflow, item } = options;
  const theme = parseWith(themeFileSchema, options.theme);
  const report = checkItem({
    file: itemFilePath(options.name),
    kind,
    item,
    workflow,
    components: index,
    context: contextOf(options),
    redacted: kind === 'practice' && options.role !== 'parent',
  });
  return [
    ...(theme.ok ? [] : theme.problems.map((problem) => `主题 ${item.theme}：${problem}`)),
    ...checkWorkflow(workflow, index).map((problem) => `流程 ${item.workflow}：${problem}`),
    ...report.problems.map(formatProblem),
    ...drawingProblems(options, registry),
  ];
}
