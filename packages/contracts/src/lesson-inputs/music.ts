import * as z from 'zod';

// The inputs of the music components drawn on the stage: a score drawn
// from ABC notation, a piano keyboard, a bar of rhythm over a ruler of
// beats, a short stave to write a note on, a scale ladder, a note contour,
// a circle of fifths and an orchestra map, as a placeholder's inputs give
// them once their references are resolved. The piano that sounds them is
// never placed on the stage and names none.

/** Whether every id in a list is different. */
const distinct = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

/** Display options shared by playable music tools. */
const displayOptions = {
  playable: z.boolean().optional(),
  compact: z.boolean().optional(),
  caption: z.string().optional(),
};

/** A label as an item writes it: words or a number. */
const labelSchema = z.union([z.string(), z.number()]);

/** A bar as the music numbers it, from 1. */
const barSchema = z.number().int().positive();

/** A chord of a bar, counted from 0: every note of every voice that starts at one moment. */
const chordSchema = z.number().int().nonnegative();

/** One chord of the music: its bar and its place in the bar. */
const chordPlaceSchema = z.strictObject({ bar: barSchema, chord: chordSchema });

/**
 * A bracket printed with the music, as an exam paper marks where an answer
 * goes: under all of a bar's notes, over one chord of a bar, or over the
 * chords from one to another; its label, and whether it hangs over the
 * top staff rather than under the bottom one.
 */
export const scoreBracketSchema = z.union([
  z.strictObject({
    bar: barSchema,
    chord: chordSchema.optional(),
    label: labelSchema.optional(),
    above: z.boolean().optional(),
  }),
  z.strictObject({
    from: chordPlaceSchema,
    to: chordPlaceSchema,
    label: labelSchema.optional(),
    above: z.boolean().optional(),
  }),
]);
export type ScoreBracket = z.infer<typeof scoreBracketSchema>;

/**
 * The score: its music in ABC notation, whether a lecture shows a button
 * that plays it, whether it is drawn small, whether it is a bar or two
 * looked at on their own (short), the words under it, the brackets printed
 * with it, and whether each line's first bar number is printed.
 */
export const scoreInputsSchema = z.strictObject({
  abc: z.string().min(1),
  ...displayOptions,
  short: z.boolean().optional(),
  brackets: z.array(scoreBracketSchema).optional(),
  barNumbers: z.boolean().optional(),
});
export type ScoreInputs = z.infer<typeof scoreInputsSchema>;

