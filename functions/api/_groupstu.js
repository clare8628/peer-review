// Integration with 學生分組系統 (groupstu) — the system of record for
// academic-year/course lists and student identity. This platform never
// stores or checks a student password itself; every login is verified
// against groupstu's own API, and the semester/course list is imported
// from groupstu rather than entered by the teacher.
const GROUPSTU_BASE = "https://groupstu.clare8628.workers.dev";

export async function fetchGroupstuCourses() {
  const res = await fetch(`${GROUPSTU_BASE}/api/state`);
  if (!res.ok) throw new Error("groupstu_unreachable");
  const data = await res.json();
  return (data.courses || [])
    .filter((c) => c.year && c.subject)
    .map((c) => ({ externalId: c.id, year: c.year, subject: c.subject }));
}

// Imports groupstu's current 學年度/課程 list into the local
// semesters/courses tables, so the existing admin + student UI (which
// already understands semesters/courses) can keep working unmodified.
// Best-effort: if groupstu is unreachable, silently keeps serving
// whatever was synced on a previous call.
export async function syncGroupstuCourses(db) {
  let remote;
  try {
    remote = await fetchGroupstuCourses();
  } catch (e) {
    return;
  }

  for (const gc of remote) {
    await db.prepare("INSERT OR IGNORE INTO semesters (name) VALUES (?)").bind(gc.year).run();
    const semester = await db.prepare("SELECT id FROM semesters WHERE name = ?").bind(gc.year).first();
    if (!semester) continue;

    await db
      .prepare(
        `INSERT INTO courses (semester_id, name, external_course_id) VALUES (?, ?, ?)
         ON CONFLICT(semester_id, name) DO UPDATE SET external_course_id = excluded.external_course_id`
      )
      .bind(semester.id, gc.subject, gc.externalId)
      .run();

    const course = await db
      .prepare("SELECT id FROM courses WHERE semester_id = ? AND name = ?")
      .bind(semester.id, gc.subject)
      .first();
    if (!course) continue;

    await db
      .prepare("INSERT INTO course_settings (course_id, id_label) VALUES (?, '學號') ON CONFLICT(course_id) DO NOTHING")
      .bind(course.id)
      .run();
  }
}

// Verifies a student's identity + password against groupstu's own
// login-student action. Returns the real studentId/name on success so
// the caller never has to trust client-supplied values.
export async function groupstuLogin(externalCourseId, account, password) {
  const res = await fetch(`${GROUPSTU_BASE}/api/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "login-student", courseId: externalCourseId, account, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || "login_failed" };
  }

  const studentId = data.session && data.session.id;
  const course = (data.courses || []).find((c) => c.id === externalCourseId);
  const student = course && course.students.find((s) => s.id === studentId);
  if (!studentId || !student) {
    return { ok: false, error: "login_failed" };
  }
  return { ok: true, studentId, name: student.name };
}
