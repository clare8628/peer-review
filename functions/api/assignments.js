import { json, optionsResponse, getSettings } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const studentId = url.searchParams.get("studentId");
  if (!studentId) return json({ ok: false, error: "missing_studentId" }, 400);

  const settings = await getSettings(env.DB);
  if (settings.assignment_generated !== "1") {
    return json({ ok: true, generated: false, items: [] });
  }

  // The self-exclusion also happens at generation time, but this filter is
  // a defensive backstop so a reviewer is never shown their own group's
  // submission even if an assignment row somehow ended up self-referential.
  const { results } = await env.DB.prepare(
    `SELECT a.id as assignment_id, a.completed, s.id as submission_id,
            s.type, s.content, s.title
     FROM assignments a
     JOIN submissions s ON s.id = a.submission_id
     WHERE a.reviewer_student_id = ? AND s.student_id != a.reviewer_student_id
     ORDER BY a.completed ASC, a.id ASC`
  )
    .bind(studentId)
    .all();

  // Anonymous: never expose author student_id / student_name here
  const items = results.map((r) => ({
    assignmentId: r.assignment_id,
    completed: !!r.completed,
    submissionId: r.submission_id,
    type: r.type,
    content: r.content,
    title: r.title,
  }));

  return json({ ok: true, generated: true, items, reviewsPerStudent: Number(settings.reviews_per_student || 4) });
}
