// Integration with 學生分組系統 (groupstu) — the system of record for
// academic-year/course lists and student identity. This platform never
// stores or checks a student password itself; every login is verified
// against groupstu's own API, and the semester/course list is imported
// from groupstu rather than entered by the teacher.
const GROUPSTU_BASE = "https://groupstu.clare8628.workers.dev";
const SYNC_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SYNC_SETTING_KEY = "groupstu_last_synced_at";

// Per-isolate throttle + in-flight deduplication so concurrent requests don't
// stampede groupstu or D1.
let lastSyncAt = 0;
let inFlightSync = null;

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
// Throttled to at most once every 24 hours (both in-memory and in D1) and
// skips writes for semesters/courses that are already up to date.
// Best-effort: if groupstu is unreachable, silently keeps serving
// whatever was synced on a previous call.
export async function syncGroupstuCourses(db, { force = false } = {}) {
  const now = Date.now();
  if (!force && now - lastSyncAt < SYNC_TTL_MS) {
    return;
  }
  if (inFlightSync) {
    return inFlightSync;
  }

  inFlightSync = (async () => {
    try {
      if (!force) {
        const row = await db
          .prepare("SELECT value FROM settings WHERE key = ?")
          .bind(SYNC_SETTING_KEY)
          .first();
        const dbLastSync = Number(row?.value || 0);
        if (dbLastSync && now - dbLastSync < SYNC_TTL_MS) {
          lastSyncAt = dbLastSync;
          return;
        }
      }

      let remote;
      try {
        remote = await fetchGroupstuCourses();
      } catch (e) {
        return;
      }

      // Load existing semesters & courses in 2 reads so we only write actual diffs.
      const [semRes, courseRes] = await db.batch([
        db.prepare("SELECT id, name FROM semesters"),
        db.prepare("SELECT id, semester_id, name, external_course_id FROM courses"),
      ]);

      const semesterByName = new Map();
      for (const s of semRes.results || []) {
        semesterByName.set(s.name, s.id);
      }

      const courseByExternalId = new Map();
      const courseById = new Map();
      const courseByKey = new Map();
      for (const c of courseRes.results || []) {
        if (c.external_course_id) courseByExternalId.set(String(c.external_course_id), c);
        courseById.set(Number(c.id), c);
        courseByKey.set(`${c.semester_id}::${c.name}`, c);
      }

      // 1. Insert only missing semesters.
      const missingYears = [...new Set(remote.map((gc) => gc.year).filter((y) => !semesterByName.has(y)))];
      if (missingYears.length > 0) {
        await db.batch(
          missingYears.map((y) => db.prepare("INSERT OR IGNORE INTO semesters (name) VALUES (?)").bind(y))
        );
        const refreshed = await db.prepare("SELECT id, name FROM semesters").all();
        for (const s of refreshed.results || []) {
          semesterByName.set(s.name, s.id);
        }
      }

      // 2. Insert missing courses (preserving groupstu's numeric course ID) or update changed fields.
      const courseStmts = [];
      const newCourseKeys = [];
      for (const gc of remote) {
        const semesterId = semesterByName.get(gc.year);
        if (!semesterId) continue;
        const extId = String(gc.externalId);
        const numericId = /^\d+$/.test(extId) ? parseInt(extId, 10) : null;
        const key = `${semesterId}::${gc.subject}`;
        const existing =
          courseByExternalId.get(extId) ||
          (numericId && courseById.get(numericId)?.external_course_id === extId ? courseById.get(numericId) : null) ||
          courseByKey.get(key);

        if (!existing) {
          if (numericId && !courseById.has(numericId)) {
            courseStmts.push(
              db
                .prepare(
                  `INSERT INTO courses (id, semester_id, name, external_course_id) VALUES (?, ?, ?, ?)
                   ON CONFLICT(semester_id, name) DO UPDATE SET external_course_id = excluded.external_course_id`
                )
                .bind(numericId, semesterId, gc.subject, extId)
            );
          } else {
            courseStmts.push(
              db
                .prepare(
                  `INSERT INTO courses (semester_id, name, external_course_id) VALUES (?, ?, ?)
                   ON CONFLICT(semester_id, name) DO UPDATE SET external_course_id = excluded.external_course_id`
                )
                .bind(semesterId, gc.subject, extId)
            );
          }
          newCourseKeys.push({ semesterId, name: gc.subject });
        } else if (
          existing.semester_id !== semesterId ||
          existing.name !== gc.subject ||
          existing.external_course_id !== extId
        ) {
          courseStmts.push(
            db
              .prepare("UPDATE courses SET semester_id = ?, name = ?, external_course_id = ? WHERE id = ?")
              .bind(semesterId, gc.subject, extId, existing.id)
          );
          courseStmts.push(
            db
              .prepare("UPDATE course_settings SET course_name = NULL WHERE course_id = ?")
              .bind(existing.id)
          );
        }
      }

      if (courseStmts.length > 0) {
        await db.batch(courseStmts);
      }

      // 3. Seed course_settings only for newly inserted courses.
      if (newCourseKeys.length > 0) {
        const refreshedCourses = await db.prepare("SELECT id, semester_id, name FROM courses").all();
        const refreshedByKey = new Map();
        for (const c of refreshedCourses.results || []) {
          refreshedByKey.set(`${c.semester_id}::${c.name}`, c.id);
        }
        const settingsStmts = [];
        for (const { semesterId, name } of newCourseKeys) {
          const courseId = refreshedByKey.get(`${semesterId}::${name}`);
          if (courseId) {
            settingsStmts.push(
              db
                .prepare("INSERT INTO course_settings (course_id, id_label, reviews_per_student) VALUES (?, '學號', '3') ON CONFLICT(course_id) DO NOTHING")
                .bind(courseId)
            );
          }
        }
        if (settingsStmts.length > 0) {
          await db.batch(settingsStmts);
        }
      }

      const syncedAt = Date.now();
      await db
        .prepare(
          "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        )
        .bind(SYNC_SETTING_KEY, String(syncedAt))
        .run();
      lastSyncAt = syncedAt;
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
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

// Fetches the unmasked student roster for linked courses from groupstu's
// protected internal endpoint and upserts them into local `students` +
// updates `course_settings.class_size`. Passwords are never copied; login
// remains delegated to groupstuLogin().
export async function syncGroupstuStudents(db, env, { courseId = null } = {}) {
  const secret = env && env.GROUPSTU_SYNC_SECRET;
  if (!secret) {
    return { ok: false, error: "sync_secret_not_configured" };
  }

  const linkedQuery = courseId
    ? db.prepare("SELECT id, external_course_id FROM courses WHERE id = ? AND external_course_id IS NOT NULL").bind(courseId)
    : db.prepare("SELECT id, external_course_id FROM courses WHERE external_course_id IS NOT NULL");
  const { results: linkedCourses } = await linkedQuery.all();
  if (!linkedCourses || linkedCourses.length === 0) {
    return { ok: true, coursesSynced: 0, studentsSynced: 0 };
  }

  const singleExtId = courseId && linkedCourses.length === 1 ? linkedCourses[0].external_course_id : null;
  const endpoint = singleExtId
    ? `${GROUPSTU_BASE}/api/internal/students?courseId=${encodeURIComponent(singleExtId)}`
    : `${GROUPSTU_BASE}/api/internal/students`;

  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  if (!res.ok) {
    return { ok: false, error: `groupstu_sync_http_${res.status}` };
  }
  const data = await res.json().catch(() => ({}));
  if (!data.ok || !Array.isArray(data.courses)) {
    return { ok: false, error: "groupstu_sync_invalid_response" };
  }

  const remoteById = new Map();
  for (const rc of data.courses) {
    remoteById.set(String(rc.id), rc);
    if (rc.shortId != null) remoteById.set(String(rc.shortId), rc);
  }

  let coursesSynced = 0;
  let studentsSynced = 0;

  for (const local of linkedCourses) {
    const rc = remoteById.get(String(local.external_course_id));
    if (!rc || !Array.isArray(rc.students)) continue;

    const stmts = rc.students
      .filter((s) => s && s.id && s.name)
      .map((s) =>
        db
          .prepare(
            `INSERT INTO students (student_id, name, course_id, group_name, is_leader, is_vice) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(course_id, student_id) DO UPDATE SET
               name = excluded.name,
               group_name = excluded.group_name,
               is_leader = excluded.is_leader,
               is_vice = excluded.is_vice`
          )
          .bind(
            String(s.id).trim(),
            String(s.name).trim(),
            local.id,
            String(s.groupName || "").trim(),
            s.isLeader ? 1 : 0,
            s.isVice ? 1 : 0
          )
      );

    // Batch in chunks of 50 to stay well within D1 batch limits.
    for (let i = 0; i < stmts.length; i += 50) {
      await db.batch(stmts.slice(i, i + 50));
    }

    await db
      .prepare("UPDATE course_settings SET class_size = ?, updated_at = datetime('now') WHERE course_id = ?")
      .bind(String(stmts.length), local.id)
      .run();

    coursesSynced += 1;
    studentsSynced += stmts.length;
  }

  return { ok: true, coursesSynced, studentsSynced };
}
