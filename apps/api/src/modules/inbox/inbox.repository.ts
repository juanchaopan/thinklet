import { Inject, Injectable } from '@nestjs/common';
import type { InboxMessage, InboxMessageKind } from '@thinklet/contracts';
import { and, asc, count, desc, eq, isNull, sql, type SQL } from 'drizzle-orm';
import {
  DATABASE,
  type Database,
  type Executor,
} from '../../infrastructure/database/database.module.js';
import {
  books,
  families,
  inboxMessages,
  parents,
  unlockKeys,
} from '../../infrastructure/database/schema.js';
import type { InboxPosition } from './inbox-cursor.js';

/** Values required to insert a new row into `inbox_messages`. */
export interface CreateInboxMessageInput {
  parentId: string;
  kind: InboxMessageKind;
  title: string;
  body: string;
  unlockKeyId?: string | null;
  bookId?: string | null;
}

/** One inbox message row joined with its book and unlock key metadata, plus cursor position. */
export interface InboxMessageRecord extends InboxMessage {
  position: InboxPosition;
}

/** Core fields of a parent's inbox message, used for key preview and claim flows. */
export interface ParentInboxMessageRecord {
  id: string;
  parentId: string;
  kind: InboxMessageKind;
  title: string;
  body: string;
  unlockKeyId: string | null;
  bookId: string | null;
  readAt: Date | null;
  createdAt: Date;
}

/** Minimal parent identity returned when resolving a message recipient. */
export interface InboxParentRecord {
  id: string;
  name: string;
  email: string | null;
}

const PARENT_COLUMNS = { id: parents.id, name: parents.name, email: parents.email };

