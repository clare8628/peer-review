-- Add peer review deadline (ISO 8601 UTC timestamp) to course_settings.
ALTER TABLE course_settings ADD COLUMN review_deadline TEXT;
