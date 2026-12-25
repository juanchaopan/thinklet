import type {
  OpsAuditMetrics,
  OpsAuditReportItem,
  OpsAuditThresholds,
  OpsAuditTier,
} from '@thinklet/contracts';

/** Resolved numeric thresholds for 3-tier unlock audit classification. */
export interface ResolvedAuditThresholds {
  yellowChildrenCount: number;
  redChildrenCount: number;
  yellowParentCount: number;
  redParentCount: number;
  yellowChurnCount: number;
  redChurnCount: number;
  yellowPasswordResets: number;
  redPasswordResets: number;
  yellowDeviceRevokes: number;
  redDeviceRevokes: number;
  yellowLoginLinks: number;
  redLoginLinks: number | undefined;
  yellowRememberedDevices: number;
  redRememberedDevices: number | undefined;
}

/** Default 3-tier unlock audit thresholds (`.docs/design/rules.md`). */
export const DEFAULT_AUDIT_THRESHOLDS: ResolvedAuditThresholds = {
  yellowChildrenCount: 4,
  redChildrenCount: 6,
  yellowParentCount: 4,
  redParentCount: 5,
  yellowChurnCount: 3,
  redChurnCount: 5,
  yellowPasswordResets: 4,
  redPasswordResets: 6,
  yellowDeviceRevokes: 3,
  redDeviceRevokes: 5,
  yellowLoginLinks: 10,
  redLoginLinks: undefined,
  yellowRememberedDevices: 5,
  redRememberedDevices: undefined,
};

/** Result of classifying one unlocked `(family, book)` pair. */
export interface AuditClassification {
  tier: OpsAuditTier;
  signals: string[];
}

const TIER_ORDER: Record<OpsAuditTier, number> = {
  red: 0,
  yellow: 1,
  green: 2,
};

/** Merges optional caller threshold overrides onto `DEFAULT_AUDIT_THRESHOLDS`. */
export function resolveAuditThresholds(overrides?: OpsAuditThresholds): ResolvedAuditThresholds {
  if (overrides === undefined) {
    return DEFAULT_AUDIT_THRESHOLDS;
  }
  const entries = Object.entries(overrides) as Array<[string, number | undefined]>;
  const defined = Object.fromEntries(entries.filter(([, value]) => value !== undefined));
  return { ...DEFAULT_AUDIT_THRESHOLDS, ...defined };
}

interface MetricRule {
  value: number;
  name: string;
  yellow: number;
  red: number | undefined;
}

function rulesOf(metrics: OpsAuditMetrics, thresholds: ResolvedAuditThresholds): MetricRule[] {
  return [
    {
      value: metrics.distinctChildrenAssigned,
      name: 'children_all_time',
      yellow: thresholds.yellowChildrenCount,
      red: thresholds.redChildrenCount,
    },
    {
      value: metrics.parentCount,
      name: 'parents',
      yellow: thresholds.yellowParentCount,
      red: thresholds.redParentCount,
    },
    {
      value: metrics.churnCount,
      name: 'churn_in_window',
      yellow: thresholds.yellowChurnCount,
      red: thresholds.redChurnCount,
    },
    {
      value: metrics.maxChildPasswordResets,
      name: 'password_resets',
      yellow: thresholds.yellowPasswordResets,
      red: thresholds.redPasswordResets,
    },
    {
      value: metrics.maxChildDeviceRevokes,
      name: 'revoke_all_devices',
      yellow: thresholds.yellowDeviceRevokes,
      red: thresholds.redDeviceRevokes,
    },
    {
      value: metrics.maxChildLoginLinks,
      name: 'login_links',
      yellow: thresholds.yellowLoginLinks,
      red: thresholds.redLoginLinks,
    },
    {
      value: metrics.maxChildRememberedDevices,
      name: 'remembered_devices',
      yellow: thresholds.yellowRememberedDevices,
      red: thresholds.redRememberedDevices,
    },
  ];
}

/** Classifies metrics for an unlocked `(family, book)` pair into green, yellow, or red with signal flags. */
export function classifyAuditMetrics(
  metrics: OpsAuditMetrics,
  overrides?: OpsAuditThresholds,
): AuditClassification {
  const thresholds = resolveAuditThresholds(overrides);
  const signals: string[] = [];
  let tier: OpsAuditTier = 'green';

  for (const rule of rulesOf(metrics, thresholds)) {
    if (rule.red !== undefined && rule.value >= rule.red) {
      signals.push(`${rule.name}_red`);
      tier = 'red';
    } else if (rule.value >= rule.yellow) {
      signals.push(`${rule.name}_yellow`);
      if (tier === 'green') {
        tier = 'yellow';
      }
    }
  }

  return { tier, signals };
}

/** Sorts audit report items by risk tier (`red` -> `yellow` -> `green`), then `unlockedAt` descending. */
export function sortAuditReportItems(items: readonly OpsAuditReportItem[]): OpsAuditReportItem[] {
  return [...items].sort((left, right) => {
    const tierDiff = TIER_ORDER[left.tier] - TIER_ORDER[right.tier];
    if (tierDiff !== 0) {
      return tierDiff;
    }
    const timeDiff = right.unlockedAt.localeCompare(left.unlockedAt);
    if (timeDiff !== 0) {
      return timeDiff;
    }
    const familyDiff = left.familyId.localeCompare(right.familyId);
    if (familyDiff !== 0) {
      return familyDiff;
    }
    return left.bookId.localeCompare(right.bookId);
  });
}
