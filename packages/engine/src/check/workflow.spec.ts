import type { WorkflowFile } from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import { answerPages } from '../fixtures/answer-pages.js';
import { testComponents } from '../fixtures/components.js';
import { countGroups } from '../fixtures/count-groups.js';
import { checkWorkflow, placementsOf } from './workflow.js';

/** The fixture workflow with some of its parts written otherwise. */
function workflowWith(
  parts: Partial<WorkflowFile>,
  base: WorkflowFile = countGroups,
): WorkflowFile {
  return { ...base, ...parts };
}

/** The fixture's scenes with one scene changed. */
function withScene(name: string, scene: Partial<WorkflowFile['scenes'][string]>): WorkflowFile {
  const scenes = countGroups.scenes;
  return workflowWith({
    scenes: { ...scenes, [name]: { ...scenes[name], layout: 'stage', ...scene } },
  });
}

const check = (workflow: WorkflowFile) => checkWorkflow(workflow, testComponents);

describe('checkWorkflow', () => {
  it('finds nothing wrong in workflows whose names all lead somewhere', () => {
    expect(check(countGroups)).toEqual([]);
    expect(check(answerPages)).toEqual([]);
  });

  it('asks every workflow for a required title', () => {
    const params = { ...countGroups.params, title: { type: 'text' } };
    expect(check(workflowWith({ params }))).toEqual([
      'params 要声明必填的 title（type: text，required: true）：题目的标题，也是讲题所在单元的名称',
    ]);
  });

  it('reports a default component the index does not know, or one without a needed interface', () => {
    const controls = {
      ...answerPages.controls,
      submit: { needs: ['submit'], component: 'tally' },
      card: { needs: ['card'], component: 'scroll' },
    };
    expect(check(workflowWith({ controls }, answerPages))).toEqual([
      '占位 submit 的默认组件 tally 没有实现接口 submit',
      '占位 card 的默认组件 scroll 不在组件目录里',
    ]);
  });

  it('reports the references it finds', () => {
    const workflow = withScene('read', {
      steps: [{ do: { control: 'board', call: 'show.it', with: '$nothing' } }],
    });
    expect(check(workflow)).toEqual([
      '幕 read 的 steps.0.do.with 引用的 $nothing：没有 $nothing 这个名字',
    ]);
  });

  it('reports a scene whose layout does not exist', () => {
    expect(check(withScene('read', { layout: 'sheet' }))).toEqual(['幕 read 的排法 sheet 不存在']);
  });

  it('reports what a scene places: a placeholder that is not one, two in a region, a region a variant lacks', () => {
    const workflow = withScene('read', {
      place: { main: ['board', 'answer'], dock: 'teacher', side: 'board' },
    });
    expect(check(workflow)).toEqual([
      '幕 read 往区域 main 放了 2 个占位，一个区域只放一个',
      '幕 read 往区域 dock 放的 teacher 不是流程声明的占位',
      '幕 read 往区域 side 放占位，排法 stage 第 1 种没有这个区域',
    ]);
  });

  it('reports a placeholder placed in a container rather than in one of its regions', () => {
    const stage = countGroups.layouts['stage'];
    const variants = stage?.variants ?? [];
    const layouts = {
      stage: { ...stage, variants, regions: { dock: { regions: ['say'], flow: 'row' as const } } },
    };
    expect(check(workflowWith({ layouts }))).toContain(
      '幕 read 往区域 dock 放占位，排法 stage 第 1 种里它是容器，要放进它里面的一个区域',
    );
  });

  it('takes a scene parameter as each placeholder it can stand for', () => {
    const sequence = [
      { for: '$groups', as: 'group', sequence: [{ scene: 'choose', with: { on: 'helper' } }] },
    ];
    expect(check(workflowWith({ sequence }))).toEqual([
      '幕 choose 往区域 main 放的 helper 不是流程声明的占位',
      '幕 choose 的 steps.0.await.control 的 $on 可以是 helper，它不是流程声明的占位',
    ]);
  });

  it('reports steps, motions and answers on placeholders that are not declared', () => {
    const workflow = withScene('read', {
      enter: { board: { kind: 'fly', from: 'dock' } },
      exit: { slate: { kind: 'fly', to: 'corner' } },
      answer: { control: 'answers' },
      leave: [{ exit: 'board', motion: { kind: 'fly', to: { control: 'pad', item: 1 } } }],
      steps: [
        { together: [{ do: { control: 'pen', call: 'show.it', from: 'narrator' } }] },
        {
          await: {
            control: 'answer',
            event: 'answer.given',
            accept: 1,
            right: [{ enter: 'board' }],
            wrong: [{ steps: [{ do: { control: 'chalk', call: 'show.it' } }], then: 'retry' }],
          },
        },
      ],
    });
    expect(check(workflow)).toEqual([
      '幕 read 的 exit.slate 的 slate 不是流程声明的占位',
      '幕 read 的 exit.slate.to 的 corner 不是流程声明的占位，也不是排法里的区域',
      '幕 read 的 answer.control 的 answers 不是流程声明的占位',
      '幕 read 的 leave.0.motion.to.control 的 pad 不是流程声明的占位',
      '幕 read 的 steps.0.together.0.do.control 的 pen 不是流程声明的占位',
      '幕 read 的 steps.1.await.wrong.0.steps.0.do.control 的 chalk 不是流程声明的占位',
    ]);
  });

  it('reports a start step on a placeholder that is not declared', () => {
    const start = [{ do: { control: 'chalk', call: 'show.it' } }];
    const sequence = [{ for: '$groups', as: 'group', start, sequence: ['count'] }];
    expect(check(workflowWith({ sequence }))).toEqual([
      '顺序第 1 项的 start.0.do.control 的 chalk 不是流程声明的占位',
    ]);
  });
});

describe('placementsOf', () => {
  it('lays the scene’s placements over its layout’s', () => {
    const scene = countGroups.scenes['choose'];
    expect(scene && placementsOf(countGroups, scene)).toEqual({
      main: ['$on'],
      dock: ['narrator'],
    });
    expect(placementsOf(countGroups, { layout: 'none', place: { a: null } })).toEqual({ a: [] });
  });
});
