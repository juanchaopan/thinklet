import * as z from 'zod';

// The inputs of the stage components, the controls every question has, as
// a placeholder's inputs give them once their references are resolved. A
// component given no inputs gets an empty object.

/** Whether every id in a list is different. */
export const distinct = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

/** Whether every item in an optional list carries a unique `id`. */
export const hasDistinctIds = (
  items: ReadonlyArray<{ readonly id: string }> | undefined,
): boolean => distinct((items ?? []).map((item) => item.id));

/** A number shown as it is written: a question's or a unit's number. */
const numberTextSchema = z.union([z.string(), z.number()]);

/** A control that takes no inputs: the round buttons, the submit button, the feedback sound. */
export const noInputsSchema = z.strictObject({});

/** How far a child has got with a question, as the book's contents give it. */
export const questionProgressSchema = z.strictObject({
  done: z.boolean().optional(),
  got: z.number().int().nonnegative().optional(),
  total: z.number().int().nonnegative().optional(),
});
export type QuestionProgress = z.infer<typeof questionProgressSchema>;

/** The question menu: the book's units with their questions, and the question on stage. */
export const questionMenuInputsSchema = z.strictObject({
  units: z.array(
    z.strictObject({
      no: numberTextSchema,
      title: z.string().optional(),
      locked: z.boolean().optional(),
      items: z.array(
        z.strictObject({
          id: z.string().min(1),
          kind: z.enum(['lecture', 'practice']),
          no: numberTextSchema.optional(),
          title: z.string().optional(),
          progress: questionProgressSchema.nullable().optional(),
        }),
      ),
    }),
  ),
  current: z.string().optional(),
});
export type QuestionMenuInputs = z.infer<typeof questionMenuInputsSchema>;

/** The question title: its number and title, the question's text and the paper's English. */
export const questionTitleInputsSchema = z.strictObject({
  no: numberTextSchema.optional(),
  title: z.string(),
  text: z.string().optional(),
  gloss: z.string().optional(),
  preview: z.boolean().optional(),
});
export type QuestionTitleInputs = z.infer<typeof questionTitleInputsSchema>;

/** One part on the part switch and how it stands. */
export const partSwitchItemSchema = z.strictObject({
  label: z.string(),
  enabled: z.boolean().optional(),
  done: z.boolean().optional(),
  tick: z.boolean().optional(),
  mark: z.enum(['right', 'wrong']).nullable().optional(),
});

/** The part switch: its parts and the current one, as parts.set takes them. */
export const partSwitchInputsSchema = z.strictObject({
  items: z.array(partSwitchItemSchema).optional(),
  current: z.number().int().nonnegative().optional(),
});
export type PartSwitchInputs = z.infer<typeof partSwitchInputsSchema>;

/** The part card: the practice's number and title over its chips. */
export const partCardInputsSchema = z.strictObject({
  no: numberTextSchema.optional(),
  title: z.string().optional(),
});
export type PartCardInputs = z.infer<typeof partCardInputsSchema>;

/** The narration's slowest and fastest speeds. */
export const NARRATION_RATE_RANGE = [0.6, 1.4] as const;

/** The narration: the item's narration folder, the child's buttons, the portrait, the speed and whether it starts muted. */
export const narrationInputsSchema = z.strictObject({
  folder: z.string().min(1),
  buttons: z.array(z.enum(['pause', 'rate'])).optional(),
  portrait: z.string().min(1).optional(),
  rate: z.number().min(NARRATION_RATE_RANGE[0]).max(NARRATION_RATE_RANGE[1]).optional(),
  muted: z.boolean().optional(),
});
export type NarrationInputs = z.infer<typeof narrationInputsSchema>;

/** Each stage component's inputs, by the component's name. */
export const STAGE_INPUTS = {
  'stage-glass': noInputsSchema,
  close: noInputsSchema,
  'question-menu': questionMenuInputsSchema,
  'question-title': questionTitleInputsSchema,
  'part-switch': partSwitchInputsSchema,
  'part-card': partCardInputsSchema,
  'scene-prev': noInputsSchema,
  'scene-next': noInputsSchema,
  replay: noInputsSchema,
  narration: narrationInputsSchema,
  'submit-button': noInputsSchema,
  'feedback-sound': noInputsSchema,
} as const satisfies Readonly<Record<string, z.ZodType>>;
