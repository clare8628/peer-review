-- Add semesters and courses support

-- Create semesters table
CREATE TABLE IF NOT EXISTS semesters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Create courses table
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  semester_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(semester_id, name),
  FOREIGN KEY (semester_id) REFERENCES semesters(id)
);

-- Create course_settings table (per-course configuration)
CREATE TABLE IF NOT EXISTS course_settings (
  course_id INTEGER PRIMARY KEY,
  course_name TEXT,
  class_size TEXT,
  upload_password TEXT,
  reviews_per_student TEXT,
  id_label TEXT DEFAULT '學號',
  course_goal TEXT,
  announcement TEXT,
  assignment_generated INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);

-- Add course_id to existing tables
ALTER TABLE students ADD COLUMN course_id INTEGER;
ALTER TABLE submissions ADD COLUMN course_id INTEGER;
ALTER TABLE assignments ADD COLUMN course_id INTEGER;
ALTER TABLE reviews ADD COLUMN course_id INTEGER;

-- Create indices for course_id lookups
CREATE INDEX IF NOT EXISTS idx_students_course ON students(course_id);
CREATE INDEX IF NOT EXISTS idx_submissions_course ON submissions(course_id);
CREATE INDEX IF NOT EXISTS idx_assignments_course ON assignments(course_id);
CREATE INDEX IF NOT EXISTS idx_reviews_course ON reviews(course_id);

-- Create indices for performance
CREATE INDEX IF NOT EXISTS idx_courses_semester ON courses(semester_id);
