// Drizzle table definitions. drizzle-kit reads this file to generate the
// migrations in apps/api/drizzle/, and the Drizzle client is typed from it.
// Data that should vanish once its time is up, such as the children's login
// links, lives in Redis instead (`.docs/design/data.md`, "Redis 里的").
import type {
  BookStatus,
  FamilyRole,
  InboxMessageKind,
  JoinRequestStatus,
  RevokeReason,
  UnlockKeyStatus,
} from '@thinklet/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
  type PgColumn,
} from 'drizzle-orm/pg-core';

/** Every time is stored with its time zone. */
function timestamptz(name: string) {
  return timestamp(name, { withTimezone: true });
}

/** When a row was created and when it last changed; Drizzle sets the latter on every update. */
function rowTimes() {
  return {
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  };
}

/**
 * A parent, known by the issuer and subject of their Authing account. The
 * name takes at most 320 bytes, the contracts' NAME_MAX_BYTES: the api
 * counts characters, and the database bounds what is stored however the
 * characters are made up.
 */
export const parents = pgTable(
  'parents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    oidcIssuer: text('oidc_issuer').notNull(),
    oidcSubject: text('oidc_subject').notNull(),
    name: text('name').notNull(),
    email: text('email'),
    consentVersion: text('consent_version').notNull(),
    consentedAt: timestamptz('consented_at').notNull(),
    ...rowTimes(),
  },
  (table) => [
    unique('parents_oidc_identity_unique').on(table.oidcIssuer, table.oidcSubject),
    check('parents_name_length_check', sql`octet_length(name) <= 320`),
  ],
);

/**
 * A family; its code is unique across the platform. Family codes are text
 * with a length check: char(6) would pad a shorter value instead of
 * rejecting it. The name takes at most 320 bytes, as a parent's does.
 */
export const families = pgTable(
  'families',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    timezone: text('timezone').notNull(),
    code: text('code').notNull().unique('families_code_unique'),
    ...rowTimes(),
  },
  () => [
    check('families_code_length_check', sql`char_length(code) = 6`),
    check('families_name_length_check', sql`octet_length(name) <= 320`),
  ],
);

/**
 * The parents of a family. Leaving or being removed deletes the row. The
 * partial unique index allows at most one admin per family; the services
 * keep it at exactly one. The primary key leads with the family, so a
 * parent's own families are found by the index on `parent_id`.
 */
export const familyMembers = pgTable(
  'family_members',
  {
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id),
    parentId: uuid('parent_id')
      .notNull()
      .references(() => parents.id),
    role: text('role').$type<FamilyRole>().notNull(),
    joinedAt: timestamptz('joined_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.parentId] }),
    uniqueIndex('family_members_one_admin_per_family')
      .on(table.familyId)
      .where(sql`role = 'admin'`),
    index('family_members_parent_id_idx').on(table.parentId),
    check('family_members_role_check', sql`role in ('admin', 'member')`),
  ],
);

/**
 * Requests to join a family. The partial unique index allows one pending
 * request per parent and family at a time. The code is the family code the
 * parent applied with, checked like the family's own. Only the applicant
 * dismisses a closed request; the admin sees pending requests alone. Who
 * approved or rejected a request is in the audit events.
 */
export const joinRequests = pgTable(
  'join_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id),
    parentId: uuid('parent_id')
      .notNull()
      .references(() => parents.id),
    code: text('code').notNull(),
    status: text('status').$type<JoinRequestStatus>().notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    closedAt: timestamptz('closed_at'),
    dismissedByApplicantAt: timestamptz('dismissed_by_applicant_at'),
  },
  (table) => [
    uniqueIndex('join_requests_one_pending_per_parent')
      .on(table.familyId, table.parentId)
      .where(sql`status = 'pending'`),
    check(
      'join_requests_status_check',
      sql`status in ('pending', 'approved', 'rejected', 'withdrawn', 'expired')`,
    ),
    check('join_requests_code_length_check', sql`char_length(code) = 6`),
  ],
);

