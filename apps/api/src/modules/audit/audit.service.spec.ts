import type { Executor } from '../../infrastructure/database/database.module.js';
import {
  AUDIT_TARGET_KINDS,
  AuditService,
  BY_SYSTEM,
  byChild,
  byParent,
  toAuditRow,
} from './audit.service.js';

const PARENT_ID = '0b7c5a1e-2f3d-4c5b-8a9e-1f2d3c4b5a69';
const CHILD_ID = '3f9b2c1d-4e5f-4a6b-9c8d-7e6f5a4b3c2d';
const FAMILY_ID = '5d1e7f2a-3b4c-4d5e-8f6a-9b0c1d2e3f4a';

describe('toAuditRow', () => {
  it('stores a parent as the actor by their id, the target kind of the action and its details', () => {
    expect(
      toAuditRow({
        actor: byParent(PARENT_ID),
        action: 'child.created',
        targetId: CHILD_ID,
        familyId: FAMILY_ID,
        details: { consentVersion: '2026-11-22' },
      }),
    ).toEqual({
      actorKind: 'parent',
      actorId: PARENT_ID,
      action: 'child.created',
      targetKind: 'child',
      targetId: CHILD_ID,
      familyId: FAMILY_ID,
      details: { consentVersion: '2026-11-22' },
    });
  });

  it('stores a child as the actor by their id', () => {
    expect(
      toAuditRow({
        actor: byChild(CHILD_ID),
        action: 'child.password_set',
        targetId: CHILD_ID,
        familyId: FAMILY_ID,
        details: { via: 'qr' },
      }),
    ).toMatchObject({ actorKind: 'child', actorId: CHILD_ID, targetKind: 'child' });
  });

  it('stores lesson item events targeting an item by book and item name', () => {
    expect(
      toAuditRow({
        actor: byChild(CHILD_ID),
        action: 'practice.submitted',
        targetId: 'abrsm-theory-grade-5/rhythm-practice-1',
        familyId: FAMILY_ID,
        details: { part: '(a)', result: 'right' },
      }),
    ).toEqual({
      actorKind: 'child',
      actorId: CHILD_ID,
      action: 'practice.submitted',
      targetKind: 'item',
      targetId: 'abrsm-theory-grade-5/rhythm-practice-1',
      familyId: FAMILY_ID,
      details: { part: '(a)', result: 'right' },
    });

    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'lesson.records_deleted',
        targetId: 'abrsm-theory-grade-5/rhythm-practice-1',
        familyId: null,
        details: { parts: ['(b)'], children: 2 },
      }),
    ).toEqual({
      actorKind: 'system',
      actorId: null,
      action: 'lesson.records_deleted',
      targetKind: 'item',
      targetId: 'abrsm-theory-grade-5/rhythm-practice-1',
      familyId: null,
      details: { parts: ['(b)'], children: 2 },
    });
  });

  it('stores the site itself without an id', () => {
    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'parent.deleted',
        targetId: PARENT_ID,
        familyId: null,
        details: { via: 'webhook' },
      }),
    ).toMatchObject({ actorKind: 'system', actorId: null, targetKind: 'parent', familyId: null });
  });

  it('stores an action without details with empty ones', () => {
    expect(
      toAuditRow({
        actor: byParent(PARENT_ID),
        action: 'parent.renamed',
        targetId: PARENT_ID,
        familyId: null,
      }),
    ).toMatchObject({ details: {} });
  });

  it('names a family member by the parent and a book by its id', () => {
    expect(AUDIT_TARGET_KINDS['member.removed']).toBe('member');
    expect(AUDIT_TARGET_KINDS['book.readers_changed']).toBe('book');
    expect(AUDIT_TARGET_KINDS['book.opened']).toBe('book');
    expect(AUDIT_TARGET_KINDS['lecture.finished']).toBe('item');
    expect(AUDIT_TARGET_KINDS['lesson.records_deleted']).toBe('item');
  });

  it('stores inbox.message_sent events by system targeting inbox_message', () => {
    const messageId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'inbox.message_sent',
        targetId: messageId,
        familyId: null,
        details: {
          parentId: PARENT_ID,
          kind: 'warning',
          template: 'slot_rental_warning',
          bookId: 'abrsm-theory-grade-5',
        },
      }),
    ).toEqual({
      actorKind: 'system',
      actorId: null,
      action: 'inbox.message_sent',
      targetKind: 'inbox_message',
      targetId: messageId,
      familyId: null,
      details: {
        parentId: PARENT_ID,
        kind: 'warning',
        template: 'slot_rental_warning',
        bookId: 'abrsm-theory-grade-5',
      },
    });
  });

  it('stores unlock key and family book unlock events with their target kinds', () => {
    const keyId = 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e';
    const messageId = 'c2d3e4f5-a6b7-4c8d-9e0f-1a2b3c4d5e6f';

    expect(
      toAuditRow({
        actor: byParent(PARENT_ID),
        action: 'book.unlocked',
        targetId: 'abrsm-theory-grade-5',
        familyId: FAMILY_ID,
        details: { keyId, via: 'code', autoAcquired: true },
      }),
    ).toMatchObject({
      actorKind: 'parent',
      actorId: PARENT_ID,
      targetKind: 'book',
      familyId: FAMILY_ID,
      details: { keyId, via: 'code', autoAcquired: true },
    });

    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'book.unlock_revoked',
        targetId: 'abrsm-theory-grade-5',
        familyId: FAMILY_ID,
        details: { reason: 'refund', keyId, note: '客服退款撤销' },
      }),
    ).toMatchObject({
      actorKind: 'system',
      actorId: null,
      targetKind: 'book',
      familyId: FAMILY_ID,
      details: { reason: 'refund', keyId, note: '客服退款撤销' },
    });

    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'book.unlock_reissued',
        targetId: keyId,
        familyId: FAMILY_ID,
        details: {
          oldFamilyId: FAMILY_ID,
          bookId: 'abrsm-theory-grade-5',
          newKeyId: keyId,
          recipientParentId: PARENT_ID,
        },
      }),
    ).toMatchObject({
      actorKind: 'system',
      actorId: null,
      targetKind: 'unlock_key',
      targetId: keyId,
      familyId: FAMILY_ID,
      details: {
        oldFamilyId: FAMILY_ID,
        bookId: 'abrsm-theory-grade-5',
        newKeyId: keyId,
        recipientParentId: PARENT_ID,
      },
    });

    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'unlock_key.batch_created',
        targetId: 'abrsm-theory-grade-5',
        familyId: null,
        details: { batchId: 'batch-2026-12', count: 10 },
      }),
    ).toMatchObject({
      actorKind: 'system',
      targetKind: 'book',
      targetId: 'abrsm-theory-grade-5',
      details: { batchId: 'batch-2026-12', count: 10 },
    });

    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'unlock_key.voided',
        targetId: keyId,
        familyId: null,
        details: { count: 1, reason: 'refund' },
      }),
    ).toMatchObject({ actorKind: 'system', targetKind: 'unlock_key', targetId: keyId });

    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'unlock_key.voided',
        targetKind: 'book',
        targetId: 'abrsm-theory-grade-5',
        familyId: null,
        details: { batchId: 'batch-2026-12', count: 5, reason: 'batch void' },
      }),
    ).toMatchObject({
      actorKind: 'system',
      targetKind: 'book',
      targetId: 'abrsm-theory-grade-5',
      details: { batchId: 'batch-2026-12', count: 5, reason: 'batch void' },
    });

    expect(
      toAuditRow({
        actor: BY_SYSTEM,
        action: 'unlock_key.delivered',
        targetId: keyId,
        familyId: null,
        details: {
          bookId: 'abrsm-theory-grade-5',
          parentId: PARENT_ID,
          messageId,
          batchId: 'reissue',
          reissuedFromFamilyId: FAMILY_ID,
        },
      }),
    ).toMatchObject({ actorKind: 'system', targetKind: 'unlock_key', targetId: keyId });
  });

  it('gives every action a target kind of the design', () => {
    const kinds = new Set(Object.values(AUDIT_TARGET_KINDS));
    expect([...kinds].sort()).toEqual([
      'book',
      'child',
      'family',
      'inbox_message',
      'item',
      'join_request',
      'member',
      'parent',
      'unlock_key',
    ]);
  });
});

describe('AuditService', () => {
  it('writes the row with the transaction it is given', async () => {
    const repository = { insert: vi.fn(() => Promise.resolve()) };
    const service = new AuditService(repository);
    const transaction = { transaction: 'audit' } as unknown as Executor;

    await service.record(transaction, {
      actor: byParent(PARENT_ID),
      action: 'family.updated',
      targetId: FAMILY_ID,
      familyId: FAMILY_ID,
      details: { fields: ['name'] },
    });

    expect(repository.insert).toHaveBeenCalledWith(transaction, {
      actorKind: 'parent',
      actorId: PARENT_ID,
      action: 'family.updated',
      targetKind: 'family',
      targetId: FAMILY_ID,
      familyId: FAMILY_ID,
      details: { fields: ['name'] },
    });
  });
});
