import type { LayoutSpec, RegionSettings } from '@thinklet/contracts';
import { cdp, page } from 'vitest/browser';
import { emulateReducedMotion, emulateTouch, nextFrames } from '../../../../testing/pointer';
import { screenHolds, type Placement } from './layout';
import {
  oneVariant,
  testStage,
  type BlockSpec,
  type TestStage,
  type TestStageOptions,
} from './testing/test-stage';

/** Where the frame's grid starts on the desktop screen: the frame's inset and padding. */
const GRID_LEFT = 22;
const GRID_TOP = 20;
/** How wide the frame's grid is on the desktop screen (1440 less the frame's inset and padding). */
const GRID_WIDTH = 1396;
/** The gap between the frame's grid columns. */
const COLUMN_GAP = 12;
/** What two shared columns split: the grid's width less the gap between them. */
const SHARED_WIDTH = GRID_WIDTH - COLUMN_GAP;

let current: TestStage | undefined;

function stageWith(options: TestStageOptions): TestStage {
  current = testStage(options);
  return current;
}

function regionOf(stage: TestStage, name: string): HTMLElement {
  const region = stage.stage.querySelector<HTMLElement>(`[data-region="${name}"]`);
  if (!region) throw new Error(`No region ${name}`);
  return region;
}

function regionRect(stage: TestStage, name: string): DOMRect {
  return regionOf(stage, name).getBoundingClientRect();
}

function slotOf(stage: TestStage, name: string): HTMLElement {
  const slot = stage.layout.slot(name);
  if (!slot) throw new Error(`No slot ${name}`);
  return slot;
}

function middleY(rect: DOMRect): number {
  return rect.top + rect.height / 2;
}

/** A column of regions in one scaled container. */
function column(
  regions: string[],
  settings: LayoutSpec['regions'] = {},
  size: [string, string] = ['300px', '98px'],
): LayoutSpec {
  return oneVariant([size[0]], [size[1]], ['main'], {
    ...settings,
    main: { fit: 'contain', regions, zoom: [0.1, 1], ...settings['main'] },
  });
}

/** Two controls, 100 and 80 tall, placed in a scaled column 300 wide and 98 tall. */
function twoInColumn(place: Placement): TestStage {
  const stage = stageWith({
    layouts: { main: column(['top', 'bottom']) },
    blocks: { a: { height: 100 }, b: { height: 80 } },
  });
  stage.layout.arrange('main', place);
  return stage;
}

/** One control alone in a region 400 wide and 300 tall; where its block stands in the region. */
function alone(
  settings: RegionSettings,
  block: BlockSpec,
): { stage: TestStage; at: [number, number, number, number] } {
  const stage = stageWith({
    layouts: { main: oneVariant(['400px'], ['300px'], ['main'], { main: settings }) },
    blocks: { a: block },
  });
  stage.layout.arrange('main', { main: 'a' });
  const rect = stage.rect('a');
  return { stage, at: [rect.left - GRID_LEFT, rect.top - GRID_TOP, rect.width, rect.height] };
}

/** A side column and a main column sharing the grid's width a quarter to three quarters. */
function sharedColumns(place: Placement): TestStage {
  const shared: LayoutSpec = {
    regions: { side: { width: 200 }, main: { width: 600 } },
    variants: [
      { columns: [{ share: 'side' }, { share: 'main' }], rows: ['300px'], areas: ['side main'] },
    ],
  };
  const stage = stageWith({
    layouts: { shared },
    blocks: { a: { height: 100 }, b: { height: 100 } },
  });
  stage.layout.arrange('shared', place);
  return stage;
}

afterEach(() => {
  current?.remove();
  current = undefined;
});

