import { json, optionsResponse, requireUploadAuth } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { studentId, name, uploadPassword } = body;

  if (!studentId || !name || !uploadPassword) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  const okPassword = await requireUploadAuth(uploadPassword, env.DB);
  if (!okPassword) {
    return json({ ok: false, error: "wrong_password" }, 401);
  }

  await env.DB.prepare(
    `INSERT INTO students (student_id, name) VALUES (?, ?)
     ON CONFLICT(student_id) DO UPDATE SET name = excluded.name`
  )
    .bind(studentId.trim(), name.trim())
    .run();

  return json({ ok: true, studentId: studentId.trim(), name: name.trim() });
}
