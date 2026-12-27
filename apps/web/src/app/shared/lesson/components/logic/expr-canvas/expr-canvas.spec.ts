import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import '../../base/sound/sound';
import '../../teach/teach-paper/teach-paper';
import './expr-canvas';

const EQUATION = {
  title: '解方程',
  badge: '一元一次',
  tokens: [
    { id: 'f2', tex: '2', tone: 'blue' },
    { id: 'lp', tex: '(' },
    { id: 'x1', tex: 'x' },
    { id: 'p3', tex: '+3' },
    { id: 'rp', tex: ')' },
    { id: 'eq', tex: '=', role: 'rel' },
    { id: 'tx', tex: 'x' },
    { id: 't11', tex: '+11' },
  ],
  history: [],
  caption: '先把括号展开',
};

const MOVED_TOKENS = [
  { id: 't2x', tex: '2x', tone: 'blue' },
  { id: 'mx', tex: '-x', tone: 'blue' },
  { id: 'eq', tex: '=', role: 'rel' },
  { id: 't11', tex: '11' },
  { id: 'm6', tex: '-6', tone: 'amber' },
] as const;

function tokenIds(host: HTMLElement): string[] {
  return [...host.querySelectorAll<HTMLElement>('.lg-ec-row > .lg-ec-tok')].map(
    (el) => el.dataset['id'] ?? '',
  );
}

