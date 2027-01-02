import * as z from 'zod';
import './runtime.js';
import { THEME_CONSTANT_NAMES, type ThemeConstantName } from './theme-constants.js';

// The shapes of the content files (decision 0047): a book's `book.yaml`,
// an item's `item.yaml`, a workflow, a theme, a component's manifest
// `component.json` and the component catalog. The api reads the YAML and
// checks it with these schemas; the web engine receives the same objects as
// JSON. An item's `params` has no fixed shape: the engine checks it against
// the parameters its workflow declares.

/** Lower-case letters and digits in words joined by hyphens. */
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * A name a file is known by: a book's item, a workflow, a theme, a
 * component, a component category, an interface or a parameter type.
 */
export const contentNameSchema = z.string().max(60).regex(NAME_PATTERN);

/**
 * A name a workflow gives: a parameter, a placeholder, a screen, a layout,
 * a region or a scene. It never holds a dot, which separates the steps of
 * a reference's path.
 */
export const workflowKeySchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/);

/** A reference: `$`, a name, then a path whose steps are joined by dots. */
export const referenceSchema = z.string().regex(/^\$[A-Za-z][A-Za-z0-9_-]*(?:\..+)?$/);

/** A placeholder, a region or a scene parameter: its name, or a reference to it. */
const keyOrReferenceSchema = z.union([workflowKeySchema, referenceSchema]);

/** A grade's id, as the grades table names it. */
export const gradeIdSchema = z.string().regex(/^[a-z0-9-]{1,30}$/);

/** A full address, a path from the root, or a path with a `..` step. */
const OUT_OF_FOLDER = /^[a-z][a-z0-9+.-]*:|^[\\/]|(^|[\\/])\.\.([\\/]|$)/i;

/**
 * Whether a value is a path inside its own folder: never a full address,
 * a path from the root or a path out of the folder, so a file names
 * nothing outside the folder it belongs to.
 */
export function isFolderPath(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !OUT_OF_FOLDER.test(value);
}

/** A path inside the folder the file that names it belongs to. */
export const folderPathSchema = z.string().refine(isFolderPath, { error: 'outside_folder' });

/** Supported teacher narration tones; omitting `tone` always defaults to `explain`. */
export const SPEECH_TONES = ['explain', 'ask', 'praise', 'hint'] as const;

/** A narration tone for a `speech` parameter. */
export const speechToneSchema = z.enum(SPEECH_TONES);
export type SpeechTone = z.infer<typeof speechToneSchema>;

const nonEmptySpeechTextSchema = z
  .string()
  .refine((value) => value.trim().length > 0, { error: 'empty' });

/**
 * Structured `speech` parameter: subtitle `text`, optional spoken `say`,
 * optional `tone` and optional non-empty unique semantic `focus` words.
 */
export const speechObjectSchema = z.strictObject({
  text: nonEmptySpeechTextSchema,
  say: nonEmptySpeechTextSchema.optional(),
  tone: speechToneSchema.optional(),
  focus: z
    .array(nonEmptySpeechTextSchema)
    .min(1)
    .refine((items) => new Set(items.map((word) => word.trim())).size === items.length, {
      error: 'duplicate',
    })
    .optional(),
});
export type SpeechObject = z.infer<typeof speechObjectSchema>;

/** A `speech` parameter value: a non-empty subtitle string or a strict speech object. */
export const speechValueSchema = z.union([nonEmptySpeechTextSchema, speechObjectSchema]);
export type SpeechValue = z.infer<typeof speechValueSchema>;

/** A plain value a file can compare with or hand on. */
export type Scalar = string | number | boolean | null;
const scalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/**
 * A condition: every `$reference: value` (or `$reference: [values]`) holds,
 * and `has: $reference` names a value that is given.
 */
export type Condition = Record<string, Scalar | Scalar[]>;
export const conditionSchema: z.ZodType<Condition> = z.record(
  z.string().regex(/^(?:has|\$[A-Za-z][A-Za-z0-9_-]*(?:\..+)?)$/),
  z.union([scalarSchema, z.array(scalarSchema)]),
);

/** A parameter's type: a name, or one of a few values. */
export type ParamType = string | { oneOf: Scalar[] };
const paramTypeSchema: z.ZodType<ParamType> = z.union([
  contentNameSchema,
  z.strictObject({ oneOf: z.array(scalarSchema).min(1) }),
]);

/**
 * A formal parameter. `required` is `true`, or a condition on sibling
 * fields of the same object (`{ $kind: [a, b] }`); a `list` declares the
 * fields of each element (`each`), a `map` the type of every value (`of`).
 * Without a type, any value is taken.
 */
