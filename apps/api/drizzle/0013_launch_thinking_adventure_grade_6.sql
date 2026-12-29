-- Fail fast rather than queue behind the running api's queries for a lock;
-- LOCAL keeps both settings to the migration transaction.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
SET LOCAL statement_timeout = '5s';--> statement-breakpoint
-- Activate thinking-adventure-grade-6 with its 24-unit launch introduction
-- (data.md, 预置与示例数据) and ensure its created_at is strictly later than
-- every other book so fresh and incremental databases share the same ordering.
UPDATE "books"
SET
	"status" = 'active',
	"intro" = '涵盖数论与因数、位值巧算、循环小数、绝对值、字母式与方程不等式、新定义、列表与流程图建模、比例与面积比、数轴动点及线角动态几何等 24 个专题。通过动态图形推演与分层练习，帮孩子一步步建立清晰的逻辑思维。',
	"created_at" = GREATEST(
		now(),
		(
			SELECT COALESCE(MAX("created_at"), '-infinity'::timestamptz) + interval '1 millisecond'
			FROM "books"
			WHERE "id" <> 'thinking-adventure-grade-6'
		)
	),
	"updated_at" = now()
WHERE "id" = 'thinking-adventure-grade-6';
