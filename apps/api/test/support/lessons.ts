import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Child, FamilyDetail } from '@thinklet/contracts';
import request from 'supertest';
import { importLessonContent } from './app.js';
import {
  acquire,
  bookPath,
  childLoginCookie,
  LESSON_BOOK,
  LOGIC_BOOK,
  setReaders,
} from './books.js';
import { addChild } from './children.js';
import { TEST_APP_ORIGIN } from './containers.js';
import { query } from './database.js';
import { createFamily, signInParent, type Parent, type RunningApp } from './families.js';
import { lessonContentDirectory, uploadLessonContent } from './lesson-content.js';
import type { Target } from './login.js';

// Shared route builders, child HTTP client and database assertions for
// integration and security tests of the lesson APIs.

/** Parent book contents route, with optional `?child=` query parameter. */
export function familyContentsPath(familyId: string, bookId: string, childId?: string): string {
  const base = `${bookPath(familyId, bookId)}/contents`;
  return childId === undefined ? base : `${base}?child=${encodeURIComponent(childId)}`;
}

/** Parent item preview route, with optional `?v=` content hash query parameter. */
export function familyItemPath(
  familyId: string,
  bookId: string,
  name: string,
  version?: string,
): string {
  const base = `${bookPath(familyId, bookId)}/items/${name}`;
  return version === undefined ? base : `${base}?v=${encodeURIComponent(version)}`;
}

/** Child single-book route. */
export const childBookPath = (bookId: string) => `/api/child/books/${bookId}`;

/** Child mark-book-opened route. */
export const childBookOpenedPath = (bookId: string) => `/api/child/books/${bookId}/opened`;

/** Child book contents route. */
export const childContentsPath = (bookId: string) => `/api/child/books/${bookId}/contents`;

/** Child item payload route, with optional `?v=` content hash query parameter. */
export function childItemPath(bookId: string, name: string, version?: string): string {
  const base = `/api/child/books/${bookId}/items/${name}`;
  return version === undefined ? base : `${base}?v=${encodeURIComponent(version)}`;
}

/** Child practice part submission route. */
export function childSubmissionPath(bookId: string, name: string, tag: string): string {
  return `/api/child/books/${bookId}/items/${name}/parts/${encodeURIComponent(tag)}/submission`;
}

/** Child mark-lecture-watched route. */
export const childWatchedPath = (bookId: string, name: string) =>
  `/api/child/books/${bookId}/items/${name}/watched`;

/** Child create-study-session route. */
export const childSessionsPath = (bookId: string, name: string) =>
  `/api/child/books/${bookId}/items/${name}/sessions`;

/** Child update-study-session route. */
export const childSessionPath = (sessionId: string) => `/api/child/study-sessions/${sessionId}`;

/** Shared item asset file route, with optional `?v=` content hash query parameter. */
export function itemFileUrl(bookId: string, name: string, path: string, version?: string): string {
  const base = `/api/books/${bookId}/items/${name}/files/${path}`;
  return version === undefined ? base : `${base}?v=${encodeURIComponent(version)}`;
}

/** Child-authenticated HTTP client returning Supertest responses. */
export interface ChildClient {
  get(path: string): Promise<request.Response>;
  post(path: string, body?: object): Promise<request.Response>;
  put(path: string, body?: object): Promise<request.Response>;
  patch(path: string, body: object): Promise<request.Response>;
}

/** Sends HTTP requests authenticated as the given child with this site's Origin. */
export function asChild(target: Target, childId: string): ChildClient {
  const auth = async (call: request.Test): Promise<request.Response> =>
    call.set('Origin', TEST_APP_ORIGIN).set('Cookie', await childLoginCookie(childId));
  return {
    get: (path) => auth(request(target).get(path)),
    post: (path, body) => auth(request(target).post(path).send(body)),
    put: (path, body) => auth(request(target).put(path).send(body)),
    patch: (path, body) => auth(request(target).patch(path).send(body)),
  };
}

/** Uploads the fixed lesson content fixtures into the throwaway bucket and imports them. */
export async function loadLessonFixtures(running: RunningApp): Promise<void> {
  await uploadLessonContent(running.storage);
  await importLessonContent(running.databaseUrl, running.storage);
}

/**
 * Clones the fixed lesson fixtures with gated units for both official books:
 * - `abrsm-theory-grade-5`: unit 1 (`free: true`), unit 2 (`free: false`),
 *   unit 3 (`free` omitted, verifying the default `true`);
 * - `thinking-adventure-grade-6`: units 1–2 (`free: true`) and unit 3
 *   (`free: false`), matching its two-free-unit launch configuration.
 * Uploads and imports both books into the throwaway environment.
 */
