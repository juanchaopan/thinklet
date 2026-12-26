import { idSchema } from '@thinklet/contracts';
import {
  decodeCreatedAtCursor,
  encodeCreatedAtCursor,
  type CreatedAtPosition,
} from '../../infrastructure/encoding/created-at-cursor.js';

/** Where an inbox message stands in `(created_at DESC, id ASC)` order. */
export type InboxPosition = CreatedAtPosition;

/** Encodes a parent inbox page position into an opaque base64url cursor. */
export function encodeInboxCursor(position: InboxPosition): string {
  return encodeCreatedAtCursor(position);
}

/**
 * Decodes a parent inbox cursor, returning undefined for any malformed cursor
 * or one whose id is not a valid UUID.
 */
export function decodeInboxCursor(cursor: string): InboxPosition | undefined {
  return decodeCreatedAtCursor(cursor, idSchema);
}