/**
 * A child of a family. The nickname and the account are ciphertexts of the
 * child data cipher, each bound to its column and the child's id, so the id
 * has no database default: the api makes it before it encrypts the row.
 * `account_lookup` is the keyed lookup value of the family and the account,
 * which keeps accounts unique within a family and finds the child at login
 * without decrypting. The unique constraint leads with `family_id`, so it
 * also serves listing a family's children. A null `password_hash` means the
 * child has not set a password yet; until `password_setup_until`, written
 * from the database's clock when a parent adds the child or resets the
 * password and cleared once a password is set, the child may set one by
 * logging in with the family code and the account. JWTs issued before
 * `sessions_valid_after` are refused. The guardian's consent is the child's
 * `child.created` audit event, which outlives the child. `(id, family_id)`
 * is unique so that book assignments can reference a child together with
 * its family.
 *
 * A ciphertext is `<key id>.<iv>.<ciphertext>.<tag>`, each part after the
 * key id in unpadded base64url. AES-GCM keeps the length of the text, so
 * the third part has at most 214 characters exactly when the nickname
 * takes at most 160 bytes, the contracts' NICKNAME_MAX_BYTES: the database
 * bounds the nickname without reading it.
 */
export const children = pgTable(
  'children',
  {
    id: uuid('id').primaryKey(),
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id),
    nickname: text('nickname').notNull(),
    account: text('account').notNull(),
    accountLookup: text('account_lookup').notNull(),
    passwordHash: text('password_hash'),
    passwordSetupUntil: timestamptz('password_setup_until'),
    sessionsValidAfter: timestamptz('sessions_valid_after').notNull().defaultNow(),
    ...rowTimes(),
  },
  (table) => [
    unique('children_family_account_unique').on(table.familyId, table.accountLookup),
    unique('children_id_family_unique').on(table.id, table.familyId),
    check('children_nickname_length_check', sql`octet_length(split_part(nickname, '.', 3)) <= 214`),
  ],
);

/** The child a row belongs to; the row is deleted with the child. */
function childReference() {
  return uuid('child_id')
    .notNull()
    .references(() => children.id, { onDelete: 'cascade' });
}

/**
 * The browsers a child is remembered on. A browser has one device token
 * for every child it remembers, so each child has a row of their own with
 * the token's SHA-256; the unique constraint leads with `child_id` for a
 * child's devices, and the token index finds the children a browser
 * remembers. The device name is a ciphertext bound to its column and the
 * row's id, which the api makes, as it does a child's.
 */
export const childDevices = pgTable(
  'child_devices',
  {
    id: uuid('id').primaryKey(),
    childId: childReference(),
    tokenHash: text('token_hash').notNull(),
    name: text('name').notNull(),
    rememberedAt: timestamptz('remembered_at').notNull().defaultNow(),
    lastUsedAt: timestamptz('last_used_at').notNull().defaultNow(),
    expiresAt: timestamptz('expires_at').notNull(),
  },
  (table) => [
    unique('child_devices_child_token_unique').on(table.childId, table.tokenHash),
    index('child_devices_token_hash_idx').on(table.tokenHash),
  ],
);

/** The formats a book cover is stored in; the cover's object is `books/<id>/cover.<type>`. */
export type CoverType = 'webp' | 'png';

/**
 * The grades books are written for. The platform team sets the ids in
 * migration scripts. `level` is the grade's number, 0 for preschool to 12
 * for the last year of senior high, by which grades are compared;
 * `position` orders them on screen. `(id, level)` is unique so that books
 * can reference a grade together with its level.
 */
