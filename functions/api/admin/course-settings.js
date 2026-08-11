import { json, optionsResponse, requireAdmin, getCourseSettings } from "../_utils.js";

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

  // Get semester name
  const courseData = await env.DB.prepare(
    "SELECT c.semester_id, s.name FROM courses c LEFT JOIN semesters s ON c.semester_id = s.id WHERE c.id = ?"
  ).bind(courseId).first();

  const semester = courseData?.name || "";

  return json({ ok: true, settings, semester });
}

const ALLOWED_KEYS = [
  "course_name",
  "class_size",
  "upload_password",
  "reviews_per_student",
  "id_label",
  "course_goal",
  "announcement",
];

const CLEARABLE_KEYS = new Set(["course_goal", "announcement", "reviews_per_student"]);

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const body = await request.json().catch(() => ({}));
  const courseId = parseInt(body.course_id, 10);

  if (!courseId) {
    return json({ ok: false, error: "course_id_required" }, 400);
  }

  const statements = [];
  for (const key of ALLOWED_KEYS) {
    if (body[key] !== undefined && (body[key] !== "" || CLEARABLE_KEYS.has(key))) {
      statements.push(
        env.DB.prepare("UPDATE course_settings SET ? WHERE course_id = ?").bind(
          { [key]: String(body[key]) },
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
