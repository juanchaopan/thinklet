import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../../../testing/accessibility';
import { useLogicTools } from '../../../../../../testing/logic-tools';
import { expectToolAtEverySize, part } from '../../../../../../testing/teach-tools';
import {
  drawControl,
  drawLectureControl,
  removeStages,
} from '../../../engine/testing/stage-controls';
import './flow-chart';

const LOOP_GRAPH = {
  title: '循环推演机器',
  badge: '循环检测',
  nodes: [
    { id: 'src', kind: 'start', col: 0, row: 0, label: '起点 $n$' },
    { id: 'calc', kind: 'op', col: 1, row: 0, label: '$2n + 3$', inverse: '$(y-3)\\div 2$' },
    { id: 'chk', kind: 'cond', col: 2, row: 0, label: '$> 15$?' },
    { id: 'dst', kind: 'end', col: 3, row: 0, label: '结果 $y$' },
  ],
  edges: [
    { id: 'a1', from: 'src', to: 'calc' },
    { id: 'a2', from: 'calc', to: 'chk' },
    { id: 'a3', from: 'chk', to: 'dst', label: '是', branch: 'yes' },
    { id: 'a4', from: 'chk', to: 'calc', label: '否，继续', branch: 'loop', bend: 'bottom' },
  ],
};

const BRANCH_GRAPH = {
  title: '奇偶分流机器',
  badge: '倒推验算',
  nodes: [
    { id: 'src', kind: 'start', col: 0, row: 1, label: '起点 $n$' },
    { id: 'chk', kind: 'cond', col: 1, row: 1, label: '$n$ 为偶数?' },
    { id: 'b1', kind: 'op', col: 2, row: 0, label: '$n \\div 2$', inverse: '$2y$', tone: 'blue' },
    { id: 'b2', kind: 'op', col: 2, row: 2, label: '$n + 5$', inverse: '$y - 5$', tone: 'wood' },
    { id: 'dst', kind: 'end', col: 3, row: 1, label: '结果 $y$' },
  ],
  edges: [
    { id: 'g0', from: 'src', to: 'chk' },
    { id: 'gy', from: 'chk', to: 'b1', label: '是', branch: 'yes' },
    { id: 'gn', from: 'chk', to: 'b2', label: '否', branch: 'no' },
    { id: 'go1', from: 'b1', to: 'dst' },
    { id: 'go2', from: 'b2', to: 'dst' },
  ],
};

beforeAll(async () => {
  await useLogicTools('logic/flow-chart/flow-chart.css');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeStages();
});