describe('a scaled container', () => {
  it('shares a column by the controls’ own lengths: 100 and 80 tall in 90 get 50 and 40', () => {
    const stage = twoInColumn({ top: 'a', bottom: 'b' });

    // The region is 98 tall: 90 for the controls and the gap of 16 scaled to 8.
    expect(stage.rect('a').height).toBeCloseTo(50, 1);
    expect(stage.rect('b').height).toBeCloseTo(40, 1);
    expect(stage.rect('b').top - stage.rect('a').bottom).toBeCloseTo(8, 1);
    expect(stage.layout.scaleOf('top')).toBeCloseTo(0.5, 3);
    expect(stage.rect('a').width).toBeCloseTo(150, 1);
  });

  it('gives a control that hides itself no room, and the other one the whole of it', () => {
    const stage = twoInColumn({ top: 'a', bottom: 'b' });

    stage.block('b').hide(true);
    stage.layout.fit();

    expect(getComputedStyle(regionOf(stage, 'bottom')).display).toBe('none');
    expect(stage.rect('a').height).toBeCloseTo(98, 1);
  });

  it('gives a region that holds nothing no room, and keeps the control placed nowhere in the wings', () => {
    const stage = twoInColumn({ top: 'a' });

    expect(getComputedStyle(regionOf(stage, 'bottom')).display).toBe('none');
    expect(stage.rect('a').height).toBeCloseTo(98, 1);
    expect(stage.layout.regionOf('b')).toBeNull();
    expect(stage.layout.wings.contains(slotOf(stage, 'b'))).toBe(true);
  });

  it('draws each control at its region’s width, a narrower one where the container aligns it', () => {
    const stage = stageWith({
      layouts: {
        main: column(['top', 'bottom'], { top: { width: 200 }, main: { align: 'start' } }, [
          '300px',
          '400px',
        ]),
      },
      blocks: { a: { height: 100 }, b: { height: 100 } },
    });

    stage.layout.arrange('main', { top: 'a', bottom: 'b' });

    expect(stage.rect('a').width).toBeCloseTo(200, 1);
    expect(stage.rect('b').width).toBeCloseTo(300, 1);
    expect(stage.rect('a').left).toBeCloseTo(GRID_LEFT, 1);
  });

  it('keeps a region’s width wider than the container and scales the whole down to show it', () => {
    const stage = stageWith({
      layouts: {
        main: column(['top'], { top: { width: 600, keepWidth: true } }, ['300px', '400px']),
      },
      blocks: { a: { height: 100 } },
    });

    stage.layout.arrange('main', { top: 'a' });

    expect(stage.layout.scaleOf('top')).toBeCloseTo(0.5, 3);
    expect(stage.rect('a').width).toBeCloseTo(300, 1);
    expect(stage.block('a').views.at(-1)).toEqual({ width: 600, height: 4000 });
  });

  it('lines a row up and scales it by one factor', () => {
    const stage = stageWith({
      layouts: {
        main: column(
          ['left', 'right'],
          { main: { flow: 'row' }, left: { width: 300 }, right: { width: 284 } },
          ['300px', '300px'],
        ),
      },
      blocks: { a: { height: 100 }, b: { height: 50 } },
    });

    stage.layout.arrange('main', { left: 'a', right: 'b' });

    // 300 + 16 + 284 = 600 wide, scaled by a half into 300.
    expect(stage.rect('a').width).toBeCloseTo(150, 1);
    expect(stage.rect('b').width).toBeCloseTo(142, 1);
    expect(stage.rect('b').left - stage.rect('a').right).toBeCloseTo(8, 1);
  });
});

describe('a container that is not scaled', () => {
  it('gives the free length to the region that grows, and stands a control where its region aligns it', () => {
    const stage = stageWith({
      layouts: {
        main: oneVariant(['400px'], ['100px'], ['main'], {
          main: { regions: ['left', 'rest'], flow: 'row', grow: 'rest', shrink: 'left' },
          rest: { align: 'start' },
        }),
      },
      blocks: { a: { width: 100, height: 50 }, b: { width: 100, height: 40 } },
    });

    stage.layout.arrange('main', { left: 'a', rest: 'b' });

    // 400 less the 100 of the first control and the gap of 10 between them.
    expect(regionRect(stage, 'rest').width).toBe(290);
    expect(regionOf(stage, 'rest').classList.contains('lx-grow')).toBe(true);
    expect(regionOf(stage, 'left').classList.contains('lx-shrink')).toBe(true);
    expect(stage.rect('b').left).toBe(GRID_LEFT + 110);
    expect(stage.layout.topOf('rest')).toBe('main');
  });
});

