import { Controller, Get, Header, Param, Query, Res, UseGuards } from '@nestjs/common';
import {
  bookContentsResponseSchema,
  type BookContentsResponse,
  type LessonItemResponse,
} from '@thinklet/contracts';
import type { Response } from 'express';
import { LessonContentsService } from './lesson-contents.service.js';
import { respondWithLessonItem } from './lesson-errors.js';
import { LessonFamilyGuard } from './lesson-family.guard.js';
import { LessonItemsService } from './lesson-items.service.js';
import {
  contentVersionPipe,
  lessonBookIdPipe,
  lessonFamilyIdPipe,
  lessonItemNamePipe,
  optionalReaderChildPipe,
} from './lesson-params.js';

/**
 * Parent lesson routes under `/api/families/{familyId}/books/{bookId}`:
 * book contents (with optional `?child=` reader progress) and read-only
 * item preview (`.docs/design/interfaces.md`, "书的目录", "题目的内容").
 */
@Controller('families/:familyId/books/:bookId')
@UseGuards(LessonFamilyGuard)
export class FamilyLessonsController {
  constructor(
    private readonly contentsService: LessonContentsService,
    private readonly itemsService: LessonItemsService,
  ) {}

  @Get('contents')
  @Header('Cache-Control', 'no-store')
  async contents(
    @Param('familyId', lessonFamilyIdPipe) familyId: string,
    @Param('bookId', lessonBookIdPipe) bookId: string,
    @Query('child', optionalReaderChildPipe) childId: string | undefined,
  ): Promise<BookContentsResponse> {
    return bookContentsResponseSchema.parse(
      await this.contentsService.familyContents(familyId, bookId, childId),
    );
  }

  /** Unredacted item JSON for parent preview; immutable cache header set on success only. */
  @Get('items/:name')
  previewItem(
    @Res({ passthrough: true }) response: Response,
    @Param() params: Record<string, string>,
    @Query('v', contentVersionPipe) version: string | undefined,
  ): Promise<LessonItemResponse> {
    const familyId = lessonFamilyIdPipe.transform(params['familyId']);
    const bookId = lessonBookIdPipe.transform(params['bookId']);
    const name = lessonItemNamePipe.transform(params['name']);
    return respondWithLessonItem(
      response,
      this.itemsService.familyItem(familyId, bookId, name, version),
    );
  }
}
