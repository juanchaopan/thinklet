import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  InboxMessage,
  InboxMessagesResponse,
  OpsSendNoticeRequest,
  OpsSendNoticeResponse,
} from '@thinklet/contracts';
import type { Executor } from '../../infrastructure/database/database.module.js';
import { ApiError } from '../../infrastructure/errors/api-error.js';
import { AuditService, BY_SYSTEM } from '../audit/audit.service.js';
import { decodeInboxCursor, encodeInboxCursor, type InboxPosition } from './inbox-cursor.js';
import { resolveNoticeTemplate, revocationMessageForReason } from './inbox-templates.js';
import {
  InboxRepository,
  type CreateInboxMessageInput,
  type InboxMessageRecord,
  type InboxParentRecord,
  type ParentInboxMessageRecord,
} from './inbox.repository.js';

export { revocationMessageForReason };
export type { CreateInboxMessageInput, InboxParentRecord, ParentInboxMessageRecord };

/** Number of inbox messages returned per cursor page (`.docs/design/interfaces.md`, "家长消息"). */
export const INBOX_BATCH_SIZE = 20;

/** Selector identifying a single recipient parent by id or email. */
export interface ParentSelector {
  parentId?: string;
  email?: string;
}

/** 404 for a message that does not exist or belongs to another parent. */
export const inboxMessageNotFound = () => new ApiError('not_found', HttpStatus.NOT_FOUND);

const invalidCursor = () =>
  new ApiError('invalid_request', HttpStatus.BAD_REQUEST, [{ path: 'cursor', code: 'invalid' }]);

const bookNotFound = () => new ApiError('book_not_found', HttpStatus.NOT_FOUND);

function toInboxMessage(record: InboxMessageRecord): InboxMessage {
  return {
    id: record.id,
    kind: record.kind,
    title: record.title,
    body: record.body,
    bookId: record.bookId,
    bookTitle: record.bookTitle,
    keyStatus: record.keyStatus,
    claimedFamilyName: record.claimedFamilyName,
    readAt: record.readAt,
    createdAt: record.createdAt,
  };
}

/**
 * Parent inbox service (`.docs/design/interfaces.md`, "家长消息"): lists
 * messages with cursor pagination, counts unread messages, marks messages read,
 * and delivers ops notices atomically with `inbox.message_sent` audit records.
 * Other modules (such as FamilyModule and UnlockModule) access inbox data only
 * through this service.
 */
@Injectable()
export class InboxService {
  constructor(
    private readonly repository: InboxRepository,
    private readonly audit: AuditService,
  ) {}

  /** Returns one page of up to 20 messages, the unread count, and the next cursor if more exist. */
  async listMessages(parentId: string, cursor?: string): Promise<InboxMessagesResponse> {
    const position = this.positionOf(cursor);
    const [rows, unreadCount] = await Promise.all([
      this.repository.listByParent(parentId, position, INBOX_BATCH_SIZE + 1),
      this.repository.countUnread(parentId),
    ]);
    const batch = rows.slice(0, INBOX_BATCH_SIZE);
    const last = batch.at(-1);
    return {
      messages: batch.map(toInboxMessage),
      unreadCount,
      nextCursor:
        rows.length > INBOX_BATCH_SIZE && last !== undefined
          ? encodeInboxCursor(last.position)
          : null,
    };
  }

  /** Counts unread inbox messages for `parentId`. */
  countUnread(parentId: string): Promise<number> {
    return this.repository.countUnread(parentId);
  }

  /** Marks one message owned by `parentId` as read; throws 404 `not_found` otherwise. */
  async markRead(parentId: string, messageId: string, tx?: Executor): Promise<void> {
    if (!(await this.repository.markRead(parentId, messageId, tx))) {
      throw inboxMessageNotFound();
    }
  }

  /** Marks all unread messages of `parentId` as read. */
  markAllRead(parentId: string): Promise<void> {
    return this.repository.markAllRead(parentId);
  }

  /**
   * Inserts an inbox message, optionally participating in the caller's database
   * transaction so related writes and inbox delivery commit or roll back together.
   */
  createMessage(input: CreateInboxMessageInput, tx?: Executor): Promise<string> {
    return this.repository.createMessage(input, tx);
  }

  /** Returns a parent's own inbox message metadata, or undefined if missing or not theirs. */
  findMessageForParent(
    parentId: string,
    messageId: string,
    tx?: Executor,
  ): Promise<ParentInboxMessageRecord | undefined> {
    return this.repository.findMessageForParent(parentId, messageId, tx);
  }

  /**
   * Resolves a recipient parent by `parentId` or case-insensitive `email`.
   * Throws 404 `not_found` when no parent matches, or 400 `invalid_request`
   * on `emailField` when multiple parents share the same email address.
   */
  async findParentByIdOrEmail(
    selector: ParentSelector,
    tx?: Executor,
    emailField = 'email',
  ): Promise<InboxParentRecord> {
    if (selector.parentId !== undefined) {
      const parent = await this.repository.findParentById(selector.parentId, tx);
      if (parent === undefined) {
        throw new ApiError('not_found', HttpStatus.NOT_FOUND);
      }
      return parent;
    }
    if (selector.email !== undefined) {
      const matches = await this.repository.findParentsByEmail(selector.email, tx);
      const first = matches.at(0);
      if (first === undefined) {
        throw new ApiError('not_found', HttpStatus.NOT_FOUND);
      }
      if (matches.length > 1) {
        throw new ApiError('invalid_request', HttpStatus.BAD_REQUEST, [
          { path: emailField, code: 'invalid' },
        ]);
      }
      return first;
    }
    throw new ApiError('invalid_request', HttpStatus.BAD_REQUEST, [{ path: '', code: 'invalid' }]);
  }

  /**
   * Sends a platform ops notice or warning to a parent and records an
   * `inbox.message_sent` system audit event in the same transaction.
   */
  async sendOpsNotice(input: OpsSendNoticeRequest): Promise<OpsSendNoticeResponse> {
    const parent = await this.findParentByIdOrEmail({
      parentId: input.parentId,
      email: input.email,
    });
    const bookTitle = await this.optionalBookTitle(input.bookId);
    const { title, body } = resolveNoticeTemplate(input.template, {
      bookTitle,
      title: input.title,
      body: input.body,
    });
    const bookId = input.bookId ?? null;
    const messageId = await this.repository.transaction(async (store, transaction) => {
      const id = await store.createMessage({
        parentId: parent.id,
        kind: input.kind,
        title,
        body,
        bookId,
      });
      await this.audit.record(transaction, {
        actor: BY_SYSTEM,
        action: 'inbox.message_sent',
        targetId: id,
        familyId: null,
        details: { parentId: parent.id, kind: input.kind, template: input.template, bookId },
      });
      return id;
    });
    return { messageId, parentId: parent.id, kind: input.kind };
  }

  private async optionalBookTitle(bookId: string | undefined): Promise<string | undefined> {
    if (bookId === undefined) {
      return undefined;
    }
    const title = await this.repository.findBookTitle(bookId);
    if (title === undefined) {
      throw bookNotFound();
    }
    return title;
  }

  private positionOf(cursor: string | undefined): InboxPosition | undefined {
    if (cursor === undefined) {
      return undefined;
    }
    const position = decodeInboxCursor(cursor);
    if (position === undefined) {
      throw invalidCursor();
    }
    return position;
  }
}