describe('flow-chart', () => {
  it('runs multi-round flow.run with clearTrace: false, handles flow.tap and passes axe', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const control = drawLectureControl('flow-chart', LOOP_GRAPH, 'top');
    const { host, instance } = control;

    await userEvent.click(part(host, '[data-node-id="calc"]'));
    expect(control.events).toEqual([{ name: 'flow.tap', id: 'calc' }]);
    expect(cue).toHaveBeenCalledWith('tick');

    await instance.call(
      'flow.run',
      {
        startValue: '$3$',
        clearTrace: true,
        roundLabel: '第 1 轮',
        steps: [
          { edgeId: 'a1', toNode: 'calc', value: '$9$' },
          { edgeId: 'a2', toNode: 'chk', value: '$9$', verdict: 'no' },
          { edgeId: 'a4', toNode: 'calc', value: '$9$' },
        ],
      },
      { hurry: true },
    );
    expect(host.querySelectorAll('.lg-fc-trace-chip')).toHaveLength(1);
    expect(host.querySelector('.lg-fc-verdict-no')).not.toBeNull();

    // Multi-round continuation preserves the first round trace chip when clearTrace is false.
    await instance.call(
      'flow.run',
      {
        startValue: '$9$',
        clearTrace: false,
        roundLabel: '第 2 轮',
        steps: [
          { edgeId: 'a2', toNode: 'chk', value: '$21$', verdict: 'yes' },
          { edgeId: 'a3', toNode: 'dst', value: '$21$' },
        ],
        caption: '累计推演 2 轮后输出 $21$',
      },
      { hurry: true },
    );
    expect(host.querySelectorAll('.lg-fc-trace-chip')).toHaveLength(2);
    expect(host.querySelector('.lg-fc-ball')).not.toBeNull();
    expect(part(host, '.lg-fc-caption').textContent).toContain('21');

    expect((instance.call('positions.rect', 'calc') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect', 'a1') as TeachRect | null)?.width).toBeGreaterThan(0);
    expect((instance.call('positions.rect', 'trace') as TeachRect | null)?.width).toBeGreaterThan(
      0,
    );
    expect(instance.call('positions.rect', 'missing')).toBeNull();
    expect(() => instance.call('flow.unknown')).toThrow('flow-chart: flow.unknown');

    await expectNoAxeViolations(host);
  });

  it('runs flow.backtrack with append: true for valid + invalid paths and clears via flow.clearTrace', async () => {
    const { host, instance } = drawLectureControl('flow-chart', BRANCH_GRAPH, 'top');

    await instance.call(
      'flow.backtrack',
      {
        targetValue: '$8$',
        paths: [
          {
            id: 'bt-even-ok',
            label: '偶数支路',
            valid: true,
            result: '$n = 16$',
            checkNote: '16 是偶数，满足前提',
            edges: [
              { edgeId: 'go1', fromNode: 'b1', value: '$16$' },
              { edgeId: 'gy', fromNode: 'chk', value: '$16$' },
              { edgeId: 'g0', fromNode: 'src', value: '$16$' },
            ],
          },
        ],
      },
      { hurry: true },
    );
    expect(host.querySelectorAll('.lg-fc-bt-card-valid')).toHaveLength(1);
    expect(
      host.querySelector('[data-edge-id="go1"]')?.classList.contains('lg-fc-edge-rev-valid'),
    ).toBe(true);
    expect(host.querySelectorAll('.lg-fc-inv-badge').length).toBeGreaterThanOrEqual(1);

    // Append second invalid path while preserving prior valid card and green edge.
    await instance.call(
      'flow.backtrack',
      {
        targetValue: '$8$',
        append: true,
        paths: [
          {
            id: 'bt-even-ok',
            label: '重复项应去重',
            valid: true,
            result: '$n = 16$',
            edges: [],
          },
          {
            id: 'bt-odd-bad',
            label: '奇数支路（矛盾）',
            valid: false,
            result: '$n = 4$',
            checkNote: '4 为偶数，不走否分支',
            edges: [
              { edgeId: 'go2', fromNode: 'b2', value: '$4$' },
              { edgeId: 'gn', fromNode: 'chk', value: '$4$' },
            ],
          },
        ],
      },
      { hurry: true },
    );
    expect(host.querySelectorAll('.lg-fc-bt-card')).toHaveLength(2);
    expect(host.querySelectorAll('.lg-fc-bt-card-valid')).toHaveLength(1);
    expect(host.querySelectorAll('.lg-fc-bt-card-invalid')).toHaveLength(1);
    expect(
      host.querySelector('[data-edge-id="go1"]')?.classList.contains('lg-fc-edge-rev-valid'),
    ).toBe(true);
    expect(
      host.querySelector('[data-edge-id="go2"]')?.classList.contains('lg-fc-edge-rev-invalid'),
    ).toBe(true);
    expect(
      (instance.call('positions.rect', 'backtrack') as TeachRect | null)?.width,
    ).toBeGreaterThan(0);

    await expectNoAxeViolations(host);

    instance.call('flow.clearTrace', {});
    expect(host.querySelector('.lg-fc-backtrack')).toBeNull();
    expect(host.querySelector('.lg-fc-inv-badge')).toBeNull();
  });

  it('handles flow.set, point.*, stop(), state roundtrip, fit() and practice-mode mute', async () => {
    const cue = vi.spyOn(Sound, 'cue');
    const practice = drawControl('flow-chart', LOOP_GRAPH, 'top');
    const { host, instance } = practice;

    await userEvent.click(part(host, '[data-node-id="src"]'));
    expect(practice.events).toEqual([{ name: 'flow.tap', id: 'src' }]);
    expect(cue).not.toHaveBeenCalled();

    instance.call('point.highlight', ['calc']);
    expect(part(host, '[data-node-id="calc"]').classList.contains('lg-fc-lit')).toBe(true);
    instance.call('point.spotlight', ['chk']);
    expect(part(host, '.lg-fc').classList.contains('lg-fc-has-spot')).toBe(true);
    expect(part(host, '[data-node-id="chk"]').classList.contains('lg-fc-spot')).toBe(true);

    const saved = instance.getState();
    instance.call('point.clear');
    expect(part(host, '.lg-fc').classList.contains('lg-fc-has-spot')).toBe(false);
    instance.setState(saved);
    expect(instance.getState()).toEqual(saved);

    instance.call('flow.set', BRANCH_GRAPH);
    expect(host.querySelector('[data-node-id="b2"]')).not.toBeNull();

    // Active animation preserves its moving ball/trail across fit() and cleans up completely on stop().
    const pending = instance.call('flow.run', {
      startValue: '$16$',
      duration: 5000,
      steps: [
        { edgeId: 'g0', toNode: 'chk', value: '$16$', verdict: 'yes' },
        { edgeId: 'gy', toNode: 'b1', value: '$8$' },
      ],
    }) as Promise<void>;
    await new Promise((r) => window.setTimeout(r, 240));
    expect(host.querySelector('.lg-fc-ball')).not.toBeNull();
    expect(host.querySelector('.lg-fc-edge-trail')).not.toBeNull();

    instance.fit({ width: 520, height: 320 });
    expect(host.querySelector('.lg-fc-ball')).not.toBeNull();
    expect(host.querySelector('.lg-fc-edge-trail')).not.toBeNull();

    instance.stop();
    await pending;
    expect(host.querySelectorAll('.lg-fc-ball')).toHaveLength(0);
    expect(host.querySelectorAll('.lg-fc-edge-trail')).toHaveLength(0);

    const root = part(host, '.lg-fc');
    instance.fit({ width: 360, height: 60 });
    expect(Number(root.style.getPropertyValue('--lg-fc-k'))).toBeCloseTo(0.64, 2);
    instance.fit(null);
    expect(Number(root.style.getPropertyValue('--lg-fc-k'))).toBe(1);
  });

  it('matches screenshot baselines across viewport sizes', async () => {
    await expectToolAtEverySize('flow-chart-loop', () => {
      const shown = drawLectureControl('flow-chart', LOOP_GRAPH, 'top');
      shown.instance.call(
        'flow.run',
        {
          startValue: '$3$',
          clearTrace: true,
          steps: [
            { edgeId: 'a1', toNode: 'calc', value: '$9$' },
            {
              edgeId: 'a2',
              toNode: 'chk',
              value: '$9$',
              verdict: 'no',
              roundLabel: '第 1 轮',
              traceText: '$3 \\to 9$',
            },
            { edgeId: 'a4', toNode: 'calc', value: '$9$' },
            {
              edgeId: 'a2',
              toNode: 'chk',
              value: '$21$',
              verdict: 'yes',
              roundLabel: '第 2 轮',
              traceText: '$9 \\to 21$',
            },
            { edgeId: 'a3', toNode: 'dst', value: '$21$' },
          ],
          caption: '循环 2 轮后满足 $>15$，输出 $21$',
        },
        { hurry: true },
      );
      return shown;
    });
  });
});
