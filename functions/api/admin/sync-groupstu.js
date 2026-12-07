import { json, optionsResponse, requireAdmin, computeCourseUnitStats } from "../_utils.js";
import { syncGroupstuCourses, syncGroupstuStudents } from "../_groupstu.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const body = await request.json().catch(() => ({}));
  const courseId = body.course_id ? parseInt(body.course_id, 10) : null;

  await syncGroupstuCourses(env.DB, { force: true });
  const roster = await syncGroupstuStudents(env.DB, env, { courseId });
  if (!roster.ok) {
    return json({ ok: false, error: roster.error }, 502);
  }

  let unitStats = null;
  if (courseId) {
    const [studentsRes, subsRes] = await env.DB.batch([
      env.DB.prepare("SELECT student_id, group_name, is_leader FROM students WHERE course_id = ?").bind(courseId),
      env.DB.prepare("SELECT student_id FROM submissions WHERE course_id = ?").bind(courseId),
    ]);
    unitStats = computeCourseUnitStats(studentsRes.results || [], subsRes.results || []);
    await env.DB.prepare(
      "UPDATE course_settings SET reviews_per_student = ?, updated_at = datetime('now') WHERE course_id = ?"
    )
      .bind(String(unitStats.recommendedReviews), courseId)
      .run();
  }

  return json({
    ok: true,
    coursesSynced: roster.coursesSynced,
    studentsSynced: roster.studentsSynced,
    unitStats,
  });
}
