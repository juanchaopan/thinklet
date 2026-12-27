import type { WorkflowFile } from '@thinklet/contracts';
import { own } from './own.js';
import { isRecord, valueOf } from './references.js';
import { expandSequence, itemScope, type ExpandedScene, type ItemContext } from './sequence.js';

// Scoring (decision 0044). A practice's parts are the segments of its
// expanded sequence, each known by its label (the tag). A page is a scene
// with `answer`; its answer points are the elements of `answer.points`,
// each with the `item` the answer placeholder knows it by (its place in
// the list when it gives none) and its accepted `answer`, or, without
// points, one point whose accepted answers are `answer.accept`. Accepted
// answers support plain scalars (single or list) and unordered multi-value
// sets (`{ set: [...] }` or `{ sets: [[...], [...]] }`). A point is right
// when the child's answer matches its accepted spec; a part is right when
// every point is right, none when no point is answered (empty strings and
// empty arrays count as unanswered), and wrong otherwise.

/** Parsed accepted answers for one answer point: scalar choices and/or unordered sets. */
export interface AcceptedAnswers {
  /** Accepted plain scalar answers as text (empty for set-only points). */
  scalars: string[];
  /** Accepted unordered sets of deduplicated non-empty scalar strings (empty for scalar-only points). */
  sets: string[][];
}

/** An answer point of a page as the child answers it: its id and what the answer placeholder calls it. */
export interface PagePoint {
  /** The point's id in a submission: its item as text, or `''` for a page's lone point. */
  id: string;
  /** What the answer placeholder calls the point; null for a page's lone point. */
  item: unknown;
}

/** An answer point of a page, with its accepted answers. */
export interface AnswerPoint extends PagePoint {
  /** The scalar answers that are right, as text (empty for set-only points). */
  accept: string[];
  /** The unordered answer sets that are right (present when the point accepts sets). */
  acceptSets?: string[][];
}

/** A part of a practice and its answer points. */
export interface AnswerPart {
  tag: string;
  points: AnswerPoint[];
}

/** How a part was answered. */
export type PartResult = 'right' | 'wrong' | 'none';

/**
 * One point of a scored part: whether the child's answer is right, and the
 * canonical first accepted answer (a string for scalar points, a string array
 * for unordered set points, or null when none is configured).
 */
export interface ScoredPoint {
  id: string;
  right: boolean;
  correct: string | string[] | null;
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

/** Deduplicates non-empty scalar elements of a list, preserving authored order. */
function dedupeScalars(values: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const value of values) {
    if (!isScalar(value)) continue;
    const text = String(value);
    if (text === '' || seen.has(text)) continue;
    seen.add(text);
    unique.push(text);
  }
  return unique;
}

/** Extracts non-empty deduplicated sets from `{ set }` and/or `{ sets }` fields. */
function parseAcceptedSets(record: Readonly<Record<string, unknown>>): string[][] {
  const candidates: unknown[] = [];
  const singleSet = own(record, 'set');
  if (Array.isArray(singleSet)) candidates.push(singleSet);
  const multiSets = own(record, 'sets');
  if (Array.isArray(multiSets)) {
    for (const entry of multiSets as readonly unknown[]) candidates.push(entry);
  }
  return candidates.flatMap((candidate) => {
    if (!Array.isArray(candidate)) return [];
    const parsed = dedupeScalars(candidate);
    return parsed.length > 0 ? [parsed] : [];
  });
}

/**
 * Parses an authored accepted-answer spec into scalar choices and/or
 * unordered sets. Shared by practice scoring and lecture `await` turns.
 */
export function parseAcceptedAnswers(value: unknown): AcceptedAnswers {
  if (isScalar(value)) return { scalars: [String(value)], sets: [] };
  if (Array.isArray(value)) {
    return {
      scalars: value.flatMap((answer) => (isScalar(answer) ? [String(answer)] : [])),
      sets: [],
    };
  }
  return isRecord(value)
    ? { scalars: [], sets: parseAcceptedSets(value) }
    : { scalars: [], sets: [] };
}

/** Extracts an `AcceptedAnswers` spec from an `AnswerPoint`. */
export function acceptedOfPoint(
  point: Pick<AnswerPoint, 'accept' | 'acceptSets'>,
): AcceptedAnswers {
  return { scalars: point.accept, sets: point.acceptSets ?? [] };
}

