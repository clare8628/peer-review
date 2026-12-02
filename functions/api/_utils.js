export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, x-admin-username, x-admin-password",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    },
  });
}

export function optionsResponse() {
  return json({}, 200);
}

export async function getSettings(db) {
  const { results } = await db.prepare("SELECT key, value FROM settings").all();
  const s = {};
  for (const row of results) s[row.key] = row.value;
  return s;
}

export async function getCourseSettings(db, courseId) {
  const { results } = await db.prepare("SELECT * FROM course_settings WHERE course_id = ?").bind(courseId).all();
  return results[0] || {};
}

let reviewDeadlineColumnEnsured = false;

// Best-effort guard so production never breaks if 0009_review_deadline.sql
// hasn't been manually executed on remote D1 yet. Runs at most once per isolate.
export async function ensureReviewDeadlineColumn(db) {
  if (reviewDeadlineColumnEnsured) return;
  try {
    await db.prepare("ALTER TABLE course_settings ADD COLUMN review_deadline TEXT").run();
  } catch (e) {
    // Column already exists (duplicate column name) — ignore.
  }
  reviewDeadlineColumnEnsured = true;
}

// Resolves effective peer-review open/expired status from course/global settings.
export function getReviewStatus(settings) {
  const manualOpen = settings?.assignment_generated === "1" || Number(settings?.assignment_generated) === 1;
  const raw = String(settings?.review_deadline || "").trim();
  const ms = raw ? Date.parse(raw) : NaN;
  const hasDeadline = Number.isFinite(ms);
  const expired = hasDeadline && Date.now() > ms;
  return {
    isOpen: manualOpen && !expired,
    manualOpen,
    expired,
    deadline: hasDeadline ? new Date(ms).toISOString() : "",
  };
}

export async function getCurrentCourse(db) {
  // Get the most recently created course (default current course)
  const { results } = await db.prepare(
    "SELECT c.id, c.semester_id, c.name, s.name as semester_name FROM courses c JOIN semesters s ON c.semester_id = s.id ORDER BY c.created_at DESC LIMIT 1"
  ).all();
  return results[0] || null;
}

export async function requireAdmin(request, db) {
  const username = request.headers.get("x-admin-username") || "";
  const password = request.headers.get("x-admin-password") || "";
  const settings = await getSettings(db);
  if (!username || !password) return false;
  if (username !== settings.admin_username || password !== settings.admin_password) {
    return false;
  }
  return true;
}

// Fisher-Yates shuffle
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Resolves a student's effective group & upload permission:
// - If the student has no group_name, OR their group has no leader in this course,
//   they are treated as ungrouped (solo) and can upload their own work.
// - If their group has a leader, only the leader or vice leader can upload/edit/delete
//   the group's work; regular members view the group submission read-only and focus on peer review.
export async function getStudentGroupRole(db, courseId, studentId) {
  if (!courseId || !studentId) {
    return {
      groupName: "",
      hasEffectiveGroup: false,
      effectiveGroup: "",
      isLeader: false,
      isVice: false,
      leaderName: "",
      leaderStudentId: "",
      canUpload: true,
    };
  }

  const st = await db
    .prepare("SELECT group_name, is_leader, is_vice FROM students WHERE course_id = ? AND student_id = ?")
    .bind(courseId, studentId)
    .first();

  const groupName = String((st && st.group_name) || "").trim();
  const isLeader = !!(st && st.is_leader);
  const isVice = !!(st && st.is_vice);

  if (!groupName) {
    return {
      groupName: "",
      hasEffectiveGroup: false,
      effectiveGroup: "",
      isLeader: false,
      isVice: false,
      leaderName: "",
      leaderStudentId: "",
      canUpload: true,
    };
  }

  const leader = await db
    .prepare(
      "SELECT student_id, name FROM students WHERE course_id = ? AND group_name = ? AND is_leader = 1 LIMIT 1"
    )
    .bind(courseId, groupName)
    .first();

  const hasEffectiveGroup = !!leader;
  return {
    groupName,
    hasEffectiveGroup,
    effectiveGroup: hasEffectiveGroup ? groupName : "",
    isLeader,
    isVice,
    leaderName: leader ? leader.name : "",
    leaderStudentId: leader ? leader.student_id : "",
    canUpload: !hasEffectiveGroup || isLeader || isVice,
  };
}
