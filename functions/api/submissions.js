import { json, optionsResponse, getStudentGroupRole, verifyStudentEnrolled, ensureSubmissionDetailColumns } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  await ensureSubmissionDetailColumns(env.DB);
  const url = new URL(request.url);
  const studentId = url.searchParams.get("studentId");
  const courseId = parseInt(url.searchParams.get("courseId"), 10);
  if (!studentId) return json({ ok: false, error: "missing_studentId" }, 400);

  if (courseId) {
    const check = await verifyStudentEnrolled(env.DB, courseId, studentId);
    if (!check.enrolled) {
      return json(
        { ok: false, error: "not_enrolled_in_course", enrolledCourseName: check.enrolledCourseName },
        403
      );
    }
  }

  const role = await getStudentGroupRole(env.DB, courseId, studentId);

  let row = null;
  if (courseId) {
    if (role.hasEffectiveGroup && role.effectiveGroup) {
      // Effective group (leader, vice leader, or regular member): all see the single group submission.
      row = await env.DB.prepare(
        `SELECT s.* FROM submissions s
         JOIN students st ON st.course_id = s.course_id AND st.student_id = s.student_id
         WHERE s.course_id = ? AND st.group_name = ?
         ORDER BY st.is_leader DESC, s.id ASC LIMIT 1`
      )
        .bind(courseId, role.effectiveGroup)
        .first();
    } else {
      row = await env.DB.prepare("SELECT * FROM submissions WHERE student_id = ? AND course_id = ?")
        .bind(studentId, courseId)
        .first();
    }
  } else {
    row = await env.DB.prepare("SELECT * FROM submissions WHERE student_id = ?")
      .bind(studentId)
      .first();
  }

  return json({ ok: true, submission: row || null, role });
}

export async function onRequestPost({ request, env }) {
  await ensureSubmissionDetailColumns(env.DB);
  const body = await request.json().catch(() => ({}));
  const { studentId, name, content, title } = body;
  const type = body.type || "url";
  const problem = String(body.problem || "").trim();
  const features = String(body.features || "").trim();
  const courseId = parseInt(body.courseId, 10);

  if (!studentId || !name) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }
  if (!["text", "url"].includes(type)) {
    return json({ ok: false, error: "invalid_type" }, 400);
  }
  if (!title || !title.trim()) {
    return json({ ok: false, error: "missing_title" }, 400);
  }
  if (!problem) {
    return json({ ok: false, error: "missing_problem" }, 400);
  }
  if (!features) {
    return json({ ok: false, error: "missing_features" }, 400);
  }
  if (!content || !content.trim()) {
    return json({ ok: false, error: "missing_content" }, 400);
  }

  let targetStudentId = studentId;
  let targetName = name;
  if (courseId) {
    const check = await verifyStudentEnrolled(env.DB, courseId, studentId);
    if (!check.enrolled) {
      return json(
        { ok: false, error: "not_enrolled_in_course", enrolledCourseName: check.enrolledCourseName },
        403
      );
    }
    const role = await getStudentGroupRole(env.DB, courseId, studentId);
    if (!role.canUpload) {
      return json({ ok: false, error: "leader_only_upload", leaderName: role.leaderName }, 403);
    }
    // For an effective group, both leader and vice leader manage the group's single submission
    // stored under the leader's student_id so there are never duplicate group submissions.
    if (role.hasEffectiveGroup && role.leaderStudentId) {
      targetStudentId = role.leaderStudentId;
      targetName = role.leaderName || name;
    }
  }

  if (courseId) {
    await env.DB.prepare(
      `INSERT INTO submissions (student_id, student_name, type, content, title, problem, features, course_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(course_id, student_id) DO UPDATE SET
         student_name = excluded.student_name,
         type = excluded.type,
         content = excluded.content,
         title = excluded.title,
         problem = excluded.problem,
         features = excluded.features`
    )
      .bind(targetStudentId, targetName, type, content.trim(), title.trim(), problem, features, courseId)
      .run();
  } else {
    await env.DB.prepare(
      `INSERT INTO submissions (student_id, student_name, type, content, title, problem, features)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(course_id, student_id) DO UPDATE SET
         student_name = excluded.student_name,
         type = excluded.type,
         content = excluded.content,
         title = excluded.title,
         problem = excluded.problem,
         features = excluded.features`
    )
      .bind(studentId, name, type, content.trim(), title.trim(), problem, features)
      .run();
  }

  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  const url = new URL(request.url);
  const studentId = url.searchParams.get("studentId");
  const courseId = parseInt(url.searchParams.get("courseId"), 10);
  if (!studentId) return json({ ok: false, error: "missing_studentId" }, 400);

  let submission = null;
  if (courseId) {
    const check = await verifyStudentEnrolled(env.DB, courseId, studentId);
    if (!check.enrolled) {
      return json(
        { ok: false, error: "not_enrolled_in_course", enrolledCourseName: check.enrolledCourseName },
        403
      );
    }
    const role = await getStudentGroupRole(env.DB, courseId, studentId);
    if (!role.canUpload) {
      return json({ ok: false, error: "leader_only_upload", leaderName: role.leaderName }, 403);
    }
    if (role.hasEffectiveGroup && role.effectiveGroup) {
      submission = await env.DB.prepare(
        `SELECT s.id FROM submissions s
         JOIN students st ON st.course_id = s.course_id AND st.student_id = s.student_id
         WHERE s.course_id = ? AND st.group_name = ?
         ORDER BY st.is_leader DESC, s.id ASC LIMIT 1`
      )
        .bind(courseId, role.effectiveGroup)
        .first();
    } else {
      submission = await env.DB.prepare("SELECT id FROM submissions WHERE student_id = ? AND course_id = ?")
        .bind(studentId, courseId)
        .first();
    }
  } else {
    submission = await env.DB.prepare("SELECT id FROM submissions WHERE student_id = ?")
      .bind(studentId)
      .first();
  }
  if (!submission) return json({ ok: false, error: "not_found" }, 404);

  await env.DB.batch([
    env.DB.prepare("DELETE FROM reviews WHERE submission_id = ?").bind(submission.id),
    env.DB.prepare("DELETE FROM assignments WHERE submission_id = ?").bind(submission.id),
    env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(submission.id),
  ]);

  return json({ ok: true });
}