export const grades = pgTable(
  'grades',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    level: integer('level').notNull().unique('grades_level_unique'),
    position: integer('position').notNull().unique('grades_position_unique'),
  },
  (table) => [
    unique('grades_id_level_unique').on(table.id, table.level),
    check('grades_id_check', sql`id ~ '^[a-z0-9-]{1,30}$'`),
    check('grades_name_length_check', sql`char_length(name) between 1 and 10`),
  ],
);

/** The subjects of books, set in migration scripts like the grades and ordered by `position`. */
export const subjects = pgTable(
  'subjects',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    position: integer('position').notNull().unique('subjects_position_unique'),
  },
  () => [
    check('subjects_id_check', sql`id ~ '^[a-z0-9-]{1,30}$'`),
    check('subjects_name_length_check', sql`char_length(name) between 1 and 10`),
  ],
);

/**
 * The key from a grade of a book, its id and level together, to the
 * grade of that id and level. A grade whose level changes carries its
 * books' levels along, so they always match the grades table.
 */
function gradeKey(name: string, id: PgColumn, level: PgColumn) {
  return foreignKey({
    name,
    columns: [id, level],
    foreignColumns: [grades.id, grades.level],
  }).onUpdate('cascade');
}

/**
 * The books of the library, written by migration scripts only; the
 * database is their one source. The id is also the book's folder
 * `books/<id>/` in object storage, where a content publish puts its cover
 * and its content. A book is written for the grades from its lowest to its
 * highest, both included, and teaches at its teaching grade within them;
 * parents and children see the range only, and the teaching grade picks
 * how lessons and exercises explain. Each grade is kept as the grade's id
 * and level, so the library compares levels without reading the grades
 * table, and the checks refuse a range that runs backwards or a teaching
 * grade outside it. An inactive book has left the library and stays with
 * the families that have it; `replacement_id` names the book that takes
 * its place. The cover import sets `cover_type` and `cover_sha256`
 * together; a book without them shows the default cover.
 *
 * The index serves the library's order, newest first and then by id, as
 * the query writes it: `created_at DESC, id`. PostgreSQL puts nulls first
 * in a descending order and Drizzle puts them last unless told, so the
 * index names `NULLS FIRST`; with nulls last it could not give that order
 * and every batch would be sorted.
 */
export const books = pgTable(
  'books',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    intro: text('intro').notNull(),
    minGradeId: text('min_grade_id').notNull(),
    minGradeLevel: integer('min_grade_level').notNull(),
    maxGradeId: text('max_grade_id').notNull(),
    maxGradeLevel: integer('max_grade_level').notNull(),
    teachingGradeId: text('teaching_grade_id').notNull(),
    teachingGradeLevel: integer('teaching_grade_level').notNull(),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id),
    status: text('status').$type<BookStatus>().notNull(),
    replacementId: text('replacement_id').references((): AnyPgColumn => books.id),
    coverType: text('cover_type').$type<CoverType>(),
    coverSha256: text('cover_sha256'),
    ...rowTimes(),
  },
  (table) => [
    index('books_created_at_id_idx').on(table.createdAt.desc().nullsFirst(), table.id),
    gradeKey('books_min_grade_fk', table.minGradeId, table.minGradeLevel),
    gradeKey('books_max_grade_fk', table.maxGradeId, table.maxGradeLevel),
    gradeKey('books_teaching_grade_fk', table.teachingGradeId, table.teachingGradeLevel),
    check('books_id_check', sql`id ~ '^[a-z0-9-]{1,60}$'`),
    check('books_title_length_check', sql`char_length(title) between 1 and 30`),
    check('books_intro_length_check', sql`char_length(intro) between 1 and 200`),
    check('books_grade_range_check', sql`min_grade_level <= max_grade_level`),
    check(
      'books_teaching_grade_check',
      sql`teaching_grade_level between min_grade_level and max_grade_level`,
    ),
    check('books_status_check', sql`status in ('active', 'inactive')`),
    check('books_replacement_check', sql`replacement_id <> id`),
    check('books_cover_type_check', sql`cover_type in ('webp', 'png')`),
    check('books_cover_sha256_check', sql`cover_sha256 ~ '^[0-9a-f]{64}$'`),
    check('books_cover_check', sql`(cover_type is null) = (cover_sha256 is null)`),
  ],
);