/** `created_at` formatted in UTC to the microsecond for exact cursor pagination. */
const createdAtText = sql<string>`to_char(${inboxMessages.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const afterPosition = (position: InboxPosition): SQL =>
  sql`(${inboxMessages.createdAt} < ${position.createdAt}::timestamptz or (${inboxMessages.createdAt} = ${position.createdAt}::timestamptz and ${inboxMessages.id} > ${position.id}::uuid))`;

/** Queries on `inbox_messages` and recipient/book lookups, runnable on the pool or a transaction. */
export class InboxStore {
  constructor(protected readonly executor: Executor) {}

  /**
   * Lists up to `limit` messages for `parentId` ordered by `(created_at DESC, id ASC)`,
   * starting after `position` when provided.
   */
  async listByParent(
    parentId: string,
    position: InboxPosition | undefined,
    limit: number,
  ): Promise<InboxMessageRecord[]> {
    const rows = await this.executor
      .select({
        id: inboxMessages.id,
        kind: inboxMessages.kind,
        title: inboxMessages.title,
        body: inboxMessages.body,
        bookId: inboxMessages.bookId,
        bookTitle: books.title,
        keyStatus: unlockKeys.status,
        claimedFamilyName: families.name,
        readAt: inboxMessages.readAt,
        createdAt: inboxMessages.createdAt,
        createdAtCursor: createdAtText,
      })
      .from(inboxMessages)
      .leftJoin(books, eq(books.id, inboxMessages.bookId))
      .leftJoin(unlockKeys, eq(unlockKeys.id, inboxMessages.unlockKeyId))
      .leftJoin(families, eq(families.id, unlockKeys.claimedFamilyId))
      .where(
        and(eq(inboxMessages.parentId, parentId), position ? afterPosition(position) : undefined),
      )
      .orderBy(desc(inboxMessages.createdAt), asc(inboxMessages.id))
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      bookId: row.bookId,
      bookTitle: row.bookTitle,
      keyStatus: row.keyStatus,
      claimedFamilyName: row.claimedFamilyName,
      readAt: row.readAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      position: { createdAt: row.createdAtCursor, id: row.id },
    }));
  }

  /** Counts unread messages for `parentId` using the partial unread index. */
  async countUnread(parentId: string): Promise<number> {
    const rows = await this.executor
      .select({ unread: count() })
      .from(inboxMessages)
      .where(and(eq(inboxMessages.parentId, parentId), isNull(inboxMessages.readAt)));
    return rows.at(0)?.unread ?? 0;
  }

  /**
   * Marks `messageId` read for `parentId` if still unread; returns whether the
   * message exists and belongs to `parentId`.
   */
  async markRead(
    parentId: string,
    messageId: string,
    executor: Executor = this.executor,
  ): Promise<boolean> {
    const rows = await executor
      .update(inboxMessages)
      .set({ readAt: sql`coalesce(${inboxMessages.readAt}, now())` })
      .where(and(eq(inboxMessages.id, messageId), eq(inboxMessages.parentId, parentId)))
      .returning({ id: inboxMessages.id });
    return rows.length > 0;
  }

  /** Marks every unread message of `parentId` as read. */
  async markAllRead(parentId: string): Promise<void> {
    await this.executor
      .update(inboxMessages)
      .set({ readAt: sql`now()` })
      .where(and(eq(inboxMessages.parentId, parentId), isNull(inboxMessages.readAt)));
  }

  /** Inserts an inbox message using `executor` (or this store's default executor) and returns its id. */
  async createMessage(
    input: CreateInboxMessageInput,
    executor: Executor = this.executor,
  ): Promise<string> {
    const rows = await executor
      .insert(inboxMessages)
      .values({
        parentId: input.parentId,
        kind: input.kind,
        title: input.title,
        body: input.body,
        unlockKeyId: input.unlockKeyId ?? null,
        bookId: input.bookId ?? null,
      })
      .returning({ id: inboxMessages.id });
    const row = rows.at(0);
    if (row === undefined) {
      throw new Error('Creating an inbox message returned no row');
    }
    return row.id;
  }

  /** Returns one message belonging to `parentId`, or undefined if missing or owned by another parent. */
  async findMessageForParent(
    parentId: string,
    messageId: string,
    executor: Executor = this.executor,
  ): Promise<ParentInboxMessageRecord | undefined> {
    const rows = await executor
      .select({
        id: inboxMessages.id,
        parentId: inboxMessages.parentId,
        kind: inboxMessages.kind,
        title: inboxMessages.title,
        body: inboxMessages.body,
        unlockKeyId: inboxMessages.unlockKeyId,
        bookId: inboxMessages.bookId,
        readAt: inboxMessages.readAt,
        createdAt: inboxMessages.createdAt,
      })
      .from(inboxMessages)
      .where(and(eq(inboxMessages.id, messageId), eq(inboxMessages.parentId, parentId)));
    return rows.at(0);
  }

  /** Looks up a parent by id. */
  async findParentById(
    parentId: string,
    executor: Executor = this.executor,
  ): Promise<InboxParentRecord | undefined> {
    const [row] = await executor
      .select(PARENT_COLUMNS)
      .from(parents)
      .where(eq(parents.id, parentId));
    return row;
  }

  /** Looks up parents matching trimmed `email` case-insensitively (capped at 2 to detect ambiguity). */
  findParentsByEmail(
    email: string,
    executor: Executor = this.executor,
  ): Promise<InboxParentRecord[]> {
    const normalized = email.trim();
    return executor
      .select(PARENT_COLUMNS)
      .from(parents)
      .where(sql`lower(${parents.email}) = lower(${normalized})`)
      .limit(2);
  }

  /** Returns the book's title if the book exists, or undefined otherwise. */
  async findBookTitle(
    bookId: string,
    executor: Executor = this.executor,
  ): Promise<string | undefined> {
    const rows = await executor
      .select({ title: books.title })
      .from(books)
      .where(eq(books.id, bookId));
    return rows.at(0)?.title;
  }
}

/** Parent inbox repository supporting standalone queries and atomic transactions. */
@Injectable()
export class InboxRepository extends InboxStore {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super(database);
  }

  /** Runs `work` inside one database transaction, exposing both a scoped store and the raw executor. */
  transaction<T>(work: (store: InboxStore, transaction: Executor) => Promise<T>): Promise<T> {
    return this.database.transaction((transaction) =>
      work(new InboxStore(transaction), transaction),
    );
  }
}
