import * as z from 'zod';

// The inputs of the logic-thinking components drawn on the stage: the live
// expression canvas, short-division ladder, place-value block board,
// case-discussion tree, equation-system board and structured logic answer
// control, as a placeholder's inputs give them once references are resolved.

/** Whether every id in a list is different. */
const distinct = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

/** Text rendered as inline math/Chinese or an explicit KaTeX/text object. */
const richOrTexSchema = z.union([
  z.string(),
  z.strictObject({ tex: z.string().min(1) }),
  z.strictObject({ text: z.string() }),
]);

/** Accent tones shared by expression tokens and equation rows. */
const exprToneSchema = z.enum(['blue', 'amber', 'teal', 'wrong']);

/** Accent tones supported on place-value blocks and origin chips. */
const placeBlockToneSchema = z.enum(['blue', 'amber', 'teal', 'good', 'wrong']);

/** One token on the expression canvas: its unique id, KaTeX source, optional role and tone. */
export const exprTokenSchema = z.strictObject({
  id: z.string().min(1),
  tex: z.string().min(1),
  role: z.enum(['rel', 'eq', 'op']).optional(),
  tone: exprToneSchema.optional(),
});
export type ExprToken = z.infer<typeof exprTokenSchema>;

/** The live expression, equation and inequality transformation canvas. */
export const exprCanvasInputsSchema = z
  .strictObject({
    title: z.string().optional(),
    badge: z.string().optional(),
    tokens: z.array(exprTokenSchema),
    history: z.array(z.string().min(1)).optional(),
    caption: z.string().optional(),
    mode: z.enum(['lecture', 'practice']).optional(),
  })
  .refine((inputs) => distinct(inputs.tokens.map((token) => token.id)), {
    message: 'every token has an id of its own',
    path: ['tokens'],
  });
export type ExprCanvasInputs = z.infer<typeof exprCanvasInputsSchema>;

/** One division step row of the short-division ladder. */
export const shortDivisionRowSchema = z.strictObject({
  id: z.string().min(1),
  divisor: z.string().min(1),
  values: z.array(z.string().min(1)).min(1),
  carried: z.array(z.number().int().nonnegative()).optional(),
  note: z.string().optional(),
});
export type ShortDivisionRow = z.infer<typeof shortDivisionRowSchema>;

/** The short-division ladder for 2-number, 3-number and algebraic factorisation. */
export const shortDivisionInputsSchema = z
  .strictObject({
    title: z.string().optional(),
    badge: z.string().optional(),
    headers: z.array(z.string()).optional(),
    rows: z.array(shortDivisionRowSchema).min(1),
    bottom: z.array(z.string().min(1)).min(1).optional(),
    progressive: z.boolean().optional(),
    revealed: z.array(z.string().min(1)).optional(),
    caption: z.string().optional(),
    mode: z.enum(['lecture', 'practice']).optional(),
  })
  .refine((inputs) => distinct(inputs.rows.map((row) => row.id)), {
    message: 'every row has an id of its own',
    path: ['rows'],
  });
export type ShortDivisionInputs = z.infer<typeof shortDivisionInputsSchema>;

/** One colour-coded origin chip retained in the place-blocks top source strip. */
export const placeBlockChipSchema = z
  .strictObject({
    tex: z.string().min(1).optional(),
    text: z.string().optional(),
    tone: placeBlockToneSchema.optional(),
  })
  .refine((chip) => chip.tex !== undefined || chip.text !== undefined, {
    message: 'a source chip gives tex or text',
  });

/** The top source strip of place-blocks: a plain string, a labelled formula/text, or origin chips. */
export const placeBlockSourceSchema = z.union([
  z.string(),
  z
    .strictObject({
      label: z.string().optional(),
      tex: z.string().min(1).optional(),
      text: z.string().optional(),
      chips: z.array(placeBlockChipSchema).min(1).optional(),
    })
    .refine(
      (source) =>
        source.tex !== undefined || source.text !== undefined || source.chips !== undefined,
      { message: 'a source gives tex, text or chips' },
    ),
]);

/** One digit or grouped value block on the place-blocks board. */
export const placeBlockItemSchema = z
  .strictObject({
    id: z.string().min(1),
    tex: z.string().min(1).optional(),
    text: z.string().optional(),
    tag: z.string().optional(),
    op: z.string().optional(),
    tone: placeBlockToneSchema.optional(),
    compact: z.boolean().optional(),
    hidden: z.boolean().optional(),
  })
  .refine((block) => block.tex !== undefined || block.text !== undefined, {
    message: 'a block gives tex or text',
  });
export type PlaceBlockItem = z.infer<typeof placeBlockItemSchema>;

