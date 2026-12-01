import { json, optionsResponse, requireAdmin } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false, error: "unauthorized" }, 401);

  const body = await request.json().catch(() => ({}));
  const semesterId = parseInt(body.semester_id, 10);
  const courseName = (body.name || "").trim();

  if (!semesterId || !courseName) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  try {
    const { meta } = await env.DB.prepare(
      "INSERT INTO courses (semester_id, name) VALUES (?, ?)"
    ).bind(semesterId, courseName).run();

    // Create course settings entry, defaulting the display name to the
    // course's own name so it shows correctly before an admin customizes it.
    await env.DB.prepare(
      "INSERT INTO course_settings (course_id, id_label, reviews_per_student) VALUES (?, ?, ?)"
    ).bind(meta.last_row_id, "學號", "3").run();

    return json({ ok: true, id: meta.last_row_id });
  } catch (e) {
    if (e.message.includes("UNIQUE")) {
      return json({ ok: false, error: "duplicate_course" }, 400);
    }
    if (e.message.includes("FOREIGN KEY")) {
      return json({ ok: false, error: "invalid_semester" }, 400);
    }
    throw e;
  }
}

export async function onRequestDelete({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false, error: "unauthorized" }, 401);

  const url = new URL(request.url);
  const courseId = parseInt(url.searchParams.get("course_id"), 10);
  if (!courseId) {
    return json({ ok: false, error: "course_id_required" }, 400);
  }

  await env.DB.batch([
    env.DB.prepare("DELETE FROM reviews WHERE course_id = ?").bind(courseId),
    env.DB.prepare("DELETE FROM assignments WHERE course_id = ?").bind(courseId),
    env.DB.prepare("DELETE FROM submissions WHERE course_id = ?").bind(courseId),
    env.DB.prepare("DELETE FROM students WHERE course_id = ?").bind(courseId),
    env.DB.prepare("DELETE FROM course_settings WHERE course_id = ?").bind(courseId),
    env.DB.prepare("DELETE FROM courses WHERE id = ?").bind(courseId),
  ]);

  return json({ ok: true });
}
