import { json, optionsResponse, requireAdmin } from "../_utils.js";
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

  return json({
    ok: true,
    coursesSynced: roster.coursesSynced,
    studentsSynced: roster.studentsSynced,
  });
}
