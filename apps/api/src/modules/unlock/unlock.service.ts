import { HttpStatus, Injectable } from '@nestjs/common';
import type { UnlockKeyPreviewResponse, UnlockRedeemResponse } from '@thinklet/contracts';
import type { Executor } from '../../infrastructure/database/database.module.js';
import { ApiError } from '../../infrastructure/errors/api-error.js';
import { RateLimiter, type RateCounter } from '../../infrastructure/rate-limit/rate-limiter.js';
import { AuditService, byParent } from '../audit/audit.service.js';
import { inboxMessageNotFound, InboxService } from '../inbox/inbox.service.js';
import { hashUnlockCode } from './unlock-code.js';
import {
  UnlockRepository,
  type FamilyMembershipRecord,
  type UnlockKeyRecord,
  type UnlockStore,
} from './unlock.repository.js';

/** Rate limit for invalid/voided unlock code lookups and redemptions per client IP (20 / hour). */
export const UNLOCK_LOOKUP_IP_RATE_LIMIT: RateCounter = {
  name: 'unlock-lookup:ip',
  limit: 20,
  windowSeconds: 60 * 60,
};

/** Rate limit for invalid/voided unlock code lookups and redemptions per signed-in parent (10 / 15 min). */
export const UNLOCK_LOOKUP_PARENT_RATE_LIMIT: RateCounter = {
  name: 'unlock-lookup:parent',
  limit: 10,
  windowSeconds: 15 * 60,
};

const keyNotFound = () => new ApiError('key_not_found', HttpStatus.NOT_FOUND);
const keyVoided = () => new ApiError('key_voided', HttpStatus.CONFLICT);
const keyAlreadyUsed = () => new ApiError('key_already_used', HttpStatus.CONFLICT);
const bookAlreadyUnlocked = () => new ApiError('book_already_unlocked', HttpStatus.CONFLICT);
const familyNotFound = () => new ApiError('family_not_found', HttpStatus.NOT_FOUND);

function isUnlockCodeFailure(error: unknown): boolean {
  return (
    error instanceof ApiError && (error.code === 'key_not_found' || error.code === 'key_voided')
  );
}

function coverUrlOf(bookId: string, coverSha256: string | null): string | null {
  return coverSha256 === null ? null : `/api/books/${bookId}/cover?v=${coverSha256}`;
}

function receiptMessage(
  familyName: string,
  bookTitle: string,
  autoAcquired: boolean,
  expiresAt: Date | null,
): { title: string; body: string } {
  const scope = expiresAt === null ? '已永久解锁' : '已解锁';
  const acquiredNote = autoAcquired ? '，并已自动加入家庭书架' : '';
  return {
    title: `已解锁《${bookTitle}》`,
    body: `「${familyName}」${scope}《${bookTitle}》的全部单元${acquiredNote}。`,
  };
}

function assertKeyClaimable(key: UnlockKeyRecord): void {
  if (key.status === 'voided') {
    throw keyVoided();
  }
  if (key.status === 'claimed') {
    throw keyAlreadyUsed();
  }
}

/**
 * Parent-facing unlock key lookup, code redemption, and inbox key claim service
 * (`.docs/design/interfaces.md`, "一次性解锁钥匙与家长消息").
 */
