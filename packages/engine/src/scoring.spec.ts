import { describe, expect, it } from 'vitest';
import { answerPages, answerParams } from './fixtures/answer-pages.js';
import { redactParams } from './redaction.js';
import {
  acceptedOfPoint,
  answerParts,
  firstCorrectOf,
  isAnswerGiven,
  matchesAccepted,
  pagePoints,
  parseAcceptedAnswers,
  pointsOf,
  scorePart,
  type AnswerPart,
} from './scoring.js';
import { expandSequence, itemScope } from './sequence.js';

const [single, row] = answerParts(answerPages, answerParams) as [AnswerPart, AnswerPart];

/** The pages of the test practice for some parameters. */
function pagesOf(params: Record<string, unknown>) {
  return expandSequence(answerPages, itemScope(answerPages, params, { name: '', book: [] })).scenes;
}

describe('answerParts', () => {
  it('finds each part by its tag with the answer points of its page', () => {
    expect(single).toEqual({ tag: '(a)', points: [{ id: '', item: null, accept: ['B', 'b'] }] });
    expect(row).toEqual({
      tag: '(b)',
      points: [
        { id: '0', item: 0, accept: ['tick'] },
        { id: '1', item: 1, accept: ['cross'] },
        { id: '2', item: 2, accept: ['3'] },
      ],
    });
  });

  it('takes a lone accepted answer, and gives a part with no answer no points', () => {
    const params = { title: 't', parts: [{ tag: '1', answer: 'C' }, { tag: '2' }] };
    expect(answerParts(answerPages, params)).toEqual([
      { tag: '1', points: [{ id: '', item: null, accept: ['C'] }] },
      { tag: '2', points: [] },
    ]);
  });

  it('ignores scenes before the first part', () => {
    const workflow = { ...answerPages, sequence: ['page', ...answerPages.sequence] };
    expect(answerParts(workflow, answerParams).map((part) => part.tag)).toEqual(['(a)', '(b)']);
  });

  it('names a point by its item, written as JSON when it is not plain', () => {
    const params = {
      title: 't',
      parts: [{ tag: '1', points: [{ item: { bar: 2 }, answer: ['x'] }] }],
    };
    expect(answerParts(answerPages, params)[0]?.points[0]?.id).toBe('{"bar":2}');
  });
});

describe('pagePoints', () => {
  it('finds the same points on a page whether or not its answers came with it', () => {
    const pages = pagesOf(answerParams);
    const redacted = pagesOf(redactParams(answerPages.params, answerParams));
    const plain = pages.map((page) => pointsOf(page).map(({ id, item }) => ({ id, item })));
    expect(redacted.map((page) => pagePoints(page))).toEqual(plain);
    expect(redacted.map((page) => pointsOf(page).length)).toEqual([0, 3]);
  });

  it('gives a page with no answer list its lone point, and a scene that is no page none', () => {
    const [page] = pagesOf({ title: 't', parts: [{ tag: '1' }] });
    if (page === undefined) throw new Error('No page');
    expect(pagePoints(page)).toEqual([{ id: '', item: null }]);
    expect(pagePoints({ ...page, scene: { ...page.scene, answer: undefined } })).toEqual([]);
  });
});

