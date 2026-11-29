-- Backfill course_settings.course_name for courses created before the
-- admin "新增課程" flow started seeding it automatically. Without this,
-- /?course=<id> for those courses falls through to the courses.name
-- fallback added in the API, but keeping the data consistent avoids
-- relying on that fallback and keeps the admin settings form populated.
UPDATE course_settings
SET course_name = (SELECT c.name FROM courses c WHERE c.id = course_settings.course_id)
WHERE course_name IS NULL OR course_name = '';
