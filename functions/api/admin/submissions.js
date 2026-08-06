import { json, optionsResponse, requireAdmin } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const body = await request.json().catch(() => ({}));
  const { id, studentId, name, type, content, title } = body;

  if (!id || !studentId || !name || !type) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }
  if (!["text", "url"].includes(type)) {
    return json({ ok: false, error: "invalid_type" }, 400);
  }
  if (!content || !content.trim()) {
    return json({ ok: false, error: "missing_content" }, 400);
  }
  if (!title || !title.trim()) {
    return json({ ok: false, error: "missing_title" }, 400);
  }

  try {
    await env.DB.prepare(
      `UPDATE submissions SET student_id = ?, student_name = ?, type = ?, content = ?, title = ?
       WHERE id = ?`
    )
      .bind(studentId.trim(), name.trim(), type, content.trim(), title.trim(), id)
      .run();
  } catch (e) {
    if (String(e.message || e).includes("UNIQUE")) {
      return json({ ok: false, error: "duplicate_id" }, 409);
    }
    throw e;
  }

  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) return json({ ok: false, error: "missing_id" }, 400);

  await env.DB.batch([
    env.DB.prepare("DELETE FROM reviews WHERE submission_id = ?").bind(id),
    env.DB.prepare("DELETE FROM assignments WHERE submission_id = ?").bind(id),
    env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(id),
  ]);

  return json({ ok: true });
}
