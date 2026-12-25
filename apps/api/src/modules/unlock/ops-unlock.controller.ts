import { Body, Controller, Header, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  opsAuditReportRequestSchema,
  opsAuditReportResponseSchema,
  opsBatchKeysRequestSchema,
  opsBatchKeysResponseSchema,
  opsDeliverKeyRequestSchema,
  opsDeliverKeyResponseSchema,
  opsInspectKeyRequestSchema,
  opsInspectKeyResponseSchema,
  opsReissueKeyRequestSchema,
  opsReissueKeyResponseSchema,
  opsRevokeUnlockRequestSchema,
  opsRevokeUnlockResponseSchema,
  opsVoidKeysRequestSchema,
  opsVoidKeysResponseSchema,
  type OpsAuditReportRequest,
  type OpsAuditReportResponse,
  type OpsBatchKeysRequest,
  type OpsBatchKeysResponse,
  type OpsDeliverKeyRequest,
  type OpsDeliverKeyResponse,
  type OpsInspectKeyRequest,
  type OpsInspectKeyResponse,
  type OpsReissueKeyRequest,
  type OpsReissueKeyResponse,
  type OpsRevokeUnlockRequest,
  type OpsRevokeUnlockResponse,
  type OpsVoidKeysRequest,
  type OpsVoidKeysResponse,
} from '@thinklet/contracts';
import { Public } from '../../infrastructure/authentication/public.decorator.js';
import { SkipOriginCheck } from '../../infrastructure/csrf/skip-origin-check.decorator.js';
import { OpsAuthGuard } from '../../infrastructure/ops/ops-auth.guard.js';
import { ZodValidationPipe } from '../../infrastructure/validation/zod-validation.pipe.js';
import { OpsUnlockService } from './ops-unlock.service.js';

/**
 * Platform ops endpoints for unlock keys, family unlocks, inbox key delivery,
 * and anti-abuse audit reports (`.docs/design/interfaces.md`, "平台团队运维接口").
 */
@Public()
@SkipOriginCheck()
@UseGuards(OpsAuthGuard)
@Controller('ops')
export class OpsUnlockController {
  constructor(private readonly opsUnlockService: OpsUnlockService) {}

  @Post('unlock-keys/batch')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async createKeyBatch(
    @Body(new ZodValidationPipe(opsBatchKeysRequestSchema)) body: OpsBatchKeysRequest,
  ): Promise<OpsBatchKeysResponse> {
    return opsBatchKeysResponseSchema.parse(await this.opsUnlockService.createKeyBatch(body));
  }

  @Post('unlock-keys/void')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async voidKeys(
    @Body(new ZodValidationPipe(opsVoidKeysRequestSchema)) body: OpsVoidKeysRequest,
  ): Promise<OpsVoidKeysResponse> {
    return opsVoidKeysResponseSchema.parse(await this.opsUnlockService.voidKeys(body));
  }

  @Post('unlock-keys/inspect')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async inspectKey(
    @Body(new ZodValidationPipe(opsInspectKeyRequestSchema)) body: OpsInspectKeyRequest,
  ): Promise<OpsInspectKeyResponse> {
    return opsInspectKeyResponseSchema.parse(await this.opsUnlockService.inspectKey(body));
  }

  @Post('unlocks/revoke')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async revokeUnlock(
    @Body(new ZodValidationPipe(opsRevokeUnlockRequestSchema)) body: OpsRevokeUnlockRequest,
  ): Promise<OpsRevokeUnlockResponse> {
    return opsRevokeUnlockResponseSchema.parse(await this.opsUnlockService.revokeUnlock(body));
  }

  @Post('unlocks/reissue')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async reissueKey(
    @Body(new ZodValidationPipe(opsReissueKeyRequestSchema)) body: OpsReissueKeyRequest,
  ): Promise<OpsReissueKeyResponse> {
    return opsReissueKeyResponseSchema.parse(await this.opsUnlockService.reissueKey(body));
  }

  @Post('inbox/deliver-key')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async deliverKey(
    @Body(new ZodValidationPipe(opsDeliverKeyRequestSchema)) body: OpsDeliverKeyRequest,
  ): Promise<OpsDeliverKeyResponse> {
    return opsDeliverKeyResponseSchema.parse(await this.opsUnlockService.deliverKeyToInbox(body));
  }

  @Post('audit-report')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async auditReport(
    @Body(new ZodValidationPipe(opsAuditReportRequestSchema)) body: OpsAuditReportRequest,
  ): Promise<OpsAuditReportResponse> {
    return opsAuditReportResponseSchema.parse(
      await this.opsUnlockService.generateAuditReport(body),
    );
  }
}
