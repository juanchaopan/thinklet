import { Injectable } from '@nestjs/common';
import { isFolderPath } from '@thinklet/contracts';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { BookAccessService } from '../book/book-access.service.js';
import { BookUnlockAccessService } from '../unlock/book-unlock-access.service.js';
import { lessonNotFound, lessonUnitLocked } from './lesson-errors.js';
import type { LessonReaderActor } from './lesson-reader.guard.js';
import { LessonRepository } from './lesson.repository.js';

/** Raw bytes and media type of an item asset file served from storage. */
export interface LessonAssetFile {
  readonly body: Uint8Array;
  readonly contentType: string;
}

/** Input for reading one asset file of a lesson item. */
export interface LessonFileRequest {
  readonly actor: LessonReaderActor;
  readonly bookId: string;
  readonly name: string;
  readonly rawPath: string | readonly string[] | undefined;
  readonly version: string | undefined;
}

const FILE_MEDIA_TYPES: Readonly<Record<string, string>> = {
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const FORBIDDEN_PATH_CHAR = /[\0\\]|^\/|\/$/;

/** Whether every slash-delimited path segment stays safely inside the item folder. */
function hasSafeSegments(path: string): boolean {
  const segments = path.split('/');
  return !segments.some((segment) => segment === '' || segment === '.' || segment === '..');
}

/**
 * Validates and normalizes the relative file path from an Express v5 `*path`
 * parameter (segment array or string). Rejects empty paths, leading/trailing
 * slashes, backslashes, null bytes, `.` / `..` / empty segments, full URLs
 * and `item.yaml` (which is never served as a raw file).
 */
export function normalizeItemFilePath(
  rawPath: string | readonly string[] | undefined,
): string | undefined {
  if (rawPath === undefined) {
    return undefined;
  }
  const joined = typeof rawPath === 'string' ? rawPath : rawPath.join('/');
  if (joined.length === 0 || FORBIDDEN_PATH_CHAR.test(joined) || !hasSafeSegments(joined)) {
    return undefined;
  }
  if (!isFolderPath(joined) || joined.toLowerCase() === 'item.yaml') {
    return undefined;
  }
  return joined;
}

/** Resolves the HTTP `Content-Type` header from a normalized asset path's extension. */
export function contentTypeForFilePath(path: string): string {
  const extension = /\.[a-z0-9]+$/i.exec(path)?.[0].toLowerCase();
  return (extension && FILE_MEDIA_TYPES[extension]) || 'application/octet-stream';
}

/**
 * Serves binary and JSON asset files inside an item's storage folder
 * (`books/<bookId>/items/<name>/<path>`) for authorized parents (whose
 * family acquired the book) and assigned children
 * (`.docs/design/interfaces.md`, "题目的文件").
 */
@Injectable()
export class LessonFilesService {
  constructor(
    private readonly repository: LessonRepository,
    private readonly bookAccess: BookAccessService,
    private readonly unlockAccess: BookUnlockAccessService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Reads an item asset file after verifying path safety, book authorization,
   * unit unlock gating (`403 unit_locked`), and `?v=` content hash.
   */
  async file(input: LessonFileRequest): Promise<LessonAssetFile> {
    const { actor, bookId, name, rawPath, version } = input;
    const safePath = normalizeItemFilePath(rawPath);
    if (safePath === undefined) {
      throw lessonNotFound();
    }
    const familyIds = await this.authorizedFamilyIds(actor, bookId);
    if (familyIds.length === 0) {
      throw lessonNotFound();
    }
    const row = await this.repository.findItem(bookId, name);
    if (row === undefined) {
      throw lessonNotFound();
    }
    await this.assertUnitUnlockedForAnyFamily(familyIds, bookId, row.unitFree);
    if (version !== row.sha256) {
      throw lessonNotFound();
    }
    const object = await this.storage.getObject(`books/${bookId}/items/${name}/${safePath}`);
    if (object === undefined) {
      throw lessonNotFound();
    }
    return { body: object.body, contentType: contentTypeForFilePath(safePath) };
  }

  private async authorizedFamilyIds(actor: LessonReaderActor, bookId: string): Promise<string[]> {
    const familyIds = new Set<string>();
    if (actor.parentId !== undefined) {
      for (const familyId of await this.bookAccess.parentAcquiredBookFamilyIds(
        actor.parentId,
        bookId,
      )) {
        familyIds.add(familyId);
      }
    }
    if (actor.childId !== undefined) {
      const assignment = await this.bookAccess.findChildAssignment(actor.childId, bookId);
      if (assignment !== undefined) {
        familyIds.add(assignment.familyId);
      }
    }
    return [...familyIds];
  }

  private async assertUnitUnlockedForAnyFamily(
    familyIds: readonly string[],
    bookId: string,
    unitFree: boolean,
  ): Promise<void> {
    if (unitFree) {
      return;
    }
    for (const familyId of familyIds) {
      if (await this.unlockAccess.isBookUnlocked(familyId, bookId)) {
        return;
      }
    }
    throw lessonUnitLocked();
  }
}
