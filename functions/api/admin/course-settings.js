import { json, optionsResponse, requireAdmin, getCourseSettings, ensureReviewDeadlineColumn } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const url = new URL(request.url);
  const courseId = parseInt(url.searchParams.get("course_id"), 10);

  if (!courseId) {
    return json({ ok: false, error: "course_id_required" }, 400);
  }

  const settings = await getCourseSettings(env.DB, courseId);

  // Get course name and semester name
  const courseData = await env.DB.prepare(
    "SELECT c.name AS course_name, s.name AS semester_name FROM courses c LEFT JOIN semesters s ON c.semester_id = s.id WHERE c.id = ?"
  ).bind(courseId).first();

  const semester = courseData?.semester_name || "";
  // Always prefer courses.name as the single source of truth for course name.
  settings.course_name = courseData?.course_name || settings.course_name || "";

  return json({ ok: true, settings, semester });
}

const ALLOWED_KEYS = [
  "course_name",
  "class_size",
  "reviews_per_student",
  "id_label",
  "course_goal",
  "announcement",
  "assignment_generated",
  "review_deadline",
];

const CLEARABLE_KEYS = new Set(["course_goal", "announcement", "reviews_per_student", "review_deadline"]);

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const body = await request.json().catch(() => ({}));
  const courseId = parseInt(body.course_id, 10);

  if (!courseId) {
    return json({ ok: false, error: "course_id_required" }, 400);
  }

  if (body.review_deadline !== undefined) {
    await ensureReviewDeadlineColumn(env.DB);
  }

  const statements = [];
  for (const key of ALLOWED_KEYS) {
    if (body[key] !== undefined && (body[key] !== "" || CLEARABLE_KEYS.has(key))) {
      if (key === "course_name") {
        statements.push(
          env.DB.prepare("UPDATE courses SET name = ? WHERE id = ?").bind(String(body[key]), courseId)
        );
        statements.push(
          env.DB.prepare("UPDATE course_settings SET course_name = NULL WHERE course_id = ?").bind(courseId)
        );
        continue;
      }
      // key is always drawn from the fixed ALLOWED_KEYS whitelist above,
      // never from request input, so interpolating it here is safe.
      statements.push(
        env.DB.prepare(`UPDATE course_settings SET ${key} = ? WHERE course_id = ?`).bind(
          String(body[key]),
          courseId
        )
      );
    }
  }

  // Update updated_at timestamp
  if (statements.length > 0) {
    statements.push(
      env.DB.prepare("UPDATE course_settings SET updated_at = datetime('now') WHERE course_id = ?").bind(courseId)
    );
    await env.DB.batch(statements);
  }

  return json({ ok: true });
}