describe('scorePart', () => {
  it('is right when every point is right (AC8)', () => {
    expect(scorePart(row, { '0': 'tick', '1': 'cross', '2': 3 })).toEqual({
      result: 'right',
      points: [
        { id: '0', right: true, correct: 'tick' },
        { id: '1', right: true, correct: 'cross' },
        { id: '2', right: true, correct: '3' },
      ],
      unknown: [],
    });
  });

  it('is wrong when one point is wrong', () => {
    const score = scorePart(row, { '0': 'tick', '1': 'tick', '2': '3' });
    expect(score.result).toBe('wrong');
    expect(score.points.map((point) => point.right)).toEqual([true, false, true]);
  });

  it('is none when no point is answered, and an empty answer is no answer', () => {
    expect(scorePart(row, {}).result).toBe('none');
    expect(scorePart(single, { '': '' }).result).toBe('none');
    expect(scorePart(single, { '': null }).result).toBe('none');
  });

  it('is wrong when only some points are answered, even if those are right', () => {
    const score = scorePart(row, { '0': 'tick' });
    expect(score.result).toBe('wrong');
    expect(score.points[1]).toEqual({ id: '1', right: false, correct: 'cross' });
  });

  it('takes any of several accepted answers', () => {
    expect(scorePart(single, { '': 'B' }).result).toBe('right');
    expect(scorePart(single, { '': 'b' }).result).toBe('right');
    expect(scorePart(single, { '': 'A' }).result).toBe('wrong');
  });

  it('never takes an answer that is not plain text, a number or true or false', () => {
    expect(scorePart(single, { '': ['B'] }).result).toBe('wrong');
  });

  it('lists the answers to points that are not on the page (AC8)', () => {
    expect(scorePart(row, { '0': 'tick', '7': 'x', '': 'B' }).unknown).toEqual(['7', '']);
  });

  it('is none for a part with no points', () => {
    expect(scorePart({ tag: 'x', points: [] }, {})).toEqual({
      result: 'none',
      points: [],
      unknown: [],
    });
  });

  it('scores an unordered single-set point regardless of order or duplicate entries', () => {
    const [setPart] = answerParts(answerPages, {
      title: 't',
      parts: [{ tag: '(a)', answer: { set: ['11', '13', '11'] } }],
    }) as [AnswerPart];

    expect(setPart.points).toEqual([
      { id: '', item: null, accept: [], acceptSets: [['11', '13']] },
    ]);
    expect(scorePart(setPart, { '': ['11', '13'] })).toEqual({
      result: 'right',
      points: [{ id: '', right: true, correct: ['11', '13'] }],
      unknown: [],
    });
    expect(scorePart(setPart, { '': ['13', '11'] }).result).toBe('right');
    expect(scorePart(setPart, { '': ['13', '11', '13'] }).result).toBe('right');
    expect(scorePart(setPart, { '': [11, 13] }).result).toBe('right');
    expect(scorePart(setPart, { '': ['11'] })).toEqual({
      result: 'wrong',
      points: [{ id: '', right: false, correct: ['11', '13'] }],
      unknown: [],
    });
    expect(scorePart(setPart, { '': ['11', '13', '17'] }).result).toBe('wrong');
    expect(scorePart(setPart, { '': '11' }).result).toBe('wrong');
    expect(scorePart(setPart, { '': ['11', ''] }).result).toBe('wrong');
    expect(scorePart(setPart, { '': ['11', null] }).result).toBe('wrong');
    expect(scorePart(setPart, { '': [] })).toEqual({
      result: 'none',
      points: [{ id: '', right: false, correct: ['11', '13'] }],
      unknown: [],
    });
    expect(scorePart(setPart, { '': ['', null] }).result).toBe('none');
  });

  it('scores multiple equivalent unordered sets and returns the first set as correct', () => {
    const [setsPart] = answerParts(answerPages, {
      title: 't',
      parts: [
        {
          tag: '(a)',
          answer: {
            sets: [
              ['2', '6'],
              ['3', '4'],
            ],
          },
        },
      ],
    }) as [AnswerPart];

    const right = {
      result: 'right',
      points: [{ id: '', right: true, correct: ['2', '6'] }],
      unknown: [],
    };
    for (const submission of [
      ['6', '2'],
      ['4', '3'],
    ]) {
      expect(scorePart(setsPart, { '': submission })).toEqual(right);
    }
    expect(scorePart(setsPart, { '': ['2', '3'] })).toEqual({
      result: 'wrong',
      points: [{ id: '', right: false, correct: ['2', '6'] }],
      unknown: [],
    });
  });

  it('scores mixed scalar and set points on the same page', () => {
    const [mixed] = answerParts(answerPages, {
      title: 't',
      parts: [
        {
          tag: '(a)',
          points: [
            { item: 'lead', answer: ['2'] },
            { item: 'roots', answer: { set: ['5', '8'] } },
          ],
        },
      ],
    }) as [AnswerPart];

    expect(scorePart(mixed, { lead: '2', roots: ['8', '5'] })).toEqual({
      result: 'right',
      points: [
        { id: 'lead', right: true, correct: '2' },
        { id: 'roots', right: true, correct: ['5', '8'] },
      ],
      unknown: [],
    });
    expect(scorePart(mixed, { lead: '2', roots: [] })).toEqual({
      result: 'wrong',
      points: [
        { id: 'lead', right: true, correct: '2' },
        { id: 'roots', right: false, correct: ['5', '8'] },
      ],
      unknown: [],
    });
    expect(scorePart(mixed, { lead: '', roots: [] }).result).toBe('none');
  });

  it('exposes reusable parsing, matching and canonical-answer helpers', () => {
    const spec = parseAcceptedAnswers({ sets: [['a', 'b'], ['c']] });
    expect(spec).toEqual({ scalars: [], sets: [['a', 'b'], ['c']] });
    expect(matchesAccepted(['b', 'a'], spec)).toBe(true);
    expect(matchesAccepted('c', spec)).toBe(false);
    expect(firstCorrectOf(spec)).toEqual(['a', 'b']);
    expect(isAnswerGiven([])).toBe(false);
    expect(isAnswerGiven([''])).toBe(false);
    expect(isAnswerGiven(['a'])).toBe(true);
    expect(acceptedOfPoint({ accept: [], acceptSets: [['x', 'y']] })).toEqual({
      scalars: [],
      sets: [['x', 'y']],
    });
    expect(
      matchesAccepted(
        Array.from({ length: 65 }, () => 'c'),
        spec,
      ),
    ).toBe(false);
  });
});
