-- Fail fast rather than queue behind the running api's queries for a lock;
-- LOCAL keeps both settings to the migration transaction.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
SET LOCAL statement_timeout = '5s';--> statement-breakpoint
-- Lock the target book rows in deterministic order so concurrent writers
-- cannot insert new dependent rows while the sample books are being removed.
SELECT "id" FROM "books"
WHERE "id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
)
ORDER BY "id"
FOR UPDATE;--> statement-breakpoint
-- Remove the 31 sample books originally seeded by 0002_library_and_books.sql
-- while keeping abrsm-theory-grade-5, all grades, and all subjects intact
-- (data.md, 预置与示例数据). Dependent rows that may exist in staging are
-- deleted first in foreign-key-safe order because several tables reference
-- books with ON DELETE RESTRICT, and bunny-counts points at carrot-counting
-- through replacement_id.
DELETE FROM "inbox_messages"
WHERE "book_id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
)
OR "unlock_key_id" IN (
	SELECT "id" FROM "unlock_keys" WHERE "book_id" IN (
		'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
		'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
		'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
		'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
		'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
		'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
		'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
		'negative-numbers', 'reading-strategies', 'idiom-stories'
	)
);--> statement-breakpoint
DELETE FROM "unlock_keys"
WHERE "book_id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
);--> statement-breakpoint
DELETE FROM "family_book_unlocks"
WHERE "book_id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
);--> statement-breakpoint
DELETE FROM "book_assignments"
WHERE "book_id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
);--> statement-breakpoint
DELETE FROM "family_books"
WHERE "book_id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
);--> statement-breakpoint
DELETE FROM "lesson_units"
WHERE "book_id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
);--> statement-breakpoint
UPDATE "books"
SET "replacement_id" = NULL
WHERE "replacement_id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
);--> statement-breakpoint
DELETE FROM "books"
WHERE "id" IN (
	'garden-rhymes', 'carrot-counting', 'hello-animals', 'moon-phases',
	'robot-maze', 'seasons-poems', 'shape-hide-and-seek', 'pizza-fractions',
	'my-school-day', 'pinyin-train', 'seed-journey', 'linear-functions',
	'abc-songs', 'times-table-garden', 'bunny-counts', 'write-a-diary',
	'electricity-at-home', 'argument-writing', 'arrow-cards', 'travel-english',
	'reading-clocks', 'tiny-cells', 'mixing-colors', 'my-family-tree',
	'big-numbers', 'scratch-games', 'classical-chinese', 'weather-station',
	'negative-numbers', 'reading-strategies', 'idiom-stories'
);
