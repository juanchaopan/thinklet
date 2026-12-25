import { Body, Controller, Header, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  opsSendNoticeRequestSchema,
  opsSendNoticeResponseSchema,
  type OpsSendNoticeRequest,
  type OpsSendNoticeResponse,
} from '@thinklet/contracts';
import { Public } from '../../infrastructure/authentication/public.decorator.js';
import { SkipOriginCheck } from '../../infrastructure/csrf/skip-origin-check.decorator.js';
import { OpsAuthGuard } from '../../infrastructure/ops/ops-auth.guard.js';
import { ZodValidationPipe } from '../../infrastructure/validation/zod-validation.pipe.js';
import { InboxService } from './inbox.service.js';

/**
 * Platform ops inbox endpoints (`.docs/design/interfaces.md`, "平台团队运维接口").
 * Non-browser server calls authenticated by `OPS_API_KEY` via `OpsAuthGuard`.
 */
@Public()
@SkipOriginCheck()
@UseGuards(OpsAuthGuard)
@Controller('ops/inbox')
export class OpsInboxController {
  constructor(private readonly inboxService: InboxService) {}

  @Post('notice')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async sendNotice(
    @Body(new ZodValidationPipe(opsSendNoticeRequestSchema)) body: OpsSendNoticeRequest,
  ): Promise<OpsSendNoticeResponse> {
    return opsSendNoticeResponseSchema.parse(await this.inboxService.sendOpsNotice(body));
  }
}
