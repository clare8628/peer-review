import { json, optionsResponse, getStudentGroupRole } from "./_utils.js";
import { groupstuLogin } from "./_groupstu.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Student login, fully delegated to 學生分組系統 (groupstu): this
// platform holds no password of its own, it just asks groupstu whether
// the account/password pair is valid for the selected course, then
// mirrors the (real, server-verified) studentId/name locally so the
// rest of the app's existing per-course student/submission flow works
// unchanged.
export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const courseId = parseInt(body.courseId, 10);
  const account = String(body.account || "").trim();
  const password = String(body.password || "").trim();

  if (!courseId || !account || !password) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  const course = await env.DB.prepare(
    "SELECT external_course_id FROM courses WHERE id = ?"
  ).bind(courseId).first();

  if (!course || !course.external_course_id) {
    return json({ ok: false, error: "course_not_linked" }, 400);
  }

  const result = await groupstuLogin(course.external_course_id, account, password);
  if (!result.ok) {
    return json({ ok: false, error: result.error || "wrong_credentials" }, 401);
  }

  await env.DB.prepare(
    `INSERT INTO students (student_id, name, course_id) VALUES (?, ?, ?)
     ON CONFLICT(course_id, student_id) DO UPDATE SET name = excluded.name`
  )
    .bind(result.studentId, result.name, courseId)
    .run();

  const role = await getStudentGroupRole(env.DB, courseId, result.studentId);

  return json({
    ok: true,
    courseId,
    studentId: result.studentId,
    name: result.name,
    role,
  });
}