/** A pitch as the paper writes it, with its octave: A2, E♭3, F♯4, B𝄫2, C𝄪5, and Eb3, F#4, Fx4 too. */
const PITCH = /^([A-G])(𝄫|𝄪|♯|♭|♮|##|bb|#|b|x)?(-?\d+)$/u;

const LETTERS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const SHIFTS: Readonly<Record<string, number>> = {
  '𝄫': -2,
  bb: -2,
  '♭': -1,
  b: -1,
  '♮': 0,
  '♯': 1,
  '#': 1,
  '𝄪': 2,
  '##': 2,
  x: 2,
};

/** A pitch written as the paper writes it. */
const pitchSchema = z.string().regex(PITCH);

/** A key of the keyboard as a written pitch or a MIDI number. */
const keySchema = z.union([pitchSchema, z.number().int().min(0).max(127)]);

/** The MIDI number of a key as the inputs give it. */
function midiOf(key: string | number): number {
  if (typeof key === 'number') return key;
  const [, letter = 'C', sign = '', octave = '0'] = PITCH.exec(key) ?? [];
  return 12 * (Number(octave) + 1) + (LETTERS[letter] ?? 0) + (SHIFTS[sign] ?? 0);
}

/**
 * The keyboard: its lowest and highest keys, which white keys carry their
 * letter (none, every C, or all), whether it is drawn small, and the words
 * under it.
 */
export const keyboardInputsSchema = z
  .strictObject({
    from: keySchema.optional(),
    to: keySchema.optional(),
    names: z.enum(['none', 'C', 'all']).optional(),
    compact: z.boolean().optional(),
    caption: z.string().optional(),
  })
  .refine(
    (inputs) =>
      inputs.from === undefined ||
      inputs.to === undefined ||
      midiOf(inputs.from) < midiOf(inputs.to),
    { message: 'the lowest key is below the highest', path: ['to'] },
  );
export type KeyboardInputs = z.infer<typeof keyboardInputsSchema>;

/** A meter: '?' for one still to find, common time, cut time, or a number over a note value. */
const meterSchema = z.string().regex(/^(\?|C\|?|¢|[1-9]\d*\/(1|2|4|8|16|32|64))$/u);

/**
 * The beat grid: one bar of rhythm in ABC notation, its meter, how its
 * beats group (in units of the meter's lower number, as 2, 2, 3 for a
 * seven), the tempo it plays at in crotchets a minute, whether a lecture
 * shows a button that plays it, the words under it, and whether it is
 * drawn small.
 */
export const beatGridInputsSchema = z.strictObject({
  abc: z.string().min(1),
  meter: meterSchema.optional(),
  group: z.array(z.number().int().positive()).min(1).optional(),
  tempo: z.number().positive().optional(),
  ...displayOptions,
});
export type BeatGridInputs = z.infer<typeof beatGridInputsSchema>;

/** A clef supported on staves drawn by the music tools. */
const clefSchema = z.enum(['treble', 'bass', 'alto', 'tenor']);

/** A column of the note place: a printed note, or a place to write one, with words under it. */
const notePlaceColumnSchema = z.union([
  z.strictObject({ given: pitchSchema, id: z.string().min(1).optional() }),
  z.strictObject({ id: z.string().min(1), under: z.string().optional() }),
]);

/**
 * The note place: its clef, its key as ABC writes it, its columns, the
 * small question's number in its corner, the words under the stave, the
 * lowest and highest notes that may be written, and the accidentals its
 * keys offer.
 */
export const notePlaceInputsSchema = z
  .strictObject({
    clef: clefSchema.optional(),
    key: z.string().min(1).optional(),
    columns: z.array(notePlaceColumnSchema).min(1),
    tag: z.string().optional(),
    name: z.string().optional(),
    range: z.tuple([pitchSchema, pitchSchema]).optional(),
    accidentals: z
      .array(z.enum(['dblflat', 'flat', 'natural', 'sharp', 'dblsharp']))
      .min(1)
      .optional(),
  })
  .refine(
    (inputs) => inputs.range === undefined || midiOf(inputs.range[0]) < midiOf(inputs.range[1]),
    { message: 'the lowest note is below the highest', path: ['range'] },
  );
export type NotePlaceInputs = z.infer<typeof notePlaceInputsSchema>;

/** A scale's tonic by letter and at most one sharp or flat, as C, Eb, F#, G♯ or B♭. */
const tonicSchema = z.string().regex(/^[A-G](♯|♭|#|b)?$/u);

/** A scale degree, counted from 1 for the tonic. */
const degreeSchema = z.number().int().positive();

/** Degrees hidden from the start: a list of degrees, or every rung. */
const scaleMaskDegreesSchema = z.union([z.literal('all'), z.array(degreeSchema)]);

/** Which names on the scale ladder start hidden. */
const scaleLadderMaskSchema = z.strictObject({
  name: scaleMaskDegreesSchema.optional(),
  numeral: scaleMaskDegreesSchema.optional(),
  technical: scaleMaskDegreesSchema.optional(),
});

/** Words naming the three notes of a voiced chord beside its column. */
const chordRoleWordsSchema = z.strictObject({
  root: z.string().optional(),
  third: z.string().optional(),
  fifth: z.string().optional(),
});

/**
 * The scale ladder: its tonic and scale form, the range of degrees drawn,
 * the degrees whose triads stand as columns beside it, the words for a
 * chord's notes, which names start hidden, whether a lecture shows a button
 * that plays it, whether it is drawn small, and the words under it.
 */
export const scaleLadderInputsSchema = z
  .strictObject({
    tonic: tonicSchema.optional(),
    scale: z.enum(['major', 'natural minor', 'harmonic minor', 'melodic minor']).optional(),
    from: degreeSchema.optional(),
    to: degreeSchema.optional(),
    chords: z.array(degreeSchema).optional(),
    words: chordRoleWordsSchema.optional(),
    mask: scaleLadderMaskSchema.optional(),
    ...displayOptions,
  })
  .refine((inputs) => (inputs.from ?? 1) <= (inputs.to ?? 8), {
    message: 'the lowest degree is not above the highest',
    path: ['to'],
  });
export type ScaleLadderInputs = z.infer<typeof scaleLadderInputsSchema>;

/** One note on the contour: its written pitch and its length in crotchets. */
const contourNoteSchema = z.strictObject({
  pitch: pitchSchema,
  len: z.number().positive(),
});

/** One shape laid under the contour: its name and [step, length] pairs from the reference row. */
const contourShapeSchema = z.strictObject({
  name: z.string().optional(),
  steps: z.array(z.tuple([z.number().int(), z.number().positive()])).min(1),
});

/**
 * The contour: its notes in time, the reference pitch whose row is dashed,
 * the shapes that may be laid under it, the grid spacing in crotchets, and
 * the seconds a crotchet lasts when the notes are heard.
 */
export const contourInputsSchema = z.strictObject({
  notes: z.array(contourNoteSchema).min(1),
  main: pitchSchema.optional(),
  shapes: z.record(z.string().min(1), contourShapeSchema).optional(),
  grid: z.number().nonnegative().optional(),
  tempo: z.number().positive().optional(),
});
export type ContourInputs = z.infer<typeof contourInputsSchema>;

/** Canonical key ids on the circle of fifths, up to seven sharps and flats. */
const DIAL_KEYS = new Set([
  'Cb',
  'Gb',
  'Db',
  'Ab',
  'Eb',
  'Bb',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F#',
  'C#',
  'ab',
  'eb',
  'bb',
  'f',
  'c',
  'g',
  'd',
  'a',
  'e',
  'b',
  'f#',
  'c#',
  'g#',
  'd#',
  'a#',
]);

/** Keys with seven accidentals, shown only when the dial's span is 7. */
const SEVEN_ACCIDENTAL_KEYS = new Set(['Cb', 'C#', 'ab', 'a#']);

/** Separates an optional major/minor/m suffix from a written key name. */
function splitKeyMode(raw: string): { stem: string; minor: boolean | null } {
  const trimmed = raw.trim();
  const word = /\s*(major|minor)$/i.exec(trimmed);
  if (word !== null) {
    return {
      stem: trimmed.slice(0, word.index),
      minor: word[1].toLowerCase() === 'minor',
    };
  }
  if (trimmed.length > 1 && trimmed.endsWith('m')) {
    return { stem: trimmed.slice(0, -1), minor: true };
  }
  return { stem: trimmed, minor: null };
}

/** Turns a written key name into its canonical id on the circle of fifths, or null if unreadable. */
function dialKeyId(raw: string): string | null {
  const { stem, minor } = splitKeyMode(raw);
  const match = /^([A-Ga-g])(♯|♭|#|b|)$/u.exec(stem);
  if (match === null) return null;
  const letter = match[1];
  const sign = match[2].replace('♯', '#').replace('♭', 'b');
  const isMinor = minor ?? letter !== letter.toUpperCase();
  const id = `${isMinor ? letter.toLowerCase() : letter.toUpperCase()}${sign}`;
  return DIAL_KEYS.has(id) ? id : null;
}

/** A key name on the circle of fifths, as 'Eb', 'E♭ major', 'c#', 'G♯ minor' or 'Cm'. */
const dialKeySchema = z.string().refine((value) => dialKeyId(value) !== null, {
  message: 'a key name on the circle of fifths',
});

/** Words the circle of fifths writes for its legend and the count under its hub stave. */
const circleOfFifthsWordsSchema = z.strictObject({
  major: z.string().optional(),
  minor: z.string().optional(),
  none: z.string().optional(),
  sharps: z.string().optional(),
  flats: z.string().optional(),
});

/**
 * The circle of fifths: the starting key, how many sharps and flats the
 * dial spans (6 or 7), the hub stave's clef, localized legend and count
 * words, whether a lecture shows a play button, whether it is drawn small,
 * and the words under it.
 */
export const circleOfFifthsInputsSchema = z
  .strictObject({
    key: dialKeySchema.optional(),
    span: z.union([z.literal(6), z.literal(7)]).optional(),
    clef: clefSchema.optional(),
    words: circleOfFifthsWordsSchema.optional(),
    ...displayOptions,
  })
  .refine(
    (inputs) => {
      if (inputs.key === undefined) return true;
      const id = dialKeyId(inputs.key);
      return id !== null && (inputs.span === 7 || !SEVEN_ACCIDENTAL_KEYS.has(id));
    },
    { message: 'the key fits within the dial span', path: ['key'] },
  );
export type CircleOfFifthsInputs = z.infer<typeof circleOfFifthsInputsSchema>;

/** One seat on the orchestra map: its id and the name printed on it. */
export const orchestraSeatSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().optional(),
});
export type OrchestraSeat = z.infer<typeof orchestraSeatSchema>;

/** One group of seats within a row, with an optional heading drawn over its middle. */
export const orchestraGroupSchema = z.strictObject({
  name: z.string().optional(),
  seats: z.array(orchestraSeatSchema).min(1),
});
export type OrchestraGroup = z.infer<typeof orchestraGroupSchema>;

/** One arc row on the orchestra map, front row first. */
export const orchestraRowSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().optional(),
  groups: z.array(orchestraGroupSchema).min(1),
});
export type OrchestraRow = z.infer<typeof orchestraRowSchema>;

