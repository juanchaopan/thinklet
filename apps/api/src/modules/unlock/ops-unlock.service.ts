import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  formatUnlockCode,
  type OpsAuditReportItem,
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
  type RevokeReason,
} from '@thinklet/contracts';
import type { Environment } from '../../infrastructure/config/environment.js';
import type { Executor } from '../../infrastructure/database/database.module.js';
import { ApiError } from '../../infrastructure/errors/api-error.js';
import { AuditService, BY_SYSTEM } from '../audit/audit.service.js';
import { InboxService, revocationMessageForReason } from '../inbox/inbox.service.js';
import { classifyAuditMetrics, sortAuditReportItems } from './unlock-audit.js';
import {
  buildUnlockUrl,
  generateUnlockCode,
  hashUnlockCode,
  hintOfUnlockCode,
} from './unlock-code.js';
import {
  EMPTY_USAGE_INSPECTION,
  UnlockRepository,
  type KeyUsageInspection,
  type UnlockKeyRecord,
  type UnlockStore,
} from './unlock.repository.js';

const keyNotFound = () => new ApiError('key_not_found', HttpStatus.NOT_FOUND);
const bookNotFound = () => new ApiError('book_not_found', HttpStatus.NOT_FOUND);
const bookInUse = () => new ApiError('book_in_use', HttpStatus.CONFLICT);
const notFound = () => new ApiError('not_found', HttpStatus.NOT_FOUND);

interface DeliverKeyTxInput {
  parentId: string;
  bookId: string;
  batchId: string;
  durationDays: number | null;
  note: string | null;
  title: string;
  body: string;
  reissuedFromFamilyId?: string;
}

interface ResolvedUnlockTarget {
  familyId: string;
  bookId: string;
  bookTitle: string;
  keyId: string | undefined;
  durationDays: number | null;
}

function defaultDeliveredKeyMessage(
  bookTitle: string,
  reissued: boolean,
): { title: string; body: string } {
  return {
    title: `收到《${bookTitle}》解锁钥匙`,
    body: reissued
      ? `平台已为你重新发放《${bookTitle}》的解锁钥匙，点击下方按钮选择要解锁的家庭即可领取。`
      : `平台已为你发放《${bookTitle}》的解锁钥匙，点击下方按钮选择要解锁的家庭即可领取。`,
  };
}

function generateUniqueCodes(count: number): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  while (codes.length < count) {
    const code = generateUnlockCode();
    if (!seen.has(code)) {
      seen.add(code);
      codes.push(code);
    }
  }
  return codes;
}

function toInspectResponse(
  key: UnlockKeyRecord,
  unlock: { status: 'active' | 'revoked'; expiresAt: Date | null } | undefined,
  usage: KeyUsageInspection,
): OpsInspectKeyResponse {
  return {
    id: key.id,
    bookId: key.bookId,
    bookTitle: key.bookTitle,
    batchId: key.batchId,
    codeHint: key.codeHint,
    status: key.status,
    durationDays: key.durationDays,
    deliveredToParentId: key.deliveredToParentId,
    claimedFamilyId: key.claimedFamilyId,
    claimedFamilyName: key.claimedFamilyName,
    claimedByParentId: key.claimedByParentId,
    claimedAt: key.claimedAt?.toISOString() ?? null,
    voidedAt: key.voidedAt?.toISOString() ?? null,
    note: key.note,
    createdAt: key.createdAt.toISOString(),
    unlockStatus: unlock?.status ?? null,
    unlockExpiresAt: unlock?.expiresAt?.toISOString() ?? null,
    hasPaidUnitUsage: usage.hasPaidUnitUsage,
    usageSummary: usage.usageSummary,
  };
}

/**
 * Platform ops service for unlock keys, family unlock revocations/reissues,
 * direct inbox key delivery, and 3-tier anti-abuse audit reports
 * (`.docs/design/interfaces.md`, "平台团队运维接口").
 */
@Injectable()
export class OpsUnlockService {
  private readonly appOrigin: string;

  constructor(
    config: ConfigService<Environment, true>,
    private readonly repository: UnlockRepository,
    private readonly inboxService: InboxService,
    private readonly audit: AuditService,
  ) {
    this.appOrigin = config.get('APP_ORIGIN', { infer: true });
  }

