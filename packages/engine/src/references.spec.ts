import { describe, expect, it } from 'vitest';
import {
  isReference,
  namesOf,
  resolve,
  resolveInputs,
  valueAt,
  valueOf,
  walk,
  type Scope,
} from './references.js';

const params = {
  parts: [{ lines: { 'measure.unit': '一拍', measure: '小节' }, tag: '(a)' }],
  title: '数一数',
};

/** The item's parameters by their paths, a `for` name bound to an element, and names that are not parameters. */
const scope: Scope = {
  parts: { value: params.parts, path: 'parts' },
  title: { value: params.title, path: 'title' },
  part: { value: params.parts[0], path: 'parts.0' },
  on: { value: 'blank', path: null },
  empty: { value: { nothing: null }, path: null },
};

describe('isReference', () => {
  it('is a string that starts with $', () => {
    expect(isReference('$part')).toBe(true);
    expect(isReference('part')).toBe(false);
    expect(isReference(3)).toBe(false);
  });
});

describe('namesOf', () => {
  it('splits a reference into its name and its path', () => {
    expect(namesOf('$part.lines.read')).toEqual({ name: 'part', path: ['lines', 'read'] });
    expect(namesOf('$title')).toEqual({ name: 'title', path: [] });
  });
});

describe('walk', () => {
  it('takes the longest key a map holds, dots in keys included', () => {
    expect(walk(params, ['parts', '0', 'lines', 'measure', 'unit'])).toEqual({
      value: '一拍',
      path: 'parts.0.lines.measure.unit',
    });
    expect(walk(params, ['parts', '0', 'lines', 'measure'])).toEqual({
      value: '小节',
      path: 'parts.0.lines.measure',
    });
  });

  it('leads nowhere past a value that holds nothing', () => {
    expect(walk(params, ['title', 'length']).value).toBeUndefined();
    expect(walk(params, ['missing', 'x'])).toEqual({ value: undefined, path: 'missing.x' });
  });

  it('never takes what an object inherits', () => {
    expect(walk({}, ['constructor']).value).toBeUndefined();
    expect(walk({}, ['toString']).value).toBeUndefined();
  });
});

describe('valueAt', () => {
  it('is the value at a dotted path, the root at an empty one', () => {
    expect(valueAt(params, 'parts.0.tag')).toBe('(a)');
    expect(valueAt(params, '')).toBe(params);
  });
});

describe('resolve', () => {
  it('gives a parameter with its path', () => {
    expect(resolve('$title', scope)).toEqual({ value: '数一数', path: 'title' });
  });

  it('carries a for name’s path into the parameters', () => {
    expect(resolve('$part.lines.measure.unit', scope)).toEqual({
      value: '一拍',
      path: 'parts.0.lines.measure.unit',
    });
    expect(resolve('$part', scope)).toEqual({ value: params.parts[0], path: 'parts.0' });
  });

  it('gives no path for a value that is not a parameter', () => {
    expect(resolve('$on', scope)).toEqual({ value: 'blank', path: null });
  });

  it('names nothing for a name not bound or a path that leads nowhere', () => {
    expect(resolve('$missing', scope).value).toBeUndefined();
    expect(resolve('$constructor', scope).value).toBeUndefined();
    expect(resolve('$part.lines.read', scope).value).toBeUndefined();
  });

  it('gives a constant as itself', () => {
    expect(resolve('read', scope)).toEqual({ value: 'read', path: null });
    expect(resolve(null, scope)).toEqual({ value: null, path: null });
  });
});

describe('valueOf', () => {
  it('is the value a reference names, or the value itself', () => {
    expect(valueOf('$part.tag', scope)).toBe('(a)');
    expect(valueOf(2, scope)).toBe(2);
  });
});

describe('resolveInputs', () => {
  it('resolves each field, keeps constants and leaves out fields that name nothing', () => {
    expect(resolveInputs({ title: '$title', short: true, gloss: '$part.gloss' }, scope)).toEqual({
      value: { title: '数一数', short: true },
      absent: false,
    });
  });

  it('is absent when every reference names nothing', () => {
    expect(resolveInputs({ a: '$missing', b: '$part.none', short: true }, scope)).toEqual({
      value: { short: true },
      absent: true,
    });
  });

  it('is never absent without references', () => {
    expect(resolveInputs({ short: true }, scope).absent).toBe(false);
    expect(resolveInputs(undefined, scope)).toEqual({ value: {}, absent: false });
  });

  it('takes the whole inputs from one reference', () => {
    expect(resolveInputs('$part.lines', scope)).toEqual({
      value: params.parts[0]?.lines,
      absent: false,
    });
    expect(resolveInputs('$missing', scope)).toEqual({ value: {}, absent: true });
    expect(resolveInputs('$empty.nothing', scope)).toEqual({ value: {}, absent: false });
  });
});
