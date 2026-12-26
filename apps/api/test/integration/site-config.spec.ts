import { siteConfigResponseSchema, type SiteConfigResponse } from '@thinklet/contracts';
import request from 'supertest';
import { startAppWithoutServices } from '../support/app.js';
import type { ServiceAccess } from '../support/containers.js';

describe('GET /api/site-config', () => {
  it.each<[string, ServiceAccess['siteConfig'], SiteConfigResponse]>([
    [
      'returns all nulls when no filing or support email variables are configured',
      undefined,
      {
        icpFiling: null,
        publicSecurityFiling: null,
        supportEmail: null,
      },
    ],
    [
      'returns all configured filing notices and support email',
      {
        icpFilingNumber: '沪ICP备2026000001号-1',
        publicSecurityFilingNumber: '沪公网安备31011502000001号',
        publicSecurityFilingCode: '31011502000001',
        supportEmail: 'support@thinklet.cn',
      },
      {
        icpFiling: '沪ICP备2026000001号-1',
        publicSecurityFiling: {
          number: '沪公网安备31011502000001号',
          code: '31011502000001',
        },
        supportEmail: 'support@thinklet.cn',
      },
    ],
    [
      'returns null for publicSecurityFiling when only one half is configured',
      {
        icpFilingNumber: '沪ICP备2026000001号-1',
        publicSecurityFilingNumber: '沪公网安备31011502000001号',
      },
      {
        icpFiling: '沪ICP备2026000001号-1',
        publicSecurityFiling: null,
        supportEmail: null,
      },
    ],
  ])('%s with public cache header and no authentication', async (_name, siteConfig, expected) => {
    const { app } = await startAppWithoutServices(siteConfig);
    try {
      const response = await request(app.getHttpServer()).get('/api/site-config');

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('public, max-age=300');
      expect(siteConfigResponseSchema.parse(response.body)).toEqual(expected);
    } finally {
      await app.close();
    }
  });
});