@Injectable()
export class UnlockService {
  constructor(
    private readonly repository: UnlockRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly inboxService: InboxService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Looks up an unlock key by normalized 16-character code. Failed lookups
   * (`key_not_found` or `key_voided`) are rate-limited by client IP (20/h) and,
   * when a parent is signed in, by parent id (10/15m). Signed-in parents also
   * receive `coverUrl` and their families with decrypted child nicknames.
   */
  lookupByCode(
    code: string,
    clientIp: string | undefined,
    parentId?: string,
  ): Promise<UnlockKeyPreviewResponse> {
    return this.withCodeRateLimit(clientIp, parentId, async () => {
      const key = await this.repository.findKeyByCodeHash(hashUnlockCode(code));
      if (key === undefined) {
        throw keyNotFound();
      }
      if (key.status === 'voided') {
        throw keyVoided();
      }
      return this.buildPreviewResponse(key, parentId);
    });
  }

  /**
   * Atomically redeems an unlock code onto `familyId` for `parentId`. Uses the
   * same two-tier Redis rate limit on `key_not_found` / `key_voided` as lookup.
   */
  redeemByCode(
    code: string,
    familyId: string,
    parentId: string,
    clientIp: string | undefined,
  ): Promise<UnlockRedeemResponse> {
    return this.withCodeRateLimit(clientIp, parentId, () =>
      this.repository.transaction(async (store, transaction) => {
        // Lock families before unlock_keys to match ParentDeletionService and prevent AB-BA deadlocks.
        const membership = await store.lockFamilyMembership(parentId, familyId);
        if (membership === undefined) {
          throw familyNotFound();
        }
        const key = await store.lockKeyByCodeHash(hashUnlockCode(code));
        if (key === undefined) {
          throw keyNotFound();
        }
        return this.executeClaimInTransaction(store, transaction, {
          key,
          membership,
          parentId,
          via: 'code',
        });
      }),
    );
  }

  /**
   * Previews an unlock key delivered to `parentId`'s inbox via `messageId`.
   * Returns 404 `not_found` if the message does not belong to `parentId`, is
   * not an `unlock_key` message, or its key was not delivered to `parentId`.
   */
  async previewInboxKey(parentId: string, messageId: string): Promise<UnlockKeyPreviewResponse> {
    const message = await this.inboxService.findMessageForParent(parentId, messageId);
    if (message?.kind !== 'unlock_key' || message.unlockKeyId === null) {
      throw inboxMessageNotFound();
    }
    const key = await this.repository.findKeyById(message.unlockKeyId);
    if (key?.deliveredToParentId !== parentId) {
      throw inboxMessageNotFound();
    }
    return this.buildPreviewResponse(key, parentId);
  }

  /**
   * Atomically claims an inbox-delivered unlock key onto `familyId`, marks the
   * `unlock_key` card message read, delivers a receipt notice, and audits `book.unlocked`.
   */
  claimInboxKey(
    parentId: string,
    messageId: string,
    familyId: string,
  ): Promise<UnlockRedeemResponse> {
    return this.repository.transaction(async (store, transaction) => {
      const message = await this.inboxService.findMessageForParent(
        parentId,
        messageId,
        transaction,
      );
      if (message?.kind !== 'unlock_key' || message.unlockKeyId === null) {
        throw inboxMessageNotFound();
      }
      // Lock families before unlock_keys to match ParentDeletionService and prevent AB-BA deadlocks.
      const membership = await store.lockFamilyMembership(parentId, familyId);
      if (membership === undefined) {
        throw familyNotFound();
      }
      const key = await store.lockKeyById(message.unlockKeyId);
      if (key?.deliveredToParentId !== parentId) {
        throw inboxMessageNotFound();
      }
      return this.executeClaimInTransaction(store, transaction, {
        key,
        membership,
        parentId,
        via: 'inbox',
        inboxMessageId: message.id,
      });
    });
  }

  private withCodeRateLimit<T>(
    clientIp: string | undefined,
    parentId: string | undefined,
    work: () => Promise<T>,
  ): Promise<T> {
    const runIpTier = () =>
      this.rateLimiter.attempt(clientIp, [UNLOCK_LOOKUP_IP_RATE_LIMIT], work, isUnlockCodeFailure);
    if (parentId === undefined) {
      return runIpTier();
    }
    return this.rateLimiter.attempt(
      `parent:${parentId}`,
      [UNLOCK_LOOKUP_PARENT_RATE_LIMIT],
      runIpTier,
      isUnlockCodeFailure,
    );
  }

  private async buildPreviewResponse(
    key: UnlockKeyRecord,
    parentId: string | undefined,
  ): Promise<UnlockKeyPreviewResponse> {
    const base: UnlockKeyPreviewResponse = {
      status: key.status,
      bookId: key.bookId,
      bookTitle: key.bookTitle,
      totalUnits: key.totalUnits,
      freeUnits: key.freeUnits,
      durationDays: key.durationDays,
    };
    if (parentId === undefined) {
      return base;
    }
    return {
      ...base,
      coverUrl: coverUrlOf(key.bookId, key.bookCoverSha256),
      families: await this.repository.listParentFamilyOptions(parentId, key.bookId),
    };
  }

  private async executeClaimInTransaction(
    store: UnlockStore,
    transaction: Executor,
    params: {
      key: UnlockKeyRecord;
      membership: FamilyMembershipRecord;
      parentId: string;
      via: 'code' | 'inbox';
      inboxMessageId?: string;
    },
  ): Promise<UnlockRedeemResponse> {
    const { key, membership, parentId, via, inboxMessageId } = params;
    const { familyId, familyName } = membership;
    assertKeyClaimable(key);

    const existingUnlock = await store.lockFamilyBookUnlock(familyId, key.bookId);
    if (existingUnlock?.isPermanentActive) {
      throw bookAlreadyUnlocked();
    }
    if (!(await store.claimAvailableKey(key.id, familyId, parentId))) {
      throw keyAlreadyUsed();
    }

    const { expiresAt } = await store.upsertFamilyBookUnlock(
      familyId,
      key.bookId,
      key.durationDays,
      existingUnlock,
    );
    const autoAcquired = await store.ensureBookAcquired(familyId, key.bookId);
    await this.recordClaimSideEffects(transaction, {
      key,
      familyId,
      familyName,
      parentId,
      via,
      autoAcquired,
      expiresAt,
      inboxMessageId,
    });

    return {
      bookId: key.bookId,
      bookTitle: key.bookTitle,
      familyId,
      familyName,
      autoAcquired,
      expiresAt: expiresAt?.toISOString() ?? null,
    };
  }

  private async recordClaimSideEffects(
    transaction: Executor,
    input: {
      key: UnlockKeyRecord;
      familyId: string;
      familyName: string;
      parentId: string;
      via: 'code' | 'inbox';
      autoAcquired: boolean;
      expiresAt: Date | null;
      inboxMessageId?: string;
    },
  ): Promise<void> {
    if (input.inboxMessageId !== undefined) {
      await this.inboxService.markRead(input.parentId, input.inboxMessageId, transaction);
    }
    const receipt = receiptMessage(
      input.familyName,
      input.key.bookTitle,
      input.autoAcquired,
      input.expiresAt,
    );
    await this.inboxService.createMessage(
      {
        parentId: input.parentId,
        kind: 'notice',
        title: receipt.title,
        body: receipt.body,
        bookId: input.key.bookId,
      },
      transaction,
    );
    await this.audit.record(transaction, {
      actor: byParent(input.parentId),
      action: 'book.unlocked',
      targetId: input.key.bookId,
      familyId: input.familyId,
      details: { keyId: input.key.id, via: input.via, autoAcquired: input.autoAcquired },
    });
  }
}