/** Upper/lower bound clamping ruler specification for `mode: 'bound'`. */
export const placeBlocksBoundSchema = z.strictObject({
  low: richOrTexSchema.optional(),
  target: richOrTexSchema.optional(),
  high: richOrTexSchema.optional(),
  lowNote: z.string().optional(),
  highNote: z.string().optional(),
  targetNote: z.string().optional(),
  verdict: richOrTexSchema.optional(),
  showLow: z.boolean().optional(),
  showHigh: z.boolean().optional(),
  showVerdict: z.boolean().optional(),
});

/** The place-value slicing, grouping, bundling and bound-clamping board. */
export const placeBlocksInputsSchema = z
  .strictObject({
    mode: z.enum(['blocks', 'bound']).optional(),
    title: z.string().optional(),
    badge: z.string().optional(),
    source: placeBlockSourceSchema.optional(),
    blocks: z.array(placeBlockItemSchema).optional(),
    cutAfter: z
      .union([
        z.number().int().nonnegative(),
        z.array(z.number().int().nonnegative()),
        z.literal(false),
      ])
      .optional(),
    cutLabel: z.string().optional(),
    bound: placeBlocksBoundSchema.optional(),
    caption: z.string().optional(),
    kept: z.array(z.string().min(1)).optional(),
    dismissed: z.array(z.string().min(1)).optional(),
  })
  .refine((inputs) => distinct((inputs.blocks ?? []).map((block) => block.id)), {
    message: 'every block has an id of its own',
    path: ['blocks'],
  });
export type PlaceBlocksInputs = z.infer<typeof placeBlocksInputsSchema>;

/** One candidate value chip tested inside a branch of the case tree. */
export const caseTreeRootChipSchema = z.strictObject({
  id: z.string().min(1),
  label: richOrTexSchema,
  hidden: z.boolean().optional(),
});

/** One branch of the case-discussion tree. */
export const caseTreeBranchSchema = z.strictObject({
  id: z.string().min(1),
  cond: richOrTexSchema,
  body: richOrTexSchema.optional(),
  note: z.string().optional(),
  hidden: z.boolean().optional(),
  keepLabel: z.string().optional(),
  dropLabel: z.string().optional(),
  roots: z.array(caseTreeRootChipSchema).optional(),
});
export type CaseTreeBranch = z.infer<typeof caseTreeBranchSchema>;

/** The case-splitting and candidate-verification branch tree. */
export const caseTreeInputsSchema = z
  .strictObject({
    title: z.string().optional(),
    badge: z.string().optional(),
    root: richOrTexSchema,
    branches: z.array(caseTreeBranchSchema).min(1),
    kept: z.array(z.string().min(1)).optional(),
    dismissed: z.array(z.string().min(1)).optional(),
    branchLabels: z.record(z.string().min(1), z.string()).optional(),
    keptRoots: z.array(z.string().min(1)).optional(),
    dismissedRoots: z.array(z.string().min(1)).optional(),
    summary: z.string().optional(),
    caption: z.string().optional(),
  })
  .refine((inputs) => distinct(inputs.branches.map((branch) => branch.id)), {
    message: 'every branch has an id of its own',
    path: ['branches'],
  })
  .refine(
    (inputs) =>
      distinct(inputs.branches.flatMap((branch) => (branch.roots ?? []).map((chip) => chip.id))),
    { message: 'every root chip has an id of its own', path: ['branches'] },
  );
export type CaseTreeInputs = z.infer<typeof caseTreeInputsSchema>;

/** One skeletal or slot-aligned fragment inside an equation row. */
export const equationPartSchema = z
  .strictObject({
    tex: z.string().min(1).optional(),
    text: z.string().optional(),
    slot: z.string().min(1).optional(),
    group: z.string().min(1).optional(),
  })
  .refine((part) => part.tex !== undefined || part.text !== undefined, {
    message: 'an equation part gives tex or text',
  });

/** One primary or derived equation row on the equation-system board. */
export const equationRowSchema = z
  .strictObject({
    id: z.string().min(1),
    tag: z.string().optional(),
    tex: z.string().min(1).optional(),
    text: z.string().optional(),
    parts: z.array(equationPartSchema).min(1).optional(),
    tone: exprToneSchema.optional(),
    opBadge: z.string().optional(),
    note: z.string().optional(),
    hidden: z.boolean().optional(),
    derived: z.boolean().optional(),
    inBrace: z.boolean().optional(),
  })
  .refine(
    (equation) =>
      equation.tex !== undefined || equation.text !== undefined || equation.parts !== undefined,
    { message: 'an equation gives tex, text or parts' },
  );
export type EquationRow = z.infer<typeof equationRowSchema>;

