import { json, optionsResponse, getSettings, requireAdmin, shuffle } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Generates assignments only for students who don't already have any
// (safe to re-run when new students submit late).
export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const settings = await getSettings(env.DB);

  const { results: submissions } = await env.DB.prepare(
    "SELECT id, student_id FROM submissions"
  ).all();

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

  const { results: existing } = await env.DB.prepare(
    "SELECT DISTINCT reviewer_student_id FROM assignments"
  ).all();
  const alreadyAssigned = new Set(existing.map((r) => r.reviewer_student_id));

  // Track current load per submission (how many reviewers already assigned)
  const { results: loadRows } = await env.DB.prepare(
    "SELECT submission_id, COUNT(*) as cnt FROM assignments GROUP BY submission_id"
  ).all();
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
      statements.push(
        env.DB.prepare(
          "INSERT OR IGNORE INTO assignments (reviewer_student_id, submission_id) VALUES (?, ?)"
        ).bind(submitter.student_id, pick.id)
      );
      load[pick.id] = (load[pick.id] || 0) + 1;
      assignedCount++;
    }
  }

  if (statements.length) {
    await env.DB.batch(statements);
  }

  await env.DB.prepare("UPDATE settings SET value = '1' WHERE key = 'assignment_generated'").run();

  return json({ ok: true, newAssignments: assignedCount });
}
