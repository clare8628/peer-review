import { json, optionsResponse, getSettings, getCourseSettings, shuffle, getStudentGroupRole, verifyStudentEnrolled, getReviewStatus, calcRecommendedReviews, ensureSubmissionDetailColumns } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Free-choice peer review endpoint:
// Returns all eligible submissions for the reviewer in random order,
// strictly excluding the reviewer's own submission and any submission
// authored by a member of the reviewer's own group.
export async function onRequestGet({ request, env }) {
  await ensureSubmissionDetailColumns(env.DB);
  const url = new URL(request.url);
  const studentId = (url.searchParams.get("studentId") || "").trim();
  const courseId = parseInt(url.searchParams.get("courseId"), 10);
  if (!studentId) return json({ ok: false, error: "missing_studentId" }, 400);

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
    return json({
      ok: true,
      generated: false,
      expired: reviewStatus.manualOpen && reviewStatus.expired,
      reviewDeadline: reviewStatus.deadline,
      items: [],
    });
  }

  const role = await getStudentGroupRole(env.DB, courseId, studentId);
  const reviewerGroup = role.effectiveGroup;

  const queries = courseId
    ? [
        env.DB.prepare(
          `SELECT s.id AS submission_id, s.student_id AS author_student_id, s.type, s.content, s.title, s.problem, s.features,
                  COALESCE(st.group_name, '') AS author_group
           FROM submissions s
           LEFT JOIN students st ON st.course_id = s.course_id AND st.student_id = s.student_id
           WHERE s.course_id = ?`
        ).bind(courseId),
        env.DB.prepare(
          "SELECT submission_id, stars, comment FROM reviews WHERE course_id = ? AND reviewer_student_id = ?"
        ).bind(courseId, studentId),
      ]
    : [
        env.DB.prepare(
          `SELECT s.id AS submission_id, s.student_id AS author_student_id, s.type, s.content, s.title, s.problem, s.features,
                  COALESCE(st.group_name, '') AS author_group
           FROM submissions s
           LEFT JOIN students st ON st.course_id = s.course_id AND st.student_id = s.student_id`
        ),
        env.DB.prepare(
          "SELECT submission_id, stars, comment FROM reviews WHERE reviewer_student_id = ?"
        ).bind(studentId),
      ];

  const [subsRes, reviewsRes] = await env.DB.batch(queries);
  const submissions = subsRes.results || [];
  const existingReviews = new Map();
  for (const r of reviewsRes.results || []) {
    existingReviews.set(r.submission_id, { stars: Number(r.stars) || 0, comment: r.comment || "" });
  }

  // Strictly exclude own submission AND any submission from the same group.
  const eligible = submissions.filter((s) => {
    if (s.author_student_id === studentId) return false;
    const authorGroup = String(s.author_group || "").trim();
    if (reviewerGroup && authorGroup && authorGroup === reviewerGroup) return false;
    return true;
  });

  // Randomize order for fair discovery across all submissions.
  const randomized = shuffle(eligible);

  // Anonymous: never expose author_student_id or author_group here.
  const items = randomized.map((s) => {
    const existing = existingReviews.get(s.submission_id);
    return {
      submissionId: s.submission_id,
      type: s.type,
      content: s.content,
      title: s.title,
      problem: s.problem || "",
      features: s.features || "",
      completed: !!existing,
      stars: existing ? existing.stars : 0,
      comment: existing ? existing.comment : "",
    };
  });

  const doneCount = items.filter((i) => i.completed).length;
  const configured = Number(settings.reviews_per_student);
  const dynamicDefault = calcRecommendedReviews(submissions.length);
  const targetReviews =
    Number.isFinite(configured) && configured > 0 ? configured : dynamicDefault;
  const requiredReviews = Math.min(targetReviews, items.length);

  return json({
    ok: true,
    generated: true,
    expired: false,
    reviewDeadline: reviewStatus.deadline,
    items,
    eligibleCount: items.length,
    doneCount,
    targetReviews,
    requiredReviews,
    reviewsPerStudent: requiredReviews,
  });
}
