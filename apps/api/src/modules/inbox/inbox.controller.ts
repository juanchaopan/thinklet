import { Controller, Get, Header, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  inboxMessagesQuerySchema,
  inboxMessagesResponseSchema,
  type InboxMessagesQuery,
  type InboxMessagesResponse,
} from '@thinklet/contracts';
import { CurrentParentId } from '../../infrastructure/authentication/current-parent.js';
import { ZodValidationPipe } from '../../infrastructure/validation/zod-validation.pipe.js';
import { MessageIdPipe } from './inbox-params.js';
import { InboxService } from './inbox.service.js';

/**
 * Signed-in parent inbox endpoints (`.docs/design/interfaces.md`, "家长消息").
 * Protected by the global parent AuthGuard and OriginGuard.
 */
@Controller('inbox/messages')
export class InboxController {
  constructor(private readonly inboxService: InboxService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(
    @CurrentParentId() parentId: string,
    @Query(new ZodValidationPipe(inboxMessagesQuerySchema)) query: InboxMessagesQuery,
  ): Promise<InboxMessagesResponse> {
    return inboxMessagesResponseSchema.parse(
      await this.inboxService.listMessages(parentId, query.cursor),
    );
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markAllRead(@CurrentParentId() parentId: string): Promise<void> {
    await this.inboxService.markAllRead(parentId);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markRead(
    @CurrentParentId() parentId: string,
    @Param('id', MessageIdPipe) messageId: string,
  ): Promise<void> {
    await this.inboxService.markRead(parentId, messageId);
  }
}
