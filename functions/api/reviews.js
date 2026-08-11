import { json, optionsResponse } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { assignmentId, studentId, stars, comment } = body;

  if (!assignmentId || !studentId || !stars) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }
  const starsNum = Number(stars);
  if (!Number.isInteger(starsNum) || starsNum < 1 || starsNum > 5) {
    return json({ ok: false, error: "invalid_stars" }, 400);
  }

  const assignment = await env.DB.prepare(
    "SELECT * FROM assignments WHERE id = ? AND reviewer_student_id = ?"
  )
    .bind(assignmentId, studentId)
    .first();

  if (!assignment) {
    return json({ ok: false, error: "assignment_not_found" }, 404);
  }

  await env.DB.prepare(
    `INSERT INTO reviews (assignment_id, submission_id, reviewer_student_id, stars, comment, course_id)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(assignment_id) DO UPDATE SET
       stars = excluded.stars,
       comment = excluded.comment`
  )
    .bind(assignmentId, assignment.submission_id, studentId, starsNum, comment || null, assignment.course_id)
    .run();

  await env.DB.prepare("UPDATE assignments SET completed = 1 WHERE id = ?")
    .bind(assignmentId)
    .run();

  return json({ ok: true });
}