/** One bracket-substitution mapping entry (e.g. `m = x + 1 -> x = 2`). */
export const equationSubstitutionPairSchema = z.strictObject({
  id: z.string().min(1).optional(),
  from: z.string().min(1),
  to: z.string().min(1),
  value: z.union([z.string(), z.number()]).optional(),
  result: z.string().optional(),
  note: z.string().optional(),
  group: z.string().min(1).optional(),
  hidden: z.boolean().optional(),
});

/** Substitution panel specification for whole-expression substitution. */
export const equationSubstitutionSchema = z.strictObject({
  title: z.string().optional(),
  pairs: z.array(equationSubstitutionPairSchema).min(1),
});

/** The stacked equation-system, elimination and whole-substitution board. */
export const equationSystemInputsSchema = z
  .strictObject({
    title: z.string().optional(),
    badge: z.string().optional(),
    brace: z.boolean().optional(),
    equations: z.array(equationRowSchema).min(1),
    substitution: equationSubstitutionSchema.optional(),
    verdict: richOrTexSchema.optional(),
    caption: z.string().optional(),
  })
  .refine((inputs) => distinct(inputs.equations.map((equation) => equation.id)), {
    message: 'every equation has an id of its own',
    path: ['equations'],
  });
export type EquationSystemInputs = z.infer<typeof equationSystemInputsSchema>;

/** One selectable chip option on `logic-answer`. */
export const logicAnswerOptionSchema = z
  .strictObject({
    id: z.string().min(1),
    tex: z.string().min(1).optional(),
    text: z.string().optional(),
  })
  .refine((option) => option.tex !== undefined || option.text !== undefined, {
    message: 'an option gives tex or text',
  });

/** One pool token offered in `slots` mode of `logic-answer`. */
export const logicAnswerPoolItemSchema = z
  .strictObject({
    id: z.string().min(1),
    label: z.string().optional(),
    tex: z.string().min(1).optional(),
  })
  .refine((item) => item.label !== undefined || item.tex !== undefined, {
    message: 'a pool item gives label or tex',
  });

/** One fragment of a sentence in `slots` or `keypad` mode of `logic-answer`. */
export const logicAnswerPartSchema = z.union([
  z.strictObject({ text: z.string() }),
  z.strictObject({ tex: z.string().min(1) }),
  z.strictObject({
    slot: z.strictObject({
      id: z.string().min(1),
      placeholder: z.string().optional(),
    }),
  }),
  z.strictObject({
    field: z.strictObject({
      id: z.string().min(1),
      placeholder: z.string().optional(),
    }),
  }),
]);

/** Structured logic answer control: single/multi chips, slot builder, 4x4 keypad, or unordered multi-entry. */
export const logicAnswerInputsSchema = z
  .strictObject({
    shape: z.enum(['chips', 'slots', 'keypad', 'multi-entry']).optional(),
    tag: z.string().optional(),
    prompt: z.string().optional(),
    hint: z.string().optional(),
    multi: z.boolean().optional(),
    options: z.array(logicAnswerOptionSchema).min(1).optional(),
    parts: z.array(logicAnswerPartSchema).min(1).optional(),
    pool: z.array(logicAnswerPoolItemSchema).min(1).optional(),
    keys: z.array(z.string().min(1)).min(1).optional(),
    keypad: z.enum(['int', 'signed', 'fraction', 'decimal', 'full']).optional(),
    keyboard: z.boolean().optional(),
    setPoint: z.boolean().optional(),
    count: z.number().int().positive().optional(),
    prefix: z.string().optional(),
    joiner: z.string().optional(),
  })
  .refine((inputs) => distinct((inputs.options ?? []).map((option) => option.id)), {
    message: 'every option has an id of its own',
    path: ['options'],
  })
  .refine((inputs) => distinct((inputs.pool ?? []).map((item) => item.id)), {
    message: 'every pool item has an id of its own',
    path: ['pool'],
  })
  .refine(
    (inputs) => {
      const ids = (inputs.parts ?? []).flatMap((part) => {
        if ('slot' in part) return [part.slot.id];
        if ('field' in part) return [part.field.id];
        return [];
      });
      return distinct(ids);
    },
    { message: 'every slot or field has an id of its own', path: ['parts'] },
  );
export type LogicAnswerInputs = z.infer<typeof logicAnswerInputsSchema>;

/** Each logic component's inputs, by the component's name. */
export const LOGIC_INPUTS = {
  'expr-canvas': exprCanvasInputsSchema,
  'short-division': shortDivisionInputsSchema,
  'place-blocks': placeBlocksInputsSchema,
  'case-tree': caseTreeInputsSchema,
  'equation-system': equationSystemInputsSchema,
  'logic-answer': logicAnswerInputsSchema,
} as const satisfies Readonly<Record<string, z.ZodType>>;
