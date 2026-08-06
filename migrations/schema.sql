-- Settings (single-row key/value config, editable from admin backend)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('semester', '115學年度第1學期'),
  ('course_name', '網路行銷'),
  ('class_size', '70'),
  ('upload_password', 'design2026'),
  ('admin_username', 'clare'),
  ('admin_password', 'clear6'),
  ('reviews_per_student', ''),
  ('assignment_generated', '0'),
  ('id_label', '學號'),
  ('course_goal', ''),
  ('announcement', '');

-- If reviews_per_student was still at its old hardcoded default, reset it
-- to "" (auto: current submission count minus one) rather than a fixed 4.
-- A teacher who intentionally set a different number is unaffected.
UPDATE settings SET value = '' WHERE key = 'reviews_per_student' AND value = '4';

-- Students who have registered (student_id + name captured at upload)
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Submissions (one per student; re-submitting overwrites)
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('text','url')),
  content TEXT,
  title TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(student_id)
);

-- Peer review assignments (randomly generated, excludes self, no duplicates)
CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reviewer_student_id TEXT NOT NULL,
  submission_id INTEGER NOT NULL,
  completed INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(reviewer_student_id, submission_id)
);

-- Reviews (anonymous to other students; visible to teacher)
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL,
  submission_id INTEGER NOT NULL,
  reviewer_student_id TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(assignment_id)
);
