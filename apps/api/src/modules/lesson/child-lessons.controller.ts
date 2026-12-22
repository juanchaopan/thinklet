import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  bookContentsResponseSchema,
  practiceSubmissionRequestSchema,
  practiceSubmissionResponseSchema,
  studySessionResponseSchema,
  updateStudySessionRequestSchema,
  type BookContentsResponse,
  type LessonItemResponse,
  type PracticeSubmissionRequest,
  type PracticeSubmissionResponse,
  type StudySessionResponse,
  type UpdateStudySessionRequest,
} from '@thinklet/contracts';
import type { Response } from 'express';
import { CurrentChildId } from '../../infrastructure/authentication/current-child.js';
import { ZodValidationPipe } from '../../infrastructure/validation/zod-validation.pipe.js';
import { LessonContentsService } from './lesson-contents.service.js';
import { respondWithLessonItem } from './lesson-errors.js';
import { LessonItemsService } from './lesson-items.service.js';
import {
  contentVersionPipe,
  lessonBookIdPipe,
  lessonItemNamePipe,
  studySessionIdPipe,
} from './lesson-params.js';
import { LessonProgressService } from './lesson-progress.service.js';
import { ForLessonChild } from './lesson-reader.guard.js';

/**
 * Signed-in child lesson routes under `/api/child`: book contents, redacted
 * item payloads, practice part scoring, lecture completion, and study
 * sessions (`.docs/design/interfaces.md`, "书的目录和学习").
 */
@Controller('child')
@ForLessonChild()
export class ChildLessonsController {
  constructor(
    private readonly contentsService: LessonContentsService,
    private readonly itemsService: LessonItemsService,
    private readonly progressService: LessonProgressService,
  ) {}

  @Get('books/:bookId/contents')
  @Header('Cache-Control', 'no-store')
  async contents(
    @CurrentChildId() childId: string,
    @Param('bookId', lessonBookIdPipe) bookId: string,
  ): Promise<BookContentsResponse> {
    return bookContentsResponseSchema.parse(
      await this.contentsService.childContents(childId, bookId),
    );
  }

  /** Item JSON for the child player (practice answers stripped); immutable cache header on success. */
  @Get('books/:bookId/items/:name')
  item(
    @CurrentChildId() childId: string,
    @Param() params: Record<string, string>,
    @Query('v', contentVersionPipe) version: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LessonItemResponse> {
    const bookId = lessonBookIdPipe.transform(params['bookId']);
    const name = lessonItemNamePipe.transform(params['name']);
    return respondWithLessonItem(
      response,
      this.itemsService.childItem(childId, bookId, name, version),
    );
  }

  /** Scores one practice part on the backend, persists its result, and returns `{ result, points }`. */
  @Post('books/:bookId/items/:name/parts/:tag/submission')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async submitPracticePart(
    @CurrentChildId() childId: string,
    @Param() params: Record<string, string>,
    @Body(new ZodValidationPipe(practiceSubmissionRequestSchema)) body: PracticeSubmissionRequest,
  ): Promise<PracticeSubmissionResponse> {
    const bookId = lessonBookIdPipe.transform(params['bookId']);
    const name = lessonItemNamePipe.transform(params['name']);
    const tag = params['tag'] ?? '';
    return practiceSubmissionResponseSchema.parse(
      await this.progressService.submitPracticePart({
        childId,
        bookId,
        name,
        tag,
        answers: body.answers,
      }),
    );
  }

  /** Marks a lecture finished on first completion; idempotent afterwards. */
  @Put('books/:bookId/items/:name/watched')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markLectureWatched(
    @CurrentChildId() childId: string,
    @Param('bookId', lessonBookIdPipe) bookId: string,
    @Param('name', lessonItemNamePipe) name: string,
  ): Promise<void> {
    await this.progressService.markLectureWatched(childId, bookId, name);
  }

  /** Opens a new foreground study session for an assigned lecture or practice. */
  @Post('books/:bookId/items/:name/sessions')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async startStudySession(
    @CurrentChildId() childId: string,
    @Param('bookId', lessonBookIdPipe) bookId: string,
    @Param('name', lessonItemNamePipe) name: string,
  ): Promise<StudySessionResponse> {
    return studySessionResponseSchema.parse(
      await this.progressService.startStudySession(childId, bookId, name),
    );
  }

  /** Updates cumulative foreground seconds for the child's own study session. */
  @Patch('study-sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateStudySession(
    @CurrentChildId() childId: string,
    @Param('id', studySessionIdPipe) sessionId: string,
    @Body(new ZodValidationPipe(updateStudySessionRequestSchema)) body: UpdateStudySessionRequest,
  ): Promise<void> {
    await this.progressService.updateStudySession(childId, sessionId, body.seconds);
  }
}
