import type { LayoutSpec, WorkflowFile } from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import { checkLayouts, isTrack, layoutRegions, variantSettings } from './layouts.js';

type Variant = LayoutSpec['variants'][number];

const wide: Variant = {
  when: 'wide',
  columns: ['minmax(0, 1fr)'],
  rows: ['auto', 'minmax(0, 1fr)', 'auto'],
  areas: ['top', 'main', 'dock'],
};
const narrow: Variant = {
  columns: [{ share: 'side' }, { share: 'main' }],
  rows: ['auto', '1fr'],
  areas: ['top  top', 'side main'],
  regions: { top: { regions: ['title'] }, side: { width: 300 }, main: { width: 700 } },
};
const layout: LayoutSpec = {
  place: { title: 'heading', main: 'board' },
  regions: { top: { regions: ['title', 'exits'] }, card: { over: 'main' }, dock: {} },
  variants: [wide, narrow],
};

/** A workflow of one layout, with a screen named `wide`. */
function workflowOf(own: LayoutSpec): Pick<WorkflowFile, 'layouts' | 'screens'> {
  return { layouts: { page: own }, screens: { wide: { minWidth: 900 } } };
}

describe('variantSettings', () => {
  it('lays what a variant writes for a region over the layout’s', () => {
    expect(variantSettings(layout, narrow)['top']).toEqual({ regions: ['title'] });
    expect(variantSettings(layout, narrow)['card']).toEqual({ over: 'main' });
  });
});

describe('layoutRegions', () => {
  it('puts regions laid over the map first in their written order, then the map’s', () => {
    const regions = layoutRegions(layout, wide);
    expect(regions.order).toEqual(['top', 'card', 'dock', 'main']);
    expect([...regions.leaves].sort()).toEqual(['card', 'dock', 'exits', 'main', 'title']);
    expect([...regions.containers]).toEqual(['top']);
  });

  it('leaves out a region over another the variant does not have', () => {
    const regions = layoutRegions({ ...layout, regions: { card: { over: 'aside' } } }, wide);
    expect(regions.leaves.has('card')).toBe(false);
  });
});

describe('isTrack', () => {
  it('takes CSS grid sizes', () => {
    const tracks = ['auto', '1fr', '240px', '50%', '0', 'minmax(0, 1fr)', 'fit-content(20em)'];
    for (const track of tracks) expect(isTrack(track)).toBe(true);
  });

  it('refuses anything else', () => {
    for (const track of ['wide', '1 fr', 'minmax(0)', 'fit-content(1fr)', 'calc(1px)']) {
      expect(isTrack(track)).toBe(false);
    }
  });
});

describe('checkLayouts', () => {
  it('finds nothing wrong in layouts written as a grid', () => {
    expect(checkLayouts(workflowOf(layout))).toEqual([]);
  });

  it('reports rows of different lengths, maps that do not match their tracks, and regions that are not rectangles', () => {
    const bad: Variant = { columns: ['1fr', '1fr'], rows: ['auto'], areas: ['a b a', 'b'] };
    expect(checkLayouts(workflowOf({ variants: [bad] }))).toEqual([
      '排法 page 第 1 种的区域图每行的格数不同',
      '排法 page 第 1 种的区域图有 2 行，rows 写了 1 行',
      '排法 page 第 1 种的区域 a 在区域图里不是一个矩形',
      '排法 page 第 1 种的区域 b 在区域图里不是一个矩形',
    ]);
    const short: Variant = { columns: ['1fr'], rows: ['auto'], areas: ['a b'] };
    expect(checkLayouts(workflowOf({ variants: [short] }))).toEqual([
      '排法 page 第 1 种的区域图每行 2 格，columns 写了 1 列',
    ]);
  });

  it('reports tracks that are not grid sizes, and shares of regions that are not in the map or say no length', () => {
    const variant: Variant = {
      columns: ['wide', { share: 'aside' }, { share: 'a' }],
      rows: [{ share: 'a' }],
      areas: ['a a a'],
      regions: { a: { width: 200 } },
    };
    expect(checkLayouts(workflowOf({ variants: [variant] }))).toEqual([
      '排法 page 第 1 种的第 1 列 wide 不是合法的网格写法',
      '排法 page 第 1 种的第 2 列按比例分，要写区域图里的一个区域（share: 区域名）',
      '排法 page 第 1 种的第 1 行按区域 a 的比例分，这个区域要写它自己的 height',
    ]);
  });

  it('reports region settings that cannot hold', () => {
    const variant: Variant = {
      columns: ['1fr'],
      rows: ['1fr'],
      areas: ['a'],
      regions: {
        a: { regions: ['a', 'b'], grow: 'c', shrink: 'b' },
        cover: { over: ['a', 'z'] },
        b: { keepWidth: true },
      },
    };
    expect(checkLayouts(workflowOf({ variants: [variant] }))).toEqual([
      '排法 page 第 1 种的区域 a 不能放进它自己',
      '排法 page 第 1 种的区域 a 的 grow 要是它里面的一个区域',
      '排法 page 第 1 种的区域 cover 盖在几个区域上，每个都要是区域图里的区域',
      '排法 page 第 1 种的区域 b 写了 keepWidth，要写它自己的 width',
    ]);
  });

  it('lets a variant empty a container that grows and shrinks its regions', () => {
    const own: LayoutSpec = {
      regions: { a: { regions: ['b', 'c'], grow: 'b', shrink: 'c' } },
      variants: [
        { columns: ['1fr'], rows: ['1fr'], areas: ['a'], regions: { a: { regions: [] } } },
      ],
    };
    expect(checkLayouts(workflowOf(own))).toEqual([]);
  });

  it('reports screens that are not defined, and conditions on the last variant or missing before it', () => {
    const plain: Variant = { columns: ['1fr'], rows: ['1fr'], areas: ['a'] };
    const own: LayoutSpec = { variants: [plain, { ...plain, when: 'tiny' }] };
    expect(checkLayouts(workflowOf(own))).toEqual([
      '排法 page 第 1 种没写条件，后面的具体排法用不到；只有最后一种不写条件',
      '排法 page 第 2 种用的屏幕 tiny 没有定义',
      '排法 page 的最后一种具体排法不写条件，兜底',
    ]);
  });
});
