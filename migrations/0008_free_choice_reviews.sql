-- Support free-choice peer review without pre-generated assignments rows:
-- make assignment_id nullable and enforce uniqueness per (course_id, reviewer_student_id, submission_id).
CREATE TABLE reviews_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER,
  submission_id INTEGER NOT NULL,
  reviewer_student_id TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment TEXT,
  course_id INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(course_id, reviewer_student_id, submission_id)
);

INSERT OR IGNORE INTO reviews_new (id, assignment_id, submission_id, reviewer_student_id, stars, comment, course_id, created_at)
  SELECT id, assignment_id, submission_id, reviewer_student_id, stars, comment, course_id, created_at FROM reviews;

DROP TABLE reviews;
ALTER TABLE reviews_new RENAME TO reviews;

CREATE INDEX IF NOT EXISTS idx_reviews_course ON reviews(course_id);
CREATE INDEX IF NOT EXISTS idx_reviews_reviewer ON reviews(course_id, reviewer_student_id);
