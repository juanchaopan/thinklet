import type { WorkflowFile } from '@thinklet/contracts';
import { describe, expect, it } from 'vitest';
import { countGroups } from '../fixtures/count-groups.js';
import { checkReferences } from './references.js';

/** The fixture workflow with some of its parts written otherwise. */
function workflowWith(parts: Partial<WorkflowFile>): WorkflowFile {
  return { ...countGroups, ...parts };
}

/** The fixture's scenes with one scene's steps replaced. */
function withSteps(scene: string, steps: NonNullable<WorkflowFile['scenes'][string]['steps']>) {
  const scenes = countGroups.scenes;
  return workflowWith({ scenes: { ...scenes, [scene]: { ...scenes[scene], steps } } });
}

/** The problems a workflow's sequence and scenes have, leaving out its placeholders'. */
function sequenceProblems(workflow: WorkflowFile): string[] {
  return checkReferences(workflow).filter((problem) => !problem.startsWith('占位'));
}

describe('checkReferences', () => {
  it('finds nothing wrong in a workflow whose references all lead somewhere', () => {
    expect(checkReferences(countGroups)).toEqual([]);
  });

  it('reports a reference to a parameter that does not exist, saying where', () => {
    const workflow = withSteps('read', [
      { do: { control: 'narrator', call: 'narrate.say', with: '$lyrics.read' } },
    ]);
    expect(checkReferences(workflow)).toEqual([
      '幕 read 的 steps.0.do.with 引用的 $lyrics.read：没有 $lyrics 这个名字',
    ]);
  });

  it('reports a path the parameters do not declare', () => {
    const workflow = withSteps('item', [
      { do: { control: 'board', call: 'show.mark', with: '$entry.name' } },
    ]);
    expect(checkReferences(workflow)).toEqual([
      '幕 item 的 steps.0.do.with 引用的 $entry.name：路径不是流程声明的',
    ]);
  });

  it('reports a step into a value that holds nothing', () => {
    const workflow = withSteps('read', [
      { do: { control: 'board', call: 'show.count', with: '$title.size' } },
    ]);
    expect(checkReferences(workflow)).toEqual([
      '幕 read 的 steps.0.do.with 引用的 $title.size：路径不是流程声明的',
    ]);
  });

  it('reports a for name used outside its for', () => {
    const workflow = withSteps('read', [
      { do: { control: 'board', call: 'show.count', with: '$group.size' } },
    ]);
    expect(checkReferences(workflow)).toEqual([
      '幕 read 的 steps.0.do.with 引用的 $group.size：没有 $group 这个名字',
    ]);
  });

  it('checks condition keys and `has`, scene parameters, places and motions', () => {
    const scenes = countGroups.scenes;
    const workflow = workflowWith({
      scenes: {
        ...scenes,
        choose: {
          ...scenes['choose'],
          layout: 'stage',
          when: { '$group.colour': 'red', has: '$group.hint' },
          place: { main: '$side' },
          exit: { answer: { kind: 'fly', to: { control: 'board', item: '$group.tags' } } },
        },
      },
    });
    expect(checkReferences(workflow).sort()).toEqual(
      [
        '幕 choose 的 when.$group.colour 引用的 $group.colour：路径不是流程声明的',
        '幕 choose 的 when.has 引用的 $group.hint：路径不是流程声明的',
        '幕 choose 的 place.main 引用的 $side：没有 $side 这个名字',
        '幕 choose 的 exit.answer.to.item 引用的 $group.tags：路径不是流程声明的',
      ].sort(),
    );
  });

  it('takes a scene parameter, a `with` name and the names the engine gives', () => {
    const workflow = workflowWith({
      sequence: [
        {
          for: '$groups',
          as: 'group',
          sequence: [{ scene: 'choose', with: { side: 'board' } }],
        },
      ],
      scenes: {
        ...countGroups.scenes,
        choose: {
          layout: 'stage',
          params: { on: { default: 'answer' } },
          place: { main: '$on', side: '$side' },
          steps: [
            { do: { control: 'board', call: 'show.list', with: '$book.units.0.items.0.id' } },
          ],
        },
      },
    });
    expect(checkReferences(workflow)).toEqual([]);
  });

  it('reports references in the sequence: a for, a condition, a segment and a start step', () => {
    const workflow = workflowWith({
      sequence: [
        { scene: 'read', when: { $mode: 'quick' } },
        {
          for: '$groups.0.items',
          as: 'entry',
          segment: '$entry.label',
          start: [{ do: { control: 'board', call: 'show.clear', with: '$entry.size' } }],
          sequence: [],
        },
        { for: '$title', sequence: [] },
      ],
    });
    expect(sequenceProblems(workflow)).toEqual([
      '顺序第 1 项 的 when.$mode 引用的 $mode：没有 $mode 这个名字',
      '顺序第 2 项 的 segment 引用的 $entry.label：路径不是流程声明的',
      '顺序第 2 项 的 start.0.do.with 引用的 $entry.size：路径不是流程声明的',
      '顺序第 3 项的 for 引用的 $title 不是列表',
    ]);
  });

  it('reports a scene the sequence names that does not exist', () => {
    const workflow = workflowWith({ sequence: ['read', { for: '$groups', sequence: ['recap'] }] });
    expect(sequenceProblems(workflow)).toEqual(['顺序第 2 项的 sequence 第 1 项的幕 recap 不存在']);
  });

  it('reports a for name that hides a parameter or a name the engine gives', () => {
    const workflow = workflowWith({
      sequence: [
        { for: '$groups', as: 'title', sequence: [] },
        { for: '$groups', as: 'item', sequence: [] },
      ],
    });
    expect(sequenceProblems(workflow)).toEqual([
      '顺序第 1 项的 for 用的名字 title 已经是 $title，会把它遮住，换一个名字',
      '顺序第 2 项的 for 用的名字 item 已经是 $item，会把它遮住，换一个名字',
    ]);
  });

  it('checks the item and book context by what the engine gives', () => {
    const workflow = withSteps('read', [
      { do: { control: 'board', call: 'show.title', with: '$item.title' } },
      { do: { control: 'board', call: 'show.list', with: '$paths.speech' } },
    ]);
    expect(checkReferences(workflow)).toEqual([
      '幕 read 的 steps.0.do.with 引用的 $item.title：路径不是流程声明的',
    ]);
  });

  it('takes a placeholder input that leads somewhere in one scene, and reports one that leads nowhere in any', () => {
    const controls = {
      ...countGroups.controls,
      answer: {
        needs: ['answer'],
        inputs: { options: '$group.options', side: '$on', hint: '$group.hint', x: '$nothing' },
      },
    };
    expect(checkReferences(workflowWith({ controls }))).toEqual([
      '占位 answer 的 inputs.hint 引用的 $group.hint：路径不是流程声明的',
      '占位 answer 的 inputs.x 引用的 $nothing：没有 $nothing 这个名字',
    ]);
  });

  it('checks placeholder inputs against the parameters when the sequence reaches no scene', () => {
    const workflow = workflowWith({ sequence: [{ for: '$groups', sequence: [] }] });
    expect(checkReferences(workflow)).toEqual([
      '占位 answer 的 inputs 引用的 $group.options：没有 $group 这个名字',
    ]);
  });
});
