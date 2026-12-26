import { describe, expect, it } from 'vitest';
import { publicSecurityFilingSchema, siteConfigResponseSchema } from './site-config.js';

describe('publicSecurityFilingSchema', () => {
  it('accepts a filing number with a digits-only query code', () => {
    const filing = {
      number: '沪公网安备31011502000001号',
      code: '31011502000001',
    };

    expect(publicSecurityFilingSchema.parse(filing)).toEqual(filing);
  });

  it.each([
    ['an empty number', { number: '', code: '31011502000001' }],
    ['an empty code', { number: '沪公网安备31011502000001号', code: '' }],
    ['a non-digit code', { number: '沪公网安备31011502000001号', code: '31011502000001a' }],
    ['unknown fields', { number: '沪公网安备31011502000001号', code: '123', extra: true }],
  ])('rejects %s', (_case, input) => {
    expect(publicSecurityFilingSchema.safeParse(input).success).toBe(false);
  });
});

describe('siteConfigResponseSchema', () => {
  it('accepts all fields set to null when unconfigured', () => {
    const body = {
      icpFiling: null,
      publicSecurityFiling: null,
      supportEmail: null,
    };

    expect(siteConfigResponseSchema.parse(body)).toEqual(body);
  });

  it('accepts a fully populated site configuration', () => {
    const body = {
      icpFiling: '沪ICP备2026000001号-1',
      publicSecurityFiling: {
        number: '沪公网安备31011502000001号',
        code: '31011502000001',
      },
      supportEmail: 'support@thinklet.cn',
    };

    expect(siteConfigResponseSchema.parse(body)).toEqual(body);
  });

  it.each([
    ['an empty icpFiling', { icpFiling: '', publicSecurityFiling: null, supportEmail: null }],
    [
      'an invalid supportEmail',
      { icpFiling: null, publicSecurityFiling: null, supportEmail: 'not-an-email' },
    ],
    [
      'an invalid publicSecurityFiling',
      { icpFiling: null, publicSecurityFiling: { number: 'x', code: 'abc' }, supportEmail: null },
    ],
    ['unknown keys', { icpFiling: null, publicSecurityFiling: null, supportEmail: null, extra: 1 }],
  ])('rejects %s', (_case, input) => {
    expect(siteConfigResponseSchema.safeParse(input).success).toBe(false);
  });
});
