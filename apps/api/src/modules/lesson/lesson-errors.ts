import { HttpStatus } from '@nestjs/common';
import { lessonItemResponseSchema, type LessonItemResponse } from '@thinklet/contracts';
import type { Response } from 'express';
import { ApiError } from '../../infrastructure/errors/api-error.js';

/**
 * Caching policy for immutable content-addressed item JSON and item asset
 * files: kept for a year in the browser only (`private`), never in shared
 * caches, because access requires a signed-in parent or child.
 */
export const LESSON_IMMUTABLE_CACHE_CONTROL = 'private, max-age=31536000, immutable';

/** Missing book, unassigned book for a child, or an inactive unacquired book for a family. */
export const lessonBookNotFound = () => new ApiError('book_not_found', HttpStatus.NOT_FOUND);

/** Parent attempted to preview an item of a book the family has not acquired. */
export const lessonBookNotAcquired = () => new ApiError('book_not_acquired', HttpStatus.CONFLICT);

/** Child query parameter does not name a child currently reading the family's book. */
export const lessonChildNotFound = () => new ApiError('child_not_found', HttpStatus.NOT_FOUND);

/** Missing item, hash mismatch, wrong item kind or unknown practice part tag. */
export const lessonItemNotFound = () => new ApiError('item_not_found', HttpStatus.NOT_FOUND);

/** Missing study session, unauthorized/missing item file, or invalid file path. */
export const lessonNotFound = () => new ApiError('not_found', HttpStatus.NOT_FOUND);

/** Item belongs to a paid unit (`free = false`) and the family has not unlocked the book. */
export const lessonUnitLocked = () => new ApiError('unit_locked', HttpStatus.FORBIDDEN);

/** Validates an item payload and attaches the immutable cache header only on success. */
export async function respondWithLessonItem(
  response: Response,
  load: Promise<LessonItemResponse>,
): Promise<LessonItemResponse> {
  const payload = lessonItemResponseSchema.parse(await load);
  response.setHeader('Cache-Control', LESSON_IMMUTABLE_CACHE_CONTROL);
  return payload;
}
