import { json, optionsResponse, requireAdmin } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const url = new URL(request.url);
  const courseId = parseInt(url.searchParams.get("course_id"), 10);

  const submissions = courseId
    ? (await env.DB.prepare("SELECT * FROM submissions WHERE course_id = ? ORDER BY student_id ASC").bind(courseId).all()).results
    : (await env.DB.prepare("SELECT * FROM submissions ORDER BY student_id ASC").all()).results;

  const reviews = courseId
    ? (await env.DB.prepare("SELECT * FROM reviews WHERE course_id = ? ORDER BY created_at ASC").bind(courseId).all()).results
    : (await env.DB.prepare("SELECT * FROM reviews ORDER BY created_at ASC").all()).results;

  const totals = courseId
    ? (await env.DB.prepare("SELECT COUNT(*) as total FROM assignments WHERE course_id = ?").bind(courseId).all()).results
    : (await env.DB.prepare("SELECT COUNT(*) as total FROM assignments").all()).results;

  const doneRows = courseId
    ? (await env.DB.prepare("SELECT COUNT(*) as done FROM assignments WHERE course_id = ? AND completed = 1").bind(courseId).all()).results
    : (await env.DB.prepare("SELECT COUNT(*) as done FROM assignments WHERE completed = 1").all()).results;

  const reviewsBySubmission = {};
  for (const r of reviews) {
    if (!reviewsBySubmission[r.submission_id]) reviewsBySubmission[r.submission_id] = [];
    reviewsBySubmission[r.submission_id].push({
      stars: r.stars,
      comment: r.comment,
      created_at: r.created_at,
    });
  }

  const items = submissions.map((s) => {
    const rv = reviewsBySubmission[s.id] || [];
    const avg = rv.length ? rv.reduce((sum, x) => sum + x.stars, 0) / rv.length : null;
    return {
      submissionId: s.id,
      studentId: s.student_id,
      studentName: s.student_name,
      type: s.type,
      title: s.title,
      content: s.content,
      reviewCount: rv.length,
      avgStars: avg,
      reviews: rv,
    };
  });

  return json({
    ok: true,
    items,
    totalAssignments: totals[0]?.total || 0,
    completedAssignments: doneRows[0]?.done || 0,
    submissionCount: submissions.length,
  });
}
