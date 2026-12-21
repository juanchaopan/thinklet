import * as z from 'zod';

// The inputs of the music components drawn on the stage: a score drawn
// from ABC notation and a piano keyboard, as a placeholder's inputs give
// them once their references are resolved. The piano that sounds them is
// never placed on the stage and names none.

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
  playable: z.boolean().optional(),
  compact: z.boolean().optional(),
  short: z.boolean().optional(),
  caption: z.string().optional(),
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

/** A key of the keyboard as a written pitch or a MIDI number. */
const keySchema = z.union([z.string().regex(PITCH), z.number().int().min(0).max(127)]);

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

/** Each music component's inputs, by the component's name. */
export const MUSIC_INPUTS = {
  score: scoreInputsSchema,
  keyboard: keyboardInputsSchema,
} as const satisfies Readonly<Record<string, z.ZodType>>;
