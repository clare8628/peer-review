import { json, optionsResponse, getSettings, getCourseSettings } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const studentId = String(body.studentId || "").trim();
  const starsNum = Number(body.stars);
  const comment = body.comment ? String(body.comment).trim() : null;
  let submissionId = body.submissionId ? parseInt(body.submissionId, 10) : null;

  if (!studentId || !starsNum) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }
  if (!Number.isInteger(starsNum) || starsNum < 1 || starsNum > 5) {
    return json({ ok: false, error: "invalid_stars" }, 400);
  }

  // Backward compatibility if a legacy client still sends assignmentId
  if (!submissionId && body.assignmentId) {
    const asg = await env.DB.prepare(
      "SELECT submission_id FROM assignments WHERE id = ? AND reviewer_student_id = ?"
    )
      .bind(body.assignmentId, studentId)
      .first();
    if (asg) submissionId = asg.submission_id;
  }

  if (!submissionId) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  const submission = await env.DB.prepare(
    `SELECT s.id, s.student_id, s.course_id, COALESCE(st.group_name, '') AS author_group
     FROM submissions s
     LEFT JOIN students st ON st.course_id = s.course_id AND st.student_id = s.student_id
     WHERE s.id = ?`
  )
    .bind(submissionId)
    .first();

  if (!submission) {
    return json({ ok: false, error: "submission_not_found" }, 404);
  }

  const courseId = submission.course_id;
  const settings = courseId ? await getCourseSettings(env.DB, courseId) : await getSettings(env.DB);
  if (settings.assignment_generated !== "1" && Number(settings.assignment_generated) !== 1) {
    return json({ ok: false, error: "review_closed" }, 403);
  }

  // Enforce self-exclusion.
  if (submission.student_id === studentId) {
    return json({ ok: false, error: "cannot_review_self" }, 403);
  }

  const [reviewerRes, existingRes] = await env.DB.batch([
    env.DB.prepare("SELECT group_name FROM students WHERE course_id = ? AND student_id = ?").bind(courseId, studentId),
    env.DB.prepare("SELECT submission_id FROM reviews WHERE course_id = ? AND reviewer_student_id = ?").bind(courseId, studentId),
  ]);

  const reviewerGroup = String((reviewerRes.results && reviewerRes.results[0] && reviewerRes.results[0].group_name) || "").trim();
  const authorGroup = String(submission.author_group || "").trim();

  // Enforce same-group exclusion.
  if (reviewerGroup && authorGroup && reviewerGroup === authorGroup) {
    return json({ ok: false, error: "cannot_review_own_group" }, 403);
  }

  const reviewedIds = new Set((existingRes.results || []).map((r) => r.submission_id));
  const isUpdate = reviewedIds.has(submissionId);
  const configured = Number(settings.reviews_per_student);
  if (!isUpdate && Number.isFinite(configured) && configured > 0 && reviewedIds.size >= configured) {
    return json({ ok: false, error: "review_quota_reached" }, 400);
  }

  await env.DB.prepare(
    `INSERT INTO reviews (assignment_id, submission_id, reviewer_student_id, stars, comment, course_id)
     VALUES (NULL, ?, ?, ?, ?, ?)
     ON CONFLICT(course_id, reviewer_student_id, submission_id) DO UPDATE SET
       stars = excluded.stars,
       comment = excluded.comment`
  )
    .bind(submissionId, studentId, starsNum, comment, courseId)
    .run();

  return json({ ok: true });
}
