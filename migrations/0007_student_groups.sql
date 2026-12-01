-- Store synced group membership from groupstu directly on students
-- so admin stats and roster views require zero extra D1 queries.
ALTER TABLE students ADD COLUMN group_name TEXT NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN is_leader INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN is_vice INTEGER NOT NULL DEFAULT 0;
