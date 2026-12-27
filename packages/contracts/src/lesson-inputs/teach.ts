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

/** Words or an inline KaTeX formula of a statement; a marked part is lit (glow) or underlined (line) when the workflow points at its mark. */
const statementPartSchema = z.union([
  z.strictObject({
    text: z.string(),
    mark: tagSchema.optional(),
    as: z.enum(['glow', 'line']).optional(),
  }),
  z.strictObject({
    tex: z.string().min(1),
    mark: tagSchema.optional(),
    as: z.enum(['glow', 'line']).optional(),
  }),
]);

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

/**
 * A part of a conclusion: words, a term in italic, a KaTeX formula, a sign
 * between them (equals, is not, plus, leads to), a short stave, or a line in
 * the paper's own language under the rest.
 */
const conclusionPartSchema = z.union([
  wordsPartSchema,
  z.strictObject({ tex: z.string().min(1) }),
  z.strictObject({ op: z.enum(['=', '≠', '+', '→']) }),
  z.strictObject({ abc: z.string().min(1) }),
  z.strictObject({ gloss: z.string() }),
]);

/** One conclusion: its parts, the keys of the conclusions it is built on, and whether it answers the question. */
export const conclusionSchema = z.strictObject({
  parts: z.array(conclusionPartSchema).min(1),
  from: z.array(z.string().min(1)).optional(),
  final: z.boolean().optional(),
});
export type Conclusion = z.infer<typeof conclusionSchema>;

/** The conclusion board: every conclusion the item has, by the path of its value. */
export const conclusionStackInputsSchema = z.strictObject({
  items: z.record(z.string().min(1), conclusionSchema),
});
export type ConclusionStackInputs = z.infer<typeof conclusionStackInputsSchema>;

/** A note by its letter, accidental and octave, as B♭3, Bb3 or F#2. */
const noteNameSchema = z.string().regex(/^[A-Ga-g](#|b|♯|♭)?-?\d$/);

/** One row of a fact card: its field, its name, and what it says (words, a short stave, a range from its lowest to its highest note), with a note shown when it is tapped. */
export const factRowSchema = z
  .strictObject({
    field: z.string().min(1),
    label: z.string().optional(),
    text: z.string().optional(),
    abc: z.string().min(1).optional(),
    range: z.tuple([noteNameSchema, noteNameSchema]).optional(),
    note: z.string().optional(),
  })
  .refine((row) => row.text !== undefined || row.abc !== undefined || row.range !== undefined, {
    message: 'a row says something: words, a stave or a range',
  });

/** One card of a deck: its name, its category, and its rows, each field once. */
export const factEntrySchema = z
  .strictObject({
    head: z.string(),
    tag: z.string().optional(),
    rows: z.array(factRowSchema),
  })
  .refine((entry) => distinct(entry.rows.map((row) => row.field)), {
    message: 'every row has a field of its own',
    path: ['rows'],
  });
export type FactEntry = z.infer<typeof factEntrySchema>;

/** The words of the line under a range a part is laid over: "<part> <low>–<high><sep><verdict>". */
const rangeWordsSchema = z.strictObject({
  part: z.string().optional(),
  sep: z.string().optional(),
  fits: z.string().optional(),
  low: z.string().optional(),
  high: z.string().optional(),
  both: z.string().optional(),
});

/** The fact card: a deck by id, the card shown and the rows of it shown, and how it plays and reads. */
export const factCardInputsSchema = z
  .strictObject({
    entries: z.record(z.string().min(1), factEntrySchema),
    entry: z.string().nullable().optional(),
    fields: z.array(z.string().min(1)).nullable().optional(),
    tempo: z.number().positive().optional(),
    playable: z.boolean().optional(),
    compact: z.boolean().optional(),
    caption: z.string().optional(),
    words: rangeWordsSchema.optional(),
  })
  .refine(
    (inputs) =>
      inputs.entry === null ||
      inputs.entry === undefined ||
      Object.hasOwn(inputs.entries, inputs.entry),
    { message: 'the card shown is one of the deck', path: ['entry'] },
  );
export type FactCardInputs = z.infer<typeof factCardInputsSchema>;

/** A part of a word: its letters, the word it comes from, and what it means. */
const wordPartSchema = z.strictObject({
  text: z.string().min(1),
  from: z.string().optional(),
  gloss: z.string().optional(),
});

/**
 * One word on its card: its id, tag and letters; the parts its letters
 * are cut into, which join to the word; and a kin word in another language,
 * cut into as many parts, with a note under it.
 */
export const wordSchema = z
  .strictObject({
    id: z.string().min(1),
    tag: z.string().optional(),
    text: z.string().min(1),
    parts: z.array(wordPartSchema).min(1).optional(),
    kin: z
      .strictObject({
        parts: z.array(z.string()).min(1),
        note: z.string().optional(),
      })
      .optional(),
  })
  .refine(
    (word) =>
      word.parts === undefined || word.parts.map((part) => part.text).join('') === word.text,
    { message: 'the parts join to the word', path: ['parts'] },
  )
  .refine((word) => word.kin === undefined || word.kin.parts.length === (word.parts?.length ?? 1), {
    message: 'the kin word has as many parts as the word',
    path: ['kin'],
  });
export type Word = z.infer<typeof wordSchema>;

/** The word cards: one card for each word, each with an id of its own. */
export const wordCardInputsSchema = z
  .strictObject({
    words: z.array(wordSchema).min(1),
  })
  .refine((inputs) => distinct(inputs.words.map((word) => word.id)), {
    message: 'every word has an id of its own',
    path: ['words'],
  });
export type WordCardInputs = z.infer<typeof wordCardInputsSchema>;

/** Each teach tool's inputs, by the tool's name. */
export const TEACH_INPUTS = {
  'teach-paper': noInputsSchema,
  choice: choiceInputsSchema,
  fill: fillInputsSchema,
  statement: statementInputsSchema,
  'question-text': questionTextInputsSchema,
  'conclusion-stack': conclusionStackInputsSchema,
  'fact-card': factCardInputsSchema,
  'word-card': wordCardInputsSchema,
} as const satisfies Readonly<Record<string, z.ZodType>>;