describe('each fit', () => {
  it('none: the control at its own size where the region aligns it, given the region’s room', () => {
    const { stage, at } = alone({ align: 'end', valign: 'start' }, { width: 200, height: 100 });

    expect(at).toEqual([200, 0, 200, 100]);
    expect(stage.block('a').views.at(-1)).toEqual({ width: 400, height: 300 });
  });

  it('fill: the control stretched over the region, given no view', () => {
    const { stage, at } = alone({ fit: 'fill' }, {});

    expect(at).toEqual([0, 0, 400, 300]);
    expect(stage.block('a').views.at(-1) ?? null).toBeNull();
  });

  it('maxWidth: the region at most that wide, centred in its cell', () => {
    const { at } = alone({ fit: 'fill', maxWidth: 300 }, {});

    expect(at).toEqual([50, 0, 300, 300]);
  });

  it('contain: scaled as a whole to fit the width and the height, at most the largest zoom', () => {
    const { stage, at } = alone({ fit: 'contain', width: 200, zoom: [0.5, 2] }, { height: 100 });

    expect(at).toEqual([0, 50, 400, 200]);
    expect(stage.block('a').views.at(-1)).toEqual({ width: 200, height: 600 });
  });

  it('width: scaled to fill the width within the zoom, given the room at that zoom', () => {
    const { stage, at } = alone({ fit: 'width', width: 200, zoom: [0.5, 1.5] }, { height: 100 });

    expect([at[0], at[2], at[3]]).toEqual([50, 300, 150]);
    expect(stage.block('a').views.at(-1)).toEqual({ width: 200, height: 200 });
  });

  it('height: scaled to fill the height, drawn as wide as the region allows at that scale', () => {
    const { stage, at } = alone({ fit: 'height', zoom: [0.5, 3] }, { height: 100 });

    expect(at[3]).toBeCloseTo(300, 1);
    expect(at[2]).toBeCloseTo(399, 0);
    expect(stage.layout.scaleOf('main')).toBeCloseTo(3, 3);
  });
});

describe('the grid', () => {
  it('gives a shared column whose region holds nothing no room, then its share when it shows something', () => {
    const stage = sharedColumns({ main: 'a' });
    expect(regionRect(stage, 'side').width).toBe(0);
    expect(regionRect(stage, 'main').width).toBe(SHARED_WIDTH);

    stage.layout.arrange('shared', { main: 'a', side: 'b' });
    expect(regionRect(stage, 'side').width).toBeCloseTo(SHARED_WIDTH / 4, 0);
    expect(regionRect(stage, 'main').width).toBeCloseTo((SHARED_WIDTH * 3) / 4, 0);
  });

  it('gives every shared column its share while none of them shows anything', () => {
    const stage = sharedColumns({});

    expect(regionRect(stage, 'side').width).toBeCloseTo(SHARED_WIDTH / 4, 0);
  });

  it('closes a shared column when what it holds hides, and opens it when it shows again', () => {
    const stage = sharedColumns({ main: 'a', side: 'b' });

    stage.block('b').hide(true);
    stage.layout.fit();
    expect(regionRect(stage, 'side').width).toBe(0);

    stage.block('b').hide(false);
    stage.layout.fit();
    expect(regionRect(stage, 'side').width).toBeGreaterThan(0);
  });

  it('paints the regions in the order written, a region laid over others spanning their cells', () => {
    const stage = stageWith({
      layouts: {
        over: oneVariant(['200px', '200px'], ['100px'], ['left right'], {
          card: { over: ['left', 'right'], fit: 'fill' },
          right: {},
        }),
      },
      blocks: { a: {}, b: { width: 50, height: 50 } },
    });

    stage.layout.arrange('over', { card: 'a', right: 'b' });

    expect(regionOf(stage, 'card').style.zIndex).toBe('1');
    expect(regionOf(stage, 'right').style.zIndex).toBe('2');
    expect(regionOf(stage, 'left').style.zIndex).toBe('3');
    const card = stage.rect('a');
    expect([card.left, card.width]).toEqual([GRID_LEFT, 400 + COLUMN_GAP]);
  });

  it('picks the first variant whose screen condition holds, the last one otherwise', async () => {
    const layout: LayoutSpec = {
      variants: [
        { when: 'narrow', columns: ['1fr'], rows: ['1fr'], areas: ['main'] },
        { columns: ['1fr', '1fr'], rows: ['1fr'], areas: ['main side'] },
      ],
    };
    const stage = stageWith({
      layouts: { layout },
      screens: { narrow: { maxWidth: 600 } },
      blocks: { a: { width: 10, height: 10 } },
    });

    stage.layout.arrange('layout', { main: 'a' });
    expect(stage.layout.arranged?.variant.index).toBe(1);

    await page.viewport(390, 844);
    stage.layout.arrange('layout', { main: 'a' });
    expect(stage.layout.arranged?.variant.index).toBe(0);
    expect(regionOf(stage, 'side').hidden).toBe(true);
  });

  it('tells of an area map or tracks the browser cannot lay out', () => {
    const stage = stageWith({
      layouts: {
        broken: { variants: [{ columns: ['banana'], rows: ['1fr'], areas: ['a b', 'c'] }] },
      },
      blocks: {},
    });

    stage.layout.arrange('broken', {});

    expect(stage.problems).toEqual([
      '排法 broken 的区域图不是合法的网格写法',
      '排法 broken 的行或列不是合法的网格写法',
    ]);
  });

  it('refuses a layout the workflow does not have', () => {
    const stage = stageWith({ layouts: {}, blocks: {} });

    expect(() => {
      stage.layout.arrange('missing', {});
    }).toThrow('没有排法 missing');
  });
});

