import * as z from 'zod';
import { noInputsSchema } from './stage.js';

// The inputs of the teach tools, the parts of the paper a question is read
// and answered on, as a placeholder's inputs give them once their
// references are resolved. The teach paper is the look the tools share and
// takes nothing.

/** A tag or a mark as an item writes it: words or a number. */
const tagSchema = z.union([z.string(), z.number()]);

/** Words of a question or an option, in the text face or as a term in italic. */
const wordsPartSchema = z.union([
  z.strictObject({ text: z.string() }),
  z.strictObject({ term: z.string() }),
]);

/** A short stave in ABC notation; with signs only its accidentals are drawn, as a key signature written sign by sign. */
const stavePartSchema = z.strictObject({
  abc: z.string().min(1),
  signs: z.boolean().optional(),
});

/** Whether every id in a list is different. */
const distinct = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

/** One option of a choice: its id, its parts, and the name a screen reader says for it. */
export const choiceOptionSchema = z.strictObject({
  id: z.string().min(1),
  parts: z.array(z.union([wordsPartSchema, stavePartSchema])).min(1),
  name: z.string().optional(),
});

/** The choice: options with tick boxes (list), or a row of boxes under a score (marks). */
export const choiceInputsSchema = z
  .strictObject({
    shape: z.enum(['list', 'marks']).optional(),
    tag: z.string().optional(),
    prompt: z.array(wordsPartSchema).optional(),
    options: z.array(choiceOptionSchema).optional(),
    pick: z.number().int().positive().optional(),
    boxes: z.number().int().nonnegative().optional(),
    labels: z.record(z.string(), z.string()).optional(),
    tempo: z.number().positive().optional(),
  })
  .refine((inputs) => distinct((inputs.options ?? []).map((option) => option.id)), {
    message: 'every option has an id of its own',
    path: ['options'],
  });
export type ChoiceInputs = z.infer<typeof choiceInputsSchema>;

/** An answer box: its id, how many characters it holds, its name, and whether one key's label fills it. */
export const fillFieldSchema = z.strictObject({
  id: z.string().min(1),
  size: z.number().int().positive().optional(),
  name: z.string().optional(),
  whole: z.boolean().optional(),
});
type FillField = z.infer<typeof fillFieldSchema>;

/** A part of the fill-in's sentence: words, one box, or two boxes stacked as a time signature. */
const fillPartSchema = z.union([
  wordsPartSchema,
  z.strictObject({ field: fillFieldSchema }),
  z.strictObject({ stack: z.tuple([fillFieldSchema, fillFieldSchema]) }),
]);
type FillPart = z.infer<typeof fillPartSchema>;

/** The boxes a part of the sentence holds. */
const boxesOf = (part: FillPart): FillField[] => {
  if ('field' in part) return [part.field];
  if ('stack' in part) return [...part.stack];
  return [];
};

/** The fill-in: boxes in a sentence (line) or in a row under a score (row), and the keys that write in them. */
export const fillInputsSchema = z
  .strictObject({
    shape: z.enum(['line', 'row']).optional(),
    tag: z.string().optional(),
    prompt: z.array(fillPartSchema).optional(),
    fields: z.array(fillFieldSchema).optional(),
    keys: z.array(z.string().min(1)).min(1).optional(),
    labels: z.record(z.string(), z.string()).optional(),
  })
  .refine(
    (inputs) =>
      distinct(
        [...(inputs.prompt ?? []).flatMap(boxesOf), ...(inputs.fields ?? [])].map(
          (field) => field.id,
        ),
      ),
    { message: 'every box has an id of its own', path: ['prompt'] },
  );
export type FillInputs = z.infer<typeof fillInputsSchema>;

/** Words of a statement; a marked word is lit (glow) or underlined (line) when the workflow points at its mark. */
const statementPartSchema = z.strictObject({
  text: z.string(),
  mark: tagSchema.optional(),
  as: z.enum(['glow', 'line']).optional(),
});

/** One numbered sentence of a statement, and the paper's own words for it. */
export const statementLineSchema = z.strictObject({
  tag: tagSchema,
  parts: z.array(statementPartSchema).min(1),
  gloss: z.string().optional(),
});

/** The statement: its sentences, or only the one with a tag. */
export const statementInputsSchema = z.strictObject({
  lines: z.array(statementLineSchema).min(1),
  only: tagSchema.nullable().optional(),
});
export type StatementInputs = z.infer<typeof statementInputsSchema>;

/** The question text: the question's words and the paper's own words for them. */
export const questionTextInputsSchema = z.strictObject({
  text: z.string(),
  gloss: z.string().optional(),
});
export type QuestionTextInputs = z.infer<typeof questionTextInputsSchema>;

/** Each teach tool's inputs, by the tool's name. */
export const TEACH_INPUTS = {
  'teach-paper': noInputsSchema,
  choice: choiceInputsSchema,
  fill: fillInputsSchema,
  statement: statementInputsSchema,
  'question-text': questionTextInputsSchema,
} as const satisfies Readonly<Record<string, z.ZodType>>;