export interface ParamSpec {
  type?: ParamType;
  required?: boolean | Condition;
  note?: string;
  each?: Record<string, ParamSpec>;
  of?: ParamType;
}
export const paramSpecSchema: z.ZodType<ParamSpec> = z.lazy(() =>
  z.strictObject({
    type: paramTypeSchema.optional(),
    required: z.union([z.boolean(), conditionSchema]).optional(),
    note: z.string().optional(),
    each: z.record(workflowKeySchema, paramSpecSchema).optional(),
    of: paramTypeSchema.optional(),
  }),
);

/** A workflow's formal parameters, by name. */
export type ParamDeclarations = Record<string, ParamSpec>;

/** Where something flies to or from: a placeholder or a region, or an item inside a placeholder. */
export type MotionTarget = string | { control: string; item: unknown };
const motionTargetSchema: z.ZodType<MotionTarget> = z.union([
  keyOrReferenceSchema,
  z.strictObject({ control: keyOrReferenceSchema, item: z.unknown() }),
]);

/** How a placeholder comes on stage or leaves it. */
export const motionSchema = z.strictObject({
  kind: z.enum(['fade', 'rise', 'fly', 'cut']),
  to: motionTargetSchema.optional(),
  from: motionTargetSchema.optional(),
});
export type Motion = z.infer<typeof motionSchema>;

/** A call of a placeholder's interface command. */
export interface DoStep {
  when?: Condition;
  do: { control: string; call: string; with?: unknown; wait?: boolean; from?: MotionTarget };
}
/** Steps run at the same time. */
export interface TogetherStep {
  when?: Condition;
  together: Step[];
}
/** What follows the n-th wrong answer: its steps, then another try or the answer shown. */
export interface WrongTurn {
  steps?: Step[];
  then: 'retry' | 'show';
}
/** The child's turn on a placeholder that answers. */
export interface AwaitStep {
  when?: Condition;
  await: {
    control: string;
    event: string;
    item?: unknown;
    accept: unknown;
    show?: unknown;
    right?: Step[];
    wrong?: WrongTurn[];
  };
}
/** A placeholder leaving the stage. */
export interface ExitStep {
  when?: Condition;
  exit: string;
  motion?: Motion;
}
/** A placeholder coming back on stage. */
export interface EnterStep {
  when?: Condition;
  enter: string;
  motion?: Motion;
}
/** One step of a scene. */
export type Step = DoStep | TogetherStep | AwaitStep | ExitStep | EnterStep;

export const stepSchema: z.ZodType<Step> = z.lazy(() => {
  const steps = z.array(stepSchema);
  const when = conditionSchema.optional();
  return z.union([
    z.strictObject({
      when,
      do: z.strictObject({
        control: keyOrReferenceSchema,
        call: z.string().min(1),
        with: z.unknown().optional(),
        wait: z.boolean().optional(),
        from: motionTargetSchema.optional(),
      }),
    }),
    z.strictObject({ when, together: steps }),
    z.strictObject({
      when,
      await: z.strictObject({
        control: keyOrReferenceSchema,
        event: z.string().min(1),
        item: z.unknown().optional(),
        accept: z.unknown(),
        show: z.unknown().optional(),
        right: steps.optional(),
        wrong: z
          .array(z.strictObject({ steps: steps.optional(), then: z.enum(['retry', 'show']) }))
          .optional(),
      }),
    }),
    z.strictObject({ when, exit: keyOrReferenceSchema, motion: motionSchema.optional() }),
    z.strictObject({ when, enter: keyOrReferenceSchema, motion: motionSchema.optional() }),
  ]);
});

/** A scene of the sequence, with the values its scene parameters take. */
export interface SceneEntry {
  scene: string;
  when?: Condition;
  with?: Record<string, unknown>;
  segment?: string | number;
}
/** The entries of `sequence` repeated for each element of a list, bound to `as` (`each` by default). */
export interface ForEntry {
  for: string;
  as?: string;
  when?: Condition;
  segment?: string | number;
  start?: Step[];
  sequence: SequenceEntry[];
}
/** One entry of a workflow's sequence: a scene's name, a scene entry or a `for` entry. */
export type SequenceEntry = string | SceneEntry | ForEntry;

