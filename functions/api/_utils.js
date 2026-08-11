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

export async function requireUploadAuth(uploadPassword, db) {
  const settings = await getSettings(db);
  return uploadPassword === settings.upload_password;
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