describe('screenHolds', () => {
  it.each([
    [{}, 390, 844, true],
    [{ minWidth: 600 }, 390, 844, false],
    [{ maxWidth: 600 }, 390, 844, true],
    [{ minHeight: 900 }, 1440, 900, true],
    [{ maxHeight: 800 }, 1440, 900, false],
    [{ minAspect: 1 }, 390, 844, false],
    [{ maxAspect: 1 }, 390, 844, true],
  ])('%o holds for %i × %i: %s', (screen, width, height, holds) => {
    expect(screenHolds(screen, width, height)).toBe(holds);
  });
});

describe('views and widths', () => {
  it('draws a control again at once when it comes in at another width than it was drawn at', () => {
    const stage = stageWith({
      layouts: { main: column(['top'], {}, ['300px', '300px']) },
      blocks: { a: { height: 100 }, b: { height: 100, fluid: true } },
    });

    stage.layout.arrange('main', { top: 'a' });
    stage.layout.arrange('main', { top: 'b' });

    expect(stage.relayouts).toEqual(['a']);
  });

  it('draws a control again a moment after the screen gives it another width', async () => {
    const stage = stageWith({
      layouts: { main: column(['top'], {}, ['50%', '300px']) },
      blocks: { a: { height: 100 } },
    });
    stage.layout.arrange('main', { top: 'a' });
    stage.relayouts.length = 0;

    await page.viewport(1000, 900);

    await vi.waitFor(() => {
      expect(stage.relayouts).toEqual(['a']);
    });
  });

  it('keeps the last view of a control while its region has no room', () => {
    const stage = stageWith({
      layouts: { main: oneVariant(['400px'], ['auto'], ['main']) },
      blocks: { a: { width: 100, height: 100 } },
    });
    stage.layout.arrange('main', { main: 'a' });
    const views = stage.block('a').views.length;

    stage.block('a').hide(true);
    stage.layout.fit();

    expect(stage.block('a').views).toHaveLength(views);
  });

  it('gives a control drawn afresh its view again', () => {
    const { stage } = alone({}, { width: 100, height: 100 });

    const block = stage.draw('a', { width: 100, height: 100 });
    stage.layout.fit();

    expect(block.views).toEqual([{ width: 400, height: 300 }]);
  });
});

describe('targets', () => {
  it('finds a control, an item inside it, a region, and nothing for what shows nothing', () => {
    const stage = stageWith({
      layouts: { main: oneVariant(['200px', '200px'], ['200px'], ['left right']) },
      blocks: { a: { width: 100, height: 100 }, b: { width: 100, height: 100 } },
    });
    const dot = document.createElement('i');
    dot.className = 'dot';
    dot.style.cssText = 'display:block;width:10px;height:10px';
    stage.block('a').element.append(dot);
    stage.layout.arrange('main', { left: 'a' });

    expect(stage.layout.rectOf('a')).toMatchObject({ width: 100, height: 100 });
    expect(stage.layout.rectOf({ control: 'a', item: '.dot' })).toMatchObject({ width: 10 });
    expect(stage.layout.rectOf({ control: 'a', item: '.none' })).toMatchObject({ width: 100 });
    expect(stage.layout.rectOf('right')).toMatchObject({ width: 200, height: 200 });
    expect(stage.layout.rectOf('b')).toBeNull();
    expect(stage.layout.rectOf('nowhere')).toBeNull();
    expect(stage.layout.rectOf(null)).toBeNull();
    expect(stage.layout.topOf('left')).toBe('left');
    expect(stage.layout.regionOf('a')).toBe('left');
  });
});

