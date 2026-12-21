import { json, optionsResponse } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Public showcase: anyone (no login required) can see who has uploaded a URL project.
// Unlike /api/assignments (peer review), this intentionally exposes the author's name.
// avg_stars is included only so the client can offer a "sort by rating" option.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const courseId = parseInt(url.searchParams.get("course_id"), 10);

  const query = `SELECT s.student_id, s.student_name, s.title, s.content, s.created_at,
            COALESCE(st.group_name, '') as group_name,
            AVG(r.stars) as avg_stars
     FROM submissions s
     LEFT JOIN students st ON st.course_id = s.course_id AND st.student_id = s.student_id
     LEFT JOIN reviews r ON r.submission_id = s.id
     WHERE s.type = 'url' ${courseId ? "AND s.course_id = ?" : ""}
     GROUP BY s.id
     ORDER BY s.created_at DESC`;

  const { results } = courseId
    ? await env.DB.prepare(query).bind(courseId).all()
    : await env.DB.prepare(query).all();

  const items = results.map((r) => ({
    studentId: r.student_id,
    studentName: r.student_name,
    groupName: String(r.group_name || "").trim(),
    title: r.title,
    url: r.content,
    createdAt: r.created_at,
    avgStars: r.avg_stars,
  }));

  return json({ ok: true, items });
}
