import { json, optionsResponse, getSettings, getCourseSettings, getStudentGroupRole, verifyStudentEnrolled, getReviewStatus } from "./_utils.js";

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
  if (courseId) {
    const check = await verifyStudentEnrolled(env.DB, courseId, studentId);
    if (!check.enrolled) {
      return json(
        { ok: false, error: "not_enrolled_in_course", enrolledCourseName: check.enrolledCourseName },
        403
      );
    }
  }
  const settings = courseId ? await getCourseSettings(env.DB, courseId) : await getSettings(env.DB);
  const reviewStatus = getReviewStatus(settings);
  if (!reviewStatus.isOpen) {
    return json({ ok: false, error: reviewStatus.expired ? "review_expired" : "review_closed" }, 403);
  }

  // Enforce self-exclusion.
  if (submission.student_id === studentId) {
    return json({ ok: false, error: "cannot_review_self" }, 403);
  }

  const role = await getStudentGroupRole(env.DB, courseId, studentId);
  const reviewerGroup = role.effectiveGroup;
  const authorGroup = String(submission.author_group || "").trim();

  // Enforce same-group exclusion (only for effective groups that have a leader).
  if (reviewerGroup && authorGroup && reviewerGroup === authorGroup) {
    return json({ ok: false, error: "cannot_review_own_group" }, 403);
  }

  const existingRes = await env.DB.prepare(
    "SELECT submission_id FROM reviews WHERE course_id = ? AND reviewer_student_id = ?"
  )
    .bind(courseId, studentId)
    .all();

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

// Allows a student to withdraw one of their submitted reviews while review is open,
// freeing up a quota slot so they can vote for a different submission.
export async function onRequestDelete({ request, env }) {
  const url = new URL(request.url);
  const studentId = (url.searchParams.get("studentId") || "").trim();
  const submissionId = parseInt(url.searchParams.get("submissionId"), 10);
  const courseId = parseInt(url.searchParams.get("courseId"), 10);

  if (!studentId || !submissionId) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  const settings = courseId ? await getCourseSettings(env.DB, courseId) : await getSettings(env.DB);
  const reviewStatus = getReviewStatus(settings);
  if (!reviewStatus.isOpen) {
    return json({ ok: false, error: reviewStatus.expired ? "review_expired" : "review_closed" }, 403);
  }

  if (courseId) {
    await env.DB.prepare(
      "DELETE FROM reviews WHERE course_id = ? AND reviewer_student_id = ? AND submission_id = ?"
    )
      .bind(courseId, studentId, submissionId)
      .run();
  } else {
    await env.DB.prepare(
      "DELETE FROM reviews WHERE reviewer_student_id = ? AND submission_id = ?"
    )
      .bind(studentId, submissionId)
      .run();
  }

  return json({ ok: true });
}
