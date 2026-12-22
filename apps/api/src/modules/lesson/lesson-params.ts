import type { PipeTransform } from '@nestjs/common';
import { bookIdSchema, contentNameSchema, idSchema } from '@thinklet/contracts';
import { NamingParamPipe } from '../../infrastructure/validation/naming-param.pipe.js';
import { familyNotFound } from '../family/families.service.js';
import {
  lessonBookNotFound,
  lessonChildNotFound,
  lessonItemNotFound,
  lessonNotFound,
} from './lesson-errors.js';

/** Path family id; malformed ids are answered as a missing family. */
export const lessonFamilyIdPipe = new NamingParamPipe(idSchema, familyNotFound);

/** Path book id on family and child lesson routes; malformed ids are 404 `book_not_found`. */
export const lessonBookIdPipe = new NamingParamPipe(bookIdSchema, lessonBookNotFound);

/** Path book id on item file routes; malformed ids are 404 `not_found`. */
export const lessonFileBookIdPipe = new NamingParamPipe(bookIdSchema, lessonNotFound);

/** Path item name on item and progress routes; malformed names are 404 `item_not_found`. */
export const lessonItemNamePipe = new NamingParamPipe(contentNameSchema, lessonItemNotFound);

/** Path item name on item file routes; malformed names are 404 `not_found`. */
export const lessonFileItemNamePipe = new NamingParamPipe(contentNameSchema, lessonNotFound);

/** Path study-session id; malformed UUIDs are 404 `not_found`. */
export const studySessionIdPipe = new NamingParamPipe(idSchema, lessonNotFound);

/**
 * Extracts a single `?v=` content hash query parameter, returning undefined
 * when missing or repeated so it fails the hash check cleanly as 404.
 */
export const contentVersionPipe: PipeTransform<unknown, string | undefined> = {
  transform: (value) => (typeof value === 'string' ? value : undefined),
};

/**
 * Extracts the optional `?child=` reader UUID on family book contents:
 * omitted stays undefined, while any non-UUID or repeated value is 404
 * `child_not_found`.
 */
export const optionalReaderChildPipe: PipeTransform<unknown, string | undefined> = {
  transform: (value) => {
    if (value === undefined) {
      return undefined;
    }
    const parsed = idSchema.safeParse(value);
    if (!parsed.success) {
      throw lessonChildNotFound();
    }
    return parsed.data;
  },
};
