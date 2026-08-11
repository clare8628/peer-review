import { json, optionsResponse, requireAdmin } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false, error: "unauthorized" }, 401);

  const body = await request.json().catch(() => ({}));
  const semesterName = (body.name || "").trim();

  if (!semesterName) {
    return json({ ok: false, error: "name_required" }, 400);
  }

  try {
    const { meta } = await env.DB.prepare(
      "INSERT INTO semesters (name) VALUES (?)"
    ).bind(semesterName).run();

    return json({ ok: true, id: meta.last_row_id });
  } catch (e) {
    if (e.message.includes("UNIQUE")) {
      return json({ ok: false, error: "duplicate_name" }, 400);
    }
    throw e;
  }
}