describe('the wheel', () => {
  const wheel = oneVariant(['400px'], ['300px'], ['main'], {
    main: { fit: 'contain', regions: ['one', 'two', 'three'], zoom: [0.8, 1], overflow: 'wheel' },
  });
  const three = { one: 'a', two: 'b', three: 'c' };

  /** Three controls 200 tall in a region 300 tall that turns them as a wheel below 0.8. */
  function wheelStage(): TestStage {
    const stage = stageWith({
      layouts: { wheel },
      blocks: {
        a: { height: 200, label: '一' },
        b: { height: 200, label: '二' },
        c: { height: 200, label: '三' },
      },
    });
    stage.layout.arrange('wheel', three);
    return stage;
  }

  /** The control standing in the middle of the region, at full size. */
  function inFocus(stage: TestStage): string | undefined {
    const middle = middleY(regionRect(stage, 'main'));
    return ['a', 'b', 'c'].find(
      (name) =>
        Math.abs(middleY(stage.rect(name)) - middle) < 2 &&
        Math.abs(stage.rect(name).height - 200) < 2,
    );
  }

  beforeEach(async () => {
    await emulateReducedMotion(true);
  });

  it('turns controls that do not fit at the smallest zoom as a wheel, each given its room alone', () => {
    const stage = wheelStage();

    expect(stage.layout.turnsAsWheel('one')).toBe(true);
    for (const name of ['a', 'b', 'c']) {
      expect(stage.block(name).views.at(-1)).toEqual({ width: 400, height: 375 });
    }
    expect(inFocus(stage)).toBe('a');
    expect(stage.rect('b').height).toBeCloseTo(160, 0);
  });

  it('turns to a control the stage focuses, and stays there while it holds the same', () => {
    const stage = wheelStage();

    stage.layout.focus('c');
    expect(inFocus(stage)).toBe('c');

    stage.layout.fit();
    expect(inFocus(stage)).toBe('c');
  });

  it('stands still again once new content fits together', () => {
    const stage = wheelStage();

    for (const name of ['a', 'b', 'c']) stage.draw(name, { height: 60 });
    stage.layout.anew();

    expect(stage.layout.turnsAsWheel('one')).toBe(false);
    expect(stage.block('a').views.at(-1) ?? null).toBeNull();
  });

  it('turns by the mouse wheel and comes to rest on the next control', async () => {
    const stage = wheelStage();
    const region = regionRect(stage, 'main');

    await cdp().send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: region.left + 200,
      y: middleY(region),
      deltaX: 0,
      deltaY: 140,
    });

    await vi.waitFor(() => {
      expect(inFocus(stage)).toBe('b');
    });
  });

  it('turns by a finger and by a mouse drag, and swallows the click a drag would make', async () => {
    const stage = wheelStage();
    const clicks: string[] = [];
    stage.stage.addEventListener('click', (event) => {
      clicks.push((event.target as HTMLElement).textContent);
    });
    const region = regionRect(stage, 'main');
    const x = region.left + 200;
    const y = middleY(region);

    await emulateTouch(true);
    await touchDrag(x, y, -200);
    await vi.waitFor(() => {
      expect(inFocus(stage)).toBe('b');
    });

    await emulateTouch(false);
    await mouseDrag(x, y, -200);
    await vi.waitFor(() => {
      expect(inFocus(stage)).toBe('c');
    });
    expect(clicks).toEqual([]);

    await mouseDrag(x, y, 0);
    expect(clicks).toEqual(['三']);
  });
});

/** Drags along y in steps, slowing to a stop before letting go, so nothing is flicked. */
function dragPath(y: number, by: number): number[] {
  const quick = Array.from({ length: 10 }, (_, step) => y + (by * (step + 1)) / 10);
  const end = y + by;
  const settle = Array.from({ length: 6 }, (_, step) => end + Math.sign(by) * (step + 1));
  return by === 0 ? [] : [...quick, ...settle];
}

async function touchDrag(x: number, y: number, by: number): Promise<void> {
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: number) =>
    cdp().send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: at, id: 1 }],
    });
  await send('touchStart', y);
  for (const at of dragPath(y, by)) {
    await send('touchMove', at);
    await nextFrames();
  }
  await send('touchEnd', y + by + Math.sign(by) * 6);
}

async function mouseDrag(x: number, y: number, by: number): Promise<void> {
  const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', at: number) =>
    cdp().send('Input.dispatchMouseEvent', {
      type,
      x,
      y: at,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
    });
  await send('mousePressed', y);
  for (const at of dragPath(y, by)) {
    await send('mouseMoved', at);
    await nextFrames();
  }
  await send('mouseReleased', y + by + Math.sign(by) * 6);
  await nextFrames();
}
