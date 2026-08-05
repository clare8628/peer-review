import { json, optionsResponse } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Public showcase: anyone (no login required) can see who has uploaded a URL project.
// Unlike /api/assignments (peer review), this intentionally exposes the author's name.
// avg_stars is included only so the client can offer a "sort by rating" option.
export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    `SELECT s.student_id, s.student_name, s.title, s.content, s.created_at,
            AVG(r.stars) as avg_stars
     FROM submissions s
     LEFT JOIN reviews r ON r.submission_id = s.id
     WHERE s.type = 'url'
     GROUP BY s.id
     ORDER BY s.created_at DESC`
  ).all();

  const items = results.map((r) => ({
    studentId: r.student_id,
    studentName: r.student_name,
    title: r.title,
    url: r.content,
    createdAt: r.created_at,
    avgStars: r.avg_stars,
  }));

  return json({ ok: true, items });
}
