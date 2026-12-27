-- Fail fast rather than queue behind the running api's queries for a lock;
-- LOCAL keeps both settings to the migration transaction.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
SET LOCAL statement_timeout = '5s';--> statement-breakpoint
-- Lock every subject row in deterministic order before removing unused
-- subjects and renumbering positions, preventing unique-constraint races on
-- subjects_position_unique.
SELECT "id" FROM "subjects" ORDER BY "id" FOR UPDATE;--> statement-breakpoint
-- Remove the unused core-school subjects so only active platform subjects
-- remain (data.md, 预置与示例数据).
DELETE FROM "subjects"
WHERE "id" IN ('chinese', 'math', 'english');--> statement-breakpoint
-- Renumber the kept subjects into positions 2..4 (positions 1..3 are now
-- free) before inserting logic-thinking at position 1, avoiding transient
-- collisions on subjects_position_unique.
UPDATE "subjects" SET "position" = 2 WHERE "id" = 'music';--> statement-breakpoint
UPDATE "subjects" SET "position" = 3 WHERE "id" = 'science';--> statement-breakpoint
UPDATE "subjects" SET "position" = 4 WHERE "id" = 'coding';--> statement-breakpoint
INSERT INTO "subjects" ("id", "name", "position") VALUES
	('logic-thinking', '逻辑思维', 1);--> statement-breakpoint
-- Seed 思维探险六级 for 五年级 to 初一 (teaching at 六年级) under
-- logic-thinking as inactive until its remaining units are ready for launch
-- (data.md, 预置与示例数据).
INSERT INTO "books" ("id", "title", "intro", "min_grade_id", "min_grade_level", "max_grade_id", "max_grade_level", "teaching_grade_id", "teaching_grade_level", "subject_id", "status", "replacement_id") VALUES
	('thinking-adventure-grade-6', '思维探险六级', '围绕数论整除、短除模型、位值推理、算式巧算、字母化简、方程换元与分情况讨论等主题，用动态直观的图形推演和递进练习，帮孩子一步步建立清晰的逻辑思维能力。', 'grade-5', 5, 'grade-7', 7, 'grade-6', 6, 'logic-thinking', 'inactive', NULL);
