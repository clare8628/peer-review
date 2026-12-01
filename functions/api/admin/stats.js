import { json, optionsResponse, requireAdmin } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const url = new URL(request.url);
  const courseId = parseInt(url.searchParams.get("course_id"), 10);

  // Run all queries in a single D1 batch round-trip to minimize latency and free-tier overhead.
  const queries = courseId
    ? [
        env.DB.prepare("SELECT * FROM submissions WHERE course_id = ? ORDER BY student_id ASC").bind(courseId),
        env.DB.prepare("SELECT submission_id, stars, comment, created_at FROM reviews WHERE course_id = ? ORDER BY created_at ASC").bind(courseId),
        env.DB.prepare(
          "SELECT reviewer_student_id, COUNT(*) AS total, SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) AS done FROM assignments WHERE course_id = ? GROUP BY reviewer_student_id"
        ).bind(courseId),
        env.DB.prepare(
          "SELECT student_id, name, group_name, is_leader, is_vice, created_at FROM students WHERE course_id = ? ORDER BY student_id ASC"
        ).bind(courseId),
        env.DB.prepare("SELECT external_course_id FROM courses WHERE id = ?").bind(courseId),
      ]
    : [
        env.DB.prepare("SELECT * FROM submissions ORDER BY student_id ASC"),
        env.DB.prepare("SELECT submission_id, stars, comment, created_at FROM reviews ORDER BY created_at ASC"),
        env.DB.prepare(
          "SELECT reviewer_student_id, COUNT(*) AS total, SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) AS done FROM assignments GROUP BY reviewer_student_id"
        ),
        env.DB.prepare(
          "SELECT student_id, name, group_name, is_leader, is_vice, created_at FROM students ORDER BY student_id ASC"
        ),
      ];

  const batchResults = await env.DB.batch(queries);
  const submissions = batchResults[0].results || [];
  const reviews = batchResults[1].results || [];
  const assignRows = batchResults[2].results || [];
  const studentRows = batchResults[3].results || [];
  const courseRow = courseId ? (batchResults[4].results || [])[0] : null;

  let totalAssignments = 0;
  let completedAssignments = 0;
  const assignByStudent = new Map();
  for (const row of assignRows) {
    const total = Number(row.total) || 0;
    const done = Number(row.done) || 0;
    totalAssignments += total;
    completedAssignments += done;
    assignByStudent.set(row.reviewer_student_id, { total, done });
  }

  const submittedIds = new Set(submissions.map((s) => s.student_id));

  const reviewsBySubmission = {};
  for (const r of reviews) {
    if (!reviewsBySubmission[r.submission_id]) reviewsBySubmission[r.submission_id] = [];
    reviewsBySubmission[r.submission_id].push({
      stars: r.stars,
      comment: r.comment,
      created_at: r.created_at,
    });
  }

  const studentMetaById = new Map();
  for (const st of studentRows) {
    studentMetaById.set(st.student_id, {
      groupName: st.group_name || "",
      isLeader: !!st.is_leader,
      isVice: !!st.is_vice,
    });
  }

  const items = submissions.map((s) => {
    const rv = reviewsBySubmission[s.id] || [];
    const avg = rv.length ? rv.reduce((sum, x) => sum + x.stars, 0) / rv.length : null;
    const meta = studentMetaById.get(s.student_id) || { groupName: "", isLeader: false, isVice: false };
    return {
      submissionId: s.id,
      studentId: s.student_id,
      studentName: s.student_name,
      groupName: meta.groupName,
      isLeader: meta.isLeader,
      isVice: meta.isVice,
      type: s.type,
      title: s.title,
      content: s.content,
      reviewCount: rv.length,
      avgStars: avg,
      reviews: rv,
    };
  });

  // Build unified synced student roster + group + voting eligibility status.
  const seenStudents = new Set();
  const roster = [];
  const pushRoster = (studentId, name, groupName = "", isLeader = false, isVice = false) => {
    if (seenStudents.has(studentId)) return;
    seenStudents.add(studentId);
    const submitted = submittedIds.has(studentId);
    const asg = assignByStudent.get(studentId) || { total: 0, done: 0 };
    let status = "synced";
    if (asg.total > 0 && asg.done >= asg.total) status = "done";
    else if (asg.total > 0) status = "can_vote";
    else if (submitted) status = "submitted";
    roster.push({
      studentId,
      name,
      groupName,
      isLeader: !!isLeader,
      isVice: !!isVice,
      submitted,
      assignedTotal: asg.total,
      assignedDone: asg.done,
      status,
    });
  };
  for (const st of studentRows) pushRoster(st.student_id, st.name, st.group_name || "", st.is_leader, st.is_vice);
  for (const sub of submissions) pushRoster(sub.student_id, sub.student_name);

  const groupNames = [...new Set(roster.map((r) => r.groupName).filter(Boolean))].sort((a, b) => {
    const na = parseInt((a.match(/\d+/) || [])[0] || "9999", 10);
    const nb = parseInt((b.match(/\d+/) || [])[0] || "9999", 10);
    return na !== nb ? na - nb : a.localeCompare(b, "zh-Hant");
  });

  const rosterSummary = {
    total: roster.length,
    groupCount: groupNames.length,
    submitted: roster.filter((r) => r.submitted).length,
    canVote: roster.filter((r) => r.assignedTotal > 0).length,
    done: roster.filter((r) => r.status === "done").length,
    isLinked: !!(courseRow && courseRow.external_course_id),
  };

  return json({
    ok: true,
    items,
    totalAssignments,
    completedAssignments,
    submissionCount: submissions.length,
    roster,
    rosterSummary,
  });
}
