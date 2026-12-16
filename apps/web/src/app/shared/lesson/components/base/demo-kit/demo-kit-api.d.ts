// What the demo kit gives a component's demo page, as the global its
// script sets (demo-kit.ts).

/** Where a drawn component stands on each mock stage. */
type ComponentDemoPlace =
  'top' | 'top-start' | 'top-end' | 'center' | 'bottom' | 'bottom-start' | 'bottom-end';

/** A button that sends an interface command to the component on every stage. */
interface ComponentDemoCommand {
  readonly label: string;
  readonly call: string;
  readonly value?: unknown;
  /** What the engine sends with the command, as `{ hurry }`. */
  readonly context?: unknown;
  /** What the engine sends after that, as whether an answer is right for `answer.check`. */
  readonly extra?: unknown;
}

/** A button for a component that draws nothing: it runs code, given a box to draw in. */
interface ComponentDemoAction {
  readonly label: string;
  readonly run: (into: HTMLElement) => unknown;
}

/** What a demo page shows: a drawn component on the mock stages, or actions for one that draws nothing. */
interface ComponentDemoSetup {
  readonly title: string;
  /** What the page shows, in a sentence or two. */
  readonly about: string;
  /** The component drawn on each stage, by its registered name. */
  readonly component?: string;
  readonly input?: unknown;
  readonly place?: ComponentDemoPlace;
  readonly commands?: readonly ComponentDemoCommand[];
  readonly actions?: readonly ComponentDemoAction[];
}

/** The demo kit, once its script has run. */
interface ComponentDemoKit {
  /** The errors the page met: uncaught errors, rejections nobody handled and console errors. */
  readonly errors: readonly string[];
  /** Settles once 开始 has prepared everything and drawn the component, or failed to. */
  readonly ready: Promise<void>;
  /** Builds the page: its heading, 开始, the stages, the buttons and the event log. */
  show(setup: ComponentDemoSetup): void;
  /** Writes a line into the event log. */
  log(text: string): void;
}

/** The demo kit, once its script has run. */
declare var ComponentDemo: ComponentDemoKit;
