import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  inboxKeyClaimRequestSchema,
  unlockKeyPreviewResponseSchema,
  unlockLookupRequestSchema,
  unlockRedeemRequestSchema,
  unlockRedeemResponseSchema,
  type InboxKeyClaimRequest,
  type UnlockKeyPreviewResponse,
  type UnlockLookupRequest,
  type UnlockRedeemRequest,
  type UnlockRedeemResponse,
} from '@thinklet/contracts';
import type { Request, Response } from 'express';
import {
  CurrentParentId,
  currentParentIdOf,
} from '../../infrastructure/authentication/current-parent.js';
import { Public } from '../../infrastructure/authentication/public.decorator.js';
import { ClientIpHeader } from '../../infrastructure/rate-limit/client-ip.js';
import { ZodValidationPipe } from '../../infrastructure/validation/zod-validation.pipe.js';
import { ParentSessionService } from '../auth/parent-session.service.js';
import { UnlockMessageIdPipe } from './unlock-params.js';
import { UnlockService } from './unlock.service.js';

/**
 * Unlock key lookup, code redemption, and inbox key claim endpoints
 * (`.docs/design/interfaces.md`, "一次性解锁钥匙与家长消息").
 */
@Controller()
export class UnlockController {
  constructor(
    private readonly unlockService: UnlockService,
    private readonly parentSession: ParentSessionService,
    private readonly clientIp: ClientIpHeader,
  ) {}

  @Public()
  @Post('unlock-keys/lookup')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async lookup(
    @Body(new ZodValidationPipe(unlockLookupRequestSchema)) body: UnlockLookupRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<UnlockKeyPreviewResponse> {
    const authenticated = await this.parentSession.authenticate(request, response);
    const parentId = authenticated ? currentParentIdOf(request) : undefined;
    return unlockKeyPreviewResponseSchema.parse(
      await this.unlockService.lookupByCode(body.code, this.clientIp.read(request), parentId),
    );
  }

  @Post('unlock-keys/redeem')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async redeem(
    @CurrentParentId() parentId: string,
    @Body(new ZodValidationPipe(unlockRedeemRequestSchema)) body: UnlockRedeemRequest,
    @Req() request: Request,
  ): Promise<UnlockRedeemResponse> {
    return unlockRedeemResponseSchema.parse(
      await this.unlockService.redeemByCode(
        body.code,
        body.familyId,
        parentId,
        this.clientIp.read(request),
      ),
    );
  }

  @Get('inbox/messages/:id/key-preview')
  @Header('Cache-Control', 'no-store')
  async previewInboxKey(
    @CurrentParentId() parentId: string,
    @Param('id', UnlockMessageIdPipe) messageId: string,
  ): Promise<UnlockKeyPreviewResponse> {
    return unlockKeyPreviewResponseSchema.parse(
      await this.unlockService.previewInboxKey(parentId, messageId),
    );
  }

  @Post('inbox/messages/:id/claim')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async claimInboxKey(
    @CurrentParentId() parentId: string,
    @Param('id', UnlockMessageIdPipe) messageId: string,
    @Body(new ZodValidationPipe(inboxKeyClaimRequestSchema)) body: InboxKeyClaimRequest,
  ): Promise<UnlockRedeemResponse> {
    return unlockRedeemResponseSchema.parse(
      await this.unlockService.claimInboxKey(parentId, messageId, body.familyId),
    );
  }
}
