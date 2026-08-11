import { json, optionsResponse, getSettings, getCourseSettings, requireAdmin, shuffle } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Generates assignments only for students who don't already have any
// (safe to re-run when new students submit late).
export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const body = await request.json().catch(() => ({}));
  const courseId = parseInt(body.course_id, 10);

  let settings = {};
  if (courseId) {
    settings = await getCourseSettings(env.DB, courseId);
  } else {
    settings = await getSettings(env.DB);
  }

  const submissionsQuery = courseId
    ? "SELECT id, student_id FROM submissions WHERE course_id = ?"
    : "SELECT id, student_id FROM submissions";

  const result = courseId
    ? await env.DB.prepare(submissionsQuery).bind(courseId).all()
    : await env.DB.prepare(submissionsQuery).all();

  const { results: submissions } = result;

  if (submissions.length < 2) {
    return json({ ok: false, error: "not_enough_submissions" }, 400);
  }

  // Teacher's manual value always wins; otherwise default to "everyone
  // reviews everyone else" (current submission count minus one).
  const configured = Number(settings.reviews_per_student);
  const N =
    Number.isFinite(configured) && configured > 0
      ? configured
      : Math.max(1, submissions.length - 1);

  const existingQuery = courseId
    ? "SELECT DISTINCT reviewer_student_id FROM assignments WHERE course_id = ?"
    : "SELECT DISTINCT reviewer_student_id FROM assignments";

  const existingResult = courseId
    ? await env.DB.prepare(existingQuery).bind(courseId).all()
    : await env.DB.prepare(existingQuery).all();

  const { results: existing } = existingResult;
  const alreadyAssigned = new Set(existing.map((r) => r.reviewer_student_id));

  // Track current load per submission (how many reviewers already assigned)
  const loadQuery = courseId
    ? "SELECT submission_id, COUNT(*) as cnt FROM assignments WHERE course_id = ? GROUP BY submission_id"
    : "SELECT submission_id, COUNT(*) as cnt FROM assignments GROUP BY submission_id";

  const loadResult = courseId
    ? await env.DB.prepare(loadQuery).bind(courseId).all()
    : await env.DB.prepare(loadQuery).all();

  const { results: loadRows } = loadResult;
  const load = {};
  for (const s of submissions) load[s.id] = 0;
  for (const row of loadRows) load[row.submission_id] = row.cnt;

  const statements = [];
  let assignedCount = 0;

  for (const submitter of submissions) {
    if (alreadyAssigned.has(submitter.student_id)) continue;

    const candidates = submissions.filter((s) => s.student_id !== submitter.student_id);
    // Sort by current load (ascending) then shuffle within same-load groups for randomness
    const sorted = shuffle(candidates).sort((a, b) => load[a.id] - load[b.id]);
    const picks = sorted.slice(0, Math.min(N, sorted.length));

    for (const pick of picks) {
      const query = courseId
        ? "INSERT OR IGNORE INTO assignments (reviewer_student_id, submission_id, course_id) VALUES (?, ?, ?)"
        : "INSERT OR IGNORE INTO assignments (reviewer_student_id, submission_id) VALUES (?, ?)";
      const stmt = courseId
        ? env.DB.prepare(query).bind(submitter.student_id, pick.id, courseId)
        : env.DB.prepare(query).bind(submitter.student_id, pick.id);
      statements.push(stmt);
      load[pick.id] = (load[pick.id] || 0) + 1;
      assignedCount++;
    }
  }

  if (statements.length) {
    await env.DB.batch(statements);
  }

  // Update course_settings if course_id provided, otherwise update global settings
  if (courseId) {
    await env.DB.prepare("UPDATE course_settings SET assignment_generated = 1 WHERE course_id = ?").bind(courseId).run();
  } else {
    await env.DB.prepare("UPDATE settings SET value = '1' WHERE key = 'assignment_generated'").run();
  }

  return json({ ok: true, newAssignments: assignedCount });
}
