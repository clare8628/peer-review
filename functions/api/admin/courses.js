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

    // Create course settings entry
    await env.DB.prepare(
      "INSERT INTO course_settings (course_id, id_label) VALUES (?, ?)"
    ).bind(meta.last_row_id, "學號").run();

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
