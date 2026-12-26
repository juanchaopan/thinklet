import {
  errorResponseSchema,
  inboxMessagesResponseSchema,
  opsAuditReportResponseSchema,
  opsDeliverKeyResponseSchema,
  opsInspectKeyResponseSchema,
  opsReissueKeyResponseSchema,
  opsRevokeUnlockResponseSchema,
  opsVoidKeysResponseSchema,
  unlockKeyPreviewResponseSchema,
  unlockRedeemResponseSchema,
} from '@thinklet/contracts';
import { rowsAddedBy } from '../support/audit.js';
import {
  acquire,
  acquisitionPath,
  ACTIVE_BOOK,
  familyBookRows,
  insertBook,
  insertGrade,
  insertSubject,
  LESSON_BOOK,
  setReaders,
} from '../support/books.js';
import { addChild, insertDevice } from '../support/children.js';
import { TEST_APP_ORIGIN, TEST_CLIENT_IP_HEADER, TEST_OPS_API_KEY } from '../support/containers.js';
import { query } from '../support/database.js';
import {
  addMember,
  as,
  createFamily,
  signInParent,
  useAppWithServices,
} from '../support/families.js';
import { newClientIp } from '../support/rate-limits.js';
import {
  createBookWithKeys,
  lookupAsVisitor,
  mintKeyBatch,
  postOps,
  seedFreeAndPaidUnits,
} from '../support/unlock.js';