/**
 * Whether a child's answer counts as given: anything except undefined, null,
 * empty string, or an array containing no non-empty values.
 */
export function isAnswerGiven(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false;
  if (Array.isArray(value)) {
    return value.some((entry) => entry !== undefined && entry !== null && entry !== '');
  }
  return true;
}

/** Defensive upper bound on elements accepted in one unordered answer set. */
const MAX_SET_ANSWERS = 64;

/**
 * Whether a child's given value matches an accepted-answer spec:
 * - Scalars match only scalar specs (never set-only specs).
 * - Non-empty arrays of non-empty scalars match only unordered set specs by
 *   deduplicated set equality (order-independent; never scalar-only specs).
 */
export function matchesAccepted(given: unknown, spec: AcceptedAnswers): boolean {
  if (isScalar(given)) {
    return spec.scalars.includes(String(given));
  }
  if (Array.isArray(given)) {
    if (spec.sets.length === 0 || given.length === 0 || given.length > MAX_SET_ANSWERS) {
      return false;
    }
    if (!given.every((entry) => isScalar(entry) && String(entry) !== '')) return false;
    const givenSet = new Set(given.map(String));
    return spec.sets.some(
      (accepted) =>
        accepted.length === givenSet.size && accepted.every((item) => givenSet.has(item)),
    );
  }
  return false;
}

/** Returns the canonical first accepted answer: first accepted set (as a fresh array), first scalar, or null. */
export function firstCorrectOf(spec: AcceptedAnswers): string | string[] | null {
  const firstSet = spec.sets.at(0);
  if (firstSet !== undefined) return [...firstSet];
  return spec.scalars.at(0) ?? null;
}

/** A point's id: its item as text, or as JSON when the item is not plain. */
function idOf(item: unknown): string {
  return isScalar(item) ? String(item) : JSON.stringify(item);
}

/** The elements of a page's `answer.points`, or undefined when it names no list. */
function listedPoints(scene: ExpandedScene): unknown[] | undefined {
  const points = scene.scene.answer?.points;
  const listed = points === undefined ? undefined : valueOf(points, scene.scope);
  return Array.isArray(listed) ? listed : undefined;
}

/** A listed point's fields, and the point as the child answers it: its item, else its place in the list. */
function listedPoint(point: unknown, index: number) {
  const fields = isRecord(point) ? point : {};
  const item = own(fields, 'item') ?? index;
  return { fields, point: { id: idOf(item), item } };
}

/** Attaches parsed accepted answers to a page point, omitting `acceptSets` for plain scalar points. */
function toAnswerPoint(point: PagePoint, raw: unknown): AnswerPoint {
  const parsed = parseAcceptedAnswers(raw);
  return parsed.sets.length > 0
    ? { ...point, accept: parsed.scalars, acceptSets: parsed.sets }
    : { ...point, accept: parsed.scalars };
}

/** The answer points of a page; none when the scene is not a page. */
export function pointsOf(scene: ExpandedScene): AnswerPoint[] {
  const answer = scene.scene.answer;
  if (answer === undefined) return [];
  const listed = listedPoints(scene);
  if (listed !== undefined) {
    return listed.map((element, index) => {
      const { fields, point } = listedPoint(element, index);
      return toAnswerPoint(point, own(fields, 'answer'));
    });
  }
  const accept = valueOf(answer.accept, scene.scope);
  return accept === undefined ? [] : [toAnswerPoint({ id: '', item: null }, accept)];
}

/**
 * The answer points of a page as the child answers them, whether or not
 * their answers came with the item: one for each element of
 * `answer.points`, else the page's lone point. A practice the browser
 * gets has no answers (only the backend sees them), and its pages have
 * these points all the same.
 */
export function pagePoints(scene: ExpandedScene): PagePoint[] {
  if (scene.scene.answer === undefined) return [];
  const listed = listedPoints(scene);
  if (listed === undefined) return [{ id: '', item: null }];
  return listed.map((element, index) => listedPoint(element, index).point);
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
    if (isAnswerGiven(given)) answered++;
    const spec = acceptedOfPoint(point);
    const right = matchesAccepted(given, spec);
    return { id: point.id, right, correct: firstCorrectOf(spec) };
  });
  const all = points.length > 0 && points.every((point) => point.right);
  return {
    result: all ? 'right' : answered > 0 ? 'wrong' : 'none',
    points,
    unknown: Object.keys(answers).filter((id) => !ids.has(id)),
  };
}
