-- Fail fast rather than queue behind the running api's queries for a lock;
-- LOCAL keeps both settings to the migration transaction.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
SET LOCAL statement_timeout = '5s';--> statement-breakpoint
-- Unlock grants that let a family access a book's paid units (data.md,
-- family_book_unlocks). Keyed by (family_id, book_id) without referencing
-- family_books so removing and re-acquiring a book preserves the unlock.
CREATE TABLE "family_book_unlocks" (
	"family_id" uuid NOT NULL,
	"book_id" text NOT NULL,
	"status" text NOT NULL,
	"unlocked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoke_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "family_book_unlocks_family_id_book_id_pk" PRIMARY KEY("family_id","book_id"),
	CONSTRAINT "family_book_unlocks_status_check" CHECK (status in ('active', 'revoked')),
	CONSTRAINT "family_book_unlocks_revoked_at_check" CHECK ((status = 'active') = (revoked_at is null)),
	CONSTRAINT "family_book_unlocks_revoke_reason_null_check" CHECK ((status = 'active') = (revoke_reason is null)),
	CONSTRAINT "family_book_unlocks_revoke_reason_check" CHECK (revoke_reason in ('refund', 'slot_rental', 'account_sharing', 'reissue', 'other'))
);
--> statement-breakpoint
-- Messages delivered to a parent's inbox (data.md, inbox_messages): system
-- notices, usage warnings, and direct-delivered unlock keys.
CREATE TABLE "inbox_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"unlock_key_id" uuid,
	"book_id" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbox_messages_unlock_key_id_unique" UNIQUE("unlock_key_id"),
	CONSTRAINT "inbox_messages_kind_check" CHECK (kind in ('notice', 'warning', 'unlock_key')),
	CONSTRAINT "inbox_messages_title_length_check" CHECK (char_length(title) between 1 and 60),
	CONSTRAINT "inbox_messages_body_length_check" CHECK (char_length(body) between 1 and 500),
	CONSTRAINT "inbox_messages_unlock_key_check" CHECK ((kind = 'unlock_key') = (unlock_key_id is not null))
);
--> statement-breakpoint
-- Single-use unlock keys bound to one book (data.md, unlock_keys). A 32-bit
-- count of days holds over 5.8 million years, far more than any unlock period.
CREATE TABLE "unlock_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" text NOT NULL,
	"batch_id" text NOT NULL,
	"code_hash" text,
	"code_hint" text,
	"status" text DEFAULT 'available' NOT NULL,
	-- squawk-ignore prefer-bigint-over-int
	"duration_days" integer,
	"delivered_to_parent_id" uuid,
	"claimed_family_id" uuid,
	"claimed_by_parent_id" uuid,
	"claimed_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unlock_keys_code_hash_unique" UNIQUE("code_hash"),
	CONSTRAINT "unlock_keys_batch_id_length_check" CHECK (char_length(batch_id) between 1 and 60),
	CONSTRAINT "unlock_keys_code_hash_check" CHECK (code_hash is null or code_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "unlock_keys_code_hint_length_check" CHECK (code_hint is null or char_length(code_hint) = 4),
	CONSTRAINT "unlock_keys_status_check" CHECK (status in ('available', 'claimed', 'voided')),
	CONSTRAINT "unlock_keys_claimed_at_check" CHECK ((status = 'claimed') = (claimed_at is not null)),
	CONSTRAINT "unlock_keys_voided_at_check" CHECK ((status = 'voided') = (voided_at is not null)),
	CONSTRAINT "unlock_keys_duration_days_check" CHECK (duration_days is null or duration_days > 0),
	CONSTRAINT "unlock_keys_note_length_check" CHECK (note is null or char_length(note) <= 200)
);
--> statement-breakpoint
-- Units open to every family without an unlock grant (data.md, lesson_units).
-- PostgreSQL stores a constant default in table metadata without rewriting rows,
-- and existing units remain free until the content import marks paid ones.
ALTER TABLE "lesson_units" ADD COLUMN "free" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Foreign keys for the new unlock and inbox tables; the lock timeout above
-- keeps locks on existing parent, family and book tables short or fails fast.
ALTER TABLE "family_book_unlocks" ADD CONSTRAINT "family_book_unlocks_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_book_unlocks" ADD CONSTRAINT "family_book_unlocks_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_messages" ADD CONSTRAINT "inbox_messages_parent_id_parents_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."parents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_messages" ADD CONSTRAINT "inbox_messages_unlock_key_id_unlock_keys_id_fk" FOREIGN KEY ("unlock_key_id") REFERENCES "public"."unlock_keys"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_messages" ADD CONSTRAINT "inbox_messages_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unlock_keys" ADD CONSTRAINT "unlock_keys_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unlock_keys" ADD CONSTRAINT "unlock_keys_delivered_to_parent_id_parents_id_fk" FOREIGN KEY ("delivered_to_parent_id") REFERENCES "public"."parents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unlock_keys" ADD CONSTRAINT "unlock_keys_claimed_family_id_families_id_fk" FOREIGN KEY ("claimed_family_id") REFERENCES "public"."families"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unlock_keys" ADD CONSTRAINT "unlock_keys_claimed_by_parent_id_parents_id_fk" FOREIGN KEY ("claimed_by_parent_id") REFERENCES "public"."parents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbox_messages_parent_created_at_id_idx" ON "inbox_messages" USING btree ("parent_id","created_at" DESC NULLS FIRST,"id");--> statement-breakpoint
CREATE INDEX "inbox_messages_parent_unread_idx" ON "inbox_messages" USING btree ("parent_id") WHERE read_at is null;--> statement-breakpoint
CREATE INDEX "unlock_keys_book_status_idx" ON "unlock_keys" USING btree ("book_id","status");--> statement-breakpoint
CREATE INDEX "unlock_keys_batch_id_idx" ON "unlock_keys" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "unlock_keys_claimed_family_book_idx" ON "unlock_keys" USING btree ("claimed_family_id","book_id");
