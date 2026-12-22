import { Controller, Get, Header, HttpCode, HttpStatus, Param, Put } from '@nestjs/common';
import {
  childBookSchema,
  childBooksResponseSchema,
  type ChildBook,
  type ChildBooksResponse,
} from '@thinklet/contracts';
import { CurrentChildId } from '../../infrastructure/authentication/current-child.js';
import { bookIdPipe } from './book-params.js';
import { ForSignedInChild } from './book-reader.guard.js';
import { ChildBooksService } from './child-books.service.js';

/**
 * The books of the signed-in child (`.docs/design/interfaces.md`,
 * "孩子（孩子登录后）"). Every route passes the child's login check first.
 */
@Controller('child')
@ForSignedInChild()
export class ChildBooksController {
  constructor(private readonly childBooksService: ChildBooksService) {}

  /** Every book assigned to the child, at once, latest assignment first. */
  @Get('books')
  @Header('Cache-Control', 'no-store')
  async books(@CurrentChildId() childId: string): Promise<ChildBooksResponse> {
    return childBooksResponseSchema.parse(await this.childBooksService.books(childId));
  }

  /** One book assigned to the child, for the child's book contents page. */
  @Get('books/:bookId')
  @Header('Cache-Control', 'no-store')
  async book(
    @CurrentChildId() childId: string,
    @Param('bookId', bookIdPipe) bookId: string,
  ): Promise<ChildBook> {
    return childBookSchema.parse(await this.childBooksService.book(childId, bookId));
  }

  /** Marks an assigned book opened on the first visit; idempotent afterwards. */
  @Put('books/:bookId/opened')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markOpened(
    @CurrentChildId() childId: string,
    @Param('bookId', bookIdPipe) bookId: string,
  ): Promise<void> {
    await this.childBooksService.markOpened(childId, bookId);
  }
}
