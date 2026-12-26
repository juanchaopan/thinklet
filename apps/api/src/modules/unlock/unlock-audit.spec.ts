import {
  DEFAULT_AUDIT_THRESHOLDS,
  opsAuditThresholdsSchema,
  type OpsAuditMetrics,
  type OpsAuditReportItem,
} from '@thinklet/contracts';
import {
  classifyAuditMetrics,
  resolveAuditThresholds,
  sortAuditReportItems,
} from './unlock-audit.js';

const BASE_METRICS: OpsAuditMetrics = {
  distinctChildrenAssigned: 1,
  currentChildrenCount: 1,
  parentCount: 2,
  churnCount: 0,
  maxChildPasswordResets: 0,
  maxChildDeviceRevokes: 0,
  maxChildLoginLinks: 0,
  maxChildRememberedDevices: 1,
};

describe('classifyAuditMetrics', () => {
  it('classifies normal household activity as green with no signals', () => {
    expect(
      classifyAuditMetrics({
        ...BASE_METRICS,
        distinctChildrenAssigned: 3,
        parentCount: 3,
        churnCount: 2,
        maxChildPasswordResets: 3,
        maxChildDeviceRevokes: 2,
        maxChildLoginLinks: 9,
        maxChildRememberedDevices: 4,
      }),
    ).toEqual({ tier: 'green', signals: [] });
  });

  it('classifies each yellow boundary accurately', () => {
    expect(classifyAuditMetrics({ ...BASE_METRICS, distinctChildrenAssigned: 4 })).toEqual({
      tier: 'yellow',
      signals: ['children_all_time_yellow'],
    });
    expect(classifyAuditMetrics({ ...BASE_METRICS, parentCount: 4 })).toEqual({
      tier: 'yellow',
      signals: ['parents_yellow'],
    });
    expect(classifyAuditMetrics({ ...BASE_METRICS, churnCount: 3 })).toEqual({
      tier: 'yellow',
      signals: ['churn_in_window_yellow'],
    });
    expect(classifyAuditMetrics({ ...BASE_METRICS, maxChildPasswordResets: 4 })).toEqual({
      tier: 'yellow',
      signals: ['password_resets_yellow'],
    });
    expect(classifyAuditMetrics({ ...BASE_METRICS, maxChildDeviceRevokes: 3 })).toEqual({
      tier: 'yellow',
      signals: ['revoke_all_devices_yellow'],
    });
    expect(classifyAuditMetrics({ ...BASE_METRICS, maxChildLoginLinks: 10 })).toEqual({
      tier: 'yellow',
      signals: ['login_links_yellow'],
    });
    expect(classifyAuditMetrics({ ...BASE_METRICS, maxChildRememberedDevices: 5 })).toEqual({
      tier: 'yellow',
      signals: ['remembered_devices_yellow'],
    });
  });

  it('classifies each red boundary accurately and prioritizes red over yellow', () => {
    expect(
      classifyAuditMetrics({
        ...BASE_METRICS,
        distinctChildrenAssigned: 6,
        parentCount: 4,
        churnCount: 5,
        maxChildPasswordResets: 6,
        maxChildDeviceRevokes: 5,
      }),
    ).toEqual({
      tier: 'red',
      signals: [
        'children_all_time_red',
        'parents_yellow',
        'churn_in_window_red',
        'password_resets_red',
        'revoke_all_devices_red',
      ],
    });
  });

  it('applies custom threshold overrides including optional red limits', () => {
    expect(
      classifyAuditMetrics(
        {
          ...BASE_METRICS,
          maxChildLoginLinks: 4,
          maxChildRememberedDevices: 3,
        },
        {
          yellowLoginLinks: 2,
          redLoginLinks: 4,
          yellowRememberedDevices: 2,
          redRememberedDevices: 3,
        },
      ),
    ).toEqual({
      tier: 'red',
      signals: ['login_links_red', 'remembered_devices_red'],
    });
  });

  it('merges threshold overrides onto DEFAULT_AUDIT_THRESHOLDS and enforces red >= yellow', () => {
    expect(resolveAuditThresholds()).toEqual(DEFAULT_AUDIT_THRESHOLDS);
    expect(resolveAuditThresholds({ yellowParentCount: 5, redParentCount: 7 })).toEqual({
      ...DEFAULT_AUDIT_THRESHOLDS,
      yellowParentCount: 5,
      redParentCount: 7,
    });
    expect(opsAuditThresholdsSchema.safeParse({ yellowParentCount: 6 }).success).toBe(false);
    expect(
      opsAuditThresholdsSchema.safeParse({ yellowDeviceRevokes: 6, redDeviceRevokes: 4 }).success,
    ).toBe(false);
    expect(
      opsAuditThresholdsSchema.safeParse({ yellowDeviceRevokes: 6, redDeviceRevokes: 6 }).success,
    ).toBe(true);
  });
});

describe('sortAuditReportItems', () => {
  const makeItem = (
    overrides: Partial<OpsAuditReportItem> & Pick<OpsAuditReportItem, 'tier' | 'unlockedAt'>,
  ): OpsAuditReportItem => ({
    familyId: '00000000-0000-4000-8000-000000000001',
    familyName: '测试家庭',
    adminParentId: null,
    adminName: null,
    adminEmail: null,
    bookId: 'abrsm-theory-grade-5',
    bookTitle: '英皇乐理五级精讲',
    signals: [],
    metrics: BASE_METRICS,
    ...overrides,
  });

  it('orders red before yellow before green, then by unlockedAt descending', () => {
    const items: OpsAuditReportItem[] = [
      makeItem({ tier: 'green', unlockedAt: '2026-12-20T00:00:00.000Z' }),
      makeItem({ tier: 'yellow', unlockedAt: '2026-12-18T00:00:00.000Z' }),
      makeItem({ tier: 'red', unlockedAt: '2026-12-10T00:00:00.000Z' }),
      makeItem({ tier: 'red', unlockedAt: '2026-12-25T00:00:00.000Z' }),
      makeItem({ tier: 'yellow', unlockedAt: '2026-12-22T00:00:00.000Z' }),
    ];

    const sorted = sortAuditReportItems(items);
    expect(sorted.map((item) => [item.tier, item.unlockedAt])).toEqual([
      ['red', '2026-12-25T00:00:00.000Z'],
      ['red', '2026-12-10T00:00:00.000Z'],
      ['yellow', '2026-12-22T00:00:00.000Z'],
      ['yellow', '2026-12-18T00:00:00.000Z'],
      ['green', '2026-12-20T00:00:00.000Z'],
    ]);
  });
});
