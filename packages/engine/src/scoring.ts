import type { WorkflowFile } from '@thinklet/contracts';
import { own } from './own.js';
import { isRecord, valueOf } from './references.js';
import { expandSequence, itemScope, type ExpandedScene, type ItemContext } from './sequence.js';

// Scoring (decision 0044). A practice's parts are the segments of its
// expanded sequence, each known by its label (the tag). A page is a scene
// with `answer`; its answer points are the elements of `answer.points`,
// each with the `item` the answer placeholder knows it by (its place in
// the list when it gives none) and its accepted `answer`, or, without
// points, one point whose accepted answers are `answer.accept`. A point
// is right when the child's answer is one of its accepted answers; a part
// is right when every point is right, none when no point is answered,
// and wrong otherwise.

/** An answer point of a page. */
export interface AnswerPoint {
  /** The point's id in a submission: its item as text, or `''` for a page's lone point. */
  id: string;
  /** What the answer placeholder calls the point; null for a page's lone point. */
  item: unknown;
  /** The answers that are right, as text. */
  accept: string[];
}

/** A part of a practice and its answer points. */
export interface AnswerPart {
  tag: string;
  points: AnswerPoint[];
}

/** How a part was answered. */
export type PartResult = 'right' | 'wrong' | 'none';

/** One point of a scored part: whether the child's answer is right, and the first accepted answer. */
export interface ScoredPoint {
  id: string;
  right: boolean;
  correct: string | null;
}

/** A scored part, and the ids of submitted answers that are not points of it. */
export interface PartScore {
  result: PartResult;
  points: ScoredPoint[];
  unknown: string[];
}

function isScalar(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

/** A value's accepted answers as text: a list, or one answer. */
function acceptedOf(value: unknown): string[] {
  const list: unknown[] = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return list.flatMap((answer) => (isScalar(answer) ? [String(answer)] : []));
}

/** A point's id: its item as text, or as JSON when the item is not plain. */
function idOf(item: unknown): string {
  return isScalar(item) ? String(item) : JSON.stringify(item);
}

/** The answer points of a page; none when the scene is not a page. */
export function pointsOf(scene: ExpandedScene): AnswerPoint[] {
  const answer = scene.scene.answer;
  if (answer === undefined) return [];
  const points = answer.points === undefined ? undefined : valueOf(answer.points, scene.scope);
  if (Array.isArray(points)) {
    return points.map((point: unknown, index) => {
      const fields = isRecord(point) ? point : {};
      const item = own(fields, 'item') ?? index;
      return { id: idOf(item), item, accept: acceptedOf(own(fields, 'answer')) };
    });
  }
  const accept = valueOf(answer.accept, scene.scope);
  return accept === undefined ? [] : [{ id: '', item: null, accept: acceptedOf(accept) }];
}

/**
 * Every part of a practice with the answer points of all its pages, in
 * order. The parameters are the item's, with its shared values in place.
 */
export function answerParts(
  workflow: Pick<WorkflowFile, 'params' | 'scenes' | 'sequence'>,
  params: Readonly<Record<string, unknown>>,
  context: ItemContext = { name: '', book: [] },
): AnswerPart[] {
  const expansion = expandSequence(workflow, itemScope(workflow, params, context));
  const parts = expansion.segments.map((segment) => ({
    tag: segment.label,
    points: [] as AnswerPoint[],
  }));
  for (const scene of expansion.scenes) {
    parts[scene.segment]?.points.push(...pointsOf(scene));
  }
  return parts;
}

/** Whether a child's answer is given: anything but nothing, null or an empty text. */
function isGiven(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}

/**
 * Scores a part: each point by the child's answer to it (`answers` holds
 * them by point id; a point not answered is absent), and the part as a
 * whole. Answers whose id is not a point of the part are listed apart.
 */
export function scorePart(part: AnswerPart, answers: Readonly<Record<string, unknown>>): PartScore {
  const ids = new Set(part.points.map((point) => point.id));
  let answered = 0;
  const points = part.points.map((point) => {
    const given = own(answers, point.id);
    if (isGiven(given)) answered++;
    const right = isScalar(given) && point.accept.includes(String(given));
    return { id: point.id, right, correct: point.accept[0] ?? null };
  });
  const all = points.length > 0 && points.every((point) => point.right);
  return {
    result: all ? 'right' : answered > 0 ? 'wrong' : 'none',
    points,
    unknown: Object.keys(answers).filter((id) => !ids.has(id)),
  };
}
