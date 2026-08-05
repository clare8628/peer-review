import { json, optionsResponse } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Public showcase: anyone (no login required) can see who has uploaded a URL project.
// Unlike /api/assignments (peer review), this intentionally exposes the author's name.
export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    `SELECT student_name, title, content, created_at
     FROM submissions
     WHERE type = 'url'
     ORDER BY created_at DESC`
  ).all();

  const items = results.map((r) => ({
    studentName: r.student_name,
    title: r.title,
    url: r.content,
    createdAt: r.created_at,
  }));

  return json({ ok: true, items });
}
