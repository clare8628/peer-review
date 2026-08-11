import { json, optionsResponse, requireUploadAuth, getCourseSettings } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { studentId, name, uploadPassword } = body;
  const courseId = parseInt(body.courseId, 10);

  if (!studentId || !name || !uploadPassword) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  let okPassword;
  if (courseId) {
    const settings = await getCourseSettings(env.DB, courseId);
    okPassword = uploadPassword === settings.upload_password;
  } else {
    okPassword = await requireUploadAuth(uploadPassword, env.DB);
  }

  if (!okPassword) {
    return json({ ok: false, error: "wrong_password" }, 401);
  }

  if (courseId) {
    await env.DB.prepare(
      `INSERT INTO students (student_id, name, course_id) VALUES (?, ?, ?)
       ON CONFLICT(course_id, student_id) DO UPDATE SET name = excluded.name`
    )
      .bind(studentId.trim(), name.trim(), courseId)
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO students (student_id, name) VALUES (?, ?)
       ON CONFLICT(course_id, student_id) DO UPDATE SET name = excluded.name`
    )
      .bind(studentId.trim(), name.trim())
      .run();
  }

  return json({ ok: true, studentId: studentId.trim(), name: name.trim() });
}