beforeAll(async () => {
  await useLogicTools('logic/expr-canvas/expr-canvas.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('expr-canvas', () => {
  it('renders KaTeX tokens, history, header and caption, and passes axe', async () => {
    const { host, instance } = drawLectureControl('expr-canvas', EQUATION, 'top');

    expect(host.querySelectorAll('.lg-ec-tok .katex')).toHaveLength(8);
    expect(part(host, '.lg-ec-badge').textContent).toBe('一元一次');
    expect(part(host, '.lg-ec-caption').textContent).toBe('先把括号展开');
    expect(part(host, '.lg-ec-tok[data-id="eq"]').dataset['role']).toBe('rel');
    expect((instance.call('positions.rect', 'f2') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('answer.check')).toThrow('expr-canvas: answer.check');
    await expectNoAxeViolations(host);
  });

  it('runs distribute, move, merge and cancel animations and commits exact final tokens', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const { host, instance } = drawLectureControl('expr-canvas', EQUATION, 'top');

    await instance.call('transform.distribute', {
      factorId: 'f2',
      targets: ['x1', 'p3'],
      historyTex: '2(x+3)=x+11',
      duration: 30,
      nextTokens: [
        { id: 't2x', tex: '2x', tone: 'blue' },
        { id: 't6', tex: '+6', tone: 'amber' },
        { id: 'eq', tex: '=', role: 'rel' },
        { id: 'tx', tex: 'x' },
        { id: 't11', tex: '+11' },
      ],
      caption: '分配律展开完成',
    });
    expect(tokenIds(host)).toEqual(['t2x', 't6', 'eq', 'tx', 't11']);
    expect(host.querySelectorAll('.lg-ec-hchip')).toHaveLength(1);
    expect(cue).toHaveBeenCalledWith('move');

    await instance.call('transform.move', {
      fly: [
        { id: 't6', toId: 'm6', toTex: '-6', tone: 'amber', arc: 'up', badge: '+6 → -6' },
        { id: 'tx', toId: 'mx', toTex: '-x', tone: 'blue', arc: 'down' },
      ],
      historyTex: '2x+6=x+11',
      duration: 30,
      nextTokens: [...MOVED_TOKENS],
    });
    expect(tokenIds(host)).toEqual(['t2x', 'mx', 'eq', 't11', 'm6']);

    await instance.call('transform.merge', {
      groups: [
        { ids: ['t2x', 'mx'], toId: 'xres', tone: 'blue' },
        { ids: ['t11', 'm6'], toId: 'n5', tone: 'teal' },
      ],
      historyTex: '2x-x=11-6',
      duration: 30,
      nextTokens: [
        { id: 'xres', tex: 'x', tone: 'teal' },
        { id: 'eq', tex: '=', role: 'rel' },
        { id: 'n5', tex: '5', tone: 'teal' },
      ],
    });
    expect(tokenIds(host)).toEqual(['xres', 'eq', 'n5']);
    expect(cue).toHaveBeenCalledWith('merge');

    instance.call('transform.load', {
      tokens: [
        { id: 'a', tex: '3x' },
        { id: 'p', tex: '+5' },
        { id: 'm', tex: '-5' },
        { id: 'eq', tex: '=' },
        { id: 'r', tex: '12' },
      ],
      history: [],
    });
    await instance.call('transform.cancel', {
      pairs: [['p', 'm']],
      badge: '0',
      duration: 30,
      nextTokens: [
        { id: 'a', tex: '3x' },
        { id: 'eq', tex: '=' },
        { id: 'r', tex: '12' },
      ],
    });
    expect(tokenIds(host)).toEqual(['a', 'eq', 'r']);
    expect(cue).toHaveBeenCalledWith('cancel');
  });

  it('runs split, pack and divide (with inequality flipRel) and supports hurry and stop', async () => {
    const { host, instance } = drawLectureControl(
      'expr-canvas',
      {
        tokens: [
          { id: 't100', tex: '100a', tone: 'blue' },
          { id: 'op1', tex: '+', role: 'op' },
          { id: 't10', tex: '10b' },
        ],
      },
      'top',
    );

    await instance.call('transform.split', {
      id: 't100',
      toIds: ['t99', 'sp', 'ta'],
      historyTex: '100a+10b',
      duration: 30,
      nextTokens: [
        { id: 't99', tex: '99a', tone: 'teal' },
        { id: 'sp', tex: '+', role: 'op' },
        { id: 'ta', tex: 'a', tone: 'amber' },
        { id: 'op1', tex: '+', role: 'op' },
        { id: 't10', tex: '10b' },
      ],
    });
    expect(tokenIds(host)).toEqual(['t99', 'sp', 'ta', 'op1', 't10']);

    await instance.call('transform.pack', {
      ids: ['t99', 't10'],
      toId: 'fact',
      duration: 30,
      nextTokens: [
        { id: 'fact', tex: '9(11a+b)', tone: 'teal' },
        { id: 'sp', tex: '+', role: 'op' },
        { id: 'ta', tex: 'a', tone: 'amber' },
      ],
    });
    expect(tokenIds(host)).toEqual(['fact', 'sp', 'ta']);

    instance.call('transform.set', {
      tokens: [
        { id: 'cneg', tex: '-3', tone: 'amber' },
        { id: 'vx', tex: 'x' },
        { id: 'rel', tex: '>', role: 'rel' },
        { id: 'rhs', tex: '6', tone: 'blue' },
      ],
      history: ['5-3x>11'],
    });
    await instance.call('transform.divide', {
      coeffId: 'cneg',
      numId: 'rhs',
      flipRel: { id: 'rel', toTex: '<', badge: '除负数变号' },
      duration: 30,
      nextTokens: [
        { id: 'vx', tex: 'x' },
        { id: 'rel', tex: '<', role: 'rel', tone: 'amber' },
        { id: 'frac', tex: String.raw`\frac{6}{-3}`, tone: 'teal' },
      ],
    });
    expect(tokenIds(host)).toEqual(['vx', 'rel', 'frac']);
    await expectNoAxeViolations(host);

    // Hurry mode commits synchronously without waiting for frames.
    await instance.call(
      'transform.move',
      {
        fly: [{ id: 'vx' }],
        historyTex: 'step',
        nextTokens: [{ id: 'done', tex: 'x < -2', tone: 'teal' }],
      },
      { hurry: true },
    );
    expect(tokenIds(host)).toEqual(['done']);

    // Starting an animation and stopping immediately commits tokens atomically with history and caption.
    const pending = instance.call('transform.split', {
      id: 'done',
      duration: 5000,
      historyTex: 'x < -2',
      caption: '中断时保持一致',
      nextTokens: [{ id: 'after', tex: '-2' }],
    }) as Promise<void>;
    instance.stop();
    await pending;
    expect(host.querySelector('.lg-ec-stage')?.classList.contains('lg-ec-animating')).toBe(false);
    expect(tokenIds(host)).toEqual(['after']);
    expect(part(host, '.lg-ec-caption').textContent).toBe('中断时保持一致');
  });

  it('handles point highlight/spotlight/clear, tap events, state roundtrip, fit and screenshots', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const practice = drawControl('expr-canvas', EQUATION, 'top');
    const { host, instance } = practice;

    await userEvent.click(part(host, '.lg-ec-tok[data-id="f2"]'));
    expect(practice.events).toEqual([{ name: 'expr.tap', id: 'f2' }]);
    expect(cue).not.toHaveBeenCalled();

    instance.call('point.highlight', ['f2', 'p3']);
    expect(part(host, '.lg-ec-tok[data-id="f2"]').classList.contains('lg-ec-lit')).toBe(true);
    instance.call('point.spotlight', ['eq']);
    expect(part(host, '.lg-ec-row').classList.contains('lg-ec-spot')).toBe(true);
    expect(part(host, '.lg-ec-tok[data-id="eq"]').classList.contains('lg-ec-spot-on')).toBe(true);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(host.querySelectorAll('.lg-ec-lit, .lg-ec-spot-on')).toHaveLength(0);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    const root = part(host, '.lg-ec');
    instance.fit({ width: 400, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-ec-k'))).toBeCloseTo(0.62, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-ec-k'))).toBe(1);

    await expectToolAtEverySize('expr-canvas-eq', () => {
      const shown = drawLectureControl('expr-canvas', EQUATION, 'top');
      shown.instance.setState({
        title: '解一元一次方程',
        badge: '移项合并',
        history: ['2(x+3)=x+11', '2x+6=x+11'],
        tokens: [...MOVED_TOKENS],
        caption: '把同类项移到同一边',
        highlighted: ['t2x', 'mx'],
        spotlight: null,
      });
      return shown;
    });
  });
});
