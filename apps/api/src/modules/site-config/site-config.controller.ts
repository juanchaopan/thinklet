import { Controller, Get, Header } from '@nestjs/common';
import { siteConfigResponseSchema, type SiteConfigResponse } from '@thinklet/contracts';
import { Public } from '../../infrastructure/authentication/public.decorator.js';
import { SiteConfigService } from './site-config.service.js';

/**
 * `GET /api/site-config` (`.docs/design/interfaces.md`, "GET /api/site-config"):
 * public filing notices and support email for the public footer and legal pages.
 */
@Public()
@Controller('site-config')
export class SiteConfigController {
  constructor(private readonly siteConfig: SiteConfigService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  getSiteConfig(): SiteConfigResponse {
    return siteConfigResponseSchema.parse(this.siteConfig.getSiteConfig());
  }
}
