import type * as z from 'zod';
import { LOGIC_INPUTS } from './logic.js';
import { MUSIC_INPUTS } from './music.js';
import { STAGE_INPUTS } from './stage.js';
import { TEACH_INPUTS } from './teach.js';

export * from './logic.js';
export * from './music.js';
export * from './stage.js';
export * from './teach.js';

/**
 * The inputs each lesson component takes, by the component's name, as the
 * content check and the player check a placeholder's resolved inputs.
 * A component that is not here takes none it checks.
 */
export const LESSON_INPUTS: Readonly<Record<string, z.ZodType>> = {
  ...STAGE_INPUTS,
  ...TEACH_INPUTS,
  ...MUSIC_INPUTS,
  ...LOGIC_INPUTS,
};

/** The schema of a component's inputs, or null for a component that names none. */
export function lessonInputsSchema(component: string): z.ZodType | null {
  return Object.hasOwn(LESSON_INPUTS, component) ? (LESSON_INPUTS[component] ?? null) : null;
}