export async function loadGatedLessonFixtures(running: RunningApp): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'thinklet-gated-lesson-'));
  try {
    cpSync(lessonContentDirectory, dir, { recursive: true });
    const musicBookDir = join(dir, 'books', LESSON_BOOK);
    const bonusDir = join(musicBookDir, 'items', 'bonus-intro');
    cpSync(join(musicBookDir, 'items', 'pitch-intro'), bonusDir, { recursive: true });
    const bonusItemPath = join(bonusDir, 'item.yaml');
    writeFileSync(
      bonusItemPath,
      readFileSync(bonusItemPath, 'utf8').replace('title: 基础音高', 'title: 默认免费单元'),
    );
    writeFileSync(
      join(musicBookDir, 'book.yaml'),
      [
        'shared:',
        '  glossary: shared/glossary.yaml',
        'units:',
        '  - free: true',
        '    lecture: rhythm-intro',
        '    practices:',
        '      - rhythm-practice-1',
        '  - free: false',
        '    lecture: pitch-intro',
        '    practices:',
        '      - pitch-practice-1',
        '  - lecture: bonus-intro',
        '    practices:',
        '      - rhythm-practice-2',
      ].join('\n'),
    );

    const logicBookDir = join(dir, 'books', LOGIC_BOOK);
    cpSync(musicBookDir, logicBookDir, { recursive: true });
    writeFileSync(
      join(logicBookDir, 'book.yaml'),
      [
        'shared:',
        '  glossary: shared/glossary.yaml',
        'units:',
        '  - free: true',
        '    lecture: rhythm-intro',
        '    practices:',
        '      - rhythm-practice-1',
        '  - free: true',
        '    lecture: bonus-intro',
        '    practices:',
        '      - rhythm-practice-2',
        '  - free: false',
        '    lecture: pitch-intro',
        '    practices:',
        '      - pitch-practice-1',
      ].join('\n'),
    );

    await uploadLessonContent(running.storage, dir);
    await importLessonContent(running.databaseUrl, running.storage);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Household with imported lesson content and one child assigned the lesson book. */
export interface LessonHousehold {
  readonly parent: Parent;
  readonly family: FamilyDetail;
  readonly child: Child;
}

/** Uploads lesson fixtures, creates a family and child, acquires the lesson book and assigns it. */
export async function setupAssignedLessonHousehold(
  running: RunningApp,
  load: (app: RunningApp) => Promise<void> = loadLessonFixtures,
): Promise<LessonHousehold> {
  await load(running);
  const parent = await signInParent(running.server, { name: '林悦' });
  const family = await createFamily(running.server, parent);
  const child = await addChild(running.server, parent, family.id, { nickname: '小米' });
  await acquire(running.server, parent, family.id, LESSON_BOOK);
  await setReaders(running.server, parent, { familyId: family.id, bookId: LESSON_BOOK }, [
    child.id,
  ]);
  return { parent, family, child };
}

/** Calls the three child learning-progress write endpoints (submission, watched, session) on one unit. */
export function callChildProgressEndpoints(
  target: Target,
  childId: string,
  items: { lecture: string; practice: string; part: string; answer: string },
  bookId = LESSON_BOOK,
): Promise<request.Response[]> {
  const client = asChild(target, childId);
  return Promise.all([
    client.post(childSubmissionPath(bookId, items.practice, items.part), {
      answers: { '': items.answer },
    }),
    client.put(childWatchedPath(bookId, items.lecture)),
    client.post(childSessionsPath(bookId, items.lecture)),
  ]);
}

/** Reads the imported `sha256` content hash of one lesson item from `lesson_items`. */
export async function itemHashOf(
  databaseUrl: string,
  name: string,
  bookId = LESSON_BOOK,
): Promise<string> {
  const [row] = await query<{ sha256: string }>(
    databaseUrl,
    'select sha256 from lesson_items where book_id = $1 and name = $2',
    [bookId, name],
  );
  if (row === undefined) {
    throw new Error(`No imported lesson item ${bookId}/${name}`);
  }
  return row.sha256;
}

/** Counts stored study records across all three study-record tables for a child and book. */
export async function studyRecordCounts(
  databaseUrl: string,
  childId: string,
  bookId = LESSON_BOOK,
): Promise<{ practiceResults: number; lectureViews: number; studySessions: number }> {
  const count = async (table: string) => {
    const [row] = await query<{ total: string }>(
      databaseUrl,
      `select count(*)::text as total from ${table} where child_id = $1 and book_id = $2`,
      [childId, bookId],
    );
    return Number(row?.total ?? 0);
  };
  return {
    practiceResults: await count('practice_results'),
    lectureViews: await count('lecture_views'),
    studySessions: await count('study_sessions'),
  };
}