/**
 * The books a family has taken from the library. A family has a book once.
 * The rows go with their family; a book a family has cannot be deleted.
 */
export const familyBooks = pgTable(
  'family_books',
  {
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'restrict' }),
    acquiredAt: timestamptz('acquired_at').notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.bookId] })],
);

/**
 * The family's books assigned to its children. The child is referenced
 * with its family, so a book goes only to a child of the family that has
 * it, and the rows go with the child. A family's book cannot be removed
 * while a child of the family reads it; the index serves that check and
 * listing a book's readers. A null `opened_at` marks a book the child has
 * not opened yet. A child's study records of the book hang off the
 * assignment and go with it.
 */
export const bookAssignments = pgTable(
  'book_assignments',
  {
    childId: uuid('child_id').notNull(),
    familyId: uuid('family_id').notNull(),
    bookId: text('book_id').notNull(),
    assignedAt: timestamptz('assigned_at').notNull().defaultNow(),
    openedAt: timestamptz('opened_at'),
  },
  (table) => [
    primaryKey({ columns: [table.childId, table.bookId] }),
    foreignKey({
      name: 'book_assignments_child_fk',
      columns: [table.childId, table.familyId],
      foreignColumns: [children.id, children.familyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'book_assignments_family_book_fk',
      columns: [table.familyId, table.bookId],
      foreignColumns: [familyBooks.familyId, familyBooks.bookId],
    }).onDelete('restrict'),
    index('book_assignments_family_book_idx').on(table.familyId, table.bookId),
  ],
);

/**
 * The units of a book, in order from 1: each is one lecture and the
 * practices after it. The content import rebuilds them with the items, in
 * one transaction, from the book's content; a book without content has
 * none. The title is the unit's lecture's `title` parameter. `free` marks
 * units open to every family without an unlock grant; paid units (`false`)
 * require an active family unlock on the book.
 */
export const lessonUnits = pgTable(
  'lesson_units',
  {
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    title: text('title').notNull(),
    free: boolean('free').notNull().default(true),
  },
  (table) => [
    primaryKey({ columns: [table.bookId, table.number] }),
    check('lesson_units_number_check', sql`number >= 1`),
  ],
);

/** A lecture, played scene by scene, or a practice, handed in part by part. */
export type LessonItemKind = 'lecture' | 'practice';

/**
 * The items of a book's units, by the name of each item's folder in
 * object storage, `books/<book id>/items/<name>/`. A unit opens with its
 * lecture at position 0, which has no parts, and its practices follow
 * from position 1, each with the labels of its parts in order.
 * `components` names what the item uses, the workflow's defaults and every
 * component they need included, for the book page's credits; `sha256` is
 * the hash of the item's content, which the addresses of its content
 * carry. The content import rebuilds the rows with the units; the study
 * records name items and parts without referencing these rows, so a
 * rebuild leaves them be.
 */
export const lessonItems = pgTable(
  'lesson_items',
  {
    bookId: text('book_id').notNull(),
    name: text('name').notNull(),
    unit: integer('unit').notNull(),
    position: integer('position').notNull(),
    kind: text('kind').$type<LessonItemKind>().notNull(),
    parts: text('parts').array().notNull(),
    components: text('components').array().notNull(),
    sha256: text('sha256').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.bookId, table.name] }),
    unique('lesson_items_unit_position_unique').on(table.bookId, table.unit, table.position),
    foreignKey({
      name: 'lesson_items_unit_fk',
      columns: [table.bookId, table.unit],
      foreignColumns: [lessonUnits.bookId, lessonUnits.number],
    }).onDelete('cascade'),
    check('lesson_items_kind_check', sql`kind in ('lecture', 'practice')`),
    check(
      'lesson_items_position_check',
      sql`(position = 0) = (kind = 'lecture') and position >= 0`,
    ),
    check('lesson_items_parts_check', sql`kind = 'practice' or cardinality(parts) = 0`),
    check('lesson_items_sha256_check', sql`sha256 ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * The key from a study record to the assignment of the book to the child,
 * so a child's records of a book go when the book is taken back from the
 * child, or the child is deleted.
 */
function assignmentKey(name: string, childId: PgColumn, bookId: PgColumn) {
  return foreignKey({
    name,
    columns: [childId, bookId],
    foreignColumns: [bookAssignments.childId, bookAssignments.bookId],
  }).onDelete('cascade');
}

/** How a part of a practice went: right, wrong, or not answered at all. */
export type PracticeResult = 'right' | 'wrong' | 'none';

/**
 * The result of each practice part a child handed in, one row a part: a
 * later hand-in replaces the earlier. A part never handed in has no row
 * and counts as not done. The child's answers are not kept. The primary
 * key leads with the assignment's key, so it also serves the cascade.
 */
export const practiceResults = pgTable(
  'practice_results',
  {
    childId: uuid('child_id').notNull(),
    bookId: text('book_id').notNull(),
    item: text('item').notNull(),
    part: text('part').notNull(),
    result: text('result').$type<PracticeResult>().notNull(),
    submittedAt: timestamptz('submitted_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.childId, table.bookId, table.item, table.part] }),
    assignmentKey('practice_results_assignment_fk', table.childId, table.bookId),
    check('practice_results_result_check', sql`result in ('right', 'wrong', 'none')`),
  ],
);

/**
 * The lectures a child has watched to the end, with the first time; a
 * later viewing changes nothing. The primary key leads with the
 * assignment's key, so it also serves the cascade.
 */
export const lectureViews = pgTable(
  'lecture_views',
  {
    childId: uuid('child_id').notNull(),
    bookId: text('book_id').notNull(),
    item: text('item').notNull(),
    finishedAt: timestamptz('finished_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.childId, table.bookId, table.item] }),
    assignmentKey('lecture_views_assignment_fk', table.childId, table.bookId),
  ],
);

/**
 * The study time of a child, one row each time the child opens a lecture
 * or a practice. `seconds` counts the time the page was in front; it only
 * grows and never passes the time since `started_at`, both of which the
 * api keeps to the database's clock, as it does `updated_at`. The index
 * serves the cascade from the assignment and reading a child's time on a
 * book.
 */
export const studySessions = pgTable(
  'study_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    childId: uuid('child_id').notNull(),
    bookId: text('book_id').notNull(),
    item: text('item').notNull(),
    startedAt: timestamptz('started_at').notNull().defaultNow(),
    seconds: integer('seconds').notNull().default(0),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    assignmentKey('study_sessions_assignment_fk', table.childId, table.bookId),
    index('study_sessions_child_book_idx').on(table.childId, table.bookId),
    check('study_sessions_seconds_check', sql`seconds >= 0`),
  ],
);

/** Whether a family's unlock grant on a book is currently active or revoked. */
export type FamilyBookUnlockStatus = 'active' | 'revoked';

/**
 * Unlock grants that let a family access a book's paid units
 * (`.docs/design/data.md`, "family_book_unlocks"). Keyed by `(family_id,
 * book_id)` without referencing `family_books`, so removing a book from a
 * family and later re-acquiring it keeps the unlock intact. `expires_at` is
 * null for permanent unlocks and reserved for time-limited keys. `revoked_at`
 * and `revoke_reason` are set together if and only if `status` is `revoked`.
 */
export const familyBookUnlocks = pgTable(
  'family_book_unlocks',
  {
    familyId: uuid('family_id')
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'restrict' }),
    status: text('status').$type<FamilyBookUnlockStatus>().notNull(),
    unlockedAt: timestamptz('unlocked_at').notNull().defaultNow(),
    expiresAt: timestamptz('expires_at'),
    revokedAt: timestamptz('revoked_at'),
    revokeReason: text('revoke_reason').$type<RevokeReason>(),
    ...rowTimes(),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.bookId] }),
    check('family_book_unlocks_status_check', sql`status in ('active', 'revoked')`),
    check('family_book_unlocks_revoked_at_check', sql`(status = 'active') = (revoked_at is null)`),
    check(
      'family_book_unlocks_revoke_reason_null_check',
      sql`(status = 'active') = (revoke_reason is null)`,
    ),
    check(
      'family_book_unlocks_revoke_reason_check',
      sql`revoke_reason in ('refund', 'slot_rental', 'account_sharing', 'reissue', 'other')`,
    ),
  ],
);

/**
 * Single-use unlock keys bound to one book (`.docs/design/data.md`,
 * "unlock_keys"). Code-based keys store only the SHA-256 hash of the
 * normalized 16-character code and its 4-character tail hint; inbox-delivered
 * keys leave both null. `duration_days` is null for permanent keys and
 * positive for time-limited keys. Deleting a family nulls `claimed_family_id`
 * while keeping `status = 'claimed'` and `claimed_at` intact, so a spent key
 * can never be redeemed again.
 */
export const unlockKeys = pgTable(
  'unlock_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'restrict' }),
    batchId: text('batch_id').notNull(),
    codeHash: text('code_hash').unique('unlock_keys_code_hash_unique'),
    codeHint: text('code_hint'),
    status: text('status').$type<UnlockKeyStatus>().notNull().default('available'),
    durationDays: integer('duration_days'),
    deliveredToParentId: uuid('delivered_to_parent_id').references(() => parents.id, {
      onDelete: 'set null',
    }),
    claimedFamilyId: uuid('claimed_family_id').references(() => families.id, {
      onDelete: 'set null',
    }),
    claimedByParentId: uuid('claimed_by_parent_id').references(() => parents.id, {
      onDelete: 'set null',
    }),
    claimedAt: timestamptz('claimed_at'),
    voidedAt: timestamptz('voided_at'),
    note: text('note'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('unlock_keys_book_status_idx').on(table.bookId, table.status),
    index('unlock_keys_batch_id_idx').on(table.batchId),
    index('unlock_keys_claimed_family_book_idx').on(table.claimedFamilyId, table.bookId),
    check('unlock_keys_batch_id_length_check', sql`char_length(batch_id) between 1 and 60`),
    check('unlock_keys_code_hash_check', sql`code_hash is null or code_hash ~ '^[0-9a-f]{64}$'`),
    check(
      'unlock_keys_code_hint_length_check',
      sql`code_hint is null or char_length(code_hint) = 4`,
    ),
    check('unlock_keys_status_check', sql`status in ('available', 'claimed', 'voided')`),
    check('unlock_keys_claimed_at_check', sql`(status = 'claimed') = (claimed_at is not null)`),
    check('unlock_keys_voided_at_check', sql`(status = 'voided') = (voided_at is not null)`),
    check('unlock_keys_duration_days_check', sql`duration_days is null or duration_days > 0`),
    check('unlock_keys_note_length_check', sql`note is null or char_length(note) <= 200`),
  ],
);

/**
 * Messages delivered to a parent's inbox (`.docs/design/data.md`,
 * "inbox_messages"): system notices, usage warnings, and direct-delivered
 * unlock keys. Messages of kind `unlock_key` reference exactly one unlock key
 * and other kinds reference none. The listing index uses `NULLS FIRST` on
 * `created_at DESC` to match PostgreSQL's descending order for cursor paging,
 * and the partial index counts unread messages per parent without scanning
 * read rows.
 */
export const inboxMessages = pgTable(
  'inbox_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    parentId: uuid('parent_id')
      .notNull()
      .references(() => parents.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<InboxMessageKind>().notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    unlockKeyId: uuid('unlock_key_id')
      .unique('inbox_messages_unlock_key_id_unique')
      .references(() => unlockKeys.id, { onDelete: 'restrict' }),
    bookId: text('book_id').references(() => books.id, { onDelete: 'restrict' }),
    readAt: timestamptz('read_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('inbox_messages_parent_created_at_id_idx').on(
      table.parentId,
      table.createdAt.desc().nullsFirst(),
      table.id,
    ),
    index('inbox_messages_parent_unread_idx')
      .on(table.parentId)
      .where(sql`read_at is null`),
    check('inbox_messages_kind_check', sql`kind in ('notice', 'warning', 'unlock_key')`),
    check('inbox_messages_title_length_check', sql`char_length(title) between 1 and 60`),
    check('inbox_messages_body_length_check', sql`char_length(body) between 1 and 500`),
    check(
      'inbox_messages_unlock_key_check',
      sql`(kind = 'unlock_key') = (unlock_key_id is not null)`,
    ),
  ],
);

/** Who did what an audit event records: a parent, a child or the site itself. */
export type AuditActorKind = 'parent' | 'child' | 'system';

/**
 * Who did what to which data, one row for every action that changed data
 * (`.docs/design/data.md`, "audit_events"). It references no table, so a
 * deleted parent, family or child leaves its rows as they are, holding ids
 * that match nothing; the migration that creates it adds a trigger that
 * refuses every update and delete, so the rows are only ever added. The
 * rows hold ids and identifiers only, never a name, an email, a nickname,
 * an account or a device name. The site itself acts without an id; a
 * parent also has the issuer and subject of their Authing account. The
 * indexes serve reading a family's events in time order and the events of
 * one thing.
 */
export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    occurredAt: timestamptz('occurred_at').notNull().defaultNow(),
    actorKind: text('actor_kind').$type<AuditActorKind>().notNull(),
    actorId: uuid('actor_id'),
    actorIssuer: text('actor_issuer'),
    actorSubject: text('actor_subject'),
    action: text('action').notNull(),
    targetKind: text('target_kind').notNull(),
    targetId: text('target_id').notNull(),
    familyId: uuid('family_id'),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index('audit_events_family_occurred_at_idx').on(table.familyId, table.occurredAt),
    index('audit_events_target_idx').on(table.targetKind, table.targetId),
    check('audit_events_actor_kind_check', sql`actor_kind in ('parent', 'child', 'system')`),
    check('audit_events_actor_id_check', sql`(actor_kind = 'system') = (actor_id is null)`),
  ],
);

/**
 * A record of the migrations of one kind that have run, one row each,
 * written in the migration's own transaction. The name is the migration's
 * file name without `.ts`; the checksum is the SHA-256 of that file as it
 * ran, so a migration changed after it ran is found before anything else
 * runs.
 */
function migrationRecords<Name extends string>(name: Name) {
  return pgTable(
    name,
    {
      name: text('name').primaryKey(),
      checksum: text('checksum').notNull(),
      ranAt: timestamptz('ran_at').notNull(),
    },
    () => [
      check(`${name}_name_check`, sql`name ~ '^[0-9]{4}-[a-z0-9-]+$'`),
      check(`${name}_checksum_check`, sql`checksum ~ '^[0-9a-f]{64}$'`),
    ],
  );
}

/**
 * The data migrations written in code that have run (`.docs/design/data.md`,
 * "data_migrations"), from `apps/api/src/data-migrations/`.
 */
export const dataMigrations = migrationRecords('data_migrations');

/**
 * The content migrations that have run (`.docs/design/data.md`,
 * "content_migrations"), from `apps/api/src/content-migrations/`: each
 * rewrites the content files in the bucket from an older format, and the
 * content import runs them before it checks the content.
 */
export const contentMigrations = migrationRecords('content_migrations');
