import {
  errorResponseSchema,
  opsBatchKeysResponseSchema,
  type ErrorCode,
  type OpsBatchKeysResponse,
} from '@thinklet/contracts';
import request from 'supertest';
import { insertBook, insertGrade, insertSubject } from './books.js';
import { TEST_APP_ORIGIN, TEST_CLIENT_IP_HEADER, TEST_OPS_API_KEY } from './containers.js';
import { query } from './database.js';
import { as, type Parent, type RunningApp } from './families.js';
import { type Target } from './login.js';
import { newClientIp } from './rate-limits.js';

/** Calls any `/api/ops/*` POST endpoint with a valid Bearer key and fresh client IP. */
export function postOps(
  target: Target,
  path: string,
  body: object,
  options: { apiKey?: string; ip?: string } = {},
): request.Test {
  const req = request(target)
    .post(path)
    .set(TEST_CLIENT_IP_HEADER, options.ip ?? newClientIp());
  if (options.apiKey !== undefined) {
    req.set('Authorization', `Bearer ${options.apiKey}`);
  } else {
    req.set('Authorization', `Bearer ${TEST_OPS_API_KEY}`);
  }
  return req.send(body);
}

/** Mints a batch of unlock keys through `/api/ops/unlock-keys/batch` and returns the parsed response. */
export async function mintKeyBatch(
  target: Target,
  input: {
    bookId: string;
    count: number;
    batchId: string;
    durationDays?: number | null;
    note?: string;
  },
): Promise<OpsBatchKeysResponse> {
  const response = await postOps(target, '/api/ops/unlock-keys/batch', input);
  if (response.status !== 201) {
    throw new Error(`Expected 201 from batch creation, got ${response.status}`);
  }
  return opsBatchKeysResponseSchema.parse(response.body);
}

/** Mints a single-use unlock key for `bookId` and redeems it onto `familyId` as `parent`. */
export async function redeemBookUnlock(
  target: Target,
  parent: Parent,
  input: { familyId: string; bookId: string; batchId: string },
): Promise<void> {
  const batch = await mintKeyBatch(target, {
    bookId: input.bookId,
    count: 1,
    batchId: input.batchId,
  });
  const key = batch.keys[0];
  if (key === undefined) {
    throw new Error('Expected minted unlock key');
  }
  await as(target, parent)
    .post('/api/unlock-keys/redeem', {
      code: key.code,
      familyId: input.familyId,
      confirmed: true,
    })
    .set(TEST_CLIENT_IP_HEADER, newClientIp())
    .expect(200);
}

/** Creates a fresh test book with its own grade and subject, then mints a batch of unlock keys for it. */
export async function createBookWithKeys(
  running: RunningApp,
  input: { count: number; batchId: string; durationDays?: number | null; note?: string },
): Promise<{ bookId: string; batch: OpsBatchKeysResponse }> {
  const gradeId = await insertGrade(running.databaseUrl);
  const subjectId = await insertSubject(running.databaseUrl);
  const bookId = await insertBook(running.databaseUrl, { minGradeId: gradeId, subjectId });
  const batch = await mintKeyBatch(running.server, { bookId, ...input });
  return { bookId, batch };
}

/** Asserts an ops route rejects a request with the expected HTTP status, error code, and `no-store` header. */
export async function expectOpsRefused(
  target: Target,
  endpoint: { path: string; body: object },
  apiKey: string,
  expected: { status: number; code: ErrorCode },
): Promise<void> {
  const response = await postOps(target, endpoint.path, endpoint.body, { apiKey });
  expect(response.status).toBe(expected.status);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(errorResponseSchema.parse(response.body).error.code).toBe(expected.code);
}

/** Sends a visitor (unauthenticated) `POST /api/unlock-keys/lookup` with this site's Origin. */
export function lookupAsVisitor(
  target: Target,
  code: string,
  ip: string = newClientIp(),
): request.Test {
  return request(target)
    .post('/api/unlock-keys/lookup')
    .set('Origin', TEST_APP_ORIGIN)
    .set(TEST_CLIENT_IP_HEADER, ip)
    .send({ code });
}

/** Inserts one free unit and one paid unit with one lecture & one practice item each for a book. */
export async function seedFreeAndPaidUnits(
  databaseUrl: string,
  bookId: string,
): Promise<{ freeLecture: string; paidLecture: string; paidPractice: string }> {
  const freeLecture = 'unit-1-lecture';
  const paidLecture = 'unit-2-lecture';
  const paidPractice = 'unit-2-practice-1';
  const sha = 'a'.repeat(64);

  await query(
    databaseUrl,
    `insert into lesson_units (book_id, number, title, free)
     values ($1, 1, '免费单元', true), ($1, 2, '解锁单元', false)
     on conflict (book_id, number) do update set free = excluded.free`,
    [bookId],
  );
  await query(
    databaseUrl,
    `insert into lesson_items (book_id, name, unit, position, kind, parts, components, sha256)
     values
       ($1, $2, 1, 0, 'lecture', '{}', '{}', $5),
       ($1, $3, 2, 0, 'lecture', '{}', '{}', $5),
       ($1, $4, 2, 1, 'practice', array['a'], '{}', $5)
     on conflict (book_id, name) do nothing`,
    [bookId, freeLecture, paidLecture, paidPractice, sha],
  );

  return { freeLecture, paidLecture, paidPractice };
}
