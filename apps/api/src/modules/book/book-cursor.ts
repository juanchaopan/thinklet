import { bookIdSchema } from '@thinklet/contracts';
import {
  decodeCreatedAtCursor,
  encodeCreatedAtCursor,
  isCreatedAt,
  type CreatedAtPosition,
} from '../../infrastructure/encoding/created-at-cursor.js';

/**
 * Where a book stands in the library's order (decision 0037): newest
 * `created_at` first, then by id.
 */
export type BookPosition = CreatedAtPosition;

export { isCreatedAt };

/** The opaque cursor of the batch after the position: base64url of `[createdAt, id]`. */
export function encodeCursor(position: BookPosition): string {
  return encodeCreatedAtCursor(position);
}

/**
 * The position a cursor names, or undefined when the text is not a cursor
 * this api makes: only the exact encoding of a real time and a book id
 * passes, so a cursor cannot carry anything else into the query.
 */
export function decodeCursor(cursor: string): BookPosition | undefined {
  return decodeCreatedAtCursor(cursor, bookIdSchema);
}