describe('Unlock keys, family book unlocks, and ops endpoints', () => {
  const running = useAppWithServices({ opsApiKey: TEST_OPS_API_KEY });

  it('runs full batch -> visitor/parent lookup -> redeem -> remove & re-acquire flow', async () => {
    const gradeId = await insertGrade(running.databaseUrl);
    const subjectId = await insertSubject(running.databaseUrl);
    const bookId = await insertBook(running.databaseUrl, { minGradeId: gradeId, subjectId });
    const coverSha = 'f'.repeat(64);
    await query(
      running.databaseUrl,
      `update books set cover_type = 'webp', cover_sha256 = $2 where id = $1`,
      [bookId, coverSha],
    );
    await seedFreeAndPaidUnits(running.databaseUrl, bookId);

    const { result: batch, added: batchAudit } = await rowsAddedBy(running.databaseUrl, () =>
      mintKeyBatch(running.server, {
        bookId,
        count: 2,
        batchId: 'batch-flow-1',
        note: '首发批次',
      }),
    );
    expect(batch.keys).toHaveLength(2);
    const key = batch.keys[0];
    expect(key.unlockUrl).toBe(`${TEST_APP_ORIGIN}/unlock/${key.code}`);
    expect(batchAudit).toContainEqual(
      expect.objectContaining({
        actor_kind: 'system',
        action: 'unlock_key.batch_created',
        target_kind: 'book',
        target_id: bookId,
        details: { batchId: 'batch-flow-1', count: 2 },
      }),
    );

    // Visitor lookup omits coverUrl and families.
    const visitorRes = await lookupAsVisitor(running.server, key.code).expect(200);
    expect(visitorRes.headers['cache-control']).toBe('no-store');
    const visitorPreview = unlockKeyPreviewResponseSchema.parse(visitorRes.body);
    expect(visitorPreview).toEqual({
      status: 'available',
      bookId,
      bookTitle: batch.bookTitle,
      totalUnits: 2,
      freeUnits: 1,
      durationDays: null,
    });

    // Signed-in parent lookup includes coverUrl and families with decrypted child nicknames.
    const parent = await signInParent(running.server, { name: '林悦' });
    const family = await createFamily(running.server, parent, {
      name: '林悦的家',
      timezone: 'Asia/Shanghai',
    });
    await addChild(running.server, parent, family.id, { nickname: '小米' });
    await addChild(running.server, parent, family.id, { nickname: '豆豆' });

    const parentLookupRes = await as(running.server, parent)
      .post('/api/unlock-keys/lookup', { code: key.code.toLowerCase().replaceAll('-', ' ') })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(200);
    const parentPreview = unlockKeyPreviewResponseSchema.parse(parentLookupRes.body);
    expect(parentPreview.coverUrl).toBe(`/api/books/${bookId}/cover?v=${coverSha}`);
    expect(parentPreview.families).toEqual([
      {
        id: family.id,
        name: '林悦的家',
        adminName: '林悦',
        children: ['小米', '豆豆'],
        alreadyUnlocked: false,
      },
    ]);

    // Redeem auto-acquires book, creates receipt inbox message, and audits book.unlocked.
    const { result: redeemRes, added: redeemAudit } = await rowsAddedBy(running.databaseUrl, () =>
      as(running.server, parent)
        .post('/api/unlock-keys/redeem', {
          code: key.code,
          familyId: family.id,
          confirmed: true,
        })
        .set(TEST_CLIENT_IP_HEADER, newClientIp()),
    );
    expect(redeemRes.status).toBe(200);
    expect(redeemRes.headers['cache-control']).toBe('no-store');
    const redeemed = unlockRedeemResponseSchema.parse(redeemRes.body);
    expect(redeemed).toEqual({
      bookId,
      bookTitle: batch.bookTitle,
      familyId: family.id,
      familyName: '林悦的家',
      autoAcquired: true,
      expiresAt: null,
    });

    expect(redeemAudit).toHaveLength(1);
    expect(redeemAudit[0]).toMatchObject({
      actor_kind: 'parent',
      actor_id: parent.id,
      action: 'book.unlocked',
      target_kind: 'book',
      target_id: bookId,
      family_id: family.id,
      details: { keyId: key.id, via: 'code', autoAcquired: true },
    });

    const familyBooks = await familyBookRows(running.databaseUrl, family.id);
    expect(familyBooks.map((row) => row.book_id)).toContain(bookId);

    const inbox = inboxMessagesResponseSchema.parse(
      (await as(running.server, parent).get('/api/inbox/messages').expect(200)).body,
    );
    expect(inbox.messages[0]).toMatchObject({
      kind: 'notice',
      bookId,
      title: `已解锁《${batch.bookTitle}》`,
    });
    expect(inbox.messages[0]?.body).toContain('自动加入家庭书架');

    // Removing the book from the family and re-acquiring it preserves the active unlock grant.
    await as(running.server, parent).delete(acquisitionPath(family.id, bookId)).expect(204);
    await acquire(running.server, parent, family.id, bookId);

    const [unlockRow] = await query<{ status: string; expires_at: Date | null }>(
      running.databaseUrl,
      'select status, expires_at from family_book_unlocks where family_id = $1 and book_id = $2',
      [family.id, bookId],
    );
    expect(unlockRow).toEqual({ status: 'active', expires_at: null });
  });

  it('voids keys by keyId, code, and batchId without touching already claimed keys', async () => {
    const batch = await mintKeyBatch(running.server, {
      bookId: ACTIVE_BOOK,
      count: 4,
      batchId: 'batch-void-test',
    });
    const [k1, k2, k3, k4] = batch.keys;

    // Claim k4 first so batch void skips it.
    const parent = await signInParent(running.server);
    const family = await createFamily(running.server, parent);
    await as(running.server, parent)
      .post('/api/unlock-keys/redeem', { code: k4.code, familyId: family.id, confirmed: true })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(200);

    const voidById = opsVoidKeysResponseSchema.parse(
      (
        await postOps(running.server, '/api/ops/unlock-keys/void', {
          keyId: k1.id,
          reason: '单张作废',
        }).expect(200)
      ).body,
    );
    expect(voidById.voidedCount).toBe(1);

    const voidByCode = opsVoidKeysResponseSchema.parse(
      (
        await postOps(running.server, '/api/ops/unlock-keys/void', {
          code: k2.code,
        }).expect(200)
      ).body,
    );
    expect(voidByCode.voidedCount).toBe(1);

    // Remaining available key in batch is k3 only (k1/k2 voided, k4 claimed).
    const { result: voidByBatchRes, added: voidBatchAudit } = await rowsAddedBy(
      running.databaseUrl,
      () =>
        postOps(running.server, '/api/ops/unlock-keys/void', {
          batchId: 'batch-void-test',
          reason: '整批作废',
        }),
    );
    expect(voidByBatchRes.status).toBe(200);
    const voidByBatch = opsVoidKeysResponseSchema.parse(voidByBatchRes.body);
    expect(voidByBatch.voidedCount).toBe(1);
    expect(voidBatchAudit).toContainEqual(
      expect.objectContaining({
        actor_kind: 'system',
        action: 'unlock_key.voided',
        target_kind: 'book',
        target_id: ACTIVE_BOOK,
        details: { batchId: 'batch-void-test', count: 1, reason: '整批作废' },
      }),
    );

    // Voided key fails lookup with 409 key_voided.
    const lookupVoided = await lookupAsVisitor(running.server, k3.code).expect(409);
    expect(errorResponseSchema.parse(lookupVoided.body).error.code).toBe('key_voided');
  });

  it('inspects paid-unit usage from live records and audit_events even after unassigning child, and gates reissue', async () => {
    const gradeId = await insertGrade(running.databaseUrl);
    const subjectId = await insertSubject(running.databaseUrl);
    const bookId = await insertBook(running.databaseUrl, { minGradeId: gradeId, subjectId });
    const { paidPractice } = await seedFreeAndPaidUnits(running.databaseUrl, bookId);

    const batch = await mintKeyBatch(running.server, {
      bookId,
      count: 2,
      batchId: 'batch-inspect-test',
    });
    const firstKey = batch.keys[0];

    const parentOld = await signInParent(running.server, { name: '原家长' });
    const familyOld = await createFamily(running.server, parentOld, {
      name: '错绑家庭',
      timezone: 'Asia/Shanghai',
    });
    const child = await addChild(running.server, parentOld, familyOld.id, { nickname: '乐乐' });

    const parentBuyer = await signInParent(running.server, {
      name: '真实买家',
      email: 'real-buyer@example.com',
    });

    // Claim key onto familyOld.
    await as(running.server, parentOld)
      .post('/api/unlock-keys/redeem', {
        code: firstKey.code,
        familyId: familyOld.id,
        confirmed: true,
      })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(200);

    // Assign child and record a paid-unit practice submission + audit event, then unassign child!
    await setReaders(running.server, parentOld, { familyId: familyOld.id, bookId }, [child.id]);
    await query(
      running.databaseUrl,
      `insert into practice_results (child_id, book_id, item, part, result)
       values ($1, $2, $3, 'a', 'right')`,
      [child.id, bookId, paidPractice],
    );
    await query(
      running.databaseUrl,
      `insert into audit_events (actor_kind, actor_id, action, target_kind, target_id, family_id, details)
       values ('child', $1, 'practice.submitted', 'item', $2, $3, '{"part":"a","result":"right"}'::jsonb)`,
      [child.id, `${bookId}/${paidPractice}`, familyOld.id],
    );

    // Unassign child so live practice_results cascades away.
    await setReaders(running.server, parentOld, { familyId: familyOld.id, bookId }, []);

    // inspect-key MUST still detect paid-unit usage via audit_events!
    const inspected = opsInspectKeyResponseSchema.parse(
      (
        await postOps(running.server, '/api/ops/unlock-keys/inspect', {
          code: firstKey.code,
        }).expect(200)
      ).body,
    );
    expect(inspected.claimedFamilyId).toBe(familyOld.id);
    expect(inspected.unlockStatus).toBe('active');
    expect(inspected.hasPaidUnitUsage).toBe(true);
    expect(inspected.usageSummary).toEqual({
      practiceResultsCount: 0,
      lectureViewsCount: 0,
      studySessionsCount: 0,
      auditEventsCount: 1,
      distinctChildrenCount: 1,
    });

    // reissue without force is refused with 409 book_in_use.
    const refusedReissue = await postOps(running.server, '/api/ops/unlocks/reissue', {
      keyId: firstKey.id,
      toEmail: 'real-buyer@example.com',
    }).expect(409);
    expect(errorResponseSchema.parse(refusedReissue.body).error.code).toBe('book_in_use');

    // reissue with force: true revokes old family, notifies old admin, and delivers a new inbox key.
    const reissued = opsReissueKeyResponseSchema.parse(
      (
        await postOps(running.server, '/api/ops/unlocks/reissue', {
          keyId: firstKey.id,
          toEmail: 'real-buyer@example.com',
          force: true,
        }).expect(201)
      ).body,
    );
    expect(reissued.revokedFamilyId).toBe(familyOld.id);
    expect(reissued.deliveredToParentId).toBe(parentBuyer.id);
    expect(reissued.oldAdminNotifiedParentId).toBe(parentOld.id);

    const oldInbox = inboxMessagesResponseSchema.parse(
      (await as(running.server, parentOld).get('/api/inbox/messages').expect(200)).body,
    );
    expect(oldInbox.messages[0]).toMatchObject({
      kind: 'warning',
      title: '书本解锁授权已调整',
      bookId,
    });

    // Buyer previews and claims the reissued inbox key onto their family.
    const buyerFamily = await createFamily(running.server, parentBuyer, {
      name: '买家之家',
      timezone: 'Asia/Shanghai',
    });
    const keyPreview = unlockKeyPreviewResponseSchema.parse(
      (
        await as(running.server, parentBuyer)
          .get(`/api/inbox/messages/${reissued.messageId}/key-preview`)
          .expect(200)
      ).body,
    );
    expect(keyPreview.status).toBe('available');
    expect(keyPreview.families?.[0]?.id).toBe(buyerFamily.id);

    const claimed = unlockRedeemResponseSchema.parse(
      (
        await as(running.server, parentBuyer)
          .post(`/api/inbox/messages/${reissued.messageId}/claim`, {
            familyId: buyerFamily.id,
            confirmed: true,
          })
          .expect(200)
      ).body,
    );
    expect(claimed.familyId).toBe(buyerFamily.id);
    expect(claimed.autoAcquired).toBe(true);

    // Original unlock_key inbox card is now read and shows status = claimed with claimedFamilyName.
    const buyerInbox = inboxMessagesResponseSchema.parse(
      (await as(running.server, parentBuyer).get('/api/inbox/messages').expect(200)).body,
    );
    const keyCard = buyerInbox.messages.find((m) => m.id === reissued.messageId);
    expect(keyCard).toMatchObject({
      kind: 'unlock_key',
      keyStatus: 'claimed',
      claimedFamilyName: '买家之家',
    });
    expect(keyCard?.readAt).not.toBeNull();
  });

  it('supports deliver-key, revoke-unlock with admin warning, and clean reissue when unused', async () => {
    const parentA = await signInParent(running.server, { name: '家长甲' });
    const familyA = await createFamily(running.server, parentA, {
      name: '甲之家',
      timezone: 'Asia/Shanghai',
    });
    const parentB = await signInParent(running.server, { name: '家长乙' });

    const delivered = opsDeliverKeyResponseSchema.parse(
      (
        await postOps(running.server, '/api/ops/inbox/deliver-key', {
          parentId: parentA.id,
          bookId: LESSON_BOOK,
          batchId: 'deliver-test-1',
        }).expect(201)
      ).body,
    );

    await as(running.server, parentA)
      .post(`/api/inbox/messages/${delivered.messageId}/claim`, {
        familyId: familyA.id,
        confirmed: true,
      })
      .expect(200);

    // Unused paid units -> reissue without force succeeds atomically and records book.unlock_reissued.
    const { result: reissueRes, added: reissueAudit } = await rowsAddedBy(running.databaseUrl, () =>
      postOps(running.server, '/api/ops/unlocks/reissue', {
        familyId: familyA.id,
        bookId: LESSON_BOOK,
        toParentId: parentB.id,
      }),
    );
    expect(reissueRes.status).toBe(201);
    const reissued = opsReissueKeyResponseSchema.parse(reissueRes.body);
    expect(reissued.revokedFamilyId).toBe(familyA.id);
    expect(reissued.deliveredToParentId).toBe(parentB.id);
    expect(reissueAudit).toContainEqual(
      expect.objectContaining({
        actor_kind: 'system',
        action: 'book.unlock_reissued',
        target_kind: 'unlock_key',
        target_id: reissued.newKeyId,
        family_id: familyA.id,
        details: {
          oldFamilyId: familyA.id,
          bookId: LESSON_BOOK,
          newKeyId: reissued.newKeyId,
          recipientParentId: parentB.id,
        },
      }),
    );

    // Claim on familyB, then revoke with reason = 'refund' and a note.
    const familyB = await createFamily(running.server, parentB, {
      name: '乙之家',
      timezone: 'Asia/Shanghai',
    });
    await as(running.server, parentB)
      .post(`/api/inbox/messages/${reissued.messageId}/claim`, {
        familyId: familyB.id,
        confirmed: true,
      })
      .expect(200);

    const { result: revokeRes, added: revokeAudit } = await rowsAddedBy(running.databaseUrl, () =>
      postOps(running.server, '/api/ops/unlocks/revoke', {
        familyId: familyB.id,
        bookId: LESSON_BOOK,
        reason: 'refund',
        note: '平台核实退款',
      }),
    );
    expect(revokeRes.status).toBe(200);
    const revoked = opsRevokeUnlockResponseSchema.parse(revokeRes.body);
    expect(revoked).toMatchObject({
      familyId: familyB.id,
      bookId: LESSON_BOOK,
      status: 'revoked',
      notifiedAdminParentId: parentB.id,
    });
    expect(revokeAudit[0]).toMatchObject({
      actor_kind: 'system',
      action: 'book.unlock_revoked',
      target_kind: 'book',
      target_id: LESSON_BOOK,
      family_id: familyB.id,
      details: { reason: 'refund', note: '平台核实退款' },
    });

    // Duplicate revoke must return 404 without altering revoke_reason or sending another warning.
    const duplicateRevoke = await postOps(running.server, '/api/ops/unlocks/revoke', {
      familyId: familyB.id,
      bookId: LESSON_BOOK,
      reason: 'slot_rental',
    }).expect(404);
    expect(errorResponseSchema.parse(duplicateRevoke.body).error.code).toBe('not_found');

    const [revokedRow] = await query<{ revoke_reason: string }>(
      running.databaseUrl,
      'select revoke_reason from family_book_unlocks where family_id = $1 and book_id = $2',
      [familyB.id, LESSON_BOOK],
    );
    expect(revokedRow?.revoke_reason).toBe('refund');

    const inboxB = inboxMessagesResponseSchema.parse(
      (await as(running.server, parentB).get('/api/inbox/messages').expect(200)).body,
    );
    expect(inboxB.messages.filter((m) => m.kind === 'warning')).toHaveLength(1);
    expect(inboxB.messages[0]).toMatchObject({
      kind: 'warning',
      title: '书本解锁授权已撤销',
      bookId: LESSON_BOOK,
    });
    expect(inboxB.messages[0]?.body).toContain('退款');
  });

  it('prevents duplicate/concurrent/expired reissues and preserves durationDays when reissuing by familyId+bookId', async () => {
    const { bookId, batch: timedBatch } = await createBookWithKeys(running, {
      count: 2,
      batchId: 'batch-reissue-timed',
      durationDays: 45,
    });

    const parentOld = await signInParent(running.server);
    const familyOld = await createFamily(running.server, parentOld);
    const parentNew = await signInParent(running.server);
    const redeemTimed = (parent: typeof parentOld, familyId: string, code: string) =>
      as(running.server, parent)
        .post('/api/unlock-keys/redeem', { code, familyId, confirmed: true })
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .expect(200);

    await redeemTimed(parentOld, familyOld.id, timedBatch.keys[0].code);

    // Concurrent double reissue by (familyId, bookId): exactly one succeeds (201) and one fails (404).
    const [r1, r2] = await Promise.all([
      postOps(running.server, '/api/ops/unlocks/reissue', {
        familyId: familyOld.id,
        bookId,
        toParentId: parentNew.id,
      }),
      postOps(running.server, '/api/ops/unlocks/reissue', {
        familyId: familyOld.id,
        bookId,
        toParentId: parentNew.id,
      }),
    ]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 404]);
    const winner = r1.status === 201 ? r1 : r2;
    const loser = r1.status === 404 ? r1 : r2;
    expect(errorResponseSchema.parse(loser.body).error.code).toBe('not_found');

    const reissued = opsReissueKeyResponseSchema.parse(winner.body);
    // Only one new key was delivered to parentNew, and it preserved durationDays = 45.
    const deliveredKeys = await query<{ id: string; duration_days: number | null }>(
      running.databaseUrl,
      'select id, duration_days from unlock_keys where delivered_to_parent_id = $1 and book_id = $2',
      [parentNew.id, bookId],
    );
    expect(deliveredKeys).toEqual([{ id: reissued.newKeyId, duration_days: 45 }]);

    // Sequential third reissue also returns 404.
    const third = await postOps(running.server, '/api/ops/unlocks/reissue', {
      familyId: familyOld.id,
      bookId,
      toParentId: parentNew.id,
    }).expect(404);
    expect(errorResponseSchema.parse(third.body).error.code).toBe('not_found');

    // Expired timed unlock cannot be reissued.
    const parentExpired = await signInParent(running.server);
    const familyExpired = await createFamily(running.server, parentExpired);
    await redeemTimed(parentExpired, familyExpired.id, timedBatch.keys[1].code);
    await query(
      running.databaseUrl,
      `update family_book_unlocks set expires_at = now() - interval '1 hour' where family_id = $1 and book_id = $2`,
      [familyExpired.id, bookId],
    );

    const expiredReissue = await postOps(running.server, '/api/ops/unlocks/reissue', {
      familyId: familyExpired.id,
      bookId,
      toParentId: parentNew.id,
    }).expect(404);
    expect(errorResponseSchema.parse(expiredReissue.body).error.code).toBe('not_found');
  });

  it('classifies green, yellow, and red families in POST /api/ops/audit-report', async () => {
    const { bookId, batch } = await createBookWithKeys(running, {
      count: 3,
      batchId: 'batch-audit-report',
    });
    const [greenKey, yellowKey, redKey] = batch.keys;

    // 1. Green family: 1 parent, 1 child.
    const pGreen = await signInParent(running.server, { name: '绿家长' });
    const fGreen = await createFamily(running.server, pGreen, {
      name: '正常家庭',
      timezone: 'Asia/Shanghai',
    });
    const cGreen = await addChild(running.server, pGreen, fGreen.id);
    await as(running.server, pGreen)
      .post('/api/unlock-keys/redeem', {
        code: greenKey.code,
        familyId: fGreen.id,
        confirmed: true,
      })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(200);
    await setReaders(running.server, pGreen, { familyId: fGreen.id, bookId }, [cGreen.id]);

    // 2. Yellow family: 4 parents + 5 remembered devices on one child.
    const pYellow = await signInParent(running.server, { name: '黄家长' });
    const fYellow = await createFamily(running.server, pYellow, {
      name: '观察家庭',
      timezone: 'Asia/Shanghai',
    });
    for (let i = 0; i < 3; i += 1) {
      const member = await signInParent(running.server);
      await addMember(running.databaseUrl, fYellow.id, member.id);
    }
    const cYellow = await addChild(running.server, pYellow, fYellow.id);
    const now = new Date();
    for (let i = 0; i < 5; i += 1) {
      await insertDevice(running.databaseUrl, cYellow.id, {
        name: `Device ${i + 1}`,
        rememberedAt: now,
        lastUsedAt: now,
      });
    }
    await as(running.server, pYellow)
      .post('/api/unlock-keys/redeem', {
        code: yellowKey.code,
        familyId: fYellow.id,
        confirmed: true,
      })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(200);

    // 3. Red family: 6 distinct children assigned historically + 5 unassignments in window.
    const pRed = await signInParent(running.server, { name: '红家长' });
    const fRed = await createFamily(running.server, pRed, {
      name: '异常家庭',
      timezone: 'Asia/Shanghai',
    });
    await as(running.server, pRed)
      .post('/api/unlock-keys/redeem', {
        code: redKey.code,
        familyId: fRed.id,
        confirmed: true,
      })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(200);
    const redChildren = [];
    for (let i = 0; i < 6; i += 1) {
      redChildren.push(await addChild(running.server, pRed, fRed.id, { nickname: `娃${i + 1}` }));
    }
    await setReaders(
      running.server,
      pRed,
      { familyId: fRed.id, bookId },
      redChildren.map((c) => c.id),
    );
    await setReaders(running.server, pRed, { familyId: fRed.id, bookId }, [redChildren[0].id]);

    const report = opsAuditReportResponseSchema.parse(
      (
        await postOps(running.server, '/api/ops/audit-report', {
          windowDays: 90,
          bookId,
        }).expect(200)
      ).body,
    );

    expect(report.summary).toEqual({ total: 3, green: 1, yellow: 1, red: 1 });
    expect(report.items.map((item) => [item.familyId, item.tier])).toEqual([
      [fRed.id, 'red'],
      [fYellow.id, 'yellow'],
      [fGreen.id, 'green'],
    ]);
    expect(report.items[0]?.metrics).toMatchObject({
      distinctChildrenAssigned: 6,
      churnCount: 5,
    });
    expect(report.items[0]?.signals).toEqual(
      expect.arrayContaining(['children_all_time_red', 'churn_in_window_red']),
    );
    expect(report.items[1]?.metrics).toMatchObject({
      parentCount: 4,
      maxChildRememberedDevices: 5,
    });
    expect(report.items[1]?.signals).toEqual(
      expect.arrayContaining(['parents_yellow', 'remembered_devices_yellow']),
    );
    expect(report.items[2]?.signals).toEqual([]);
  });

  it('supports reserved durationDays / expiresAt stacking, permanent upgrade, and duplicate refusal', async () => {
    const gradeId = await insertGrade(running.databaseUrl);
    const subjectId = await insertSubject(running.databaseUrl);
    const bookId = await insertBook(running.databaseUrl, { minGradeId: gradeId, subjectId });

    const timedBatch = await mintKeyBatch(running.server, {
      bookId,
      count: 2,
      batchId: 'batch-timed-30',
      durationDays: 30,
    });
    const permBatch = await mintKeyBatch(running.server, {
      bookId,
      count: 2,
      batchId: 'batch-perm-upgrade',
    });

    const parent = await signInParent(running.server);
    const family = await createFamily(running.server, parent);

    // 1. First 30-day key sets expiresAt ~30 days from now.
    const first = unlockRedeemResponseSchema.parse(
      (
        await as(running.server, parent)
          .post('/api/unlock-keys/redeem', {
            code: timedBatch.keys[0].code,
            familyId: family.id,
            confirmed: true,
          })
          .set(TEST_CLIENT_IP_HEADER, newClientIp())
          .expect(200)
      ).body,
    );
    expect(first.expiresAt).not.toBeNull();
    const firstExpiryMs = Date.parse(first.expiresAt ?? '');

    // 2. Second 30-day key extends from existing expiresAt by another 30 days.
    const second = unlockRedeemResponseSchema.parse(
      (
        await as(running.server, parent)
          .post('/api/unlock-keys/redeem', {
            code: timedBatch.keys[1].code,
            familyId: family.id,
            confirmed: true,
          })
          .set(TEST_CLIENT_IP_HEADER, newClientIp())
          .expect(200)
      ).body,
    );
    expect(second.expiresAt).not.toBeNull();
    const diffDays = (Date.parse(second.expiresAt ?? '') - firstExpiryMs) / (24 * 60 * 60 * 1000);
    expect(diffDays).toBeGreaterThan(29.9);
    expect(diffDays).toBeLessThan(30.1);

    // 3. Permanent key upgrades active timed unlock to expiresAt = null.
    const upgraded = unlockRedeemResponseSchema.parse(
      (
        await as(running.server, parent)
          .post('/api/unlock-keys/redeem', {
            code: permBatch.keys[0].code,
            familyId: family.id,
            confirmed: true,
          })
          .set(TEST_CLIENT_IP_HEADER, newClientIp())
          .expect(200)
      ).body,
    );
    expect(upgraded.expiresAt).toBeNull();

    // 4. Another key against permanent unlock is refused with 409 book_already_unlocked and stays available.
    const refused = await as(running.server, parent)
      .post('/api/unlock-keys/redeem', {
        code: permBatch.keys[1].code,
        familyId: family.id,
        confirmed: true,
      })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(409);
    expect(errorResponseSchema.parse(refused.body).error.code).toBe('book_already_unlocked');

    const checkKey = await lookupAsVisitor(running.server, permBatch.keys[1].code).expect(200);
    expect(unlockKeyPreviewResponseSchema.parse(checkKey.body).status).toBe('available');
  });
});
