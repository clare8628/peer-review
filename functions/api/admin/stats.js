import { json, optionsResponse, requireAdmin, ensureReviewDeadlineColumn, getReviewStatus, computeCourseUnitStats } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const url = new URL(request.url);
  const courseId = parseInt(url.searchParams.get("course_id"), 10);

  if (courseId) {
    await ensureReviewDeadlineColumn(env.DB);
  }

  // Run all queries in a single D1 batch round-trip to minimize latency and free-tier overhead.
  const queries = courseId
    ? [
        env.DB.prepare("SELECT * FROM submissions WHERE course_id = ? ORDER BY student_id ASC").bind(courseId),
        env.DB.prepare("SELECT submission_id, reviewer_student_id, stars, comment, created_at FROM reviews WHERE course_id = ? ORDER BY created_at ASC").bind(courseId),
        env.DB.prepare(
          "SELECT student_id, name, group_name, is_leader, is_vice, created_at FROM students WHERE course_id = ? ORDER BY student_id ASC"
        ).bind(courseId),
        env.DB.prepare(
          "SELECT c.external_course_id, cs.assignment_generated, cs.reviews_per_student, cs.review_deadline FROM courses c LEFT JOIN course_settings cs ON cs.course_id = c.id WHERE c.id = ?"
        ).bind(courseId),
      ]
    : [
        env.DB.prepare("SELECT * FROM submissions ORDER BY student_id ASC"),
        env.DB.prepare("SELECT submission_id, reviewer_student_id, stars, comment, created_at FROM reviews ORDER BY created_at ASC"),
        env.DB.prepare(
          "SELECT student_id, name, group_name, is_leader, is_vice, created_at FROM students ORDER BY student_id ASC"
        ),
      ];

  const batchResults = await env.DB.batch(queries);
  const submissions = batchResults[0].results || [];
  const reviews = batchResults[1].results || [];
  const studentRows = batchResults[2].results || [];
  const courseRow = courseId ? (batchResults[3].results || [])[0] : null;

  const reviewStatus = getReviewStatus(courseRow || {});
  const reviewOpen = reviewStatus.isOpen;
  const unitStats = computeCourseUnitStats(studentRows, submissions);
  const configuredN = Number(courseRow && courseRow.reviews_per_student);
  const effectiveN =
    Number.isFinite(configuredN) && configuredN > 0
      ? configuredN
      : unitStats.recommendedReviews;

  const submittedIds = new Set(submissions.map((s) => s.student_id));
  const studentMetaById = new Map();
  for (const st of studentRows) {
    studentMetaById.set(st.student_id, {
      groupName: st.group_name || "",
      isLeader: !!st.is_leader,
      isVice: !!st.is_vice,
    });
  }

  const reviewsBySubmission = {};
  const reviewCountByReviewer = new Map();
  for (const r of reviews) {
    if (!reviewsBySubmission[r.submission_id]) reviewsBySubmission[r.submission_id] = [];
    reviewsBySubmission[r.submission_id].push({
      stars: r.stars,
      comment: r.comment,
      created_at: r.created_at,
    });
    reviewCountByReviewer.set(r.reviewer_student_id, (reviewCountByReviewer.get(r.reviewer_student_id) || 0) + 1);
  }

  // Precompute submission counts per group so each student's eligible count is O(1).
  const subsCountByGroup = new Map();
  const items = submissions.map((s) => {
    const rv = reviewsBySubmission[s.id] || [];
    const avg = rv.length ? rv.reduce((sum, x) => sum + x.stars, 0) / rv.length : null;
    const meta = studentMetaById.get(s.student_id) || { groupName: "", isLeader: false, isVice: false };
    if (meta.groupName) {
      subsCountByGroup.set(meta.groupName, (subsCountByGroup.get(meta.groupName) || 0) + 1);
    }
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

  // Build unified synced student roster + group + free-choice voting status.
  const seenStudents = new Set();
  const roster = [];
  let totalTargetReviews = 0;
  let completedReviews = 0;

  const pushRoster = (studentId, name, groupName = "", isLeader = false, isVice = false) => {
    if (seenStudents.has(studentId)) return;
    seenStudents.add(studentId);
    const submitted = submittedIds.has(studentId);
    const grp = String(groupName || "").trim();
    const excludedCount = grp
      ? (subsCountByGroup.get(grp) || 0)
      : (submitted ? 1 : 0);
    const eligibleCount = Math.max(0, submissions.length - excludedCount);
    const targetCount =
      reviewOpen && eligibleCount > 0
        ? Math.min(effectiveN, eligibleCount)
        : 0;
    const doneCount = reviewCountByReviewer.get(studentId) || 0;

    if (targetCount > 0) {
      totalTargetReviews += targetCount;
      completedReviews += Math.min(doneCount, targetCount);
    }

    let status = "synced";
    if (targetCount > 0 && doneCount >= targetCount) status = "done";
    else if (reviewOpen && targetCount > 0) status = "can_vote";
    else if (submitted) status = "submitted";

    roster.push({
      studentId,
      name,
      groupName: grp,
      isLeader: !!isLeader,
      isVice: !!isVice,
      submitted,
      assignedTotal: targetCount,
      assignedDone: doneCount,
      status,
    });
  };

  for (const st of studentRows) pushRoster(st.student_id, st.name, st.group_name || "", st.is_leader, st.is_vice);
  for (const sub of submissions) pushRoster(sub.student_id, sub.student_name);

  const groupNames = [...new Set(roster.map((r) => r.groupName).filter(Boolean))];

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
    reviewOpen,
    reviewManualOpen: reviewStatus.manualOpen,
    reviewExpired: reviewStatus.expired,
    reviewDeadline: reviewStatus.deadline,
    unitStats,
    totalAssignments: totalTargetReviews,
    completedAssignments: completedReviews,
    submissionCount: submissions.length,
    roster,
    rosterSummary,
  });
}
