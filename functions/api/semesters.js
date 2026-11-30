import { json, optionsResponse } from "./_utils.js";
import { syncGroupstuCourses } from "./_groupstu.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  const force = new URL(request.url).searchParams.get("sync") === "1";
  await syncGroupstuCourses(env.DB, { force });
  const { results } = await env.DB.prepare(
    "SELECT id, name, created_at FROM semesters ORDER BY created_at DESC"
  ).all();
  return json({ ok: true, semesters: results });
}