/** Words the orchestra map writes at the arrow ends and under the podium. */
const orchestraWordsSchema = z.strictObject({
  from: z.string().optional(),
  to: z.string().optional(),
  podium: z.string().optional(),
});

/**
 * The orchestra map: its rows of grouped seats (front row first) and the
 * words at the arrow ends and under the podium. Every row and every seat
 * has an id of its own.
 */
export const orchestraInputsSchema = z
  .strictObject({
    rows: z.array(orchestraRowSchema).min(1),
    words: orchestraWordsSchema.optional(),
  })
  .refine((inputs) => distinct(inputs.rows.map((row) => row.id)), {
    message: 'every row has an id of its own',
    path: ['rows'],
  })
  .refine(
    (inputs) =>
      distinct(
        inputs.rows.flatMap((row) =>
          row.groups.flatMap((group) => group.seats.map((seat) => seat.id)),
        ),
      ),
    { message: 'every seat has an id of its own', path: ['rows'] },
  );
export type OrchestraInputs = z.infer<typeof orchestraInputsSchema>;

/** Each music component's inputs, by the component's name. */
export const MUSIC_INPUTS = {
  score: scoreInputsSchema,
  keyboard: keyboardInputsSchema,
  'beat-grid': beatGridInputsSchema,
  'note-place': notePlaceInputsSchema,
  'scale-ladder': scaleLadderInputsSchema,
  contour: contourInputsSchema,
  'circle-of-fifths': circleOfFifthsInputsSchema,
  orchestra: orchestraInputsSchema,
} as const satisfies Readonly<Record<string, z.ZodType>>;
