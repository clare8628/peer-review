-- Link local courses to 學生分組系統 (groupstu) course records, so
-- academic-year/course lists can be auto-imported and student login can
-- be delegated to groupstu instead of a shared class password.
ALTER TABLE courses ADD COLUMN external_course_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_courses_external_id
  ON courses(external_course_id) WHERE external_course_id IS NOT NULL;
