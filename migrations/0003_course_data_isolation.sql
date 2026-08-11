-- Fix data isolation: student_id must be unique per course, not globally.
-- Backfill any NULL course_id rows to course 1 (the only course with data
-- before per-course isolation was fully wired up).

UPDATE submissions SET course_id = 1 WHERE course_id IS NULL;
UPDATE students SET course_id = 1 WHERE course_id IS NULL;

UPDATE assignments SET course_id = (
  SELECT s.course_id FROM submissions s WHERE s.id = assignments.submission_id
) WHERE course_id IS NULL;

UPDATE reviews SET course_id = (
  SELECT a.course_id FROM assignments a WHERE a.id = reviews.assignment_id
) WHERE course_id IS NULL;

-- Rebuild submissions with per-course uniqueness
CREATE TABLE submissions_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('text','url')),
  content TEXT,
  title TEXT,
  course_id INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(course_id, student_id)
);
INSERT INTO submissions_new (id, student_id, student_name, type, content, title, course_id, created_at)
  SELECT id, student_id, student_name, type, content, title, course_id, created_at FROM submissions;
DROP TABLE submissions;
ALTER TABLE submissions_new RENAME TO submissions;
CREATE INDEX IF NOT EXISTS idx_submissions_course ON submissions(course_id);

-- Rebuild students with per-course uniqueness
CREATE TABLE students_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  name TEXT NOT NULL,
  course_id INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(course_id, student_id)
);
INSERT INTO students_new (id, student_id, name, course_id, created_at)
  SELECT id, student_id, name, course_id, created_at FROM students;
DROP TABLE students;
ALTER TABLE students_new RENAME TO students;
CREATE INDEX IF NOT EXISTS idx_students_course ON students(course_id);