  /** Mints a batch of 1–500 single-use code keys bound to one book and returns plaintext codes once. */
  async createKeyBatch(input: OpsBatchKeysRequest): Promise<OpsBatchKeysResponse> {
    const book = await this.repository.findBookSummary(input.bookId);
    if (book === undefined) {
      throw bookNotFound();
    }

    const durationDays = input.durationDays ?? null;
    const rawCodes = generateUniqueCodes(input.count);
    const rowsToInsert = rawCodes.map((raw) => ({
      bookId: book.id,
      batchId: input.batchId,
      codeHash: hashUnlockCode(raw),
      codeHint: hintOfUnlockCode(raw),
      durationDays,
      note: input.note ?? null,
    }));

    const ids = await this.repository.transaction(async (store, transaction) => {
      const createdIds = await store.insertKeys(rowsToInsert);
      await this.audit.record(transaction, {
        actor: BY_SYSTEM,
        action: 'unlock_key.batch_created',
        targetId: book.id,
        familyId: null,
        details: { batchId: input.batchId, count: createdIds.length },
      });
      return createdIds;
    });

    return {
      batchId: input.batchId,
      bookId: book.id,
      bookTitle: book.title,
      durationDays,
      keys: ids.map((id, index) => {
        const raw = rawCodes[index] ?? '';
        return {
          id,
          code: formatUnlockCode(raw),
          codeHint: hintOfUnlockCode(raw),
          unlockUrl: buildUnlockUrl(this.appOrigin, raw),
        };
      }),
    };
  }

  /** Voids one key (by `keyId` or `code`) or every `available` key in `batchId`. */
  voidKeys(input: OpsVoidKeysRequest): Promise<OpsVoidKeysResponse> {
    return this.repository.transaction(async (store, transaction) => {
      if (input.batchId !== undefined) {
        const { count, byBook } = await store.voidKeysByBatch(input.batchId);
        for (const entry of byBook) {
          await this.recordVoidAudit(transaction, {
            targetKind: 'book',
            targetId: entry.bookId,
            batchId: input.batchId,
            count: entry.count,
            reason: input.reason,
          });
        }
        return { voidedCount: count };
      }

      const key = await this.lockKeyBySelector(store, input);
      const count = await store.voidKeyById(key.id);
      await this.recordVoidAudit(transaction, {
        targetKind: 'unlock_key',
        targetId: key.id,
        count,
        reason: input.reason,
      });
      return { voidedCount: count };
    });
  }

  /** Inspects a key's lifecycle, claiming family, grant status, and paid-unit usage history. */
  async inspectKey(input: OpsInspectKeyRequest): Promise<OpsInspectKeyResponse> {
    const key = await this.findKeyBySelector(input);
    const [unlock, usage] =
      key.claimedFamilyId === null
        ? [undefined, EMPTY_USAGE_INSPECTION]
        : await Promise.all([
            this.repository.findFamilyBookUnlock(key.claimedFamilyId, key.bookId),
            this.repository.inspectKeyUsage(key.claimedFamilyId, key.bookId),
          ]);
    return toInspectResponse(key, unlock, usage);
  }

  /**
   * Revokes an active family book unlock grant in one transaction, audits
   * `book.unlock_revoked`, and optionally notifies the family's current admin.
   */
  async revokeUnlock(input: OpsRevokeUnlockRequest): Promise<OpsRevokeUnlockResponse> {
    const target = await this.resolveUnlockTarget(input);
    return this.repository.transaction(async (store, transaction) => {
      await this.lockActiveUnlock(store, target, false);
      const revokedAt = await this.performRevokeInTransaction(store, transaction, target, {
        reason: input.reason,
        note: input.note,
      });
      const notifiedAdminParentId = input.notifyAdmin
        ? await this.notifyAdminOfRevocation(store, transaction, target, {
            reason: input.reason,
            customTitle: input.customTitle,
            customBody: input.customBody,
          })
        : null;
      return {
        familyId: target.familyId,
        bookId: target.bookId,
        status: 'revoked',
        revokedAt: revokedAt.toISOString(),
        notifiedAdminParentId,
      };
    });
  }

  /**
   * Reissues a currently active unlock grant to another parent: locks the
   * unlock row first, refuses with 409 `book_in_use` if the previous family
   * used any paid unit (unless `force` is true), then in the same transaction
   * revokes the old grant, notifies the old family admin, delivers a new
   * inbox-bound key to the recipient, and audits revocation, delivery, and reissue.
   */
  async reissueKey(input: OpsReissueKeyRequest): Promise<OpsReissueKeyResponse> {
    const target = await this.resolveUnlockTarget(input);
    const recipient = await this.inboxService.findParentByIdOrEmail(
      { parentId: input.toParentId, email: input.toEmail },
      undefined,
      'toEmail',
    );
    return this.repository.transaction((store, transaction) =>
      this.executeReissueInTransaction(store, transaction, {
        target,
        recipientId: recipient.id,
        input,
      }),
    );
  }

