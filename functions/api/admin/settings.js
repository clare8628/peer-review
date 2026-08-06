import { json, optionsResponse, getSettings, requireAdmin } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);
  const settings = await getSettings(env.DB);
  return json({ ok: true, settings });
}

const ALLOWED_KEYS = [
  "semester",
  "course_name",
  "class_size",
  "upload_password",
  "admin_username",
  "admin_password",
  "reviews_per_student",
  "id_label",
  "course_goal",
  "announcement",
];

// These may be intentionally cleared back to blank.
const CLEARABLE_KEYS = new Set(["course_goal", "announcement", "reviews_per_student"]);

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);
  const body = await request.json().catch(() => ({}));

  const statements = [];
  for (const key of ALLOWED_KEYS) {
    if (body[key] !== undefined && (body[key] !== "" || CLEARABLE_KEYS.has(key))) {
      statements.push(
        env.DB.prepare("UPDATE settings SET value = ? WHERE key = ?").bind(
          String(body[key]),
          key
        )
      );
    }
  }
  if (statements.length) {
    await env.DB.batch(statements);
  }
  return json({ ok: true });
}
