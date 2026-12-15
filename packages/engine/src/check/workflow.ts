import type { LayoutSpec, SceneSpec, WorkflowFile } from '@thinklet/contracts';
import { componentEntry, type ComponentIndex } from '../component-index.js';
import { checkLayouts, layoutRegions } from './layouts.js';
import { checkReferences } from './references.js';
import { nameCandidates, workflowUses, type Use } from './uses.js';

// A workflow checked on its own, before any item uses it: its references,
// its layouts, the title every item gives, the default components of its
// placeholders, and every name it writes for a placeholder, a region or a
// screen.

/** The parameter every workflow declares: an item's title, which also names a lecture's unit. */
export const TITLE_PARAM = 'title';

function titleProblems(workflow: WorkflowFile): string[] {
  const title = Object.hasOwn(workflow.params, TITLE_PARAM)
    ? workflow.params[TITLE_PARAM]
    : undefined;
  if (title?.type === 'text' && title.required === true) return [];
  return [
    `params 要声明必填的 ${TITLE_PARAM}（type: text，required: true）：题目的标题，也是讲题所在单元的名称`,
  ];
}

function componentProblems(workflow: WorkflowFile, index: ComponentIndex): string[] {
  return Object.entries(workflow.controls).flatMap(([name, control]) => {
    const component = control.component;
    if (component === undefined) return [];
    const entry = componentEntry(index, component);
    if (entry === undefined) return [`占位 ${name} 的默认组件 ${component} 不在组件目录里`];
    return (control.needs ?? [])
      .filter((face) => !entry.implements.includes(face))
      .map((face) => `占位 ${name} 的默认组件 ${component} 没有实现接口 ${face}`);
  });
}

/** Every region a workflow's layouts name: in an area map, or in region settings. */
function regionNames(layouts: Readonly<Record<string, LayoutSpec>>): Set<string> {
  const names = new Set<string>();
  for (const layout of Object.values(layouts)) {
    for (const name of Object.keys(layout.regions ?? {})) names.add(name);
    for (const variant of layout.variants) {
      const cells = variant.areas.flatMap((row) => row.trim().split(/\s+/));
      for (const name of [...cells, ...Object.keys(variant.regions ?? {})]) names.add(name);
    }
  }
  return names;
}

function problemOf(use: Use, name: string): string {
  const what =
    use.kind === 'target' ? '不是流程声明的占位，也不是排法里的区域' : '不是流程声明的占位';
  return use.name === name
    ? `${use.where} 的 ${name} ${what}`
    : `${use.where} 的 ${use.name} 可以是 ${name}，它${what}`;
}

/** The problems of the names a workflow writes for placeholders and targets outside its placements. */
function useProblems(workflow: WorkflowFile): string[] {
  const candidates = nameCandidates(workflow);
  const regions = regionNames(workflow.layouts);
  return workflowUses(workflow).flatMap((use) =>
    candidates(use)
      .filter((name) => !Object.hasOwn(workflow.controls, name))
      .filter((name) => use.kind !== 'target' || !regions.has(name))
      .map((name) => problemOf(use, name)),
  );
}

/** What a scene places in each region: its layout's placements, with the scene's over them. */
export function placementsOf(
  workflow: Pick<WorkflowFile, 'layouts'>,
  scene: SceneSpec,
): Record<string, string[]> {
  const layout = Object.hasOwn(workflow.layouts, scene.layout)
    ? workflow.layouts[scene.layout]
    : undefined;
  const place = { ...layout?.place, ...scene.place };
  return Object.fromEntries(
    Object.entries(place).map(([region, placed]) => [region, [placed ?? []].flat()]),
  );
}

/** The problems of the regions a scene places in: each one a region, not a container, in every variant. */
function regionProblems(scene: string, spec: SceneSpec, layout: LayoutSpec, region: string) {
  return layout.variants.flatMap((variant, index) => {
    const regions = layoutRegions(layout, variant);
    const at = `幕 ${scene} 往区域 ${region} 放占位，排法 ${spec.layout} 第 ${index + 1} 种`;
    if (regions.containers.has(region)) return [`${at}里它是容器，要放进它里面的一个区域`];
    return regions.leaves.has(region) ? [] : [`${at}没有这个区域`];
  });
}

/** The problems of what a scene places: one placeholder a region, each one declared, in a region every variant has. */
function placementProblems(workflow: WorkflowFile, scene: string, spec: SceneSpec): string[] {
  const layout = Object.hasOwn(workflow.layouts, spec.layout)
    ? workflow.layouts[spec.layout]
    : undefined;
  if (layout === undefined) return [`幕 ${scene} 的排法 ${spec.layout} 不存在`];
  const candidates = nameCandidates(workflow);
  return Object.entries(placementsOf(workflow, spec)).flatMap(([region, placed]) => {
    if (placed.length === 0) return [];
    const problems = placed
      .flatMap((name) => candidates({ name, scene }))
      .filter((name) => !Object.hasOwn(workflow.controls, name))
      .map((name) => `幕 ${scene} 往区域 ${region} 放的 ${name} 不是流程声明的占位`);
    if (placed.length > 1) {
      problems.push(`幕 ${scene} 往区域 ${region} 放了 ${placed.length} 个占位，一个区域只放一个`);
    }
    return [...problems, ...regionProblems(scene, spec, layout, region)];
  });
}

/**
 * The problems of a workflow on its own, each saying where in it; the
 * component index names the components its placeholders default to.
 */
export function checkWorkflow(workflow: WorkflowFile, index: ComponentIndex): string[] {
  const problems = [
    ...titleProblems(workflow),
    ...checkReferences(workflow),
    ...checkLayouts(workflow),
    ...componentProblems(workflow, index),
    ...Object.entries(workflow.scenes).flatMap(([scene, spec]) =>
      placementProblems(workflow, scene, spec),
    ),
    ...useProblems(workflow),
  ];
  return [...new Set(problems)];
}