  private async executeReissueInTransaction(
    store: UnlockStore,
    transaction: Executor,
    params: { target: ResolvedUnlockTarget; recipientId: string; input: OpsReissueKeyRequest },
  ): Promise<OpsReissueKeyResponse> {
    const { target, recipientId, input } = params;
    await this.lockActiveUnlock(store, target, true);
    if (
      !input.force &&
      (await store.inspectKeyUsage(target.familyId, target.bookId)).hasPaidUnitUsage
    ) {
      throw bookInUse();
    }
    await this.performRevokeInTransaction(store, transaction, target, { reason: 'reissue' });
    const oldAdminNotifiedParentId = await this.notifyAdminOfRevocation(
      store,
      transaction,
      target,
      {
        reason: 'reissue',
      },
    );
    const message = defaultDeliveredKeyMessage(target.bookTitle, true);
    const { keyId: newKeyId, messageId } = await this.deliverKeyInTransaction(store, transaction, {
      parentId: recipientId,
      bookId: target.bookId,
      batchId: input.batchId ?? 'reissue',
      durationDays: target.durationDays,
      note: input.note ?? null,
      title: message.title,
      body: message.body,
      reissuedFromFamilyId: target.familyId,
    });
    return {
      revokedFamilyId: target.familyId,
      bookId: target.bookId,
      newKeyId,
      deliveredToParentId: recipientId,
      messageId,
      oldAdminNotifiedParentId,
    };
  }

  /** Delivers a new inbox-bound unlock key card directly to a parent in one transaction. */
  async deliverKeyToInbox(input: OpsDeliverKeyRequest): Promise<OpsDeliverKeyResponse> {
    const book = await this.repository.findBookSummary(input.bookId);
    if (book === undefined) {
      throw bookNotFound();
    }
    const recipient = await this.inboxService.findParentByIdOrEmail({
      parentId: input.parentId,
      email: input.email,
    });
    const fallback = defaultDeliveredKeyMessage(book.title, false);

    return this.repository.transaction(async (store, transaction) => {
      const { keyId, messageId } = await this.deliverKeyInTransaction(store, transaction, {
        parentId: recipient.id,
        bookId: book.id,
        batchId: input.batchId,
        durationDays: input.durationDays ?? null,
        note: input.note ?? null,
        title: input.title ?? fallback.title,
        body: input.body ?? fallback.body,
      });
      return { keyId, messageId, parentId: recipient.id, bookId: book.id, batchId: input.batchId };
    });
  }

  /** Builds the 3-tier anti-abuse audit report across all active book unlocks. */
  async generateAuditReport(input: OpsAuditReportRequest): Promise<OpsAuditReportResponse> {
    const rows = await this.repository.loadAuditReportData(input.windowDays, input.bookId);
    const items = sortAuditReportItems(
      rows.map((row): OpsAuditReportItem => {
        const { tier, signals } = classifyAuditMetrics(row.metrics, input.thresholds);
        return {
          familyId: row.familyId,
          familyName: row.familyName,
          adminParentId: row.adminParentId,
          adminName: row.adminName,
          adminEmail: row.adminEmail,
          bookId: row.bookId,
          bookTitle: row.bookTitle,
          unlockedAt: row.unlockedAt.toISOString(),
          tier,
          signals,
          metrics: row.metrics,
        };
      }),
    );

    const summary = { total: items.length, green: 0, yellow: 0, red: 0 };
    for (const item of items) {
      summary[item.tier] += 1;
    }
    return { generatedAt: new Date().toISOString(), windowDays: input.windowDays, summary, items };
  }

  private async recordVoidAudit(
    transaction: Executor,
    input: {
      targetKind: 'unlock_key' | 'book';
      targetId: string;
      batchId?: string;
      count: number;
      reason?: string;
    },
  ): Promise<void> {
    if (input.count === 0) {
      return;
    }
    await this.audit.record(transaction, {
      actor: BY_SYSTEM,
      action: 'unlock_key.voided',
      targetKind: input.targetKind,
      targetId: input.targetId,
      familyId: null,
      details: {
        ...(input.batchId === undefined ? {} : { batchId: input.batchId }),
        count: input.count,
        ...(input.reason === undefined ? {} : { reason: input.reason }),
      },
    });
  }

  private async findKeyBySelector(input: {
    keyId?: string;
    code?: string;
  }): Promise<UnlockKeyRecord> {
    const key =
      input.keyId !== undefined
        ? await this.repository.findKeyById(input.keyId)
        : input.code !== undefined
          ? await this.repository.findKeyByCodeHash(hashUnlockCode(input.code))
          : undefined;
    if (key === undefined) {
      throw keyNotFound();
    }
    return key;
  }

  private async lockKeyBySelector(
    store: UnlockStore,
    input: { keyId?: string; code?: string },
  ): Promise<UnlockKeyRecord> {
    const key =
      input.keyId !== undefined
        ? await store.lockKeyById(input.keyId)
        : input.code !== undefined
          ? await store.lockKeyByCodeHash(hashUnlockCode(input.code))
          : undefined;
    if (key === undefined) {
      throw keyNotFound();
    }
    return key;
  }

