import {
  THEME_CONSTANT_NAMES,
  type LayoutSpec,
  type Motion,
  type ScreenSpec,
  type ThemeFile,
} from '@thinklet/contracts';
import { StageLayout } from '../layout';
import { rectOf } from '../motion';
import { applyTheme } from '../theme';

// A stage the engine's tests lay out: controls drawn as plain blocks of a
// size the test gives, which record the views the stage gives them, under
// a theme written for the tests. Nothing here is a component of the
// product or a workflow of the book.

/** How a test block is drawn: its own size, or stretched over what holds it. */
export interface BlockSpec {
  /** Its width in pixels; without one it is as wide as what holds it. */
  width?: number;
  /** Its height in pixels; without one it is as tall as what holds it. */
  height?: number;
  /** Whether it follows its width by itself. */
  fluid?: boolean;
  /** What it says. */
  label?: string;
}

/** The colours the tests draw the stage in: a warm room, a lit frame, paper and ink. */
const TEST_COLOURS: Readonly<Partial<Record<string, string>>> = {
  light: '#ffffff',
  shade: '#4a3420',
  edge: '#7d5a3a',
  dark: '#000000',
  'paper-a': '#fffbf3',
  'paper-b': '#efe3cf',
  ink: '#2b1f14',
  'ink-soft': '#6a523a',
  caption: '#2b2019',
  accent: '#7650f0',
  'glass-accent': '#a690fa',
  'backdrop-a': '#4d3a2b',
  'backdrop-b': '#271d16',
  'backdrop-c': '#18110c',
  frame: '#f5eee2',
  'frame-glow-a': '#fcc79c',
  'frame-glow-b': '#c7b6fa',
  'frame-glow-c': '#fbe3c3',
  'frame-shade': '#543a1c',
};

/** The theme the tests draw the stage in; constants the tests do not use are a plain grey. */
export const TEST_THEME: ThemeFile = {
  constants: Object.fromEntries(
    THEME_CONSTANT_NAMES.map((name) => [name, TEST_COLOURS[name] ?? '#8a8a8a']),
  ) as ThemeFile['constants'],
};

/** A control drawn as a block, which records every view the stage gives it. */
export class TestBlock {
  readonly element: HTMLElement;
  readonly views: Array<LessonSize | null> = [];

  constructor(
    host: HTMLElement,
    readonly spec: BlockSpec,
  ) {
    this.element = document.createElement('div');
    this.element.className = 'test-block';
    const style = this.element.style;
    style.boxSizing = 'border-box';
    style.width = spec.width === undefined ? '100%' : `${spec.width}px`;
    style.height = spec.height === undefined ? '100%' : `${spec.height}px`;
    style.display = 'grid';
    style.placeItems = 'center';
    style.borderRadius = '18px';
    style.border = '2px solid var(--th-edge)';
    style.background = 'linear-gradient(160deg, var(--th-paper-a), var(--th-paper-b))';
    style.color = 'var(--th-ink)';
    style.font = '700 20px/1.2 "Noto Sans CJK SC", system-ui, sans-serif';
    this.element.textContent = spec.label ?? '';
    host.append(this.element);
  }

  /** Hides it (it then takes no room) or shows it again. */
  hide(hidden: boolean): void {
    this.element.hidden = hidden;
  }
}

/** A stage under test, with its blocks and what the stage told the test. */
export interface TestStage {
  readonly stage: HTMLElement;
  readonly layout: StageLayout;
  /** The controls drawn again at a new width, in order. */
  readonly relayouts: string[];
  /** Each control that left: its name, how, and whether it found its target. */
  readonly traces: Array<{ name: string; motion: Motion; hit: boolean }>;
  readonly problems: string[];
  /** Draws a control as a block, in place of what it showed. */
  draw(name: string, spec: BlockSpec): TestBlock;
  /** The block a control shows. */
  block(name: string): TestBlock;
  /** Where a control's block stands on screen. */
  rect(name: string): DOMRect;
  /** Takes the stage off the page. */
  remove(): void;
}

/** What a test stage is laid out by, and the blocks it draws first. */
export interface TestStageOptions {
  layouts: Readonly<Record<string, LayoutSpec>>;
  screens?: Readonly<Record<string, ScreenSpec>>;
  blocks: Readonly<Record<string, BlockSpec>>;
}

/** The blocks on a test stage and what the stage told the test. */
class StageRecord {
  readonly blocks = new Map<string, TestBlock>();
  readonly relayouts: string[] = [];
  readonly traces: TestStage['traces'] = [];
  readonly problems: string[] = [];

  block(name: string): TestBlock {
    const found = this.blocks.get(name);
    if (!found) throw new Error(`No block ${name} on the test stage`);
    return found;
  }
}

/** A stage layout that draws blocks and records what it tells. */
function layoutFor(
  stage: HTMLElement,
  options: TestStageOptions,
  record: StageRecord,
  draw: (name: string, spec: BlockSpec) => TestBlock,
): StageLayout {
  return new StageLayout(stage, {
    layouts: options.layouts,
    screens: options.screens,
    present: (name) => record.blocks.has(name),
    fluid: (name) => record.blocks.get(name)?.spec.fluid === true,
    relayout: (name) => {
      record.relayouts.push(name);
      draw(name, record.block(name).spec);
    },
    fit: (name, view) => {
      record.blocks.get(name)?.views.push(view);
    },
    itemRect: (name, item) => {
      const found = record.blocks.get(name)?.element.querySelector(String(item));
      return found ? rectOf(found) : null;
    },
    trace: (name, motion, hit) => {
      record.traces.push({ name, motion, hit });
    },
    problem: (text) => {
      record.problems.push(text);
    },
  });
}

/** Puts a stage on the page, laid out by test layouts, with a block drawn for each control. */
export function testStage(options: TestStageOptions): TestStage {
  const stage = document.createElement('div');
  applyTheme(stage, TEST_THEME);
  document.body.append(stage);
  const record = new StageRecord();
  const draw = (name: string, spec: BlockSpec) => {
    const drawn = new TestBlock(layout.mountHost(name), spec);
    record.blocks.set(name, drawn);
    layout.markDrawn(name);
    return drawn;
  };
  const layout = layoutFor(stage, options, record, draw);
  for (const [name, spec] of Object.entries(options.blocks)) {
    layout.addSlot(name);
    draw(name, spec);
  }
  return {
    stage,
    layout,
    relayouts: record.relayouts,
    traces: record.traces,
    problems: record.problems,
    draw,
    block: (name) => record.block(name),
    rect: (name) => record.block(name).element.getBoundingClientRect(),
    remove: () => {
      layout.destroy();
      stage.remove();
    },
  };
}

/** A layout of one variant: tracks, an area map and region settings. */
export function oneVariant(
  columns: LayoutSpec['variants'][number]['columns'],
  rows: LayoutSpec['variants'][number]['rows'],
  areas: string[],
  regions: LayoutSpec['regions'] = {},
): LayoutSpec {
  return { regions, variants: [{ columns, rows, areas }] };
}
