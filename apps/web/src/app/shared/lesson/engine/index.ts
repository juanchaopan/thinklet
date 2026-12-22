import type { ItemKind } from '@thinklet/engine';
import { LectureProcess } from './lecture';
import { PracticeProcess, type PracticeOptions } from './practice';

// The lesson engine as the player pages use it. A page loads the item's
// components through the registry (itemComponents names them), lets them
// preload, makes the item's course (createProcess) and lets it prepare,
// all under the loading screen; then it starts the course on a stage and
// listens to what the child does.

export { LectureProcess } from './lecture';
export { itemComponents, lessonProblems } from './lesson-check';
export {
  AHEAD_AFTER_MS,
  COVER_AFTER_MS,
  ItemPreparations,
  LoadingScreen,
  SceneWaitOverlay,
} from './loading';
export type { PreparationTask, SceneWaitMode, SceneWaitStatus } from './loading';
export { PracticeProcess } from './practice';
export type { PartOutcome, PracticeOptions } from './practice';
export { LessonProcess } from './process';
export type { LessonRole, ProcessEvent, ProcessListener, ProcessOptions } from './process';
export { COMPONENTS_FOLDER, lessonComponents } from './registry';

/** The course of an item of a kind: a lecture, or a practice with the child's record. */
export function createProcess(
  kind: ItemKind,
  options: PracticeOptions,
): LectureProcess | PracticeProcess {
  return kind === 'practice' ? new PracticeProcess(options) : new LectureProcess(options);
}
