-- Fail fast rather than queue behind the running api's queries for a lock;
-- LOCAL keeps both settings to the migration transaction.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
SET LOCAL statement_timeout = '5s';--> statement-breakpoint
-- The content migrations that have run (data.md, content_migrations), with
-- the SHA-256 of each one's file as it ran, as data_migrations keeps them.
CREATE TABLE "content_migrations" (
	"name" text PRIMARY KEY NOT NULL,
	"checksum" text NOT NULL,
	"ran_at" timestamp with time zone NOT NULL,
	CONSTRAINT "content_migrations_name_check" CHECK (name ~ '^[0-9]{4}-[a-z0-9-]+$'),
	CONSTRAINT "content_migrations_checksum_check" CHECK (checksum ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
-- The lectures a child has watched to the end (data.md, lecture_views).
CREATE TABLE "lecture_views" (
	"child_id" uuid NOT NULL,
	"book_id" text NOT NULL,
	"item" text NOT NULL,
	"finished_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lecture_views_child_id_book_id_item_pk" PRIMARY KEY("child_id","book_id","item")
);
--> statement-breakpoint
-- The items of each book's units (data.md, lesson_items), rebuilt by the
-- content import. A unit holds a lecture and a few practices, and a book a
-- few dozen units, so 32-bit integers are far more than enough.
CREATE TABLE "lesson_items" (
	"book_id" text NOT NULL,
	"name" text NOT NULL,
	-- squawk-ignore prefer-bigint-over-int
	"unit" integer NOT NULL,
	-- squawk-ignore prefer-bigint-over-int
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"parts" text[] NOT NULL,
	"components" text[] NOT NULL,
	"sha256" text NOT NULL,
	CONSTRAINT "lesson_items_book_id_name_pk" PRIMARY KEY("book_id","name"),
	CONSTRAINT "lesson_items_unit_position_unique" UNIQUE("book_id","unit","position"),
	CONSTRAINT "lesson_items_kind_check" CHECK (kind in ('lecture', 'practice')),
	CONSTRAINT "lesson_items_position_check" CHECK ((position = 0) = (kind = 'lecture') and position >= 0),
	CONSTRAINT "lesson_items_parts_check" CHECK (kind = 'practice' or cardinality(parts) = 0),
	CONSTRAINT "lesson_items_sha256_check" CHECK (sha256 ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
-- The units of each book (data.md, lesson_units), numbered from 1.
CREATE TABLE "lesson_units" (
	"book_id" text NOT NULL,
	-- squawk-ignore prefer-bigint-over-int
	"number" integer NOT NULL,
	"title" text NOT NULL,
	CONSTRAINT "lesson_units_book_id_number_pk" PRIMARY KEY("book_id","number"),
	CONSTRAINT "lesson_units_number_check" CHECK (number >= 1)
);
--> statement-breakpoint
-- The result of each practice part a child handed in (data.md,
-- practice_results); the answers themselves are not kept.
CREATE TABLE "practice_results" (
	"child_id" uuid NOT NULL,
	"book_id" text NOT NULL,
	"item" text NOT NULL,
	"part" text NOT NULL,
	"result" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "practice_results_child_id_book_id_item_part_pk" PRIMARY KEY("child_id","book_id","item","part"),
	CONSTRAINT "practice_results_result_check" CHECK (result in ('right', 'wrong', 'none'))
);
--> statement-breakpoint
-- The study time of each opening of a lecture or a practice (data.md,
-- study_sessions). A 32-bit count of seconds holds some 68 years, far more
-- than a page stays open.
CREATE TABLE "study_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"child_id" uuid NOT NULL,
	"book_id" text NOT NULL,
	"item" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- squawk-ignore prefer-bigint-over-int
	"seconds" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_sessions_seconds_check" CHECK (seconds >= 0)
);
--> statement-breakpoint
-- A child's study records of a book hang off the book's assignment to the
-- child, so taking the book back from the child, or deleting the child,
-- deletes them. Each key briefly locks book_assignments, a small table;
-- the lock timeout above keeps the lock short or fails the migration.
ALTER TABLE "lecture_views" ADD CONSTRAINT "lecture_views_assignment_fk" FOREIGN KEY ("child_id","book_id") REFERENCES "public"."book_assignments"("child_id","book_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_items" ADD CONSTRAINT "lesson_items_unit_fk" FOREIGN KEY ("book_id","unit") REFERENCES "public"."lesson_units"("book_id","number") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_units" ADD CONSTRAINT "lesson_units_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_results" ADD CONSTRAINT "practice_results_assignment_fk" FOREIGN KEY ("child_id","book_id") REFERENCES "public"."book_assignments"("child_id","book_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_assignment_fk" FOREIGN KEY ("child_id","book_id") REFERENCES "public"."book_assignments"("child_id","book_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_sessions_child_book_idx" ON "study_sessions" USING btree ("child_id","book_id");--> statement-breakpoint
-- Music joins the subjects, after the others.
INSERT INTO "subjects" ("id", "name", "position") VALUES
	('music', '音乐', 6);--> statement-breakpoint
-- 英皇乐理五级精讲, for 四年级 to 初二 and teaching at 六年级, joins the
-- library as its newest book. Its cover and content come with the content
-- publish; until then it shows the default cover and has no units. In the
-- intro each number keeps its measure word on the same line: \00A0 is a
-- no-break space.
INSERT INTO "books" ("id", "title", "intro", "min_grade_id", "min_grade_level", "max_grade_id", "max_grade_level", "teaching_grade_id", "teaching_grade_level", "subject_id", "status") VALUES
	('abrsm-theory-grade-5', '英皇乐理五级精讲', U&'把英皇五级乐理考试的 24\00A0个考点浓缩成 24\00A0个单元：拍号和时值、谱号和调号、音阶和音程、和弦和终止式、术语和乐器，最后读一首完整的谱例。每个单元先看一道讲题，再做三道真题改编的练习。', 'grade-4', 4, 'grade-8', 8, 'grade-6', 6, 'music', 'active');
