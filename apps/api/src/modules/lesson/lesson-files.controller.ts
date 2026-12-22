import { Controller, Get, Param, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { LESSON_IMMUTABLE_CACHE_CONTROL } from './lesson-errors.js';
import { LessonFilesService } from './lesson-files.service.js';
import {
  contentVersionPipe,
  lessonFileBookIdPipe,
  lessonFileItemNamePipe,
} from './lesson-params.js';
import {
  CurrentLessonActor,
  ForLessonReader,
  type LessonReaderActor,
} from './lesson-reader.guard.js';

/**
 * Item asset files (`/api/books/{bookId}/items/{name}/files/*path`) for a
 * signed-in parent whose family acquired the book or a signed-in child
 * assigned the book (`.docs/design/interfaces.md`, "题目的文件").
 */
@Controller('books')
@ForLessonReader()
export class LessonFilesController {
  constructor(private readonly filesService: LessonFilesService) {}

  /**
   * Serves the stored file bytes with an extension-based media type. The
   * immutable caching header is set only after the file is read so errors
   * are never cached.
   */
  @Get(':bookId/items/:name/files/*path')
  async file(
    @CurrentLessonActor() actor: LessonReaderActor,
    @Param() params: Record<string, string | string[] | undefined>,
    @Query('v', contentVersionPipe) version: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const bookId = lessonFileBookIdPipe.transform(params['bookId']);
    const name = lessonFileItemNamePipe.transform(params['name']);
    const { body, contentType } = await this.filesService.file({
      actor,
      bookId,
      name,
      rawPath: params['path'],
      version,
    });
    response.setHeader('Cache-Control', LESSON_IMMUTABLE_CACHE_CONTROL);
    return new StreamableFile(body, { type: contentType, length: body.length });
  }
}
