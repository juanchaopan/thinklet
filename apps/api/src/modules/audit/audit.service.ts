import { Injectable } from '@nestjs/common';
import type { OpsNoticeTemplate, PracticePartResult, RevokeReason } from '@thinklet/contracts';
import type { Executor } from '../../infrastructure/database/database.module.js';
import { AuditRepository, type AuditRow } from './audit.repository.js';

/** Who did what an audit event records: a parent or a child by their id, or the site itself. */
export type AuditActor =
  { kind: 'parent'; id: string } | { kind: 'child'; id: string } | { kind: 'system' };

/** The parent with the id as the one who acted. */
export const byParent = (id: string): AuditActor => ({ kind: 'parent', id });

/** The child with the id as the one who acted. */
export const byChild = (id: string): AuditActor => ({ kind: 'child', id });

/** The site itself as the one who acted, as on a notification from Authing. */
export const BY_SYSTEM: AuditActor = { kind: 'system' };

/**
 * Every action an audit event records, with the kind of thing it is done
 * to (`.docs/design/data.md`, "audit_events"). A family member is named
 * by their parent id, a book by its book id, and a lesson item by
 * `<bookId>/<itemName>`.
 */
export const AUDIT_TARGET_KINDS = {
  'parent.created': 'parent',
  'parent.renamed': 'parent',
  'parent.deleted': 'parent',
  'family.created': 'family',
  'family.updated': 'family',
  'family.code_changed': 'family',
  'family.deleted': 'family',
  'member.admin_transferred': 'member',
  'member.removed': 'member',
  'member.left': 'member',
  'join_request.created': 'join_request',
  'join_request.withdrawn': 'join_request',
  'join_request.dismissed': 'join_request',
  'join_request.approved': 'join_request',
  'join_request.rejected': 'join_request',
  'child.created': 'child',
  'child.updated': 'child',
  'child.deleted': 'child',
  'child.password_reset': 'child',
  'child.password_set': 'child',
  'child.login_link_created': 'child',
  'child.devices_revoked': 'child',
  'book.acquired': 'book',
  'book.removed': 'book',
  'book.readers_changed': 'book',
  'book.opened': 'book',
  'book.unlocked': 'book',
  'book.unlock_revoked': 'book',
  'book.unlock_reissued': 'unlock_key',
  'practice.submitted': 'item',
  'lecture.finished': 'item',
  'lesson.records_deleted': 'item',
  'inbox.message_sent': 'inbox_message',
  'unlock_key.batch_created': 'book',
  'unlock_key.voided': 'unlock_key',
  'unlock_key.delivered': 'unlock_key',
} as const;

export type AuditAction = keyof typeof AUDIT_TARGET_KINDS;

/**
 * The details of the actions that have any. They hold ids, versions and
 * the names of the fields changed only, never what a field was changed to.
 */
export interface AuditDetails {
  'parent.deleted': { via: 'self' | 'webhook' };
  'family.updated': { fields: Array<'name' | 'timezone'> };
  'family.deleted': { children: number; members: number };
  /** The parent id of the admin before. */
  'member.admin_transferred': { from: string };
  /** The applicant's parent id. */
  'join_request.approved': { parentId: string };
  'join_request.rejected': { parentId: string };
  /** The version of the guardian's consent the parent ticked. */
  'child.created': { consentVersion: string };
  'child.updated': { fields: Array<'nickname' | 'account'> };
  'child.password_set': { via: 'account' | 'qr' };
  /** The device, when one was revoked rather than all. */
  'child.devices_revoked': { deviceId?: string };
  /** The ids of children assigned, removed, and removed with study records deleted. */
  'book.readers_changed': { added: string[]; removed: string[]; recordsDeleted: string[] };
  /** The part tag submitted and its scored result. */
  'practice.submitted': { part: string; result: PracticePartResult };
  /** Affected children count, and removed part tags when only parts of a practice were deleted. */
  'lesson.records_deleted': { children: number; parts?: string[] };
  /** The recipient parent, message kind, template used, and optional book id. */
  'inbox.message_sent': {
    parentId: string;
    kind: 'notice' | 'warning';
    template: OpsNoticeTemplate;
    bookId: string | null;
  };
  /** The consumed unlock key, claim channel, and whether the book was auto-acquired. */
  'book.unlocked': {
    keyId: string;
    via: 'code' | 'inbox';
    autoAcquired: boolean;
  };
  /** The revocation reason, plus optional key id (when revoked by key/code) and operator note. */
  'book.unlock_revoked': {
    reason: RevokeReason;
    keyId?: string;
    note?: string;
  };
  /** Source family, book, newly minted key, and recipient parent for a reissued unlock. */
  'book.unlock_reissued': {
    oldFamilyId: string;
    bookId: string;
    newKeyId: string;
    recipientParentId: string;
  };
  /** Batch identifier and count of minted keys for a book. */
  'unlock_key.batch_created': {
    batchId: string;
    count: number;
  };
  /** Number of keys voided, optional batch id (when voided by batch), and optional operator reason. */
  'unlock_key.voided': {
    batchId?: string;
    count: number;
    reason?: string;
  };
  /** Recipient parent, target book, inbox message id, batch id, and optional reissued family id. */
  'unlock_key.delivered': {
    bookId: string;
    parentId: string;
    messageId: string;
    batchId: string;
    reissuedFromFamilyId?: string;
  };
}

/**
 * The fields a change names, in the order of `fields`, for the `fields`
 * detail of its audit event: the names only, never the values.
 */
export function changedFields<Field extends string>(
  changes: Partial<Record<Field, unknown>>,
  fields: readonly Field[],
): Field[] {
  return fields.filter((field) => changes[field] !== undefined);
}

/** Optional targetKind override for actions whose target can vary (e.g. `unlock_key.voided`). */
type AuditTargetKindOverride<A extends AuditAction> = A extends 'unlock_key.voided'
  ? { targetKind?: 'unlock_key' | 'book' }
  : { targetKind?: never };

/** What an action is, whom it was done to and in which family; null for an action outside any family. */
interface AuditEventOf<A extends AuditAction> {
  actor: AuditActor;
  action: A;
  targetId: string;
  familyId: string | null;
}

/** An action to record; the actions with details name them, the others have none. */
export type AuditEvent = {
  [A in AuditAction]: AuditEventOf<A> &
    AuditTargetKindOverride<A> &
    (A extends keyof AuditDetails ? { details: AuditDetails[A] } : { details?: never });
}[AuditAction];

/** The row an event is stored as. */
export function toAuditRow(event: AuditEvent): AuditRow {
  const { actor } = event;
  return {
    actorKind: actor.kind,
    actorId: actor.kind === 'system' ? null : actor.id,
    action: event.action,
    targetKind: event.targetKind ?? AUDIT_TARGET_KINDS[event.action],
    targetId: event.targetId,
    familyId: event.familyId,
    details: event.details ?? {},
  };
}

/**
 * The audit events (`.docs/design/data.md`, "audit_events"): one row for
 * every action that changes data, written by the module that makes the
 * change, inside its own transaction, so the row is there exactly when
 * the change is. Logins, logouts and reads are not recorded.
 */
@Injectable()
export class AuditService {
  constructor(private readonly repository: AuditRepository) {}

  /** Records the event with the transaction that makes the change. */
  record(transaction: Executor, event: AuditEvent): Promise<void> {
    return this.repository.insert(transaction, toAuditRow(event));
  }
}
