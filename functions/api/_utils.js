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

// Scheme 2 (High-coverage observation):
// Recommended reviews per unit = min(N - 1, max(3, ceil(N * 0.5)), 10).
export function calcRecommendedReviews(unitCount) {
  const n = Number(unitCount) || 0;
  if (n <= 1) return 1;
  return Math.min(n - 1, Math.max(3, Math.ceil(n * 0.5)), 10);
}

// Computes unit counts where each effective group (a group with a leader)
// counts as 1 unit and each ungrouped student counts as 1 individual unit.
export function computeCourseUnitStats(studentRows = [], submissions = []) {
  const effectiveGroups = new Set();
  for (const st of studentRows) {
    const g = String(st.group_name || "").trim();
    if (g && st.is_leader) effectiveGroups.add(g);
  }

  const seenStudentIds = new Set();
  const studentEffectiveGroup = new Map();
  let soloUnits = 0;

  for (const st of studentRows) {
    if (seenStudentIds.has(st.student_id)) continue;
    seenStudentIds.add(st.student_id);
    const g = String(st.group_name || "").trim();
    const effGroup = g && effectiveGroups.has(g) ? g : "";
    studentEffectiveGroup.set(st.student_id, effGroup);
    if (!effGroup) soloUnits += 1;
  }

  const submittedGroupSet = new Set();
  const submittedSoloSet = new Set();

  for (const sub of submissions) {
    if (!seenStudentIds.has(sub.student_id)) {
      seenStudentIds.add(sub.student_id);
      studentEffectiveGroup.set(sub.student_id, "");
      soloUnits += 1;
    }
    const effGroup = studentEffectiveGroup.get(sub.student_id) || "";
    if (effGroup) submittedGroupSet.add(effGroup);
    else submittedSoloSet.add(sub.student_id);
  }

  const groupUnits = effectiveGroups.size;
  const totalUnits = groupUnits + soloUnits;
  const submittedGroupUnits = submittedGroupSet.size;
  const submittedSoloUnits = submittedSoloSet.size;
  const submittedUnits = submittedGroupUnits + submittedSoloUnits;

  const basisUnits = submittedUnits >= 2 ? submittedUnits : totalUnits;
  const basisType = submittedUnits >= 2 ? "submitted" : "total";
  const recommendedReviews = calcRecommendedReviews(basisUnits);

  return {
    groupUnits,
    soloUnits,
    totalUnits,
    submittedGroupUnits,
    submittedSoloUnits,
    submittedUnits,
    basisUnits,
    basisType,
    recommendedReviews,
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

// Verifies that `studentId` actually belongs to `courseId`'s roster when the
// course is linked to groupstu (or has a populated student roster). Prevents
// cross-course leaks where a student logged into Class A opens Class B's URL
// and submits or reviews under Class B.
export async function verifyStudentEnrolled(db, courseId, studentId) {
  if (!courseId || !studentId) return { enrolled: true, enrolledCourseName: "" };
  const course = await db
    .prepare("SELECT id, external_course_id FROM courses WHERE id = ?")
    .bind(courseId)
    .first();
  if (!course) return { enrolled: false, enrolledCourseName: "" };

  const inCourse = await db
    .prepare("SELECT 1 FROM students WHERE course_id = ? AND student_id = ?")
    .bind(courseId, studentId)
    .first();
  if (inCourse) return { enrolled: true, enrolledCourseName: "" };

  // Enforce strictly whenever the course is linked to groupstu or already has a roster.
  const hasRoster =
    !!course.external_course_id ||
    !!(await db.prepare("SELECT 1 FROM students WHERE course_id = ? LIMIT 1").bind(courseId).first());
  if (!hasRoster) return { enrolled: true, enrolledCourseName: "" };

  const actual = await db
    .prepare(
      `SELECT c.name FROM students st
       JOIN courses c ON c.id = st.course_id
       WHERE st.student_id = ? LIMIT 1`
    )
    .bind(studentId)
    .first();

  return {
    enrolled: false,
    enrolledCourseName: (actual && actual.name) || "",
  };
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

let submissionDetailColumnsEnsured = false;

export async function ensureSubmissionDetailColumns(db) {
  if (submissionDetailColumnsEnsured) return;
  for (const col of ["problem", "features"]) {
    try {
      await db.prepare(`ALTER TABLE submissions ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`).run();
    } catch (e) {
      // Column already exists; ignore.
    }
  }
  submissionDetailColumnsEnsured = true;
}
