import type { ConfigService } from '@nestjs/config';
import type { Environment } from '../../infrastructure/config/environment.js';
import { SiteConfigService } from './site-config.service.js';

function serviceWith(values: Partial<Environment>): SiteConfigService {
  const config = {
    get: (key: keyof Environment) => values[key],
  } as unknown as ConfigService<Environment, true>;
  return new SiteConfigService(config);
}

describe('SiteConfigService', () => {
  it('returns all null fields when no site-config variables are set', () => {
    expect(serviceWith({}).getSiteConfig()).toEqual({
      icpFiling: null,
      publicSecurityFiling: null,
      supportEmail: null,
    });
  });

  it('returns all fields when every site-config variable is set', () => {
    expect(
      serviceWith({
        ICP_FILING_NUMBER: '沪ICP备2026000001号-1',
        PUBLIC_SECURITY_FILING_NUMBER: '沪公网安备31011502000001号',
        PUBLIC_SECURITY_FILING_CODE: '31011502000001',
        SUPPORT_EMAIL: 'support@thinklet.cn',
      }).getSiteConfig(),
    ).toEqual({
      icpFiling: '沪ICP备2026000001号-1',
      publicSecurityFiling: {
        number: '沪公网安备31011502000001号',
        code: '31011502000001',
      },
      supportEmail: 'support@thinklet.cn',
    });
  });

  it('omits publicSecurityFiling when only the number is set', () => {
    expect(
      serviceWith({
        PUBLIC_SECURITY_FILING_NUMBER: '沪公网安备31011502000001号',
      }).getSiteConfig(),
    ).toEqual({
      icpFiling: null,
      publicSecurityFiling: null,
      supportEmail: null,
    });
  });

  it('omits publicSecurityFiling when only the code is set', () => {
    expect(
      serviceWith({
        PUBLIC_SECURITY_FILING_CODE: '31011502000001',
      }).getSiteConfig(),
    ).toEqual({
      icpFiling: null,
      publicSecurityFiling: null,
      supportEmail: null,
    });
  });
});
