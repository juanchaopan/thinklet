import { Inject, Injectable } from '@nestjs/common';
import type {
  BookStatus,
  FamilyRole,
  OpsAuditMetrics,
  OpsKeyUsageSummary,
  RevokeReason,
  UnlockFamilyOption,
  UnlockKeyStatus,
} from '@thinklet/contracts';
import { and, asc, count, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { ChildDataCipher } from '../../infrastructure/child-data/child-data-cipher.js';
import {
  DATABASE,
  type Database,
  type Executor,
} from '../../infrastructure/database/database.module.js';
import {
  auditEvents,
  bookAssignments,
  books,
  childDevices,
  children,
  families,
  familyBooks,
  familyBookUnlocks,
  familyMembers,
  lectureViews,
  lessonItems,
  lessonUnits,
  parents,
  practiceResults,
  studySessions,
  unlockKeys,
  type FamilyBookUnlockStatus,
} from '../../infrastructure/database/schema.js';

/** Book metadata and unit counts used by unlock previews and ops endpoints. */
export interface UnlockBookSummary {
  id: string;
  title: string;
  status: BookStatus;
  coverSha256: string | null;
  totalUnits: number;
  freeUnits: number;
}

/** Unlock key joined with its book metadata, unit counts, and optional claiming family name. */
export interface UnlockKeyRecord {
  id: string;
  bookId: string;
  bookTitle: string;
  bookCoverSha256: string | null;
  totalUnits: number;
  freeUnits: number;
  batchId: string;
  codeHash: string | null;
  codeHint: string | null;
  status: UnlockKeyStatus;
  durationDays: number | null;
  deliveredToParentId: string | null;
  claimedFamilyId: string | null;
  claimedFamilyName: string | null;
  claimedByParentId: string | null;
  claimedAt: Date | null;
  voidedAt: Date | null;
  note: string | null;
  createdAt: Date;
}

/** Membership metadata of a parent within a family. */
export interface FamilyMembershipRecord {
  familyId: string;
  familyName: string;
  role: FamilyRole;
}

/** Existing unlock grant row read under a row lock inside a transaction. */
export interface LockedFamilyUnlockRecord {
  status: FamilyBookUnlockStatus;
  expiresAt: Date | null;
  isCurrentlyActive: boolean;
  isPermanentActive: boolean;
}

/** Values to insert one key row into `unlock_keys`. */
export interface NewUnlockKeyRow {
  bookId: string;
  batchId: string;
  codeHash: string | null;
  codeHint: string | null;
  durationDays: number | null;
  deliveredToParentId?: string | null;
  note: string | null;
}

/** Paid-unit usage details inspected across current study tables and immutable audit events. */
export interface KeyUsageInspection {
  hasPaidUnitUsage: boolean;
  usageSummary: OpsKeyUsageSummary;
}

/** Raw data loaded for one active unlocked `(family, book)` pair before risk classification. */
export interface RawAuditReportRow {
  familyId: string;
  familyName: string;
  adminParentId: string | null;
  adminName: string | null;
  adminEmail: string | null;
  bookId: string;
  bookTitle: string;
  unlockedAt: Date;
  metrics: OpsAuditMetrics;
}

interface ActiveUnlockRow {
  familyId: string;
  familyName: string;
  bookId: string;
  bookTitle: string;
  unlockedAt: Date;
}

interface ReaderAuditRow {
  familyId: string | null;
  bookId: string;
  details: Record<string, unknown>;
  inWindow: boolean;
}

interface ChildAuditRow {
  familyId: string | null;
  action: string;
  targetId: string;
  details: Record<string, unknown>;
}

/** Empty paid-unit usage inspection reused when a key is unclaimed or a book has no paid units. */
export const EMPTY_USAGE_INSPECTION: KeyUsageInspection = {
  hasPaidUnitUsage: false,
  usageSummary: {
    practiceResultsCount: 0,
    lectureViewsCount: 0,
    studySessionsCount: 0,
    auditEventsCount: 0,
    distinctChildrenCount: 0,
  },
};

function pairKey(familyId: string, bookId: string): string {
  return `${familyId}:${bookId}`;
}

function stringArrayOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function incrementNested(
  outer: Map<string, Map<string, number>>,
  outerKey: string,
  innerKey: string,
): void {
  const inner = outer.get(outerKey) ?? new Map<string, number>();
  inner.set(innerKey, (inner.get(innerKey) ?? 0) + 1);
  outer.set(outerKey, inner);
}

function maxCountOf(outer: ReadonlyMap<string, ReadonlyMap<string, number>>, key: string): number {
  const inner = outer.get(key);
  if (inner === undefined) {
    return 0;
  }
  let max = 0;
  for (const value of inner.values()) {
    if (value > max) {
      max = value;
    }
  }
  return max;
}

function recordPairChild(map: Map<string, Set<string>>, key: string, childId: string): void {
  const set = map.get(key) ?? new Set<string>();
  set.add(childId);
  map.set(key, set);
}

function aggregateReaderSignals(
  assignments: ReadonlyArray<{ familyId: string; bookId: string; childId: string }>,
  readerAudits: readonly ReaderAuditRow[],
): {
  childrenAllTimeByPair: Map<string, Set<string>>;
  unassignInWindowByPair: Map<string, number>;
} {
  const childrenAllTimeByPair = new Map<string, Set<string>>();
  const unassignInWindowByPair = new Map<string, number>();

  for (const row of assignments) {
    recordPairChild(childrenAllTimeByPair, pairKey(row.familyId, row.bookId), row.childId);
  }
  for (const row of readerAudits) {
    if (row.familyId === null) {
      continue;
    }
    const key = pairKey(row.familyId, row.bookId);
    const added = stringArrayOf(row.details['added']);
    const removed = stringArrayOf(row.details['removed']);
    for (const childId of [...added, ...removed]) {
      recordPairChild(childrenAllTimeByPair, key, childId);
    }
    if (row.inWindow && removed.length > 0) {
      unassignInWindowByPair.set(key, (unassignInWindowByPair.get(key) ?? 0) + removed.length);
    }
  }
  return { childrenAllTimeByPair, unassignInWindowByPair };
}

function aggregateChildAuditSignals(childAudits: readonly ChildAuditRow[]) {
  const deletedChildrenByFamily = new Map<string, number>();
  const passwordResetsByFamily = new Map<string, Map<string, number>>();
  const deviceRevokesByFamily = new Map<string, Map<string, number>>();
  const loginLinksByFamily = new Map<string, Map<string, number>>();

  for (const row of childAudits) {
    if (row.familyId === null) {
      continue;
    }
    if (row.action === 'child.deleted') {
      deletedChildrenByFamily.set(
        row.familyId,
        (deletedChildrenByFamily.get(row.familyId) ?? 0) + 1,
      );
    } else if (row.action === 'child.password_reset') {
      incrementNested(passwordResetsByFamily, row.familyId, row.targetId);
    } else if (
      row.action === 'child.devices_revoked' &&
      typeof row.details['deviceId'] !== 'string'
    ) {
      incrementNested(deviceRevokesByFamily, row.familyId, row.targetId);
    } else if (row.action === 'child.login_link_created') {
      incrementNested(loginLinksByFamily, row.familyId, row.targetId);
    }
  }
  return {
    deletedChildrenByFamily,
    passwordResetsByFamily,
    deviceRevokesByFamily,
    loginLinksByFamily,
  };
}

function maxDevicesMap(
  deviceRows: ReadonlyArray<{ familyId: string; total: number }>,
): Map<string, number> {
  const maxByFamily = new Map<string, number>();
  for (const row of deviceRows) {
    if (row.total > (maxByFamily.get(row.familyId) ?? 0)) {
      maxByFamily.set(row.familyId, row.total);
    }
  }
  return maxByFamily;
}

/** Queries on unlock keys, family book unlocks, and unlock audit signals, runnable on the pool or a transaction. */
export class UnlockStore {
  constructor(
    protected readonly executor: Executor,
    private readonly cipher: ChildDataCipher,
  ) {}

  /** Whether `(familyId, bookId)` has an active, non-expired unlock grant according to PostgreSQL `now()`. */
  isBookUnlocked(familyId: string, bookId: string): Promise<boolean> {
    return this.isBookUnlockedForAnyFamily([familyId], bookId);
  }

  /** Whether any family in `familyIds` has an active, non-expired unlock grant for `bookId`. */
  async isBookUnlockedForAnyFamily(familyIds: readonly string[], bookId: string): Promise<boolean> {
    if (familyIds.length === 0) {
      return false;
    }
    const rows = await this.executor
      .select({ familyId: familyBookUnlocks.familyId })
      .from(familyBookUnlocks)
      .where(
        and(
          inArray(familyBookUnlocks.familyId, [...familyIds]),
          eq(familyBookUnlocks.bookId, bookId),
          eq(familyBookUnlocks.status, 'active'),
          or(isNull(familyBookUnlocks.expiresAt), sql`${familyBookUnlocks.expiresAt} > now()`),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  /** Returns basic book metadata and unit counts, or undefined if the book does not exist. */
  async findBookSummary(bookId: string): Promise<UnlockBookSummary | undefined> {
    const rows = await this.executor
      .select({
        id: books.id,
        title: books.title,
        status: books.status,
        coverSha256: books.coverSha256,
        totalUnits: sql<number>`coalesce(count(${lessonUnits.number})::int, 0)`,
        freeUnits: sql<number>`coalesce(count(${lessonUnits.number}) filter (where ${lessonUnits.free})::int, 0)`,
      })
      .from(books)
      .leftJoin(lessonUnits, eq(lessonUnits.bookId, books.id))
      .where(eq(books.id, bookId))
      .groupBy(books.id);
    return rows.at(0);
  }

  /** Finds an unlock key by its SHA-256 code hash with book metadata and unit counts. */
  findKeyByCodeHash(codeHash: string): Promise<UnlockKeyRecord | undefined> {
    return this.findKeyWhere(eq(unlockKeys.codeHash, codeHash), false);
  }

  /** Finds an unlock key by its id with book metadata and unit counts. */
  findKeyById(keyId: string): Promise<UnlockKeyRecord | undefined> {
    return this.findKeyWhere(eq(unlockKeys.id, keyId), false);
  }

  /** Locks and loads an unlock key row by its SHA-256 code hash inside a transaction. */
  lockKeyByCodeHash(codeHash: string): Promise<UnlockKeyRecord | undefined> {
    return this.findKeyWhere(eq(unlockKeys.codeHash, codeHash), true);
  }

  /** Locks and loads an unlock key row by its id inside a transaction. */
  lockKeyById(keyId: string): Promise<UnlockKeyRecord | undefined> {
    return this.findKeyWhere(eq(unlockKeys.id, keyId), true);
  }

  private async findKeyWhere(
    condition: ReturnType<typeof eq>,
    lockForUpdate: boolean,
  ): Promise<UnlockKeyRecord | undefined> {
    const baseQuery = this.executor
      .select({
        id: unlockKeys.id,
        bookId: unlockKeys.bookId,
        batchId: unlockKeys.batchId,
        codeHash: unlockKeys.codeHash,
        codeHint: unlockKeys.codeHint,
        status: unlockKeys.status,
        durationDays: unlockKeys.durationDays,
        deliveredToParentId: unlockKeys.deliveredToParentId,
        claimedFamilyId: unlockKeys.claimedFamilyId,
        claimedByParentId: unlockKeys.claimedByParentId,
        claimedAt: unlockKeys.claimedAt,
        voidedAt: unlockKeys.voidedAt,
        note: unlockKeys.note,
        createdAt: unlockKeys.createdAt,
      })
      .from(unlockKeys)
      .where(condition);

    const key = (lockForUpdate ? await baseQuery.for('update') : await baseQuery).at(0);
    if (key === undefined) {
      return undefined;
    }

    const [book, familyName] = await Promise.all([
      this.findBookSummary(key.bookId),
      this.findFamilyName(key.claimedFamilyId),
    ]);
    if (book === undefined) {
      return undefined;
    }

    return {
      ...key,
      bookTitle: book.title,
      bookCoverSha256: book.coverSha256,
      totalUnits: book.totalUnits,
      freeUnits: book.freeUnits,
      claimedFamilyName: familyName,
    };
  }

  private async findFamilyName(familyId: string | null): Promise<string | null> {
    if (familyId === null) {
      return null;
    }
    const rows = await this.executor
      .select({ name: families.name })
      .from(families)
      .where(eq(families.id, familyId));
    return rows.at(0)?.name ?? null;
  }

  /**
   * Lists all families the parent belongs to (ordered by join time), with each
   * family's admin name, decrypted child nicknames, and whether `(family, book)`
   * already holds an active permanent unlock (`status = 'active' and expires_at is null`).
   */
  async listParentFamilyOptions(parentId: string, bookId: string): Promise<UnlockFamilyOption[]> {
    const memberRows = await this.executor
      .select({
        familyId: families.id,
        familyName: families.name,
        unlockStatus: familyBookUnlocks.status,
        unlockExpiresAt: familyBookUnlocks.expiresAt,
      })
      .from(familyMembers)
      .innerJoin(families, eq(families.id, familyMembers.familyId))
      .leftJoin(
        familyBookUnlocks,
        and(eq(familyBookUnlocks.familyId, families.id), eq(familyBookUnlocks.bookId, bookId)),
      )
      .where(eq(familyMembers.parentId, parentId))
      .orderBy(asc(familyMembers.joinedAt), asc(families.id));

    if (memberRows.length === 0) {
      return [];
    }

    const familyIds = memberRows.map((row) => row.familyId);
    const [adminByFamily, childrenByFamily] = await Promise.all([
      this.adminNamesByFamily(familyIds),
      this.decryptedChildrenByFamily(familyIds),
    ]);

    return memberRows.map((row) => ({
      id: row.familyId,
      name: row.familyName,
      adminName: adminByFamily.get(row.familyId) ?? '',
      children: childrenByFamily.get(row.familyId) ?? [],
      alreadyUnlocked: row.unlockStatus === 'active' && row.unlockExpiresAt === null,
    }));
  }

  private async adminNamesByFamily(familyIds: readonly string[]): Promise<Map<string, string>> {
    const rows = await this.executor
      .select({ familyId: familyMembers.familyId, adminName: parents.name })
      .from(familyMembers)
      .innerJoin(parents, eq(parents.id, familyMembers.parentId))
      .where(and(inArray(familyMembers.familyId, familyIds), eq(familyMembers.role, 'admin')));
    return new Map(rows.map((row) => [row.familyId, row.adminName]));
  }

  private async decryptedChildrenByFamily(
    familyIds: readonly string[],
  ): Promise<Map<string, string[]>> {
    const rows = await this.executor
      .select({ id: children.id, familyId: children.familyId, nickname: children.nickname })
      .from(children)
      .where(inArray(children.familyId, familyIds))
      .orderBy(asc(children.createdAt), asc(children.id));
    const result = new Map<string, string[]>();
    for (const row of rows) {
      const list = result.get(row.familyId) ?? [];
      list.push(this.cipher.decrypt(row.nickname, { column: children.nickname, rowId: row.id }));
      result.set(row.familyId, list);
    }
    return result;
  }

  /** Checks that `parentId` is a member of `familyId` and locks the family row for unlock serialization. */
  async lockFamilyMembership(
    parentId: string,
    familyId: string,
  ): Promise<FamilyMembershipRecord | undefined> {
    const family = (
      await this.executor
        .select({ id: families.id, name: families.name })
        .from(families)
        .where(eq(families.id, familyId))
        .for('update')
    ).at(0);
    if (family === undefined) {
      return undefined;
    }

    const member = (
      await this.executor
        .select({ role: familyMembers.role })
        .from(familyMembers)
        .where(and(eq(familyMembers.familyId, familyId), eq(familyMembers.parentId, parentId)))
    ).at(0);
    return member === undefined
      ? undefined
      : { familyId: family.id, familyName: family.name, role: member.role };
  }

  /** Locks and returns the existing `family_book_unlocks` row for `(familyId, bookId)`, if any. */
  async lockFamilyBookUnlock(
    familyId: string,
    bookId: string,
  ): Promise<LockedFamilyUnlockRecord | undefined> {
    const rows = await this.executor
      .select({
        status: familyBookUnlocks.status,
        expiresAt: familyBookUnlocks.expiresAt,
        isCurrentlyActive: sql<boolean>`${familyBookUnlocks.status} = 'active' and (${familyBookUnlocks.expiresAt} is null or ${familyBookUnlocks.expiresAt} > now())`,
        isPermanentActive: sql<boolean>`${familyBookUnlocks.status} = 'active' and ${familyBookUnlocks.expiresAt} is null`,
      })
      .from(familyBookUnlocks)
      .where(and(eq(familyBookUnlocks.familyId, familyId), eq(familyBookUnlocks.bookId, bookId)))
      .for('update');
    return rows.at(0);
  }

  /** Reads the current `family_book_unlocks` status and expiry without locking. */
  async findFamilyBookUnlock(
    familyId: string,
    bookId: string,
  ): Promise<{ status: FamilyBookUnlockStatus; expiresAt: Date | null } | undefined> {
    const rows = await this.executor
      .select({ status: familyBookUnlocks.status, expiresAt: familyBookUnlocks.expiresAt })
      .from(familyBookUnlocks)
      .where(and(eq(familyBookUnlocks.familyId, familyId), eq(familyBookUnlocks.bookId, bookId)));
    return rows.at(0);
  }

  /** Atomically transitions an `available` key to `claimed`; returns false if already claimed or voided. */
  async claimAvailableKey(keyId: string, familyId: string, parentId: string): Promise<boolean> {
    const rows = await this.executor
      .update(unlockKeys)
      .set({
        status: 'claimed',
        claimedFamilyId: familyId,
        claimedByParentId: parentId,
        claimedAt: sql`now()`,
      })
      .where(and(eq(unlockKeys.id, keyId), eq(unlockKeys.status, 'available')))
      .returning({ id: unlockKeys.id });
    return rows.length > 0;
  }

  /**
   * Activates, extends, or upgrades `(familyId, bookId)` in `family_book_unlocks`
   * using PostgreSQL's `now()` for all duration arithmetic.
   */
  async upsertFamilyBookUnlock(
    familyId: string,
    bookId: string,
    durationDays: number | null,
    existing: LockedFamilyUnlockRecord | undefined,
  ): Promise<{ expiresAt: Date | null }> {
    const expiresExpr =
      durationDays === null
        ? sql`null`
        : existing?.isCurrentlyActive && existing.expiresAt !== null
          ? sql`${familyBookUnlocks.expiresAt} + make_interval(days => ${durationDays}::int)`
          : sql`now() + make_interval(days => ${durationDays}::int)`;

    const rows =
      existing === undefined
        ? await this.executor
            .insert(familyBookUnlocks)
            .values({
              familyId,
              bookId,
              status: 'active',
              unlockedAt: sql`now()`,
              expiresAt: expiresExpr,
              revokedAt: null,
              revokeReason: null,
            })
            .returning({ expiresAt: familyBookUnlocks.expiresAt })
        : await this.executor
            .update(familyBookUnlocks)
            .set({
              status: 'active',
              unlockedAt: sql`now()`,
              expiresAt: expiresExpr,
              revokedAt: null,
              revokeReason: null,
              updatedAt: sql`now()`,
            })
            .where(
              and(eq(familyBookUnlocks.familyId, familyId), eq(familyBookUnlocks.bookId, bookId)),
            )
            .returning({ expiresAt: familyBookUnlocks.expiresAt });

    const row = rows.at(0);
    if (row === undefined) {
      throw new Error('Upserting family_book_unlocks returned no row');
    }
    return row;
  }

  /** Inserts `(familyId, bookId)` into `family_books` if absent; returns whether a new row was inserted. */
  async ensureBookAcquired(familyId: string, bookId: string): Promise<boolean> {
    const acquired = await this.executor
      .insert(familyBooks)
      .values({ familyId, bookId })
      .onConflictDoNothing({ target: [familyBooks.familyId, familyBooks.bookId] })
      .returning({ familyId: familyBooks.familyId });
    return acquired.length > 0;
  }

  /** Inserts one or more unlock keys and returns their generated ids in insertion order. */
  async insertKeys(rows: readonly NewUnlockKeyRow[]): Promise<string[]> {
    const inserted = await this.executor
      .insert(unlockKeys)
      .values(
        rows.map((row) => ({
          bookId: row.bookId,
          batchId: row.batchId,
          codeHash: row.codeHash,
          codeHint: row.codeHint,
          status: 'available' as const,
          durationDays: row.durationDays,
          deliveredToParentId: row.deliveredToParentId ?? null,
          note: row.note,
        })),
      )
      .returning({ id: unlockKeys.id });
    return inserted.map((row) => row.id);
  }

  /** Voids one `available` key by id; returns 1 if voided, 0 if already claimed or voided. */
  async voidKeyById(keyId: string): Promise<number> {
    const rows = await this.executor
      .update(unlockKeys)
      .set({ status: 'voided', voidedAt: sql`now()` })
      .where(and(eq(unlockKeys.id, keyId), eq(unlockKeys.status, 'available')))
      .returning({ id: unlockKeys.id });
    return rows.length;
  }

  /** Returns the `duration_days` of the most recently claimed key for `(familyId, bookId)`, or `null` if none. */
  async findLatestClaimedKeyDurationDays(familyId: string, bookId: string): Promise<number | null> {
    const rows = await this.executor
      .select({ durationDays: unlockKeys.durationDays })
      .from(unlockKeys)
      .where(
        and(
          eq(unlockKeys.claimedFamilyId, familyId),
          eq(unlockKeys.bookId, bookId),
          eq(unlockKeys.status, 'claimed'),
        ),
      )
      .orderBy(desc(unlockKeys.claimedAt), desc(unlockKeys.id))
      .limit(1);
    return rows.at(0)?.durationDays ?? null;
  }

  /** Voids every `available` key in `batchId`; returns total count and counts grouped by book id. */
  async voidKeysByBatch(
    batchId: string,
  ): Promise<{ count: number; byBook: ReadonlyArray<{ bookId: string; count: number }> }> {
    const rows = await this.executor
      .update(unlockKeys)
      .set({ status: 'voided', voidedAt: sql`now()` })
      .where(and(eq(unlockKeys.batchId, batchId), eq(unlockKeys.status, 'available')))
      .returning({ bookId: unlockKeys.bookId });
    const counts = new Map<string, number>();
    for (const row of rows) {
      counts.set(row.bookId, (counts.get(row.bookId) ?? 0) + 1);
    }
    return {
      count: rows.length,
      byBook: [...counts.entries()].map(([bookId, total]) => ({ bookId, count: total })),
    };
  }

  /** Marks an active unlock grant as `revoked` with the given reason and returns its `revoked_at` timestamp. */
  async revokeFamilyBookUnlock(
    familyId: string,
    bookId: string,
    reason: RevokeReason,
  ): Promise<Date | undefined> {
    const rows = await this.executor
      .update(familyBookUnlocks)
      .set({
        status: 'revoked',
        revokedAt: sql`now()`,
        revokeReason: reason,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(familyBookUnlocks.familyId, familyId),
          eq(familyBookUnlocks.bookId, bookId),
          eq(familyBookUnlocks.status, 'active'),
        ),
      )
      .returning({ revokedAt: familyBookUnlocks.revokedAt });
    return rows.at(0)?.revokedAt ?? undefined;
  }

  /** Returns the current admin parent id of `familyId`, if the family still has one. */
  async findFamilyAdminParentId(familyId: string): Promise<string | undefined> {
    const rows = await this.executor
      .select({ parentId: familyMembers.parentId })
      .from(familyMembers)
      .where(and(eq(familyMembers.familyId, familyId), eq(familyMembers.role, 'admin')))
      .limit(1);
    return rows.at(0)?.parentId;
  }

  /**
   * Inspects paid-unit usage (`lesson_units.free = false`) for `(familyId, bookId)`
   * across both current study tables and immutable `audit_events`.
   */
  async inspectKeyUsage(familyId: string, bookId: string): Promise<KeyUsageInspection> {
    const paidItemNames = await this.paidItemNamesOf(bookId);
    if (paidItemNames.length === 0) {
      return EMPTY_USAGE_INSPECTION;
    }

    const paidTargetIds = paidItemNames.map((name) => `${bookId}/${name}`);
    const [practiceIds, lectureIds, sessionIds, auditIds] = await Promise.all([
      this.paidStudyChildIds(practiceResults, familyId, bookId, paidItemNames),
      this.paidStudyChildIds(lectureViews, familyId, bookId, paidItemNames),
      this.paidStudyChildIds(studySessions, familyId, bookId, paidItemNames),
      this.paidAuditChildIds(familyId, paidTargetIds),
    ]);

    const distinctChildren = new Set<string>([
      ...practiceIds,
      ...lectureIds,
      ...sessionIds,
      ...auditIds.filter((id): id is string => id !== null),
    ]);

    const usageSummary: OpsKeyUsageSummary = {
      practiceResultsCount: practiceIds.length,
      lectureViewsCount: lectureIds.length,
      studySessionsCount: sessionIds.length,
      auditEventsCount: auditIds.length,
      distinctChildrenCount: distinctChildren.size,
    };

    return {
      hasPaidUnitUsage:
        usageSummary.practiceResultsCount +
          usageSummary.lectureViewsCount +
          usageSummary.studySessionsCount +
          usageSummary.auditEventsCount >
        0,
      usageSummary,
    };
  }

  private async paidItemNamesOf(bookId: string): Promise<string[]> {
    const rows = await this.executor
      .select({ name: lessonItems.name })
      .from(lessonItems)
      .innerJoin(
        lessonUnits,
        and(eq(lessonUnits.bookId, lessonItems.bookId), eq(lessonUnits.number, lessonItems.unit)),
      )
      .where(and(eq(lessonItems.bookId, bookId), eq(lessonUnits.free, false)));
    return rows.map((row) => row.name);
  }

  private async paidStudyChildIds(
    table: typeof practiceResults | typeof lectureViews | typeof studySessions,
    familyId: string,
    bookId: string,
    paidItems: readonly string[],
  ): Promise<string[]> {
    const rows = await this.executor
      .select({ childId: table.childId })
      .from(table)
      .innerJoin(children, eq(children.id, table.childId))
      .where(
        and(
          eq(children.familyId, familyId),
          eq(table.bookId, bookId),
          inArray(table.item, paidItems),
        ),
      );
    return rows.map((row) => row.childId);
  }

  private async paidAuditChildIds(
    familyId: string,
    paidTargetIds: readonly string[],
  ): Promise<Array<string | null>> {
    const rows = await this.executor
      .select({ actorId: auditEvents.actorId })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.familyId, familyId),
          inArray(auditEvents.action, ['practice.submitted', 'lecture.finished']),
          inArray(auditEvents.targetId, paidTargetIds),
        ),
      );
    return rows.map((row) => row.actorId);
  }

  /**
   * Loads active unlocked `(family, book)` grants and aggregates their usage,
   * churn, and device-rotation metrics over `windowDays`.
   */
  async loadAuditReportData(windowDays: number, bookId?: string): Promise<RawAuditReportRow[]> {
    const activeUnlocks = await this.loadActiveUnlocks(bookId);
    if (activeUnlocks.length === 0) {
      return [];
    }

    const familyIds = [...new Set(activeUnlocks.map((row) => row.familyId))];
    const bookIds = [...new Set(activeUnlocks.map((row) => row.bookId))];
    const [admins, counts, signals] = await Promise.all([
      this.loadAuditAdmins(familyIds),
      this.loadAuditFamilyCounts(familyIds),
      this.loadAuditSignals(familyIds, bookIds, windowDays),
    ]);

    return activeUnlocks.map((unlock) =>
      assembleAuditRow(unlock, admins.get(unlock.familyId), counts, signals),
    );
  }

  private loadActiveUnlocks(bookId?: string): Promise<ActiveUnlockRow[]> {
    return this.executor
      .select({
        familyId: familyBookUnlocks.familyId,
        familyName: families.name,
        bookId: familyBookUnlocks.bookId,
        bookTitle: books.title,
        unlockedAt: familyBookUnlocks.unlockedAt,
      })
      .from(familyBookUnlocks)
      .innerJoin(families, eq(families.id, familyBookUnlocks.familyId))
      .innerJoin(books, eq(books.id, familyBookUnlocks.bookId))
      .where(
        and(
          eq(familyBookUnlocks.status, 'active'),
          or(isNull(familyBookUnlocks.expiresAt), sql`${familyBookUnlocks.expiresAt} > now()`),
          bookId === undefined ? undefined : eq(familyBookUnlocks.bookId, bookId),
        ),
      );
  }

  private async loadAuditAdmins(familyIds: readonly string[]) {
    const rows = await this.executor
      .select({
        familyId: familyMembers.familyId,
        adminParentId: parents.id,
        adminName: parents.name,
        adminEmail: parents.email,
      })
      .from(familyMembers)
      .innerJoin(parents, eq(parents.id, familyMembers.parentId))
      .where(and(inArray(familyMembers.familyId, familyIds), eq(familyMembers.role, 'admin')));
    return new Map(rows.map((row) => [row.familyId, row]));
  }

  private async loadAuditFamilyCounts(familyIds: readonly string[]) {
    const [parentRows, childRows, deviceRows] = await Promise.all([
      this.executor
        .select({ familyId: familyMembers.familyId, total: count() })
        .from(familyMembers)
        .where(inArray(familyMembers.familyId, familyIds))
        .groupBy(familyMembers.familyId),
      this.executor
        .select({ familyId: children.familyId, total: count() })
        .from(children)
        .where(inArray(children.familyId, familyIds))
        .groupBy(children.familyId),
      this.executor
        .select({ familyId: children.familyId, total: count() })
        .from(childDevices)
        .innerJoin(children, eq(children.id, childDevices.childId))
        .where(and(inArray(children.familyId, familyIds), sql`${childDevices.expiresAt} > now()`))
        .groupBy(children.familyId, childDevices.childId),
    ]);

    return {
      parentCountByFamily: new Map(parentRows.map((row) => [row.familyId, row.total])),
      childCountByFamily: new Map(childRows.map((row) => [row.familyId, row.total])),
      maxDevicesByFamily: maxDevicesMap(deviceRows),
    };
  }

  private async loadAuditSignals(
    familyIds: readonly string[],
    bookIds: readonly string[],
    windowDays: number,
  ) {
    const windowCutoff = sql`now() - make_interval(days => ${windowDays}::int)`;
    const [assignments, readerAudits, childAudits] = await Promise.all([
      this.loadAssignmentsForAudit(familyIds, bookIds),
      this.loadReaderAudits(familyIds, bookIds, windowCutoff),
      this.loadChildAudits(familyIds, windowCutoff),
    ]);
    return {
      ...aggregateReaderSignals(assignments, readerAudits),
      ...aggregateChildAuditSignals(childAudits),
    };
  }

  private loadAssignmentsForAudit(familyIds: readonly string[], bookIds: readonly string[]) {
    return this.executor
      .select({
        familyId: bookAssignments.familyId,
        bookId: bookAssignments.bookId,
        childId: bookAssignments.childId,
      })
      .from(bookAssignments)
      .where(
        and(inArray(bookAssignments.familyId, familyIds), inArray(bookAssignments.bookId, bookIds)),
      );
  }

  private loadReaderAudits(
    familyIds: readonly string[],
    bookIds: readonly string[],
    windowCutoff: ReturnType<typeof sql>,
  ): Promise<ReaderAuditRow[]> {
    return this.executor
      .select({
        familyId: auditEvents.familyId,
        bookId: auditEvents.targetId,
        details: auditEvents.details,
        inWindow: sql<boolean>`${auditEvents.occurredAt} >= ${windowCutoff}`,
      })
      .from(auditEvents)
      .where(
        and(
          inArray(auditEvents.familyId, familyIds),
          eq(auditEvents.action, 'book.readers_changed'),
          inArray(auditEvents.targetId, bookIds),
        ),
      );
  }

  private loadChildAudits(
    familyIds: readonly string[],
    windowCutoff: ReturnType<typeof sql>,
  ): Promise<ChildAuditRow[]> {
    return this.executor
      .select({
        familyId: auditEvents.familyId,
        action: auditEvents.action,
        targetId: auditEvents.targetId,
        details: auditEvents.details,
      })
      .from(auditEvents)
      .where(
        and(
          inArray(auditEvents.familyId, familyIds),
          inArray(auditEvents.action, [
            'child.deleted',
            'child.password_reset',
            'child.devices_revoked',
            'child.login_link_created',
          ]),
          sql`${auditEvents.occurredAt} >= ${windowCutoff}`,
        ),
      );
  }
}

function buildAuditMetrics(
  familyId: string,
  bookId: string,
  counts: {
    parentCountByFamily: ReadonlyMap<string, number>;
    childCountByFamily: ReadonlyMap<string, number>;
    maxDevicesByFamily: ReadonlyMap<string, number>;
  },
  signals: ReturnType<typeof aggregateReaderSignals> &
    ReturnType<typeof aggregateChildAuditSignals>,
): OpsAuditMetrics {
  const key = pairKey(familyId, bookId);
  return {
    distinctChildrenAssigned: signals.childrenAllTimeByPair.get(key)?.size ?? 0,
    currentChildrenCount: counts.childCountByFamily.get(familyId) ?? 0,
    parentCount: counts.parentCountByFamily.get(familyId) ?? 0,
    churnCount:
      (signals.unassignInWindowByPair.get(key) ?? 0) +
      (signals.deletedChildrenByFamily.get(familyId) ?? 0),
    maxChildPasswordResets: maxCountOf(signals.passwordResetsByFamily, familyId),
    maxChildDeviceRevokes: maxCountOf(signals.deviceRevokesByFamily, familyId),
    maxChildLoginLinks: maxCountOf(signals.loginLinksByFamily, familyId),
    maxChildRememberedDevices: counts.maxDevicesByFamily.get(familyId) ?? 0,
  };
}

function assembleAuditRow(
  unlock: ActiveUnlockRow,
  admin: { adminParentId: string; adminName: string; adminEmail: string | null } | undefined,
  counts: {
    parentCountByFamily: ReadonlyMap<string, number>;
    childCountByFamily: ReadonlyMap<string, number>;
    maxDevicesByFamily: ReadonlyMap<string, number>;
  },
  signals: ReturnType<typeof aggregateReaderSignals> &
    ReturnType<typeof aggregateChildAuditSignals>,
): RawAuditReportRow {
  return {
    familyId: unlock.familyId,
    familyName: unlock.familyName,
    adminParentId: admin?.adminParentId ?? null,
    adminName: admin?.adminName ?? null,
    adminEmail: admin?.adminEmail ?? null,
    bookId: unlock.bookId,
    bookTitle: unlock.bookTitle,
    unlockedAt: unlock.unlockedAt,
    metrics: buildAuditMetrics(unlock.familyId, unlock.bookId, counts, signals),
  };
}

/** Unlock repository supporting standalone reads and atomic multi-table transactions. */
@Injectable()
export class UnlockRepository extends UnlockStore {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    private readonly childDataCipher: ChildDataCipher,
  ) {
    super(database, childDataCipher);
  }

  /** Runs `work` inside one database transaction, exposing both a scoped store and raw executor. */
  transaction<T>(work: (store: UnlockStore, transaction: Executor) => Promise<T>): Promise<T> {
    return this.database.transaction((transaction) =>
      work(new UnlockStore(transaction, this.childDataCipher), transaction),
    );
  }
}
