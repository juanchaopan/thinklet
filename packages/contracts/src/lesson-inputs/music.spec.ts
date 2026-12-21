import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { LESSON_INPUTS, lessonInputsSchema } from './index.js';
import {
  beatGridInputsSchema,
  keyboardInputsSchema,
  MUSIC_INPUTS,
  notePlaceInputsSchema,
  scoreInputsSchema,
} from './music.js';

/** Whether a schema accepts a value. */
function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

describe('the music components’ inputs', () => {
  it('names every music component drawn on the stage', () => {
    expect(Object.keys(MUSIC_INPUTS).sort()).toEqual([
      'beat-grid',
      'keyboard',
      'note-place',
      'score',
    ]);
    expect(lessonInputsSchema('score')).toBe(scoreInputsSchema);
    expect(LESSON_INPUTS['keyboard']).toBe(keyboardInputsSchema);
    expect(lessonInputsSchema('beat-grid')).toBe(beatGridInputsSchema);
    expect(LESSON_INPUTS['note-place']).toBe(notePlaceInputsSchema);
  });

  it('takes a score’s music, how it is drawn and the brackets printed with it', () => {
    expect(
      accepts(scoreInputsSchema, {
        abc: 'X:1\nM:3/4\nL:1/8\nK:D\nd2 c2 B2 | A6 |]',
        playable: true,
        compact: false,
        short: true,
        caption: '一段旋律',
        barNumbers: true,
        brackets: [
          { bar: 1, label: 1 },
          { bar: 2, chord: 0, label: 'A', above: true },
          { from: { bar: 1, chord: 2 }, to: { bar: 2, chord: 0 }, label: '(a)', above: true },
        ],
      }),
    ).toBe(true);
    expect(accepts(scoreInputsSchema, { abc: 'K:C\nC' })).toBe(true);
  });

  it('refuses a score without music, and brackets that name no bar or chord', () => {
    expect(accepts(scoreInputsSchema, {})).toBe(false);
    expect(accepts(scoreInputsSchema, { abc: '' })).toBe(false);
    expect(accepts(scoreInputsSchema, { abc: 'K:C\nC', brackets: [{ bar: 0 }] })).toBe(false);
    expect(accepts(scoreInputsSchema, { abc: 'K:C\nC', brackets: [{ label: 'A' }] })).toBe(false);
    expect(accepts(scoreInputsSchema, { abc: 'K:C\nC', brackets: [{ bar: 1, chord: -1 }] })).toBe(
      false,
    );
    expect(
      accepts(scoreInputsSchema, { abc: 'K:C\nC', brackets: [{ from: { bar: 1, chord: 0 } }] }),
    ).toBe(false);
    expect(accepts(scoreInputsSchema, { abc: 'K:C\nC', tempo: 80 })).toBe(false);
  });

  it('takes a keyboard’s keys written as the paper writes them, or as MIDI numbers', () => {
    expect(accepts(keyboardInputsSchema, { from: 'C3', to: 'B5', names: 'C' })).toBe(true);
    expect(accepts(keyboardInputsSchema, { from: 'E♭3', to: 'F♯4', names: 'all' })).toBe(true);
    expect(accepts(keyboardInputsSchema, { from: 'Bb2', to: 'C𝄪3' })).toBe(true);
    expect(
      accepts(keyboardInputsSchema, { from: 48, to: 83, compact: true, caption: '键盘' }),
    ).toBe(true);
    expect(accepts(keyboardInputsSchema, {})).toBe(true);
  });

  it('refuses keys it cannot read, and a lowest key that is not below the highest', () => {
    expect(accepts(keyboardInputsSchema, { from: 'H3' })).toBe(false);
    expect(accepts(keyboardInputsSchema, { from: 'C' })).toBe(false);
    expect(accepts(keyboardInputsSchema, { to: 128 })).toBe(false);
    expect(accepts(keyboardInputsSchema, { names: 'some' })).toBe(false);
    expect(accepts(keyboardInputsSchema, { from: 'C5', to: 'B4' })).toBe(false);
    expect(accepts(keyboardInputsSchema, { from: 'B♯4', to: 'C5' })).toBe(false);
    expect(accepts(keyboardInputsSchema, { from: 'C𝄫4', to: 'A♯3' })).toBe(false);
  });

  it('takes a beat grid’s bar, its meter or one still to find, and how it plays and is drawn', () => {
    const abc = 'X:1\nL:1/16\nK:C\nc4 d2e2 f4 g4|';
    expect(accepts(beatGridInputsSchema, { abc, meter: '?' })).toBe(true);
    expect(
      accepts(beatGridInputsSchema, {
        abc,
        meter: '7/8',
        group: [3, 2, 2],
        tempo: 80,
        playable: true,
        caption: '一小节',
        compact: true,
      }),
    ).toBe(true);
    expect(accepts(beatGridInputsSchema, { abc, meter: 'C' })).toBe(true);
    expect(accepts(beatGridInputsSchema, { abc, meter: '¢' })).toBe(true);
    expect(accepts(beatGridInputsSchema, { abc })).toBe(true);
  });

  it('refuses a beat grid without a bar, and meters and groups it cannot read', () => {
    expect(accepts(beatGridInputsSchema, { meter: '4/4' })).toBe(false);
    expect(accepts(beatGridInputsSchema, { abc: '' })).toBe(false);
    expect(accepts(beatGridInputsSchema, { abc: 'K:C\nC', meter: '4/5' })).toBe(false);
    expect(accepts(beatGridInputsSchema, { abc: 'K:C\nC', meter: 'four' })).toBe(false);
    expect(accepts(beatGridInputsSchema, { abc: 'K:C\nC', group: [] })).toBe(false);
    expect(accepts(beatGridInputsSchema, { abc: 'K:C\nC', group: [0, 2] })).toBe(false);
    expect(accepts(beatGridInputsSchema, { abc: 'K:C\nC', tempo: 0 })).toBe(false);
  });

  it('takes a note place’s stave, its printed notes and places to write, its range and its keys', () => {
    expect(
      accepts(notePlaceInputsSchema, {
        tag: '(a)',
        clef: 'bass',
        key: 'Eb',
        columns: [{ given: 'D#3' }, { id: 'a', under: '上方' }],
        name: '小七度',
        range: ['C2', 'E4'],
        accidentals: ['flat', 'natural', 'sharp'],
      }),
    ).toBe(true);
    expect(
      accepts(notePlaceInputsSchema, {
        columns: [{ given: 'F♯4', id: 'start' }, { id: 'a' }, { id: 'b' }],
      }),
    ).toBe(true);
  });

  it('refuses a note place without columns, or with clefs, pitches and ranges it cannot read', () => {
    const one = [{ id: 'a' }];
    expect(accepts(notePlaceInputsSchema, {})).toBe(false);
    expect(accepts(notePlaceInputsSchema, { columns: [] })).toBe(false);
    expect(accepts(notePlaceInputsSchema, { columns: [{}] })).toBe(false);
    expect(accepts(notePlaceInputsSchema, { columns: [{ given: 'H3' }] })).toBe(false);
    expect(accepts(notePlaceInputsSchema, { columns: one, clef: 'soprano' })).toBe(false);
    expect(accepts(notePlaceInputsSchema, { columns: one, range: ['C5', 'C4'] })).toBe(false);
    expect(accepts(notePlaceInputsSchema, { columns: one, accidentals: ['quarter'] })).toBe(false);
  });
});
