import type { z } from 'zod';
import { decodeCanonicalBase64, encodeBase64 } from './canonical-base64.js';

/**
 * A row's position in a `(created_at DESC, id ASC)` listing: `createdAt` is
 * the UTC timestamp formatted to the microsecond (`YYYY-MM-DDTHH:MM:SS.uuuuuuZ`),
 * because JavaScript `Date` only keeps milliseconds and rows created within
 * the same millisecond would otherwise be skipped or duplicated across pages.
 */
export interface CreatedAtPosition {
  createdAt: string;
  id: string;
}

/** A UTC timestamp to the microsecond, matching PostgreSQL's microsecond precision. */
const CREATED_AT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

/** The prefix up to milliseconds, without the trailing `Z`: `2026-11-23T07:46:00.000`. */
const MILLISECOND_PART = 23;

/** A valid cursor is well under this length; longer inputs are rejected before decoding. */
const DEFAULT_MAX_CURSOR_LENGTH = 200;

/** Whether `value` is a real UTC calendar time matching `CREATED_AT_PATTERN`. */
export function isCreatedAt(value: string): boolean {
  if (!CREATED_AT_PATTERN.test(value)) {
    return false;
  }
  const milliseconds = `${value.slice(0, MILLISECOND_PART)}Z`;
  const date = new Date(milliseconds);
  return !Number.isNaN(date.getTime()) && date.toISOString() === milliseconds;
}

/** Encodes a `(createdAt, id)` position into an opaque canonical base64url cursor. */
export function encodeCreatedAtCursor(position: CreatedAtPosition): string {
  const json = JSON.stringify([position.createdAt, position.id]);
  return encodeBase64(Buffer.from(json, 'utf8'), 'base64url');
}

function parseTuple(bytes: Buffer): [string, unknown] | undefined {
  let value: unknown;
  try {
    value = JSON.parse(bytes.toString('utf8'));
  } catch {
    return undefined;
  }
  if (!Array.isArray(value) || value.length !== 2) {
    return undefined;
  }
  const [createdAt, rawId] = value as unknown[];
  if (typeof createdAt !== 'string' || !isCreatedAt(createdAt)) {
    return undefined;
  }
  return [createdAt, rawId];
}

/**
 * Decodes a cursor produced by `encodeCreatedAtCursor` whose id satisfies
 * `idSchema`, returning undefined for any malformed or non-canonical input.
 */
export function decodeCreatedAtCursor(
  cursor: string,
  idSchema: z.ZodType<string>,
  maxLength = DEFAULT_MAX_CURSOR_LENGTH,
): CreatedAtPosition | undefined {
  if (cursor.length > maxLength) {
    return undefined;
  }
  const bytes = decodeCanonicalBase64(cursor, 'base64url');
  const tuple = bytes === undefined ? undefined : parseTuple(bytes);
  if (tuple === undefined) {
    return undefined;
  }
  const parsedId = idSchema.safeParse(tuple[1]);
  if (!parsedId.success) {
    return undefined;
  }
  const position = { createdAt: tuple[0], id: parsedId.data };
  return encodeCreatedAtCursor(position) === cursor ? position : undefined;
}
