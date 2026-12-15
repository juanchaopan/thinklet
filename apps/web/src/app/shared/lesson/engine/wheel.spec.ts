import { emulateReducedMotion } from '../../../../testing/pointer';
import { easeAt, unturned, Wheel } from './wheel';

/** A view of a width and height holding items of lengths along an axis, turned as a wheel. */
function wheelOf(axis: 'x' | 'y', lengths: number[], onTurn?: (index: number) => void) {
  const view = document.createElement('div');
  view.style.cssText = `position:absolute;left:0;top:0;width:300px;height:300px;overflow:clip;display:flex;flex-direction:${axis === 'y' ? 'column' : 'row'};gap:10px`;
  const items = lengths.map((length) => {
    const item = document.createElement('div');
    item.style.cssText = `flex:none;${axis === 'y' ? 'height' : 'width'}:${length}px`;
    view.append(item);
    return item;
  });
  document.body.append(view);
  const wheel = new Wheel(view, { axis, items: () => items, onTurn });
  return { view, items, wheel };
}

/** Where an item's middle stands in the view along y, by the transform the wheel set. */
function shiftOf(item: HTMLElement): number {
  return Number(/translate[XY]\((-?[\d.]+)px\)/.exec(item.style.transform)?.[1] ?? NaN);
}

function scaleOf(item: HTMLElement): number {
  return Number(/scale\(([\d.]+)\)/.exec(item.style.transform)?.[1] ?? NaN);
}

function pointer(type: string, y: number, pointerId = 1): PointerEvent {
  return new PointerEvent(type, { pointerId, clientX: 10, clientY: y, bubbles: true });
}

let views: HTMLElement[] = [];

function made(wheel: ReturnType<typeof wheelOf>) {
  views.push(wheel.view);
  return wheel;
}

afterEach(() => {
  for (const view of views) view.remove();
  views = [];
});

describe('the wheel', () => {
  it('stands the item in focus in the middle at full size, the others smaller and fainter', () => {
    const { items, wheel } = made(wheelOf('y', [100, 100, 100]));

    wheel.on(true);

    // The first item's natural middle is 50; the view's is 150.
    expect(shiftOf(items[0])).toBeCloseTo(100, 1);
    expect(scaleOf(items[0])).toBe(1);
    expect(scaleOf(items[1])).toBeCloseTo(0.8, 4);
    expect(Number(items[2].style.opacity)).toBeCloseTo(0.55, 3);
    expect(Number(items[0].style.zIndex)).toBeGreaterThan(Number(items[1].style.zIndex));
  });

  it('turns along x as well', () => {
    const { items, wheel } = made(wheelOf('x', [100, 100]));

    wheel.on(true);

    expect(items[0].style.transform).toMatch(/^translateX\(100(\.0)?px\)/);
  });

  it('glides to an item, telling where it came to rest', async () => {
    await emulateReducedMotion(false);
    const turned: number[] = [];
    const { items, wheel } = made(wheelOf('y', [100, 100, 100], (index) => turned.push(index)));
    wheel.on(true);

    wheel.focus(2);

    await vi.waitFor(() => {
      expect(turned).toEqual([2]);
    });
    expect(scaleOf(items[2])).toBe(1);
    expect(wheel.focusIndex()).toBe(2);
  });

  it('turns at once when the system asks for less motion', async () => {
    await emulateReducedMotion(true);
    const turned: number[] = [];
    const { wheel } = made(wheelOf('y', [100, 100, 100], (index) => turned.push(index)));
    wheel.on(true);

    wheel.focus(5);

    expect(turned).toEqual([2]);
  });

  it('gives a little past either end while dragged, and comes to rest on an item', async () => {
    await emulateReducedMotion(true);
    const { view, items, wheel } = made(wheelOf('y', [100, 100, 100]));
    wheel.on(true);

    view.dispatchEvent(pointer('pointerdown', 150));
    view.dispatchEvent(pointer('pointermove', 250));
    // Dragged down from the first item: it follows only part of the way.
    expect(shiftOf(items[0])).toBeGreaterThan(100);
    expect(shiftOf(items[0])).toBeLessThan(200);
    view.dispatchEvent(pointer('pointerup', 250));

    expect(wheel.focusIndex()).toBe(0);
    expect(shiftOf(items[0])).toBeCloseTo(100, 1);
  });

  it('lets a tap through and takes no press other than the main button', () => {
    const { view, wheel } = made(wheelOf('y', [100, 100]));
    wheel.on(true);
    const clicks = vi.fn();
    view.addEventListener('click', clicks);

    view.dispatchEvent(new PointerEvent('pointerdown', { button: 2, pointerId: 1 }));
    view.dispatchEvent(pointer('pointermove', 50));
    view.dispatchEvent(pointer('pointerdown', 150));
    view.dispatchEvent(pointer('pointerup', 151));
    view.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(clicks).toHaveBeenCalledOnce();
    expect(wheel.focusIndex()).toBe(0);
  });

  it('stands its items back in their flow when off, and lets go of the view when destroyed', () => {
    const { view, items, wheel } = made(wheelOf('y', [100, 100]));
    wheel.on(true);
    wheel.on(true);

    wheel.on(false);
    expect(items[0].style.transform).toBe('');
    expect(view.classList.contains('wheel-on')).toBe(false);

    wheel.destroy();
    view.dispatchEvent(new WheelEvent('wheel', { deltaY: 500 }));
    expect(wheel.focusIndex()).toBe(0);
  });

  it('turns nothing while off', () => {
    const { view, items, wheel } = made(wheelOf('y', [100, 100]));

    view.dispatchEvent(new WheelEvent('wheel', { deltaY: 500, cancelable: true }));
    view.dispatchEvent(pointer('pointerdown', 150));
    wheel.focus(1);

    expect(items[0].style.transform).toBe('');
    expect(wheel.focusIndex()).toBe(1);
  });

  it('measures a mouse wheel in lines as well as in pixels', async () => {
    await emulateReducedMotion(true);
    const { view, wheel } = made(wheelOf('y', [100, 100, 100]));
    wheel.on(true);

    view.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: 9,
        deltaMode: WheelEvent.DOM_DELTA_LINE,
        cancelable: true,
      }),
    );

    await vi.waitFor(() => {
      expect(wheel.focusIndex()).toBe(1);
    });
  });
});

describe('the wheel’s helpers', () => {
  it('eases from 0 to 1 along the stage’s curve', () => {
    expect(easeAt(0)).toBeCloseTo(0, 3);
    expect(easeAt(1)).toBeCloseTo(1, 3);
    expect(easeAt(0.25)).toBeLessThan(easeAt(0.75));
  });

  it('takes away what a wheel set on an item', () => {
    const item = document.createElement('div');
    item.style.cssText = 'transform:scale(2);opacity:.5;visibility:hidden;z-index:3';

    unturned(item);

    expect(item.getAttribute('style')).toBe('');
  });
});
