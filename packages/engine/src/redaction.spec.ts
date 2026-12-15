import type { ParamDeclarations } from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import { answerPages, answerParams } from './fixtures/answer-pages.js';
import { checkParams, valuesOfType } from './params.js';
import { BACKEND_ONLY_TYPE, redactItem, redactParams, relaxDeclarations } from './redaction.js';

const declarations = answerPages.params;

describe('redactParams', () => {
  it('leaves no value only the backend sees in a practice (AC4)', () => {
    const redacted = redactParams(declarations, answerParams);
    expect(valuesOfType(declarations, answerParams, BACKEND_ONLY_TYPE)).not.toEqual({});
    expect(valuesOfType(declarations, redacted, BACKEND_ONLY_TYPE)).toEqual({});
    expect(JSON.stringify(redacted)).not.toMatch(/tick|cross|"answer"/);
  });

  it('keeps every other value, and does not change the parameters it is given', () => {
    const before = structuredClone(answerParams);
    expect(redactParams(declarations, answerParams)).toEqual({
      title: '选一选',
      parts: [
        { tag: '(a)', sheet: 'one-two', options: { choices: ['A', 'B'] } },
        { tag: '(b)', options: { boxes: 3 }, points: [{ item: 0 }, { item: 1 }, {}] },
      ],
    });
    expect(answerParams).toEqual(before);
  });

  it('removes answers at the top, in a map of answers, and keeps fields it does not know', () => {
    const own: ParamDeclarations = {
      key: { type: 'answers' },
      keys: { type: 'map', of: 'answers' },
      words: { type: 'map', of: 'text' },
      loose: {},
    };
    const params = { key: ['1'], keys: { a: ['2'] }, words: { a: '甲' }, loose: 1, extra: 2 };
    expect(redactParams(own, params)).toEqual({
      keys: {},
      words: { a: '甲' },
      loose: 1,
      extra: 2,
    });
  });
});

describe('redactItem', () => {
  it('redacts the item’s parameters and keeps the rest of it', () => {
    const item = { workflow: 'answer-pages', theme: 'plain', params: answerParams };
    const redacted = redactItem(declarations, item);
    expect(redacted.workflow).toBe('answer-pages');
    expect(valuesOfType(declarations, redacted.params ?? {}, BACKEND_ONLY_TYPE)).toEqual({});
    expect(redactItem(declarations, { workflow: 'w', theme: 't' })).toEqual({
      workflow: 'w',
      theme: 't',
    });
  });
});

describe('relaxDeclarations', () => {
  it('lets a practice without its answers pass the parameter check', () => {
    const redacted = redactParams(declarations, answerParams);
    expect(checkParams(declarations, redacted)).toEqual([
      '缺少必填的参数 parts.1.points.0.answer',
      '缺少必填的参数 parts.1.points.1.answer',
      '缺少必填的参数 parts.1.points.2.answer',
    ]);
    expect(checkParams(relaxDeclarations(declarations), redacted)).toEqual([]);
  });
});
