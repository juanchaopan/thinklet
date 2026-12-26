import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Environment } from '../../infrastructure/config/environment.js';
import type { Executor } from '../../infrastructure/database/database.module.js';
import { ApiError } from '../../infrastructure/errors/api-error.js';
import type {
  FailurePredicate,
  RateCounter,
  RateLimiter,
} from '../../infrastructure/rate-limit/rate-limiter.js';
import type { AuditService } from '../audit/audit.service.js';
import type { InboxService } from '../inbox/inbox.service.js';
import { OpsUnlockService } from './ops-unlock.service.js';
import type { UnlockKeyRecord, UnlockRepository, UnlockStore } from './unlock.repository.js';
import {
  UNLOCK_LOOKUP_IP_RATE_LIMIT,
  UNLOCK_LOOKUP_PARENT_RATE_LIMIT,
  UnlockService,
} from './unlock.service.js';

const PARENT_ID = '0b7c5a1e-2f3d-4c5b-8a9e-1f2d3c4b5a69';
const FAMILY_ID = '5d1e7f2a-3b4c-4d5e-8f6a-9b0c1d2e3f4a';
const KEY_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const MESSAGE_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const BOOK_ID = 'abrsm-theory-grade-5';

function makeKey(overrides: Partial<UnlockKeyRecord> = {}): UnlockKeyRecord {
  return {
    id: KEY_ID,
    bookId: BOOK_ID,
    bookTitle: '英皇乐理五级精讲',
    bookCoverSha256: 'a'.repeat(64),
    totalUnits: 24,
    freeUnits: 2,
    batchId: 'batch-1',
    codeHash: 'b'.repeat(64),
    codeHint: 'EFGH',
    status: 'available',
    durationDays: null,
    deliveredToParentId: null,
    claimedFamilyId: null,
    claimedFamilyName: null,
    claimedByParentId: null,
    claimedAt: null,
    voidedAt: null,
    note: null,
    createdAt: new Date('2026-12-25T00:00:00.000Z'),
    ...overrides,
  };
}

function createHarness() {
  const config = {
    get: vi.fn((key: string) => (key === 'APP_ORIGIN' ? 'https://thinklet.example' : undefined)),
  } as unknown as ConfigService<Environment, true>;

  const store = {
    findBookSummary: vi.fn(),
    findKeyByCodeHash: vi.fn(),
    findKeyById: vi.fn(),
    lockKeyByCodeHash: vi.fn(),
    lockKeyById: vi.fn(),
    listParentFamilyOptions: vi.fn(),
    lockFamilyMembership: vi.fn(),
    lockFamilyBookUnlock: vi.fn(),
    findFamilyBookUnlock: vi.fn(),
    findLatestClaimedKeyDurationDays: vi.fn(() => Promise.resolve(null)),
    claimAvailableKey: vi.fn(),
    upsertFamilyBookUnlock: vi.fn(),
    ensureBookAcquired: vi.fn(),
    insertKeys: vi.fn(),
    voidKeyById: vi.fn(),
    voidKeysByBatch: vi.fn(),
    revokeFamilyBookUnlock: vi.fn(),
    findFamilyAdminParentId: vi.fn(),
    inspectKeyUsage: vi.fn(),
    loadAuditReportData: vi.fn(),
  };

  const tx = { kind: 'tx' } as unknown as Executor;
  const repository = {
    ...store,
    transaction: vi.fn(<T>(work: (scoped: UnlockStore, executor: Executor) => Promise<T>) =>
      work(store as unknown as UnlockStore, tx),
    ),
  };

  const rateAttempts: Array<{
    source: string | undefined;
    counters: readonly RateCounter[];
    isFailure: FailurePredicate;
  }> = [];
  const rateLimiter = {
    attempt: vi.fn(
      <T>(
        source: string | undefined,
        counters: readonly RateCounter[],
        work: () => Promise<T>,
        isFailure: FailurePredicate,
      ) => {
        rateAttempts.push({ source, counters, isFailure });
        return work();
      },
    ),
  };

  const inboxService = {
    createMessage: vi.fn(() => Promise.resolve(MESSAGE_ID)),
    markRead: vi.fn(() => Promise.resolve()),
    findMessageForParent: vi.fn(),
    findParentByIdOrEmail: vi.fn(),
  };

  const audit = {
    record: vi.fn(() => Promise.resolve()),
  };

  const service = new UnlockService(
    repository as unknown as UnlockRepository,
    rateLimiter as unknown as RateLimiter,
    inboxService as unknown as InboxService,
    audit as unknown as AuditService,
  );
  const opsService = new OpsUnlockService(
    config,
    repository as unknown as UnlockRepository,
    inboxService as unknown as InboxService,
    audit as unknown as AuditService,
  );

  return { service, opsService, store, repository, rateAttempts, inboxService, audit, tx };
}

