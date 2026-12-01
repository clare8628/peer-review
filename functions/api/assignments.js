import { json, optionsResponse, getSettings, getCourseSettings, shuffle } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Free-choice peer review endpoint:
// Returns all eligible submissions for the reviewer in random order,
// strictly excluding the reviewer's own submission and any submission
// authored by a member of the reviewer's own group.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const studentId = (url.searchParams.get("studentId") || "").trim();
  const courseId = parseInt(url.searchParams.get("courseId"), 10);
  if (!studentId) return json({ ok: false, error: "missing_studentId" }, 400);

  const settings = courseId ? await getCourseSettings(env.DB, courseId) : await getSettings(env.DB);
  if (settings.assignment_generated !== "1" && Number(settings.assignment_generated) !== 1) {
    return json({ ok: true, generated: false, items: [] });
  }

  const queries = courseId
    ? [
        env.DB.prepare("SELECT group_name FROM students WHERE course_id = ? AND student_id = ?").bind(courseId, studentId),
        env.DB.prepare(
          `SELECT s.id AS submission_id, s.student_id AS author_student_id, s.type, s.content, s.title,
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
        env.DB.prepare("SELECT group_name FROM students WHERE student_id = ? LIMIT 1").bind(studentId),
        env.DB.prepare(
          `SELECT s.id AS submission_id, s.student_id AS author_student_id, s.type, s.content, s.title,
                  COALESCE(st.group_name, '') AS author_group
           FROM submissions s
           LEFT JOIN students st ON st.course_id = s.course_id AND st.student_id = s.student_id`
        ),
        env.DB.prepare(
          "SELECT submission_id, stars, comment FROM reviews WHERE reviewer_student_id = ?"
        ).bind(studentId),
      ];

  const [reviewerRes, subsRes, reviewsRes] = await env.DB.batch(queries);
  const reviewerGroup = String((reviewerRes.results && reviewerRes.results[0] && reviewerRes.results[0].group_name) || "").trim();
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
      completed: !!existing,
      stars: existing ? existing.stars : 0,
      comment: existing ? existing.comment : "",
    };
  });

  const doneCount = items.filter((i) => i.completed).length;
  const configured = Number(settings.reviews_per_student);
  const requiredReviews =
    Number.isFinite(configured) && configured > 0
      ? Math.min(configured, items.length)
      : items.length;

  return json({
    ok: true,
    generated: true,
    items,
    doneCount,
    requiredReviews,
    reviewsPerStudent: requiredReviews,
  });
}
