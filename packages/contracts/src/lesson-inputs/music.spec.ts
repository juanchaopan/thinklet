import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { LESSON_INPUTS, lessonInputsSchema } from './index.js';
import { keyboardInputsSchema, MUSIC_INPUTS, scoreInputsSchema } from './music.js';

/** Whether a schema accepts a value. */
function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

describe('the music components’ inputs', () => {
  it('names every music component drawn on the stage', () => {
    expect(Object.keys(MUSIC_INPUTS).sort()).toEqual(['keyboard', 'score']);
    expect(lessonInputsSchema('score')).toBe(scoreInputsSchema);
    expect(LESSON_INPUTS['keyboard']).toBe(keyboardInputsSchema);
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
});