const segmentSchema = z.union([z.string(), z.number()]);
export const sequenceEntrySchema: z.ZodType<SequenceEntry> = z.lazy(() =>
  z.union([
    workflowKeySchema,
    z.strictObject({
      scene: workflowKeySchema,
      when: conditionSchema.optional(),
      with: z.record(workflowKeySchema, z.unknown()).optional(),
      segment: segmentSchema.optional(),
    }),
    z.strictObject({
      for: referenceSchema,
      as: workflowKeySchema.optional(),
      when: conditionSchema.optional(),
      segment: segmentSchema.optional(),
      start: z.array(stepSchema).optional(),
      sequence: z.array(sequenceEntrySchema),
    }),
  ]),
);

/** A component placeholder: the interfaces it needs and uses, its default component, its inputs and its state. */
export const controlSchema = z.strictObject({
  needs: z.array(contentNameSchema).optional(),
  uses: z.array(contentNameSchema).optional(),
  component: contentNameSchema.optional(),
  inputs: z.unknown().optional(),
  state: z.record(z.string(), z.unknown()).optional(),
});
export type ControlSpec = z.infer<typeof controlSchema>;

/** A named screen condition, in CSS pixels; an aspect is width over height. */
export const screenSchema = z.strictObject({
  minWidth: z.number().nonnegative().optional(),
  maxWidth: z.number().nonnegative().optional(),
  minHeight: z.number().nonnegative().optional(),
  maxHeight: z.number().nonnegative().optional(),
  minAspect: z.number().positive().optional(),
  maxAspect: z.number().positive().optional(),
});
export type ScreenSpec = z.infer<typeof screenSchema>;

const placeSideSchema = z.enum(['start', 'center', 'end']);

/** How a region places, sizes and stacks what it holds. */
export const regionSettingsSchema = z.strictObject({
  fit: z.enum(['none', 'fill', 'contain', 'width', 'height']).optional(),
  width: z.number().positive().optional(),
  keepWidth: z.boolean().optional(),
  height: z.number().positive().optional(),
  zoom: z.tuple([z.number().positive(), z.number().positive()]).optional(),
  align: placeSideSchema.optional(),
  valign: placeSideSchema.optional(),
  maxWidth: z.number().positive().optional(),
  over: z.union([workflowKeySchema, z.array(workflowKeySchema)]).optional(),
  regions: z.array(workflowKeySchema).optional(),
  flow: z.enum(['row', 'column']).optional(),
  grow: workflowKeySchema.optional(),
  shrink: workflowKeySchema.optional(),
  overflow: z.literal('wheel').optional(),
});
export type RegionSettings = z.infer<typeof regionSettingsSchema>;

/** What a region holds: a placeholder, a reference to one, a list of them, or nothing. */
const placementSchema = z.union([keyOrReferenceSchema, z.array(keyOrReferenceSchema), z.null()]);
const placeSchema = z.record(workflowKeySchema, placementSchema);

/** A grid track: a CSS size, or a share of the room the other tracks leave, in proportion to a region's own length. */
const trackSchema = z.union([z.string().min(1), z.strictObject({ share: workflowKeySchema })]);

/** One concrete layout, chosen by its screen condition. */
export const layoutVariantSchema = z.strictObject({
  when: workflowKeySchema.optional(),
  columns: z.array(trackSchema).min(1),
  rows: z.array(trackSchema).min(1),
  areas: z.array(z.string().min(1)).min(1),
  regions: z.record(workflowKeySchema, regionSettingsSchema).optional(),
});

/** A named layout: its default placements, its region settings and its concrete variants. */
export const layoutSchema = z.strictObject({
  place: placeSchema.optional(),
  regions: z.record(workflowKeySchema, regionSettingsSchema).optional(),
  variants: z.array(layoutVariantSchema).min(1),
});
export type LayoutSpec = z.infer<typeof layoutSchema>;

/** Where a page's answers are given and judged: the placeholder, the accepted answers, or one entry per answer point. */
const sceneAnswerSchema = z.strictObject({
  control: keyOrReferenceSchema,
  accept: z.unknown().optional(),
  points: z.unknown().optional(),
});

/** A named scene. */
export const sceneSchema = z.strictObject({
  title: z.string().optional(),
  layout: workflowKeySchema,
  place: placeSchema.optional(),
  state: z.record(workflowKeySchema, z.unknown()).optional(),
  enter: z.record(workflowKeySchema, motionSchema).optional(),
  exit: z.record(workflowKeySchema, motionSchema).optional(),
  leave: z.array(stepSchema).optional(),
  forward: z.literal('done').optional(),
  end: z.literal('go').optional(),
  when: conditionSchema.optional(),
  params: z
    .record(
      workflowKeySchema,
      z.strictObject({ default: z.unknown(), note: z.string().optional() }),
    )
    .optional(),
  steps: z.array(stepSchema).optional(),
  answer: sceneAnswerSchema.optional(),
});
export type SceneSpec = z.infer<typeof sceneSchema>;