  private async resolveUnlockTarget(input: {
    familyId?: string;
    bookId?: string;
    keyId?: string;
    code?: string;
  }): Promise<ResolvedUnlockTarget> {
    if (input.familyId !== undefined && input.bookId !== undefined) {
      const book = await this.repository.findBookSummary(input.bookId);
      if (book === undefined) {
        throw bookNotFound();
      }
      const durationDays = await this.repository.findLatestClaimedKeyDurationDays(
        input.familyId,
        book.id,
      );
      return {
        familyId: input.familyId,
        bookId: book.id,
        bookTitle: book.title,
        keyId: undefined,
        durationDays,
      };
    }

    const key = await this.findKeyBySelector(input);
    if (key.claimedFamilyId === null) {
      throw notFound();
    }
    return {
      familyId: key.claimedFamilyId,
      bookId: key.bookId,
      bookTitle: key.bookTitle,
      keyId: key.id,
      durationDays: key.durationDays,
    };
  }

  private async lockActiveUnlock(
    store: UnlockStore,
    target: ResolvedUnlockTarget,
    requireCurrentlyActive: boolean,
  ): Promise<void> {
    const existing = await store.lockFamilyBookUnlock(target.familyId, target.bookId);
    if (existing?.status !== 'active' || (requireCurrentlyActive && !existing.isCurrentlyActive)) {
      throw notFound();
    }
  }

  private async performRevokeInTransaction(
    store: UnlockStore,
    transaction: Executor,
    target: ResolvedUnlockTarget,
    options: { reason: RevokeReason; note?: string },
  ): Promise<Date> {
    const revokedAt = await store.revokeFamilyBookUnlock(
      target.familyId,
      target.bookId,
      options.reason,
    );
    if (revokedAt === undefined) {
      throw notFound();
    }
    await this.audit.record(transaction, {
      actor: BY_SYSTEM,
      action: 'book.unlock_revoked',
      targetId: target.bookId,
      familyId: target.familyId,
      details: {
        reason: options.reason,
        ...(target.keyId === undefined ? {} : { keyId: target.keyId }),
        ...(options.note === undefined ? {} : { note: options.note }),
      },
    });
    return revokedAt;
  }

  private async notifyAdminOfRevocation(
    store: UnlockStore,
    transaction: Executor,
    target: ResolvedUnlockTarget,
    options: { reason: RevokeReason; customTitle?: string; customBody?: string },
  ): Promise<string | null> {
    const adminParentId = await store.findFamilyAdminParentId(target.familyId);
    if (adminParentId === undefined) {
      return null;
    }
    const message = revocationMessageForReason(
      options.reason,
      target.bookTitle,
      options.customTitle,
      options.customBody,
    );
    await this.inboxService.createMessage(
      {
        parentId: adminParentId,
        kind: 'warning',
        title: message.title,
        body: message.body,
        bookId: target.bookId,
      },
      transaction,
    );
    return adminParentId;
  }

  private async deliverKeyInTransaction(
    store: UnlockStore,
    transaction: Executor,
    input: DeliverKeyTxInput,
  ): Promise<{ keyId: string; messageId: string }> {
    const [keyId] = await store.insertKeys([
      {
        bookId: input.bookId,
        batchId: input.batchId,
        codeHash: null,
        codeHint: null,
        durationDays: input.durationDays,
        deliveredToParentId: input.parentId,
        note: input.note,
      },
    ]);
    const messageId = await this.inboxService.createMessage(
      {
        parentId: input.parentId,
        kind: 'unlock_key',
        title: input.title,
        body: input.body,
        unlockKeyId: keyId,
        bookId: input.bookId,
      },
      transaction,
    );
    await this.recordDeliveryAudits(transaction, input, keyId, messageId);
    return { keyId, messageId };
  }

  private async recordDeliveryAudits(
    transaction: Executor,
    input: DeliverKeyTxInput,
    keyId: string,
    messageId: string,
  ): Promise<void> {
    await this.audit.record(transaction, {
      actor: BY_SYSTEM,
      action: 'unlock_key.delivered',
      targetId: keyId,
      familyId: null,
      details: {
        bookId: input.bookId,
        parentId: input.parentId,
        messageId,
        batchId: input.batchId,
        ...(input.reissuedFromFamilyId === undefined
          ? {}
          : { reissuedFromFamilyId: input.reissuedFromFamilyId }),
      },
    });
    if (input.reissuedFromFamilyId !== undefined) {
      await this.audit.record(transaction, {
        actor: BY_SYSTEM,
        action: 'book.unlock_reissued',
        targetId: keyId,
        familyId: input.reissuedFromFamilyId,
        details: {
          oldFamilyId: input.reissuedFromFamilyId,
          bookId: input.bookId,
          newKeyId: keyId,
          recipientParentId: input.parentId,
        },
      });
    }
  }
}
