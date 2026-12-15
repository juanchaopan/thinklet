import { describe, expect, it } from 'vitest';
import { isSharedReference, withShared } from './shared.js';

const shared = {
  seats: { rows: [{ id: 'front', size: 4 }], 'hall.name': '大厅' },
  cards: ['a', 'b'],
};

describe('isSharedReference', () => {
  it('is an object with `shared` naming a path and nothing else', () => {
    expect(isSharedReference({ shared: 'seats.rows' })).toBe(true);
    expect(isSharedReference({ shared: 'seats', note: 'x' })).toBe(false);
    expect(isSharedReference({ shared: 3 })).toBe(false);
    expect(isSharedReference(['seats'])).toBe(false);
  });
});

describe('withShared', () => {
  it('puts the value at a path in place, at any depth', () => {
    const params = {
      title: '座位',
      parts: [{ seats: { shared: 'seats.rows' } }],
      hall: { shared: 'seats.hall.name' },
    };
    expect(withShared(params, shared)).toEqual({
      value: { title: '座位', parts: [{ seats: [{ id: 'front', size: 4 }] }], hall: '大厅' },
      problems: [],
    });
  });

  it('puts a whole file in place when only its name is written', () => {
    expect(withShared({ cards: { shared: 'cards' } }, shared).value).toEqual({ cards: ['a', 'b'] });
  });

  it('gives a copy, so changing it leaves the shared file as it was', () => {
    const { value } = withShared({ seats: { shared: 'seats.rows' } }, shared);
    const [front] = (value as { seats: Array<{ size: number }> }).seats;
    if (front) front.size = 9;
    expect(front?.size).toBe(9);
    expect(shared.seats.rows[0]?.size).toBe(4);
  });

  it('reports where a reference names nothing', () => {
    const result = withShared(
      { parts: [{ seats: { shared: 'seats.back' } }, { x: { shared: 'desks' } }] },
      shared,
    );
    expect(result.problems).toEqual([
      'parts.0.seats 引用的共用资料 seats.back 不存在',
      'parts.1.x 引用的共用资料 desks 不存在',
    ]);
  });

  it('leaves a value with no references as it is', () => {
    expect(withShared({ a: [1, 'b', null] }, {})).toEqual({
      value: { a: [1, 'b', null] },
      problems: [],
    });
  });
});
