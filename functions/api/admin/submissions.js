import { json, optionsResponse, requireAdmin } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestDelete({ request, env }) {
  if (!(await requireAdmin(request, env.DB))) return json({ ok: false }, 401);

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) return json({ ok: false, error: "missing_id" }, 400);

  await env.DB.batch([
    env.DB.prepare("DELETE FROM reviews WHERE submission_id = ?").bind(id),
    env.DB.prepare("DELETE FROM assignments WHERE submission_id = ?").bind(id),
    env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(id),
  ]);

  return json({ ok: true });
}
