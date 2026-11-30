// Integration with 學生分組系統 (groupstu) — the system of record for
// academic-year/course lists and student identity. This platform never
// stores or checks a student password itself; every login is verified
// against groupstu's own API, and the semester/course list is imported
// from groupstu rather than entered by the teacher.
const GROUPSTU_BASE = "https://groupstu.clare8628.workers.dev";
const SYNC_TTL_MS = 5 * 60 * 1000; // 5 minutes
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
// Throttled to at most once every 5 minutes (both in-memory and in D1) and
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

      const courseByKey = new Map();
      for (const c of courseRes.results || []) {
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

      // 2. Insert missing courses or update changed external_course_id only.
      const courseStmts = [];
      const newCourseKeys = [];
      for (const gc of remote) {
        const semesterId = semesterByName.get(gc.year);
        if (!semesterId) continue;
        const key = `${semesterId}::${gc.subject}`;
        const existing = courseByKey.get(key);
        if (!existing) {
          courseStmts.push(
            db
              .prepare(
                `INSERT INTO courses (semester_id, name, external_course_id) VALUES (?, ?, ?)
                 ON CONFLICT(semester_id, name) DO UPDATE SET external_course_id = excluded.external_course_id`
              )
              .bind(semesterId, gc.subject, gc.externalId)
          );
          newCourseKeys.push({ semesterId, name: gc.subject });
        } else if (existing.external_course_id !== gc.externalId) {
          courseStmts.push(
            db
              .prepare("UPDATE courses SET external_course_id = ? WHERE id = ?")
              .bind(gc.externalId, existing.id)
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
                .prepare("INSERT INTO course_settings (course_id, id_label) VALUES (?, '學號') ON CONFLICT(course_id) DO NOTHING")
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
