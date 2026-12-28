import * as z from 'zod';
import { distinct, hasDistinctIds } from './stage.js';

// The inputs of the logic-thinking components drawn on the stage: the live
// expression canvas, short-division ladder, place-value block board,
// case-discussion tree, equation-system board, structured logic answer
// control, dynamic number line, geometry & motion board, flowchart board,
// relation table, segment board, angle dial, ratio model and scale-area board,
// as a placeholder's inputs give them once references are resolved.

/** Whether every defined `id` in an optional list of items is unique. */
const hasDistinctOptionalIds = (
  items: ReadonlyArray<{ readonly id?: string | undefined }> | undefined,
): boolean =>
  distinct((items ?? []).map((item) => item.id).filter((id): id is string => id !== undefined));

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

/** Shared header, caption and mode fields for stacked logic boards. */
const logicHeaderFields = {
  title: z.string().optional(),
  badge: z.string().optional(),
  caption: z.string().optional(),
  mode: z.enum(['lecture', 'practice']).optional(),
} as const;

/** The live expression, equation and inequality transformation canvas. */
export const exprCanvasInputsSchema = z
  .strictObject({
    ...logicHeaderFields,
    layout: z.enum(['stack', 'single']).optional(),
    tokens: z.array(exprTokenSchema),
    history: z.array(z.string().min(1)).optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.tokens), {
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
    ...logicHeaderFields,
    headers: z.array(z.string()).optional(),
    rows: z.array(shortDivisionRowSchema).min(1),
    bottom: z.array(z.string().min(1)).min(1).optional(),
    progressive: z.boolean().optional(),
    revealed: z.array(z.string().min(1)).optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.rows), {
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

/** The top source strip of place-blocks: a plain string, a labelled banner/formula/text, or origin chips. */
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
        (source.label !== undefined && source.label.length > 0) ||
        source.tex !== undefined ||
        source.text !== undefined ||
        source.chips !== undefined,
      { message: 'a source gives label, tex, text or chips' },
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
  .refine((inputs) => hasDistinctIds(inputs.blocks), {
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
  .refine((inputs) => hasDistinctIds(inputs.branches), {
    message: 'every branch has an id of its own',
    path: ['branches'],
  })
  .refine((inputs) => hasDistinctIds(inputs.branches.flatMap((branch) => branch.roots ?? [])), {
    message: 'every root chip has an id of its own',
    path: ['branches'],
  });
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
  .refine((inputs) => hasDistinctIds(inputs.equations), {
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
  .refine((inputs) => hasDistinctIds(inputs.options), {
    message: 'every option has an id of its own',
    path: ['options'],
  })
  .refine((inputs) => hasDistinctIds(inputs.pool), {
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

/** Accent tones supported on the dynamic number line. */
const numberLineToneSchema = z.enum(['blue', 'teal', 'amber', 'good', 'wrong', 'purple']);

/** Finite number or unbounded infinity marker used for intervals and regions. */
const numberLineBoundSchema = z.union([z.number(), z.enum(['-inf', '+inf', 'inf'])]);

/** One tick mark on the number line: a number, a label, or a detailed tick descriptor. */
export const numberLineTickSchema = z.union([
  z.number(),
  z.string().min(1),
  z.strictObject({
    at: z.number(),
    label: z.string().optional(),
    major: z.boolean().optional(),
    tone: numberLineToneSchema.optional(),
    symbolic: z.boolean().optional(),
  }),
]);
export type NumberLineTick = z.infer<typeof numberLineTickSchema>;

/** One static horizontal distance ruler between two coordinates on the number line. */
export const numberLineDistanceSchema = z.strictObject({
  from: z.number(),
  to: z.number(),
  label: z.string().optional(),
  tone: numberLineToneSchema.optional(),
});
export type NumberLineDistance = z.infer<typeof numberLineDistanceSchema>;

/** One open/closed interval ray or segment drawn over the number line. */
export const numberLineIntervalItemSchema = z.strictObject({
  id: z.string().min(1).optional(),
  from: numberLineBoundSchema.optional(),
  to: numberLineBoundSchema.optional(),
  fromOpen: z.boolean().optional(),
  toOpen: z.boolean().optional(),
  label: z.string().optional(),
  tone: numberLineToneSchema.optional(),
});

/** Zero-point partition zones specification on the number line. */
const numberLineZonesSchema = z.strictObject({
  cuts: z
    .array(
      z.strictObject({
        at: z.number(),
        label: z.string().optional(),
        tone: numberLineToneSchema.optional(),
      }),
    )
    .optional(),
  regions: z
    .array(
      z.strictObject({
        from: numberLineBoundSchema.optional(),
        to: numberLineBoundSchema.optional(),
        label: z.string().optional(),
        tone: numberLineToneSchema.optional(),
        signs: z.array(z.strictObject({ expr: z.string(), sign: z.string() })).optional(),
      }),
    )
    .optional(),
});

/** Sliding absolute-value distance-sum configuration on the number line. */
const numberLineSlideSchema = z.strictObject({
  targets: z.array(
    z.union([
      z.number(),
      z.string().min(1),
      z.strictObject({
        at: z.number(),
        label: z.string().optional(),
        tone: numberLineToneSchema.optional(),
      }),
    ]),
  ),
  from: z.number().optional(),
  to: z.number().optional(),
  x: z.number().optional(),
  pauseAt: z.number().optional(),
  expr: z.string().optional(),
  showMeter: z.boolean().optional(),
  hidePlot: z.boolean().optional(),
  hideMinBadge: z.boolean().optional(),
});

/** Wall-bounce interval endpoints on the number line: `[lo, hi]`, `{ min, max }` or `{ from, to }`. */
const numberLineMotionBoundsSchema = z.union([
  z.tuple([z.number(), z.number()]).refine(([a, b]) => a !== b, {
    message: 'bounds endpoints must differ',
  }),
  z.strictObject({ min: z.number(), max: z.number() }).refine((bounds) => bounds.max > bounds.min, {
    message: 'bounds max must be greater than min',
  }),
  z
    .strictObject({ from: z.number(), to: z.number() })
    .refine((bounds) => bounds.from !== bounds.to, {
      message: 'bounds endpoints must differ',
    }),
]);

/** One piecewise speed-multiplier zone on the number line. */
const numberLineSpeedZoneSchema = z
  .strictObject({
    id: z.string().min(1).optional(),
    from: z.number(),
    to: z.number(),
    factor: z.number().positive(),
    label: z.string().optional(),
    tone: numberLineToneSchema.optional(),
  })
  .refine((zone) => zone.from !== zone.to, {
    message: 'speed zone endpoints must differ',
  });

/** Moving points and segments configuration on the number line. */
const numberLineMotionSchema = z
  .strictObject({
    movers: z
      .array(
        z.strictObject({
          id: z.string().min(1).optional(),
          label: z.string().optional(),
          start: z.number(),
          speed: z.number(),
          bounds: numberLineMotionBoundsSchema.nullable().optional(),
          tone: numberLineToneSchema.optional(),
        }),
      )
      .optional(),
    segments: z
      .array(
        z.strictObject({
          id: z.string().min(1).optional(),
          label: z.string().optional(),
          labelB: z.string().optional(),
          startA: z.number(),
          startB: z.number(),
          speed: z.number(),
          bounds: numberLineMotionBoundsSchema.nullable().optional(),
          midpointLabel: z.string().optional(),
          tone: numberLineToneSchema.optional(),
        }),
      )
      .optional(),
    bounds: numberLineMotionBoundsSchema.nullable().optional(),
    speedZones: z.array(numberLineSpeedZoneSchema).optional(),
    countIntegers: z.boolean().optional(),
    hideCount: z.boolean().optional(),
    tStart: z.number().optional(),
    tEnd: z.number().optional(),
    t: z.number().optional(),
    freezes: z
      .array(
        z.strictObject({
          id: z.string().min(1).optional(),
          t: z.number(),
          label: z.string().optional(),
          tag: z.string().optional(),
          tone: numberLineToneSchema.optional(),
        }),
      )
      .optional(),
    liveDist: z
      .strictObject({
        from: z.string().min(1),
        to: z.string().min(1),
        label: z.string().optional(),
      })
      .nullable()
      .optional(),
  })
  .refine((motion) => hasDistinctOptionalIds(motion.movers), {
    message: 'every mover with an id has an id of its own',
    path: ['movers'],
  })
  .refine((motion) => hasDistinctOptionalIds(motion.segments), {
    message: 'every segment with an id has an id of its own',
    path: ['segments'],
  })
  .refine((motion) => hasDistinctOptionalIds(motion.speedZones), {
    message: 'every speed zone with an id has an id of its own',
    path: ['speedZones'],
  })
  .refine((motion) => hasDistinctOptionalIds(motion.freezes), {
    message: 'every freeze with an id has an id of its own',
    path: ['freezes'],
  });

/** Fold-over symmetry specification on the number line. */
const numberLineFoldSchema = z.strictObject({
  center: z.number(),
  pairs: z.array(
    z.strictObject({
      id: z.string().min(1).optional(),
      left: z.number(),
      right: z.number(),
      leftLabel: z.string().optional(),
      rightLabel: z.string().optional(),
      tone: numberLineToneSchema.optional(),
    }),
  ),
});

/** Rolling polygon cycle specification on the number line. */
const numberLineRollSchema = z.strictObject({
  shape: z.enum(['square', 'triangle']).optional(),
  vertices: z.array(z.string().min(1)).optional(),
  startAt: z.number().optional(),
  stepLen: z.number().positive().optional(),
  startStep: z.number().int().nonnegative().optional(),
  steps: z.number().int().positive().optional(),
  showPeriod: z.boolean().optional(),
});

/** Nested interactive answer settings on the number line. */
const numberLineAnswerSchema = z.strictObject({
  mode: z.enum(['none', 'points', 'interval']).optional(),
  multi: z.boolean().optional(),
  candidates: z.array(z.number()).nullable().optional(),
  prompt: z.string().optional(),
  locked: z.boolean().optional(),
});

/** Coordinate or label identifier used in `highlighted` and `struck` overlays. */
const numberLineTargetIdSchema = z.union([z.string().min(1), z.number()]);

/** The dynamic number line, interval deduction and interactive point/interval answer board. */
export const numberLineInputsSchema = z
  .strictObject({
    title: z.string().optional(),
    badge: z.string().optional(),
    caption: z.string().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    // `step: 0` or `null` suppresses numeric auto-ticks on symbolic axes.
    step: z.number().nonnegative().nullable().optional(),
    onlyCustomTicks: z.boolean().optional(),
    ticks: z.array(numberLineTickSchema).optional(),
    distances: z.array(numberLineDistanceSchema).optional(),
    arrows: z.enum(['right', 'both', 'none']).optional(),
    mode: z
      .enum(['idle', 'zones', 'interval', 'slide', 'motion', 'fold', 'roll', 'lecture', 'practice'])
      .optional(),
    answerMode: z.enum(['none', 'points', 'interval']).optional(),
    multi: z.boolean().optional(),
    candidates: z.array(z.number()).optional(),
    prompt: z.string().optional(),
    locked: z.boolean().optional(),
    answer: numberLineAnswerSchema.optional(),
    intervals: z.array(numberLineIntervalItemSchema).optional(),
    zones: numberLineZonesSchema.optional(),
    slide: numberLineSlideSchema.optional(),
    motion: numberLineMotionSchema.optional(),
    fold: numberLineFoldSchema.optional(),
    roll: numberLineRollSchema.optional(),
    highlighted: z.array(numberLineTargetIdSchema).optional(),
    spotlight: z.boolean().optional(),
    struck: z.array(numberLineTargetIdSchema).optional(),
  })
  .refine(
    (inputs) => inputs.min === undefined || inputs.max === undefined || inputs.max > inputs.min,
    {
      message: 'max must be greater than min',
      path: ['max'],
    },
  )
  .refine((inputs) => hasDistinctOptionalIds(inputs.intervals), {
    message: 'every interval with an id has an id of its own',
    path: ['intervals'],
  });
export type NumberLineInputs = z.infer<typeof numberLineInputsSchema>;

/** Accent tones supported on the geometry and motion board. */
const geoMotionToneSchema = z.enum(['blue', 'amber', 'teal', 'good', 'wrong', 'ink']);

/** Shared header, readout, caption and overlay fields of `geo-motion`. */
const geoMotionCommonFields = {
  title: z.string().optional(),
  badge: z.string().optional(),
  readout: richOrTexSchema.optional(),
  readoutTone: geoMotionToneSchema.optional(),
  caption: richOrTexSchema.optional(),
  mode: z.enum(['lecture', 'practice']).optional(),
  highlighted: z.array(z.string().min(1)).optional(),
  spotlighted: z.array(z.string().min(1)).optional(),
} as const;

/** Vertex position and label for `geo-motion` `angle` mode. */
const geoMotionVertexSchema = z.strictObject({
  x: z.number().optional(),
  y: z.number().optional(),
  label: z.string().optional(),
});

/** One ray, segment or line emanating from the vertex in `angle` mode. */
export const geoMotionRaySchema = z.strictObject({
  id: z.string().min(1),
  deg: z.number(),
  label: z.string().optional(),
  style: z.enum(['ray', 'segment', 'line']).optional(),
  tone: geoMotionToneSchema.optional(),
  length: z.number().positive().optional(),
  dashed: z.boolean().optional(),
  fixed: z.boolean().optional(),
});

/** One angle sector or right-angle marker in `angle` mode. */
export const geoMotionArcSchema = z.strictObject({
  id: z.string().min(1),
  fromDeg: z.number(),
  toDeg: z.number(),
  radius: z.number().positive().optional(),
  label: richOrTexSchema.optional(),
  tone: geoMotionToneSchema.optional(),
  rightAngle: z.boolean().optional(),
  fill: z.boolean().optional(),
  ticks: z.number().int().nonnegative().optional(),
});

/** One ghost ray/sector for multi-position angle deduction. */
export const geoMotionGhostSchema = z.strictObject({
  id: z.string().min(1),
  deg: z.number(),
  label: z.string().optional(),
  tone: geoMotionToneSchema.optional(),
  arcFromDeg: z.number().nullable().optional(),
  arcLabel: richOrTexSchema.optional(),
  revealed: z.boolean().optional(),
});

/** One geometric tile piece in `splice` mode. */
export const geoMotionPieceSchema = z.strictObject({
  id: z.string().min(1),
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  startX: z.number().nullable().optional(),
  startY: z.number().nullable().optional(),
  label: richOrTexSchema.optional(),
  subLabel: z.string().optional(),
  tone: geoMotionToneSchema.optional(),
});

/** One dimension brace along a side of the assembled shape in `splice` mode. */
export const geoMotionBraceSchema = z.strictObject({
  id: z.string().min(1),
  side: z.enum(['top', 'bottom', 'left', 'right']),
  from: z.union([z.number(), z.enum(['min', 'max'])]).optional(),
  to: z.union([z.number(), z.enum(['min', 'max'])]).optional(),
  offset: z.number().optional(),
  label: richOrTexSchema.optional(),
  tone: geoMotionToneSchema.optional(),
  equalGroup: z.string().optional(),
});

/** One rope-folding case compared against the reference beam in `compare` mode. */
export const geoMotionCompareCaseSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().optional(),
  folds: z.number().int().positive(),
  unitExpr: richOrTexSchema.optional(),
  diff: z.number(),
  diffLabel: richOrTexSchema.optional(),
  tone: geoMotionToneSchema.optional(),
});

/** Total surplus/deficit gap bracket in `compare` mode. */
const geoMotionGapBracketSchema = z.strictObject({
  label: richOrTexSchema.optional(),
  tone: geoMotionToneSchema.optional(),
});

/** Optional river/wind current arrow on a `track` scene. */
const geoMotionCurrentSchema = z.strictObject({
  dir: z
    .number()
    .refine((value) => value !== 0, { message: 'current dir must be non-zero' })
    .optional(),
  label: z.string().optional(),
});

/** One landmark position marker along a `track` scene. */
const geoMotionMarkerSchema = z.strictObject({
  pos: z.number(),
  label: z.string().optional(),
});

/** Optional speed-change or turnaround schedule for a track mover. */
const geoMotionTurnAtSegmentSchema = z.strictObject({
  t: z.number(),
  speed: z.number().optional(),
  newSpeed: z.number().optional(),
});
const geoMotionTurnAtSchema = z.union([
  z.number(),
  geoMotionTurnAtSegmentSchema,
  z.array(geoMotionTurnAtSegmentSchema),
]);

/** One moving object on a straight or loop `track` scene. */
export const geoMotionMoverSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().optional(),
  startPos: z.number(),
  speed: z.number(),
  startAt: z.number().optional(),
  turnAt: geoMotionTurnAtSchema.nullable().optional(),
  lane: z.number().optional(),
  tone: geoMotionToneSchema.optional(),
});

/** One freeze-frame milestone stamped on a `track` scene. */
export const geoMotionFreezeSchema = z.strictObject({
  id: z.string().min(1),
  t: z.number(),
  label: richOrTexSchema.optional(),
  tag: z.string().optional(),
  pos: z.number().nullable().optional(),
  tone: geoMotionToneSchema.optional(),
  stamped: z.boolean().optional(),
});

const geoMotionAngleInputsSchema = z
  .strictObject({
    ...geoMotionCommonFields,
    kind: z.literal('angle'),
    vertex: geoMotionVertexSchema.optional(),
    radius: z.number().positive().optional(),
    rays: z.array(geoMotionRaySchema).optional(),
    arcs: z.array(geoMotionArcSchema).optional(),
    ghosts: z.array(geoMotionGhostSchema).optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.rays), {
    message: 'every ray has an id of its own',
    path: ['rays'],
  })
  .refine((inputs) => hasDistinctIds(inputs.arcs), {
    message: 'every arc has an id of its own',
    path: ['arcs'],
  })
  .refine((inputs) => hasDistinctIds(inputs.ghosts), {
    message: 'every ghost has an id of its own',
    path: ['ghosts'],
  });

const geoMotionSpliceInputsSchema = z
  .strictObject({
    ...geoMotionCommonFields,
    kind: z.literal('splice'),
    pieces: z.array(geoMotionPieceSchema).min(1),
    assembled: z.boolean().optional(),
    braces: z.array(geoMotionBraceSchema).optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.pieces), {
    message: 'every piece has an id of its own',
    path: ['pieces'],
  })
  .refine((inputs) => hasDistinctIds(inputs.braces), {
    message: 'every brace has an id of its own',
    path: ['braces'],
  });

const geoMotionCompareInputsSchema = z
  .strictObject({
    ...geoMotionCommonFields,
    kind: z.literal('compare'),
    refLen: z.number().positive().optional(),
    refLabel: richOrTexSchema.optional(),
    unit: z.string().optional(),
    cases: z.array(geoMotionCompareCaseSchema).min(1),
    folded: z.boolean().optional(),
    showBracket: z.boolean().optional(),
    gapBracket: geoMotionGapBracketSchema.nullable().optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.cases), {
    message: 'every compare case has an id of its own',
    path: ['cases'],
  });

const geoMotionTrackInputsSchema = z
  .strictObject({
    ...geoMotionCommonFields,
    kind: z.literal('track'),
    shape: z.enum(['line', 'loop']).optional(),
    length: z.number().positive().optional(),
    trackLength: z.number().positive().optional(),
    unit: z.string().optional(),
    trackUnit: z.string().optional(),
    timeUnit: z.string().optional(),
    startLabel: z.string().optional(),
    endLabel: z.string().optional(),
    current: geoMotionCurrentSchema.nullable().optional(),
    markers: z.array(geoMotionMarkerSchema).optional(),
    movers: z.array(geoMotionMoverSchema).optional(),
    tStart: z.number().optional(),
    tEnd: z.number().optional(),
    tCur: z.number().optional(),
    liveDist: z.boolean().optional(),
    freezes: z.array(geoMotionFreezeSchema).optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.movers), {
    message: 'every mover has an id of its own',
    path: ['movers'],
  })
  .refine((inputs) => hasDistinctIds(inputs.freezes), {
    message: 'every freeze has an id of its own',
    path: ['freezes'],
  });

/** Dynamic geometry and motion board (`angle`, `splice`, `compare`, or `track`). */
export const geoMotionInputsSchema = z.discriminatedUnion('kind', [
  geoMotionAngleInputsSchema,
  geoMotionSpliceInputsSchema,
  geoMotionCompareInputsSchema,
  geoMotionTrackInputsSchema,
]);
export type GeoMotionInputs = z.infer<typeof geoMotionInputsSchema>;

/** Accent tones supported on flowchart nodes and edges. */
const flowChartToneSchema = z.enum(['blue', 'amber', 'teal', 'wood', 'alert', 'good', 'wrong']);

/** One node on the flowchart grid. */
export const flowChartNodeSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(['start', 'op', 'cond', 'end']),
  col: z.number(),
  row: z.number(),
  label: richOrTexSchema,
  sub: richOrTexSchema.optional(),
  inverse: z.string().optional(),
  tone: flowChartToneSchema.optional(),
});
export type FlowChartNode = z.infer<typeof flowChartNodeSchema>;

/** One directed edge between two flowchart nodes. */
export const flowChartEdgeSchema = z.strictObject({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  label: richOrTexSchema.optional(),
  branch: z.enum(['yes', 'no', 'loop']).optional(),
  bend: z.enum(['top', 'bottom', 'left', 'right']).optional(),
  tone: flowChartToneSchema.optional(),
});
export type FlowChartEdge = z.infer<typeof flowChartEdgeSchema>;

/** One forward iteration trace chip on the flowchart. */
export const flowChartTraceSchema = z.strictObject({
  id: z.string().min(1).optional(),
  roundLabel: z.string().optional(),
  text: richOrTexSchema,
  verdict: z.enum(['yes', 'no']).optional(),
});

/** One reverse-deduction candidate card on the flowchart. */
export const flowChartBacktrackCardSchema = z.strictObject({
  id: z.string().min(1).optional(),
  label: z.string().optional(),
  result: richOrTexSchema,
  valid: z.boolean().optional(),
  checkNote: z.string().optional(),
  chain: z.string().optional(),
});

/** Resting data-ball overlay state on a flowchart node. */
const flowChartBallSchema = z.strictObject({
  nodeId: z.string().min(1),
  value: z.union([richOrTexSchema, z.number()]),
  mode: z.enum(['run', 'rev']).optional(),
});

/** The dynamic flowchart execution and reverse-backtracking board. */
export const flowChartInputsSchema = z
  .strictObject({
    title: z.string().optional(),
    badge: z.string().optional(),
    caption: z.string().optional(),
    mode: z.enum(['run', 'rev', 'lecture', 'practice']).optional(),
    nodes: z.array(flowChartNodeSchema).min(1),
    edges: z.array(flowChartEdgeSchema),
    trace: z.array(flowChartTraceSchema).optional(),
    traces: z.array(flowChartTraceSchema).optional(),
    backtrack: z.array(flowChartBacktrackCardSchema).optional(),
    litNodes: z.array(z.string().min(1)).optional(),
    revNodes: z.array(z.string().min(1)).optional(),
    validNodes: z.array(z.string().min(1)).optional(),
    edgeStates: z.record(z.string().min(1), z.string()).optional(),
    verdicts: z.record(z.string().min(1), z.enum(['yes', 'no'])).optional(),
    inverses: z.record(z.string().min(1), z.string()).optional(),
    ball: flowChartBallSchema.nullable().optional(),
    highlighted: z.array(z.string().min(1)).optional(),
    spotlighted: z.array(z.string().min(1)).optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.nodes), {
    message: 'every node has an id of its own',
    path: ['nodes'],
  })
  .refine((inputs) => hasDistinctIds(inputs.edges), {
    message: 'every edge has an id of its own',
    path: ['edges'],
  })
  .refine(
    (inputs) => {
      const nodeIds = new Set(inputs.nodes.map((node) => node.id));
      return inputs.edges.every((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to));
    },
    {
      message: 'every edge connects existing node ids',
      path: ['edges'],
    },
  );
export type FlowChartInputs = z.infer<typeof flowChartInputsSchema>;

/** Accent tones supported on the relation table and its progress bar. */
const relationTableToneSchema = z.enum(['blue', 'teal', 'amber', 'green', 'wrong']);

/** One table cell: plain text/number or a structured KaTeX/text object. */
export const relationTableCellSchema = z.union([
  z.string(),
  z.number(),
  z
    .strictObject({
      tex: z.string().min(1).optional(),
      text: z.string().optional(),
      note: z.string().optional(),
      tone: relationTableToneSchema.optional(),
      hidden: z.boolean().optional(),
    })
    .refine((cell) => cell.tex !== undefined || cell.text !== undefined, {
      message: 'a table cell gives tex or text',
    }),
]);
export type RelationTableCell = z.infer<typeof relationTableCellSchema>;

/** One column header of the relation table. */
export const relationTableColumnSchema = z.strictObject({
  id: z.string().min(1),
  label: richOrTexSchema,
  tone: relationTableToneSchema.optional(),
  hidden: z.boolean().optional(),
});
export type RelationTableColumn = z.infer<typeof relationTableColumnSchema>;

/** One entity row of the relation table, carrying cells keyed by column id. */
export const relationTableRowSchema = z.strictObject({
  id: z.string().min(1),
  label: richOrTexSchema,
  tone: relationTableToneSchema.optional(),
  barSegmentId: z.string().min(1).optional(),
  hidden: z.boolean().optional(),
  cells: z.record(z.string().min(1), relationTableCellSchema).optional(),
});
export type RelationTableRow = z.infer<typeof relationTableRowSchema>;

/** One relation arc or bracket connecting two cells (`rowId:colId`). */
export const relationTableLinkSchema = z.strictObject({
  id: z.string().min(1).optional(),
  from: z.string().min(1),
  to: z.string().min(1),
  label: richOrTexSchema.optional(),
  kind: z.enum(['equal', 'diff', 'sum', 'ratio']).optional(),
  tone: relationTableToneSchema.optional(),
});
export type RelationTableLink = z.infer<typeof relationTableLinkSchema>;

/** One piecewise segment on the relation table's linked work-rate progress bar. */
export const relationTableBarSegmentSchema = z.strictObject({
  id: z.string().min(1),
  rowId: z.string().min(1).optional(),
  label: richOrTexSchema,
  formula: richOrTexSchema.optional(),
  ratio: z.number().positive(),
  tone: relationTableToneSchema.optional(),
  filled: z.boolean().optional(),
});

/** Linked piecewise progress bar underneath the relation table. */
export const relationTableBarSchema = z.strictObject({
  title: z.string().optional(),
  totalLabel: richOrTexSchema.optional(),
  segments: z.array(relationTableBarSegmentSchema).min(1),
  summary: richOrTexSchema.nullable().optional(),
});

/** The dynamic quantity relation matrix and linked piecewise work-rate bar. */
export const relationTableInputsSchema = z
  .strictObject({
    title: z.string().optional(),
    badge: z.string().optional(),
    caption: z.string().optional(),
    cornerLabel: z.string().optional(),
    corner: z.string().optional(),
    columns: z.array(relationTableColumnSchema).min(1),
    rows: z.array(relationTableRowSchema).min(1),
    cells: z.record(z.string().min(1), relationTableCellSchema).optional(),
    visibleColumns: z.array(z.string().min(1)).optional(),
    visibleRows: z.array(z.string().min(1)).optional(),
    links: z.array(relationTableLinkSchema).optional(),
    bar: relationTableBarSchema.nullable().optional(),
    filledSegments: z.array(z.string().min(1)).optional(),
    summary: richOrTexSchema.nullable().optional(),
    highlighted: z.array(z.string().min(1)).optional(),
    spotlight: z.boolean().optional(),
    mode: z.enum(['lecture', 'practice']).optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.columns), {
    message: 'every column has an id of its own',
    path: ['columns'],
  })
  .refine((inputs) => hasDistinctIds(inputs.rows), {
    message: 'every row has an id of its own',
    path: ['rows'],
  })
  .refine((inputs) => hasDistinctOptionalIds(inputs.links), {
    message: 'every link with an id has an id of its own',
    path: ['links'],
  })
  .refine((inputs) => hasDistinctIds(inputs.bar?.segments), {
    message: 'every bar segment has an id of its own',
    path: ['bar', 'segments'],
  });
export type RelationTableInputs = z.infer<typeof relationTableInputsSchema>;

/** Accent tones supported on the segment, polyline, rope-fold and ticks board. */
const segmentBoardToneSchema = z.enum(['blue', 'amber', 'teal', 'good', 'wrong', 'purple', 'ink']);

/** Shared header, readout, caption and overlay fields of `segment-board`. */
const segmentBoardCommonFields = {
  title: z.string().optional(),
  badge: z.string().optional(),
  readout: richOrTexSchema.optional(),
  readoutTone: segmentBoardToneSchema.optional(),
  caption: richOrTexSchema.optional(),
  unit: z.string().optional(),
  mode: z.enum(['lecture', 'practice']).optional(),
  highlighted: z.array(z.string().min(1)).optional(),
  spotlighted: z.array(z.string().min(1)).optional(),
} as const;

/** One labelled point on a `segment-board` `line` scene. */
export const segmentBoardPointSchema = z.strictObject({
  id: z.string().min(1),
  pos: z.number(),
  label: richOrTexSchema.optional(),
  tone: segmentBoardToneSchema.optional(),
  style: z.enum(['solid', 'mid', 'open']).optional(),
  below: z.boolean().optional(),
});

/** One horizontal dimension brace on a `segment-board` `line` scene. */
export const segmentBoardBraceSchema = z.strictObject({
  id: z.string().min(1),
  from: z.number(),
  to: z.number(),
  label: richOrTexSchema.optional(),
  side: z.enum(['top', 'bottom']).optional(),
  level: z.number().int().min(0).max(1).optional(),
  tone: segmentBoardToneSchema.optional(),
  dashed: z.boolean().optional(),
});

/** One ghost point/span overlay for multi-position deduction on `segment-board`. */
export const segmentBoardGhostSchema = z.strictObject({
  id: z.string().min(1),
  pos: z.number(),
  label: richOrTexSchema.optional(),
  tone: segmentBoardToneSchema.optional(),
  spanFrom: z.number().nullable().optional(),
  spanTo: z.number().nullable().optional(),
  spanLabel: richOrTexSchema.optional(),
  braceFrom: z.number().nullable().optional(),
  braceTo: z.number().nullable().optional(),
  braceLabel: richOrTexSchema.optional(),
  side: z.enum(['top', 'bottom']).optional(),
  level: z.number().int().min(0).max(1).optional(),
  midPos: z.number().nullable().optional(),
  midLabel: richOrTexSchema.optional(),
  revealed: z.boolean().optional(),
});

/** Proportional ratio-division sub-state for `segment-board` `line` mode. */
const segmentBoardDivideSchema = z
  .strictObject({
    from: z.number().optional(),
    to: z.number().optional(),
    unitVar: z.string().min(1).optional(),
    side: z.enum(['top', 'bottom']).optional(),
    showUnitNotches: z.boolean().optional(),
    parts: z
      .array(
        z.strictObject({
          id: z.string().min(1).optional(),
          ratio: z.number().positive(),
          label: richOrTexSchema.optional(),
          tone: segmentBoardToneSchema.optional(),
        }),
      )
      .min(1),
    totalBrace: z
      .strictObject({
        id: z.string().min(1).optional(),
        label: richOrTexSchema.optional(),
        side: z.enum(['top', 'bottom']).optional(),
        level: z.number().int().min(0).max(1).optional(),
        tone: segmentBoardToneSchema.optional(),
      })
      .nullable()
      .optional(),
  })
  .refine((divide) => hasDistinctOptionalIds(divide.parts), {
    message: 'every division part with an id has an id of its own',
    path: ['parts'],
  });

/** Segment-counting arc sweep sub-state for `segment-board` `line` mode. */
const segmentBoardCountSchema = z.strictObject({
  pointIds: z.array(z.string().min(1)).optional(),
  pairs: z
    .array(
      z.strictObject({
        id: z.string().min(1).optional(),
        from: z.string().min(1),
        to: z.string().min(1),
        groupIdx: z.number().int().nonnegative().optional(),
        tone: segmentBoardToneSchema.optional(),
        label: richOrTexSchema.optional(),
      }),
    )
    .optional(),
});

const segmentBoardLineInputsSchema = z
  .strictObject({
    ...segmentBoardCommonFields,
    kind: z.literal('line'),
    lineStyle: z.enum(['segment', 'ray-right', 'ray-left', 'line']).optional(),
    min: z.number().nullable().optional(),
    max: z.number().nullable().optional(),
    points: z.array(segmentBoardPointSchema).optional(),
    braces: z.array(segmentBoardBraceSchema).optional(),
    ghosts: z.array(segmentBoardGhostSchema).optional(),
    divide: segmentBoardDivideSchema.nullable().optional(),
    count: segmentBoardCountSchema.nullable().optional(),
  })
  .refine(
    (inputs) =>
      inputs.min === undefined ||
      inputs.min === null ||
      inputs.max === undefined ||
      inputs.max === null ||
      inputs.max > inputs.min,
    { message: 'max must be greater than min', path: ['max'] },
  )
  .refine((inputs) => hasDistinctIds(inputs.points), {
    message: 'every point has an id of its own',
    path: ['points'],
  })
  .refine((inputs) => hasDistinctIds(inputs.braces), {
    message: 'every brace has an id of its own',
    path: ['braces'],
  })
  .refine((inputs) => hasDistinctIds(inputs.ghosts), {
    message: 'every ghost has an id of its own',
    path: ['ghosts'],
  });

/** One bent arm of a `segment-board` `polyline` scene. */
export const segmentBoardPolylineSegmentSchema = z.strictObject({
  id: z.string().min(1),
  length: z.number().positive(),
  angleDeg: z.number().optional(),
  label: richOrTexSchema.optional(),
  tone: segmentBoardToneSchema.optional(),
});

/** One corner or endpoint vertex of a `segment-board` `polyline` scene. */
export const segmentBoardPolylineVertexSchema = z.strictObject({
  id: z.string().min(1),
  label: richOrTexSchema.optional(),
  tone: segmentBoardToneSchema.optional(),
});

/** One lamp, midpoint or dot marker placed along a polyline's arc length. */
export const segmentBoardPolylineMarkerSchema = z.strictObject({
  id: z.string().min(1),
  dist: z.number().nonnegative(),
  label: richOrTexSchema.optional(),
  tone: segmentBoardToneSchema.optional(),
  kind: z.enum(['dot', 'mid', 'lamp']).optional(),
  side: z.enum(['top', 'bottom']).optional(),
});

/** One straight-line brace revealed after a polyline unfolds. */
export const segmentBoardStraightBraceSchema = z.strictObject({
  id: z.string().min(1),
  fromDist: z.number().nonnegative(),
  toDist: z.number().nonnegative(),
  label: richOrTexSchema.optional(),
  side: z.enum(['top', 'bottom']).optional(),
  level: z.number().int().min(0).max(1).optional(),
  tone: segmentBoardToneSchema.optional(),
});

const segmentBoardPolylineInputsSchema = z
  .strictObject({
    ...segmentBoardCommonFields,
    kind: z.literal('polyline'),
    segments: z.array(segmentBoardPolylineSegmentSchema).min(1),
    vertices: z.array(segmentBoardPolylineVertexSchema).optional(),
    markers: z.array(segmentBoardPolylineMarkerSchema).optional(),
    straightBraces: z.array(segmentBoardStraightBraceSchema).optional(),
    showCornerRing: z.boolean().optional(),
    stagger: z.boolean().optional(),
    unfoldProgress: z.number().min(0).max(1).optional(),
    unfolded: z.boolean().optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.segments), {
    message: 'every polyline segment has an id of its own',
    path: ['segments'],
  })
  .refine((inputs) => hasDistinctIds(inputs.vertices), {
    message: 'every vertex has an id of its own',
    path: ['vertices'],
  })
  .refine((inputs) => hasDistinctIds(inputs.markers), {
    message: 'every marker has an id of its own',
    path: ['markers'],
  })
  .refine((inputs) => hasDistinctIds(inputs.straightBraces), {
    message: 'every straight brace has an id of its own',
    path: ['straightBraces'],
  });

/** Shared geometry fields for a folded-rope scene (flat or nested under `rope`). */
const segmentBoardRopeFields = {
  totalLength: z.number().positive().optional(),
  upperLen: z.number().positive().optional(),
  lowerLen: z.number().positive().optional(),
  foldEnd: z.enum(['left', 'right']).optional(),
  cutAt: z.number().positive().optional(),
  cutFromFold: z.number().positive().optional(),
  showScissors: z.boolean().optional(),
  pieceLabels: z.array(richOrTexSchema).optional(),
  unfoldProgress: z.number().min(0).max(1).optional(),
  unfolded: z.boolean().optional(),
} as const;

const segmentBoardRopeFoldInputsSchema = z.strictObject({
  ...segmentBoardCommonFields,
  kind: z.literal('ropeFold'),
  ...segmentBoardRopeFields,
  rope: z.strictObject(segmentBoardRopeFields).optional(),
});

/** One equal-division tick group stamped on a `segment-board` `ticks` ruler. */
export const segmentBoardTickGroupSchema = z.strictObject({
  id: z.string().min(1),
  divisions: z.number().int().min(2).max(36),
  label: richOrTexSchema.optional(),
  tone: segmentBoardToneSchema.optional(),
  showFractions: z.boolean().optional(),
});

/** Shared fields for a multi-scale ticks scene (flat or nested under `ticks`). */
const segmentBoardTicksFields = {
  length: z.number().positive().optional(),
  barLabel: richOrTexSchema.optional(),
  groups: z.array(segmentBoardTickGroupSchema).min(1).optional(),
  showEndpoints: z.boolean().optional(),
  showSegments: z.boolean().optional(),
  dedupe: z.boolean().optional(),
  overlayProgress: z.number().min(0).max(1).optional(),
  initialEmpty: z.boolean().optional(),
} as const;

const segmentBoardTicksInputsSchema = z
  .strictObject({
    ...segmentBoardCommonFields,
    kind: z.literal('ticks'),
    ...segmentBoardTicksFields,
    ticks: z.strictObject(segmentBoardTicksFields).optional(),
  })
  .refine((inputs) => (inputs.groups?.length ?? 0) > 0 || (inputs.ticks?.groups?.length ?? 0) > 0, {
    message: 'ticks scene provides at least one tick group',
    path: ['groups'],
  })
  .refine((inputs) => hasDistinctIds(inputs.groups), {
    message: 'every tick group has an id of its own',
    path: ['groups'],
  })
  .refine((inputs) => hasDistinctIds(inputs.ticks?.groups), {
    message: 'every nested tick group has an id of its own',
    path: ['ticks', 'groups'],
  });

/** Unified 1D segment, polyline, folded-rope and multi-scale tick deduction board. */
export const segmentBoardInputsSchema = z.discriminatedUnion('kind', [
  segmentBoardLineInputsSchema,
  segmentBoardPolylineInputsSchema,
  segmentBoardRopeFoldInputsSchema,
  segmentBoardTicksInputsSchema,
]);
export type SegmentBoardInputs = z.infer<typeof segmentBoardInputsSchema>;

/** Accent tones supported on the angle, compass, clock and set-square dial. */
const angleDialToneSchema = z.enum(['blue', 'amber', 'teal', 'good', 'wrong', 'ink']);

/** Allowed vertex corner angles on drafting set squares. */
const angleDialCornerSchema = z.union([z.literal(30), z.literal(45), z.literal(60), z.literal(90)]);

/** One angle sector highlight on `angle-dial` across rays, compass and set-square modes. */
export const angleDialAngleSchema = z.strictObject({
  id: z.string().min(1),
  fromRay: z.string().min(1).optional(),
  toRay: z.string().min(1).optional(),
  fromVector: z.string().min(1).optional(),
  toVector: z.string().min(1).optional(),
  role: z.enum(['overlap', 'outer-left', 'outer-right', 'total']).optional(),
  fromDeg: z.number().optional(),
  toDeg: z.number().optional(),
  dir: z.enum(['auto', 'direct']).optional(),
  radius: z.number().positive().optional(),
  label: richOrTexSchema.optional(),
  tone: angleDialToneSchema.optional(),
  rightAngle: z.boolean().optional(),
  equalTicks: z.number().int().nonnegative().optional(),
  progress: z.number().min(0).max(1).optional(),
});

/** One ghost ray, bearing, hand or set-square overlay on `angle-dial`. */
export const angleDialGhostSchema = z.strictObject({
  id: z.string().min(1),
  deg: z.number(),
  arcFromDeg: z.number().nullable().optional(),
  arcRadius: z.number().positive().optional(),
  arcLabel: richOrTexSchema.optional(),
  label: richOrTexSchema.optional(),
  tone: angleDialToneSchema.optional(),
  atMin: z.number().optional(),
  variant: z.enum(['30-60-90', '45-45-90']).optional(),
  corner: angleDialCornerSchema.optional(),
  size: z.number().positive().optional(),
  flip: z.boolean().optional(),
  progress: z.number().min(0).max(1).optional(),
  revealed: z.boolean().optional(),
});

/** One stamped freeze-frame milestone on `angle-dial`. */
export const angleDialFreezeSchema = z.strictObject({
  id: z.string().min(1),
  t: z.number().optional(),
  atMin: z.number().optional(),
  rayIds: z.array(z.string().min(1)).optional(),
  label: richOrTexSchema.optional(),
  tone: angleDialToneSchema.optional(),
  stamped: z.boolean().optional(),
});

/** Shared chrome and overlay fields common to all `angle-dial` modes. */
const angleDialSharedFields = {
  title: z.string().optional(),
  badge: z.string().optional(),
  readout: richOrTexSchema.optional(),
  readoutTone: angleDialToneSchema.optional(),
  caption: richOrTexSchema.optional(),
  hideReadout: z.boolean().optional(),
  hideClock: z.boolean().optional(),
  showTimer: z.boolean().optional(),
  showClockReadout: z.boolean().optional(),
  showSpeeds: z.boolean().optional(),
  angles: z.array(angleDialAngleSchema).optional(),
  ghosts: z.array(angleDialGhostSchema).optional(),
  freezes: z.array(angleDialFreezeSchema).optional(),
  highlighted: z.array(z.string().min(1)).optional(),
  spotlighted: z.array(z.string().min(1)).optional(),
} as const;

/** One degrees-minutes-seconds operand or result row in `angle-dial` `dms` mode. */
export const angleDialDmsRowSchema = z.strictObject({
  id: z.string().min(1),
  label: richOrTexSchema.optional(),
  deg: z.number(),
  min: z.number().optional(),
  sec: z.number().optional(),
  oldDeg: z.number().nullable().optional(),
  oldMin: z.number().nullable().optional(),
  oldSec: z.number().nullable().optional(),
  tone: angleDialToneSchema.optional(),
});

const angleDialDmsInputsSchema = z
  .strictObject({
    ...angleDialSharedFields,
    kind: z.literal('dms'),
    dmsMode: z.enum(['op', 'convert']).optional(),
    mode: z.enum(['op', 'convert', 'lecture', 'practice']).optional(),
    operator: z.enum(['+', '-']).optional(),
    rows: z.array(angleDialDmsRowSchema).optional(),
    result: angleDialDmsRowSchema.nullable().optional(),
    decimal: z.number().nullable().optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.rows), {
    message: 'every DMS row has an id of its own',
    path: ['rows'],
  })
  .refine((inputs) => hasDistinctIds(inputs.angles), {
    message: 'every angle has an id of its own',
    path: ['angles'],
  })
  .refine((inputs) => hasDistinctIds(inputs.ghosts), {
    message: 'every ghost has an id of its own',
    path: ['ghosts'],
  })
  .refine((inputs) => hasDistinctIds(inputs.freezes), {
    message: 'every freeze has an id of its own',
    path: ['freezes'],
  });

/** One static or rotating ray in `angle-dial` `rays` mode. */
export const angleDialRaySchema = z
  .strictObject({
    id: z.string().min(1),
    deg: z.number().optional(),
    startDeg: z.number().optional(),
    omega: z.number().optional(),
    bounds: z
      .tuple([z.number(), z.number()])
      .refine(([a, b]) => a !== b, { message: 'ray bounds endpoints must differ' })
      .nullable()
      .optional(),
    length: z.number().positive().optional(),
    label: richOrTexSchema.optional(),
    tone: angleDialToneSchema.optional(),
    fixed: z.boolean().optional(),
    style: z.enum(['ray', 'segment', 'line']).optional(),
  })
  .refine((ray) => ray.deg !== undefined || ray.startDeg !== undefined, {
    message: 'a ray gives deg or startDeg',
  });

/** One live linked angle bisector or proportional divider ray in `angle-dial` `rays` mode. */
export const angleDialBisectorSchema = z.strictObject({
  id: z.string().min(1),
  fromRay: z.union([z.string().min(1), z.number()]),
  toRay: z.union([z.string().min(1), z.number()]),
  ratio: z.number().optional(),
  mode: z.enum(['direct', 'short']).optional(),
  label: richOrTexSchema.optional(),
  tone: angleDialToneSchema.optional(),
  showTicks: z.boolean().optional(),
});

const angleDialRaysInputsSchema = z
  .strictObject({
    ...angleDialSharedFields,
    mode: z.enum(['lecture', 'practice']).optional(),
    kind: z.literal('rays'),
    protractor: z.enum(['auto', 'semi', 'full']).optional(),
    vertex: geoMotionVertexSchema.optional(),
    rays: z.array(angleDialRaySchema).min(1),
    bisectors: z.array(angleDialBisectorSchema).optional(),
    tStart: z.number().optional(),
    tEnd: z.number().optional(),
    tCur: z.number().optional(),
    timeUnit: z.string().optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.rays), {
    message: 'every ray has an id of its own',
    path: ['rays'],
  })
  .refine((inputs) => hasDistinctIds(inputs.bisectors), {
    message: 'every bisector has an id of its own',
    path: ['bisectors'],
  })
  .refine((inputs) => hasDistinctIds(inputs.angles), {
    message: 'every angle has an id of its own',
    path: ['angles'],
  })
  .refine((inputs) => hasDistinctIds(inputs.ghosts), {
    message: 'every ghost has an id of its own',
    path: ['ghosts'],
  })
  .refine((inputs) => hasDistinctIds(inputs.freezes), {
    message: 'every freeze has an id of its own',
    path: ['freezes'],
  });

/** One compass navigation bearing vector in `angle-dial` `compass` mode. */
export const angleDialVectorSchema = z.strictObject({
  id: z.string().min(1),
  from: z.enum(['N', 'S', 'E', 'W']).optional(),
  toward: z.enum(['N', 'S', 'E', 'W']).optional(),
  deg: z.number().optional(),
  azimuth: z.number().optional(),
  mathDeg: z.number().optional(),
  currentDeg: z.number().optional(),
  length: z.number().positive().optional(),
  label: richOrTexSchema.optional(),
  bearingLabel: richOrTexSchema.optional(),
  tone: angleDialToneSchema.optional(),
  showMeridianArc: z.boolean().optional(),
});

const angleDialCompassInputsSchema = z
  .strictObject({
    ...angleDialSharedFields,
    mode: z.enum(['lecture', 'practice']).optional(),
    kind: z.literal('compass'),
    vectors: z.array(angleDialVectorSchema).min(1).optional(),
    bearings: z.array(angleDialVectorSchema).min(1).optional(),
  })
  .refine((inputs) => (inputs.vectors?.length ?? 0) > 0 || (inputs.bearings?.length ?? 0) > 0, {
    message: 'compass scene provides vectors or bearings',
    path: ['vectors'],
  })
  .refine((inputs) => hasDistinctIds(inputs.vectors), {
    message: 'every vector has an id of its own',
    path: ['vectors'],
  })
  .refine((inputs) => hasDistinctIds(inputs.bearings), {
    message: 'every bearing has an id of its own',
    path: ['bearings'],
  })
  .refine((inputs) => hasDistinctIds(inputs.angles), {
    message: 'every angle has an id of its own',
    path: ['angles'],
  })
  .refine((inputs) => hasDistinctIds(inputs.ghosts), {
    message: 'every ghost has an id of its own',
    path: ['ghosts'],
  })
  .refine((inputs) => hasDistinctIds(inputs.freezes), {
    message: 'every freeze has an id of its own',
    path: ['freezes'],
  });

const angleDialClockInputsSchema = z
  .strictObject({
    ...angleDialSharedFields,
    mode: z.enum(['lecture', 'practice']).optional(),
    kind: z.literal('clock'),
    timeMin: z.number().optional(),
    hour: z.number().optional(),
    min: z.number().optional(),
    showHandGap: z.boolean().optional(),
    showTrails: z.boolean().optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.angles), {
    message: 'every angle has an id of its own',
    path: ['angles'],
  })
  .refine((inputs) => hasDistinctIds(inputs.ghosts), {
    message: 'every ghost has an id of its own',
    path: ['ghosts'],
  })
  .refine((inputs) => hasDistinctIds(inputs.freezes), {
    message: 'every freeze has an id of its own',
    path: ['freezes'],
  });

/** One drafting set square placed at the common vertex in `angle-dial` `setSquare` mode. */
export const angleDialSetSquareSchema = z.strictObject({
  id: z.string().min(1),
  variant: z.enum(['30-60-90', '45-45-90']).optional(),
  corner: angleDialCornerSchema.optional(),
  deg: z.number(),
  flip: z.boolean().optional(),
  size: z.number().positive().optional(),
  label: richOrTexSchema.optional(),
  legLabels: z.array(richOrTexSchema).max(2).optional(),
  tone: angleDialToneSchema.optional(),
});

const angleDialSetSquareInputsSchema = z
  .strictObject({
    ...angleDialSharedFields,
    mode: z.enum(['lecture', 'practice']).optional(),
    kind: z.literal('setSquare'),
    vertex: geoMotionVertexSchema.optional(),
    squares: z.array(angleDialSetSquareSchema).min(1),
  })
  .refine((inputs) => hasDistinctIds(inputs.squares), {
    message: 'every set square has an id of its own',
    path: ['squares'],
  })
  .refine((inputs) => hasDistinctIds(inputs.angles), {
    message: 'every angle has an id of its own',
    path: ['angles'],
  })
  .refine((inputs) => hasDistinctIds(inputs.ghosts), {
    message: 'every ghost has an id of its own',
    path: ['ghosts'],
  })
  .refine((inputs) => hasDistinctIds(inputs.freezes), {
    message: 'every freeze has an id of its own',
    path: ['freezes'],
  });

/** Unified angular measurement and rotation dial (`dms`, `rays`, `compass`, `clock`, `setSquare`). */
export const angleDialInputsSchema = z.discriminatedUnion('kind', [
  angleDialDmsInputsSchema,
  angleDialRaysInputsSchema,
  angleDialCompassInputsSchema,
  angleDialClockInputsSchema,
  angleDialSetSquareInputsSchema,
]);
export type AngleDialInputs = z.infer<typeof angleDialInputsSchema>;

/** Accent tones supported on the ratio bar and beaker concentration board. */
const ratioModelToneSchema = z.enum(['blue', 'amber', 'teal', 'good', 'wrong', 'ink']);

/** Shared header, readout, caption and overlay fields of `ratio-model`. */
const ratioModelCommonFields = {
  title: z.string().optional(),
  badge: z.string().optional(),
  readout: richOrTexSchema.optional(),
  readoutTone: ratioModelToneSchema.optional(),
  caption: richOrTexSchema.optional(),
  mode: z.enum(['lecture', 'practice']).optional(),
  highlighted: z.array(z.string().min(1)).optional(),
  spotlighted: z.array(z.string().min(1)).optional(),
} as const;

/** One segmented quantity bar in `ratio-model` `bars` mode. */
export const ratioModelBarSchema = z
  .strictObject({
    id: z.string().min(1),
    label: richOrTexSchema,
    parts: z.number().positive().optional(),
    value: z.number().positive().optional(),
    baseParts: z.number().positive().optional(),
    percent: z.number().nonnegative().optional(),
    tone: ratioModelToneSchema.optional(),
    role: z.enum(['', 'base', 'target', 'direct', 'inverse']).optional(),
    unitText: z.string().optional(),
    valueLabel: richOrTexSchema.optional(),
  })
  .refine((bar) => bar.parts !== undefined || bar.value !== undefined, {
    message: 'a ratio bar gives parts or value',
  });

/** Two-bar pair tuple used in continued-ratio LCM bridging. */
const ratioModelPairTupleSchema = z
  .tuple([ratioModelBarSchema, ratioModelBarSchema])
  .refine(([first, second]) => first.id !== second.id, {
    message: 'the two bars in a ratio pair have distinct ids',
  });

/** Pair-ratio specification bridged by the shared middle term's LCM. */
export const ratioModelPairsSchema = z
  .strictObject({
    pairA: ratioModelPairTupleSchema.optional(),
    pairB: ratioModelPairTupleSchema.optional(),
    first: ratioModelPairTupleSchema.optional(),
    second: ratioModelPairTupleSchema.optional(),
    leftPair: ratioModelPairTupleSchema.optional(),
    rightPair: ratioModelPairTupleSchema.optional(),
    factorA: z.number().int().positive().optional(),
    factorB: z.number().int().positive().optional(),
    sharedId: z.string().min(1).optional(),
    sharedLabel: richOrTexSchema.optional(),
    pairALabel: z.string().optional(),
    pairBLabel: z.string().optional(),
  })
  .refine(
    (pairs) =>
      (pairs.pairA ?? pairs.first ?? pairs.leftPair) !== undefined &&
      (pairs.pairB ?? pairs.second ?? pairs.rightPair) !== undefined,
    { message: 'pairs gives both left and right ratio pairs' },
  );

const ratioModelBarsInputsSchema = z
  .strictObject({
    ...ratioModelCommonFields,
    kind: z.literal('bars'),
    barMode: z.enum(['plain', 'pairs', 'percent', 'inverse']).optional(),
    bars: z.array(ratioModelBarSchema).min(1).optional(),
    pairs: ratioModelPairsSchema.optional(),
    merged: z.boolean().optional(),
    bridgeStage: z.enum(['pairs', 'bridging', 'merged']).optional(),
    bridgeProgress: z.number().min(0).max(1).optional(),
    unitLabel: richOrTexSchema.optional(),
    deltaPercent: z.number().optional(),
    scaleFromPercent: z.number().nonnegative().optional(),
    scaleToPercent: z.number().nonnegative().optional(),
    scaleProgress: z.number().min(0).max(1).optional(),
    inverseProductLabel: richOrTexSchema.optional(),
    inverseFactor: z.number().positive().optional(),
    kTagged: z.boolean().optional(),
    kSymbol: z.string().min(1).optional(),
    kLabels: z.record(z.string().min(1), richOrTexSchema).optional(),
    kShowPerUnit: z.boolean().optional(),
    kSumLabel: richOrTexSchema.optional(),
    kProgress: z.number().min(0).max(1).optional(),
  })
  .refine((inputs) => (inputs.bars?.length ?? 0) > 0 || inputs.pairs !== undefined, {
    message: 'bars scene provides bars or pairs',
    path: ['bars'],
  })
  .refine((inputs) => hasDistinctIds(inputs.bars), {
    message: 'every bar has an id of its own',
    path: ['bars'],
  });

/** One graduated beaker in `ratio-model` `beaker` mode. */
export const ratioModelBeakerSchema = z
  .strictObject({
    id: z.string().min(1),
    label: richOrTexSchema.optional(),
    solute: z.number().nonnegative(),
    total: z.number().nonnegative().optional(),
    solution: z.number().nonnegative().optional(),
    capacity: z.number().positive().optional(),
    tone: ratioModelToneSchema.optional(),
    role: z.enum(['', 'source', 'target']).optional(),
    soluteName: z.string().optional(),
    solventName: z.string().optional(),
    solutionName: z.string().optional(),
    unit: z.string().optional(),
    drained: z.boolean().optional(),
    initialSolute: z.number().nonnegative().optional(),
    initialTotal: z.number().nonnegative().optional(),
  })
  .refine((beaker) => beaker.total !== undefined || beaker.solution !== undefined, {
    message: 'a beaker gives total or solution',
  })
  .refine(
    (beaker) => {
      const total = beaker.total ?? beaker.solution;
      return total === undefined || total >= beaker.solute;
    },
    { message: 'beaker total must be at least its solute', path: ['total'] },
  );

const ratioModelBeakerInputsSchema = z
  .strictObject({
    ...ratioModelCommonFields,
    kind: z.literal('beaker'),
    beakers: z.array(ratioModelBeakerSchema).min(1),
    hidePercent: z.boolean().optional(),
    showFraction: z.boolean().optional(),
    soluteName: z.string().optional(),
    solventName: z.string().optional(),
    solutionName: z.string().optional(),
    unit: z.string().optional(),
    compareLabel: richOrTexSchema.optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.beakers), {
    message: 'every beaker has an id of its own',
    path: ['beakers'],
  });

/** Proportional bar strip and laboratory concentration beaker board (`bars` or `beaker`). */
export const ratioModelInputsSchema = z.discriminatedUnion('kind', [
  ratioModelBarsInputsSchema,
  ratioModelBeakerInputsSchema,
]);
export type RatioModelInputs = z.infer<typeof ratioModelInputsSchema>;

/** Accent tones supported on the scaling, overlap and area-split board. */
const scaleAreaToneSchema = z.enum(['blue', 'amber', 'teal', 'good', 'wrong', 'ink']);

/** Shared header, readout, caption and overlay fields of `scale-area`. */
const scaleAreaCommonFields = {
  title: z.string().optional(),
  badge: z.string().optional(),
  readout: richOrTexSchema.optional(),
  readoutTone: scaleAreaToneSchema.optional(),
  caption: richOrTexSchema.optional(),
  mode: z.enum(['lecture', 'practice']).optional(),
  highlighted: z.array(z.string().min(1)).optional(),
  spotlighted: z.array(z.string().min(1)).optional(),
} as const;

const scaleAreaScaleInputsSchema = z.strictObject({
  ...scaleAreaCommonFields,
  kind: z.literal('scale'),
  layout: z.enum(['factor', 'grid']).optional(),
  direction: z.enum(['shrink', 'enlarge']).optional(),
  factor: z.number().positive().optional(),
  gridK: z.number().int().min(2).max(6).optional(),
  ratioLabel: richOrTexSchema.optional(),
  fromLabel: richOrTexSchema.optional(),
  toLabel: richOrTexSchema.optional(),
  unitEdgeLabel: richOrTexSchema.optional(),
  scaledEdgeLabel: richOrTexSchema.optional(),
  unitAreaLabel: richOrTexSchema.optional(),
  scaledAreaLabel: richOrTexSchema.optional(),
  unitTone: scaleAreaToneSchema.optional(),
  scaledTone: scaleAreaToneSchema.optional(),
  rows: z.number().int().min(1).max(8).optional(),
  cols: z.number().int().min(1).max(10).optional(),
  widthLabel: richOrTexSchema.optional(),
  heightLabel: richOrTexSchema.optional(),
  tileLabel: richOrTexSchema.optional(),
  gridTotalLabel: richOrTexSchema.optional(),
  highlightTile: z.boolean().optional(),
  stretchProgress: z.number().min(0).max(1).optional(),
  stretched: z.boolean().optional(),
});

/** One sliding shape in `scale-area` `overlap` mode. */
export const scaleAreaOverlapShapeSchema = z.strictObject({
  id: z.string().min(1).optional(),
  shape: z.enum(['rect', 'circle']).optional(),
  w: z.number().positive().optional(),
  h: z.number().positive().optional(),
  label: richOrTexSchema.optional(),
  fractionLabel: richOrTexSchema.optional(),
  nonOverlapLabel: richOrTexSchema.optional(),
  tone: scaleAreaToneSchema.optional(),
});

const scaleAreaOverlapInputsSchema = z
  .strictObject({
    ...scaleAreaCommonFields,
    kind: z.literal('overlap'),
    shapeA: scaleAreaOverlapShapeSchema.optional(),
    shapeB: scaleAreaOverlapShapeSchema.optional(),
    overlapId: z.string().min(1).optional(),
    overlapRatio: z.number().gt(0).lt(1).optional(),
    overlapLabel: richOrTexSchema.optional(),
    overlapTone: scaleAreaToneSchema.optional(),
    labelMode: z.enum(['fraction', 'complement', 'both']).optional(),
    overlapProgress: z.number().min(0).max(1).optional(),
    overlapped: z.boolean().optional(),
  })
  .refine(
    (inputs) =>
      inputs.shapeA?.id === undefined ||
      inputs.shapeB?.id === undefined ||
      inputs.shapeA.id !== inputs.shapeB.id,
    { message: 'shapeA and shapeB have distinct ids', path: ['shapeB', 'id'] },
  );

/** One base-subdivision sector of an equal-height triangle in `scale-area` `split` mode. */
export const scaleAreaBaseSplitSchema = z.strictObject({
  id: z.string().min(1),
  weight: z.number().positive(),
  baseLabel: richOrTexSchema.optional(),
  areaLabel: richOrTexSchema.optional(),
  divLabel: z.string().optional(),
  tone: scaleAreaToneSchema.optional(),
});

/** One 2D point in normalised `[0, 100]` polygon-region coordinates. */
const scaleAreaRegionPointSchema = z.union([
  z.tuple([z.number(), z.number()]),
  z.strictObject({ x: z.number(), y: z.number() }),
]);

/** One polygonal sub-region in `scale-area` `split` (`layout: 'regions'`) mode. */
export const scaleAreaRegionSchema = z.strictObject({
  id: z.string().min(1),
  points: z.array(scaleAreaRegionPointSchema).min(3),
  label: richOrTexSchema.optional(),
  subLabel: richOrTexSchema.optional(),
  tone: scaleAreaToneSchema.optional(),
  revealed: z.boolean().optional(),
});

/** One cut line across a `scale-area` `split` (`layout: 'regions'`) figure. */
export const scaleAreaCutLineSchema = z.strictObject({
  id: z.string().min(1),
  x1: z.number(),
  y1: z.number(),
  x2: z.number(),
  y2: z.number(),
  dashed: z.boolean().optional(),
  tone: scaleAreaToneSchema.optional(),
});

/** One labelled vertex in a `scale-area` `split` (`layout: 'regions'`) figure. */
export const scaleAreaVertexSchema = z.strictObject({
  id: z.string().min(1),
  x: z.number(),
  y: z.number(),
  label: z.string().optional(),
  dx: z.number().optional(),
  dy: z.number().optional(),
});

/** One side brace in a `scale-area` `split` (`layout: 'regions'`) figure. */
export const scaleAreaSplitBraceSchema = z.strictObject({
  id: z.string().min(1),
  side: z.enum(['top', 'bottom', 'left', 'right']),
  start: z.number(),
  end: z.number(),
  label: richOrTexSchema.optional(),
  tone: scaleAreaToneSchema.optional(),
});

const scaleAreaSplitInputsSchema = z
  .strictObject({
    ...scaleAreaCommonFields,
    kind: z.literal('split'),
    layout: z.enum(['triangle', 'regions']).optional(),
    apexRatio: z.number().optional(),
    apexLabel: z.string().optional(),
    baseLeftLabel: z.string().optional(),
    baseRightLabel: z.string().optional(),
    altitudeLabel: richOrTexSchema.optional(),
    baseSplits: z.array(scaleAreaBaseSplitSchema).min(1).optional(),
    aspect: z.number().positive().optional(),
    regions: z.array(scaleAreaRegionSchema).min(1).optional(),
    cutLines: z.array(scaleAreaCutLineSchema).optional(),
    vertices: z.array(scaleAreaVertexSchema).optional(),
    braces: z.array(scaleAreaSplitBraceSchema).optional(),
    cutProgress: z.number().min(0).max(1).optional(),
    cut: z.boolean().optional(),
  })
  .refine((inputs) => hasDistinctIds(inputs.baseSplits), {
    message: 'every base split has an id of its own',
    path: ['baseSplits'],
  })
  .refine((inputs) => hasDistinctIds(inputs.regions), {
    message: 'every region has an id of its own',
    path: ['regions'],
  })
  .refine((inputs) => hasDistinctIds(inputs.cutLines), {
    message: 'every cut line has an id of its own',
    path: ['cutLines'],
  })
  .refine((inputs) => hasDistinctIds(inputs.vertices), {
    message: 'every vertex has an id of its own',
    path: ['vertices'],
  })
  .refine((inputs) => hasDistinctIds(inputs.braces), {
    message: 'every brace has an id of its own',
    path: ['braces'],
  });

/** Geometry scaling, overlap-bridge conversion and equal-height / cross-cut area board. */
export const scaleAreaInputsSchema = z.discriminatedUnion('kind', [
  scaleAreaScaleInputsSchema,
  scaleAreaOverlapInputsSchema,
  scaleAreaSplitInputsSchema,
]);
export type ScaleAreaInputs = z.infer<typeof scaleAreaInputsSchema>;

/** Each logic component's inputs, by the component's name. */
export const LOGIC_INPUTS = {
  'expr-canvas': exprCanvasInputsSchema,
  'short-division': shortDivisionInputsSchema,
  'place-blocks': placeBlocksInputsSchema,
  'case-tree': caseTreeInputsSchema,
  'equation-system': equationSystemInputsSchema,
  'logic-answer': logicAnswerInputsSchema,
  'number-line': numberLineInputsSchema,
  'geo-motion': geoMotionInputsSchema,
  'flow-chart': flowChartInputsSchema,
  'relation-table': relationTableInputsSchema,
  'segment-board': segmentBoardInputsSchema,
  'angle-dial': angleDialInputsSchema,
  'ratio-model': ratioModelInputsSchema,
  'scale-area': scaleAreaInputsSchema,
} as const satisfies Readonly<Record<string, z.ZodType>>;
