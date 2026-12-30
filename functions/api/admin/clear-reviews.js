import { json, optionsResponse, requireAdmin } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Deletes ONLY peer-review records (scores & comments) for a course while
// keeping all student submissions and roster intact.
export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const body = await request.json().catch(() => ({}));
  const courseId = parseInt(body.course_id, 10);
  if (!courseId) {
    return json({ ok: false, error: "missing_course_id" }, 400);
  }

  const res = await env.DB.prepare("DELETE FROM reviews WHERE course_id = ?")
    .bind(courseId)
    .run();

  return json({
    ok: true,
    deletedReviews: (res && res.meta && res.meta.changes) || 0,
  });
}
