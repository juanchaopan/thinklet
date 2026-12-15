import { describe, expect, it } from 'vitest';
import { holds } from './conditions.js';
import type { Scope } from './references.js';

const scope: Scope = {
  part: { value: { kind: 'term', count: 2, done: false, options: null }, path: 'parts.0' },
};

describe('holds', () => {
  it('holds with no condition', () => {
    expect(holds(undefined, scope)).toBe(true);
    expect(holds({}, scope)).toBe(true);
  });

  it('compares a reference with one value', () => {
    expect(holds({ '$part.kind': 'term' }, scope)).toBe(true);
    expect(holds({ '$part.kind': 'word' }, scope)).toBe(false);
    expect(holds({ '$part.done': false }, scope)).toBe(true);
    expect(holds({ '$part.count': '2' }, scope)).toBe(false);
  });

  it('takes any of several values', () => {
    expect(holds({ '$part.kind': ['word', 'term'] }, scope)).toBe(true);
    expect(holds({ '$part.kind': ['word', 'rule'] }, scope)).toBe(false);
  });

  it('asks with `has` whether a value is given, null counting as given', () => {
    expect(holds({ has: '$part.kind' }, scope)).toBe(true);
    expect(holds({ has: '$part.options' }, scope)).toBe(true);
    expect(holds({ has: '$part.blank' }, scope)).toBe(false);
    expect(holds({ has: '$other' }, scope)).toBe(false);
  });

  it('needs every field to hold', () => {
    expect(holds({ '$part.kind': 'term', has: '$part.blank' }, scope)).toBe(false);
    expect(holds({ '$part.kind': 'term', '$part.count': [1, 2] }, scope)).toBe(true);
  });
});