/** `workflows/<name>.yaml`: a script with formal parameters. */
export const workflowFileSchema = z.strictObject({
  summary: z.string().min(1),
  grades: z.strictObject({ from: gradeIdSchema, to: gradeIdSchema }),
  params: z.record(workflowKeySchema, paramSpecSchema),
  controls: z.record(workflowKeySchema, controlSchema),
  screens: z.record(workflowKeySchema, screenSchema).optional(),
  layouts: z.record(workflowKeySchema, layoutSchema),
  scenes: z.record(workflowKeySchema, sceneSchema),
  sequence: z.array(sequenceEntrySchema).min(1),
});
export type WorkflowFile = z.infer<typeof workflowFileSchema>;

/**
 * `books/<book id>/items/<name>/item.yaml`: the workflow and theme an item
 * uses, the component on each placeholder where it is not the workflow's
 * default, and the actual parameters.
 */
export const itemFileSchema = z.strictObject({
  workflow: contentNameSchema,
  theme: contentNameSchema,
  components: z.record(workflowKeySchema, contentNameSchema).optional(),
  params: z.record(workflowKeySchema, z.unknown()).optional(),
});
export type ItemFile = z.infer<typeof itemFileSchema>;

/**
 * `books/<book id>/book.yaml`: the units in the book's order, each one
 * lecture and its practices (with optional `free`, defaulting to `true`
 * when omitted), and the book's shared files, each under a name items
 * refer to with `{ shared: <name>.<path> }`.
 */
export const bookFileSchema = z.strictObject({
  units: z
    .array(
      z.strictObject({
        lecture: contentNameSchema,
        practices: z.array(contentNameSchema),
        free: z.boolean().optional(),
      }),
    )
    .min(1),
  shared: z.record(workflowKeySchema, folderPathSchema).optional(),
});
export type BookFile = z.infer<typeof bookFileSchema>;

const themeConstantsShape = Object.fromEntries(
  THEME_CONSTANT_NAMES.map((name) => [name, z.string().min(1)]),
) as Record<ThemeConstantName, z.ZodString>;

/** `themes/<name>.yaml`: a value for every theme constant, and nothing else. */
export const themeFileSchema = z.strictObject({
  summary: z.string().optional(),
  constants: z.strictObject(themeConstantsShape),
});
export type ThemeFile = z.infer<typeof themeFileSchema>;

/**
 * A component's `component.json`: the components it uses (`needs`), the
 * interfaces it implements, its scripts and stylesheets in loading order
 * (paths inside its own folder), and a credit line where what it uses asks
 * for one.
 */
export const componentManifestSchema = z.strictObject({
  needs: z.array(contentNameSchema),
  implements: z.array(contentNameSchema),
  scripts: z.array(folderPathSchema),
  styles: z.array(folderPathSchema),
  credit: z.string().min(1).optional(),
});
export type ComponentManifest = z.infer<typeof componentManifestSchema>;

/** A versioned component folder prefix under the components root, e.g. `v/a1b2c3d4e5f6/`. */
const COMPONENT_VERSION_PREFIX_PATTERN = /^v\/[a-f0-9]{8,64}\/$/;

/** One component entry inside the build-generated `manifests.json` index. */
export const componentManifestEntrySchema = z.strictObject({
  category: contentNameSchema,
  ...componentManifestSchema.shape,
});
export type ComponentManifestEntry = z.infer<typeof componentManifestEntrySchema>;

/**
 * `components/manifests.json`: the build-generated index combining the
 * versioned static folder prefix (`v/<hash>/`) with every published
 * component's category and manifest so the registry loads metadata in one
 * request.
 */
export const componentManifestsIndexSchema = z.strictObject({
  version: z.string().regex(COMPONENT_VERSION_PREFIX_PATTERN),
  components: z.record(contentNameSchema, componentManifestEntrySchema),
});
export type ComponentManifestsIndex = z.infer<typeof componentManifestsIndexSchema>;

/** `components/catalog.json`: the components of each category; a component belongs to one category only. */
export const componentCatalogSchema = z
  .record(contentNameSchema, z.array(contentNameSchema))
  .superRefine((catalog, context) => {
    const seen = new Set<string>();
    for (const [category, names] of Object.entries(catalog)) {
      names.forEach((name, index) => {
        if (seen.has(name)) {
          context.addIssue({ code: 'custom', message: 'duplicate', path: [category, index] });
        }
        seen.add(name);
      });
    }
  });
export type ComponentCatalog = z.infer<typeof componentCatalogSchema>;