async function expectApiError(
  promise: Promise<unknown>,
  code: ApiError['code'],
  status: HttpStatus,
): Promise<void> {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).code).toBe(code);
  expect((error as ApiError).getStatus()).toBe(status);
}

describe('UnlockService & OpsUnlockService', () => {
  it('omits coverUrl and families for unauthenticated lookups and applies IP rate limit only', async () => {
    const { service, store, rateAttempts } = createHarness();
    store.findKeyByCodeHash.mockResolvedValue(makeKey());

    const preview = await service.lookupByCode('23456789ABCDEFGH', '10.0.0.1');

    expect(preview).toEqual({
      status: 'available',
      bookId: BOOK_ID,
      bookTitle: '英皇乐理五级精讲',
      totalUnits: 24,
      freeUnits: 2,
      durationDays: null,
    });
    expect(store.listParentFamilyOptions).not.toHaveBeenCalled();
    expect(rateAttempts).toHaveLength(1);
    expect(rateAttempts[0]?.counters).toEqual([UNLOCK_LOOKUP_IP_RATE_LIMIT]);
    expect(rateAttempts[0]?.isFailure(new ApiError('key_not_found', HttpStatus.NOT_FOUND))).toBe(
      true,
    );
    expect(rateAttempts[0]?.isFailure(new ApiError('key_voided', HttpStatus.CONFLICT))).toBe(true);
    expect(rateAttempts[0]?.isFailure(new ApiError('key_already_used', HttpStatus.CONFLICT))).toBe(
      false,
    );
  });

  it('includes coverUrl and family options for signed-in lookups and applies both rate tiers', async () => {
    const { service, store, rateAttempts } = createHarness();
    store.findKeyByCodeHash.mockResolvedValue(makeKey());
    store.listParentFamilyOptions.mockResolvedValue([
      {
        id: FAMILY_ID,
        name: '林悦的家',
        adminName: '林悦',
        children: ['小米'],
        alreadyUnlocked: false,
      },
    ]);

    const preview = await service.lookupByCode('23456789ABCDEFGH', '10.0.0.1', PARENT_ID);

    expect(preview.coverUrl).toBe(`/api/books/${BOOK_ID}/cover?v=${'a'.repeat(64)}`);
    expect(preview.families).toEqual([
      {
        id: FAMILY_ID,
        name: '林悦的家',
        adminName: '林悦',
        children: ['小米'],
        alreadyUnlocked: false,
      },
    ]);
    expect(rateAttempts.map((attempt) => attempt.counters)).toEqual([
      [UNLOCK_LOOKUP_PARENT_RATE_LIMIT],
      [UNLOCK_LOOKUP_IP_RATE_LIMIT],
    ]);
  });

  it('throws 409 key_voided when looking up a voided code', async () => {
    const { service, store } = createHarness();
    store.findKeyByCodeHash.mockResolvedValue(makeKey({ status: 'voided' }));

    await expectApiError(
      service.lookupByCode('23456789ABCDEFGH', '10.0.0.1'),
      'key_voided',
      HttpStatus.CONFLICT,
    );
  });

  it('refuses redeem with 409 book_already_unlocked without claiming the key when permanent unlock exists', async () => {
    const { service, store, audit } = createHarness();
    store.lockKeyByCodeHash.mockResolvedValue(makeKey());
    store.lockFamilyMembership.mockResolvedValue({
      familyId: FAMILY_ID,
      familyName: '林悦的家',
      role: 'admin',
    });
    store.lockFamilyBookUnlock.mockResolvedValue({
      status: 'active',
      expiresAt: null,
      isCurrentlyActive: true,
      isPermanentActive: true,
    });

    await expectApiError(
      service.redeemByCode('23456789ABCDEFGH', FAMILY_ID, PARENT_ID, '10.0.0.1'),
      'book_already_unlocked',
      HttpStatus.CONFLICT,
    );
    expect(store.claimAvailableKey).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses previewInboxKey with 404 not_found when message is not unlock_key or belongs to another parent', async () => {
    const { service, store, inboxService } = createHarness();
    inboxService.findMessageForParent.mockResolvedValueOnce({
      id: MESSAGE_ID,
      parentId: PARENT_ID,
      kind: 'notice',
      title: '通知',
      body: '正文',
      unlockKeyId: null,
      bookId: null,
      readAt: null,
      createdAt: new Date(),
    });

    await expectApiError(
      service.previewInboxKey(PARENT_ID, MESSAGE_ID),
      'not_found',
      HttpStatus.NOT_FOUND,
    );

    inboxService.findMessageForParent.mockResolvedValueOnce({
      id: MESSAGE_ID,
      parentId: PARENT_ID,
      kind: 'unlock_key',
      title: '钥匙',
      body: '正文',
      unlockKeyId: KEY_ID,
      bookId: BOOK_ID,
      readAt: null,
      createdAt: new Date(),
    });
    store.findKeyById.mockResolvedValueOnce(
      makeKey({ deliveredToParentId: '11111111-1111-4111-8111-111111111111' }),
    );

    await expectApiError(
      service.previewInboxKey(PARENT_ID, MESSAGE_ID),
      'not_found',
      HttpStatus.NOT_FOUND,
    );
  });

  it('locks families before unlock_keys in both redeemByCode and claimInboxKey to prevent AB-BA deadlocks', async () => {
    const order: string[] = [];
    const { service, store, inboxService } = createHarness();
    store.lockFamilyMembership.mockImplementation(() => {
      order.push('lockFamilyMembership');
      return Promise.resolve({ familyId: FAMILY_ID, familyName: '林悦的家', role: 'admin' });
    });
    store.lockKeyByCodeHash.mockImplementation(() => {
      order.push('lockKeyByCodeHash');
      return Promise.resolve(makeKey());
    });
    store.lockKeyById.mockImplementation(() => {
      order.push('lockKeyById');
      return Promise.resolve(makeKey({ deliveredToParentId: PARENT_ID }));
    });
    store.lockFamilyBookUnlock.mockResolvedValue(undefined);
    store.claimAvailableKey.mockResolvedValue(true);
    store.upsertFamilyBookUnlock.mockResolvedValue({ expiresAt: null });
    store.ensureBookAcquired.mockResolvedValue(true);

    await service.redeemByCode('23456789ABCDEFGH', FAMILY_ID, PARENT_ID, '10.0.0.1');
    expect(order).toEqual(['lockFamilyMembership', 'lockKeyByCodeHash']);

    order.length = 0;
    inboxService.findMessageForParent.mockResolvedValue({
      id: MESSAGE_ID,
      parentId: PARENT_ID,
      kind: 'unlock_key',
      title: '钥匙',
      body: '正文',
      unlockKeyId: KEY_ID,
      bookId: BOOK_ID,
      readAt: null,
      createdAt: new Date(),
    });
    await service.claimInboxKey(PARENT_ID, MESSAGE_ID, FAMILY_ID);
    expect(order).toEqual(['lockFamilyMembership', 'lockKeyById']);
  });

  function seedOpsBookAndParent(harness: ReturnType<typeof createHarness>): void {
    harness.store.findBookSummary.mockResolvedValue({
      id: BOOK_ID,
      title: '英皇乐理五级精讲',
      status: 'active',
      coverSha256: null,
      totalUnits: 24,
      freeUnits: 2,
    });
    harness.inboxService.findParentByIdOrEmail.mockResolvedValue({
      id: PARENT_ID,
      name: '林悦',
      email: 'linyue@example.com',
    });
  }

  it('refuses reissueKey with 409 book_in_use after locking the active unlock inside the transaction', async () => {
    const order: string[] = [];
    const harness = createHarness();
    const { opsService, store } = harness;
    seedOpsBookAndParent(harness);
    store.lockFamilyBookUnlock.mockImplementation(() => {
      order.push('lockFamilyBookUnlock');
      return Promise.resolve({
        status: 'active',
        expiresAt: null,
        isCurrentlyActive: true,
        isPermanentActive: true,
      });
    });
    store.inspectKeyUsage.mockImplementation(() => {
      order.push('inspectKeyUsage');
      return Promise.resolve({
        hasPaidUnitUsage: true,
        usageSummary: {
          practiceResultsCount: 0,
          lectureViewsCount: 0,
          studySessionsCount: 0,
          auditEventsCount: 1,
          distinctChildrenCount: 1,
        },
      });
    });

    await expectApiError(
      opsService.reissueKey({
        familyId: FAMILY_ID,
        bookId: BOOK_ID,
        toParentId: PARENT_ID,
        force: false,
      }),
      'book_in_use',
      HttpStatus.CONFLICT,
    );
    expect(order).toEqual(['lockFamilyBookUnlock', 'inspectKeyUsage']);
    expect(store.revokeFamilyBookUnlock).not.toHaveBeenCalled();
  });

  it('refuses duplicate revokeUnlock and revoked/expired reissueKey with 404 not_found', async () => {
    const harness = createHarness();
    const { opsService, store } = harness;
    seedOpsBookAndParent(harness);

    // Already-revoked unlock cannot be revoked again.
    store.lockFamilyBookUnlock.mockResolvedValueOnce({
      status: 'revoked',
      expiresAt: null,
      isCurrentlyActive: false,
      isPermanentActive: false,
    });
    await expectApiError(
      opsService.revokeUnlock({
        familyId: FAMILY_ID,
        bookId: BOOK_ID,
        reason: 'refund',
        notifyAdmin: true,
      }),
      'not_found',
      HttpStatus.NOT_FOUND,
    );
    expect(store.revokeFamilyBookUnlock).not.toHaveBeenCalled();

    // Expired timed unlock cannot be reissued.
    store.lockFamilyBookUnlock.mockResolvedValueOnce({
      status: 'active',
      expiresAt: new Date('2025-01-01T00:00:00.000Z'),
      isCurrentlyActive: false,
      isPermanentActive: false,
    });
    await expectApiError(
      opsService.reissueKey({
        familyId: FAMILY_ID,
        bookId: BOOK_ID,
        toParentId: PARENT_ID,
        force: false,
      }),
      'not_found',
      HttpStatus.NOT_FOUND,
    );
    expect(store.inspectKeyUsage).not.toHaveBeenCalled();
    expect(store.revokeFamilyBookUnlock).not.toHaveBeenCalled();
  });

  it('passes toEmail as field path when reissueKey resolves an ambiguous email', async () => {
    const harness = createHarness();
    const { opsService, inboxService } = harness;
    seedOpsBookAndParent(harness);
    inboxService.findParentByIdOrEmail.mockRejectedValue(
      new ApiError('invalid_request', HttpStatus.BAD_REQUEST, [
        { path: 'toEmail', code: 'invalid' },
      ]),
    );

    await expect(
      opsService.reissueKey({
        familyId: FAMILY_ID,
        bookId: BOOK_ID,
        toEmail: 'dup@example.com',
        force: false,
      }),
    ).rejects.toMatchObject({
      code: 'invalid_request',
      fields: [{ path: 'toEmail', code: 'invalid' }],
    });
    expect(inboxService.findParentByIdOrEmail).toHaveBeenCalledWith(
      { parentId: undefined, email: 'dup@example.com' },
      undefined,
      'toEmail',
    );
  });
});
