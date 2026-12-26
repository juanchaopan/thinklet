import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SiteConfigResponse } from '@thinklet/contracts';
import type { Environment } from '../../infrastructure/config/environment.js';

/**
 * Public compliance and contact configuration served by `GET /api/site-config`
 * (`.docs/design/interfaces.md`, "GET /api/site-config"). Public security
 * filing is returned only when both the filing text and numeric code are set.
 */
@Injectable()
export class SiteConfigService {
  private readonly config: SiteConfigResponse;

  constructor(config: ConfigService<Environment, true>) {
    const icpFiling = config.get('ICP_FILING_NUMBER', { infer: true }) ?? null;
    const publicSecurityNumber = config.get('PUBLIC_SECURITY_FILING_NUMBER', { infer: true });
    const publicSecurityCode = config.get('PUBLIC_SECURITY_FILING_CODE', { infer: true });
    const supportEmail = config.get('SUPPORT_EMAIL', { infer: true }) ?? null;

    this.config = {
      icpFiling,
      publicSecurityFiling:
        publicSecurityNumber !== undefined && publicSecurityCode !== undefined
          ? { number: publicSecurityNumber, code: publicSecurityCode }
          : null,
      supportEmail,
    };
  }

  getSiteConfig(): SiteConfigResponse {
    return this.config;
  }
}
