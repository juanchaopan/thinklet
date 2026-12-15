import { redactItem } from '@thinklet/engine';
import { LectureProcess } from '../lecture';
import { PracticeProcess, type PracticeOptions } from '../practice';
import type { ProcessEvent } from '../process';
import { TestBench, type TestControl } from './test-components';
import {
  testLecture,
  testLectureWorkflow,
  testPractice,
  testPracticeWorkflow,
} from './test-lessons';
import { TEST_THEME } from './test-stage';

// A test lesson on a stage of its own, with the test components and what
// the course told the page. A child's practice comes without its answers,
// as the backend sends it; a parent's comes with them. Every lesson
// opened stays known until closeLessons takes them all away.

/** How long a test waits for the course before it gives up. */
const PATIENCE_MS = 3000;

/** A lesson the test opened, and the ways the test touches it. */
export interface OpenLesson<P> {
  readonly process: P;
  readonly bench: TestBench;
  readonly events: ProcessEvent[];
  /** The control a component was last drawn as. */
  control(component: string): TestControl;
  /** Sends an event from the control a component was last drawn as. */
  press(component: string, name: string, fields?: Record<string, unknown>): void;
}

/** What a test lesson is opened with besides its files. */
type Extra = Partial<PracticeOptions>;

/** How to take away each lesson opened and not yet closed. */
const closers = new Set<() => void>();

function opened<P extends LectureProcess | PracticeProcess>(
  bench: TestBench,
  process: P,
): OpenLesson<P> {
  const stage = document.createElement('div');
  stage.style.width = '960px';
  stage.style.height = '600px';
  document.body.append(stage);
  closers.add(() => {
    process.destroy();
    stage.remove();
  });
  const events: ProcessEvent[] = [];
  process.on((event) => events.push(event));
  process.start(stage);
  return {
    process,
    bench,
    events,
    control: (component) => bench.control(component),
    press: (component, name, fields) => {
      bench.control(component).send(name, fields);
    },
  };
}

/** Takes away every lesson opened, and its stage. */
export function closeLessons(): void {
  for (const close of closers) close();
  closers.clear();
}

/** Opens the test lecture. */
export function openLecture(
  extra: Extra = {},
  bench = new TestBench(),
): OpenLesson<LectureProcess> {
  const process = new LectureProcess({
    item: testLecture,
    workflow: testLectureWorkflow,
    theme: TEST_THEME,
    name: 'test-lecture',
    registry: bench.registry,
    ...extra,
  });
  return opened(bench, process);
}

/** Opens the test practice. */
export function openPractice(
  extra: Extra = {},
  bench = new TestBench(),
): OpenLesson<PracticeProcess> {
  const item =
    extra.role === 'parent' ? testPractice : redactItem(testPracticeWorkflow.params, testPractice);
  const process = new PracticeProcess({
    item,
    workflow: testPracticeWorkflow,
    theme: TEST_THEME,
    name: 'test-practice',
    registry: bench.registry,
    ...extra,
  });
  return opened(bench, process);
}

/** Resolves once a check holds, looking again every few milliseconds; fails when it never does. */
async function until(check: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + PATIENCE_MS;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`Waited in vain for ${what}`);
    await new Promise((done) => setTimeout(done, 10));
  }
}

/** Whether 下一幕 asks to be pressed now: the scene on stage is over. */
function nextReady(lecture: OpenLesson<LectureProcess>): boolean {
  const state = lecture.control('test-forward').last('forward.set') as { ready?: boolean };
  return state.ready === true;
}

/** How many times a scene has taken the stage: each time, the subtitle's flag is cleared. */
function scenesBegun(lecture: OpenLesson<LectureProcess>): number {
  const flags = lecture.control('test-narrator').values('narrate.flag');
  return flags.filter((flag) => flag === null).length;
}

/**
 * Waits for the scene to be over, presses 下一幕 and waits for the next
 * scene to take the stage, so no press lands on a scene the test did not
 * mean to hurry.
 */
export async function goOn(lecture: OpenLesson<LectureProcess>): Promise<void> {
  await until(() => nextReady(lecture), 'the end of the scene');
  const begun = scenesBegun(lecture);
  lecture.press('test-forward', 'forward.press');
  await until(() => scenesBegun(lecture) > begun, 'the next scene');
}
