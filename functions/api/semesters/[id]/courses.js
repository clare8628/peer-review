import { json, optionsResponse } from "../../_utils.js";
import { syncGroupstuCourses } from "../../_groupstu.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ params, env }) {
  const semesterId = parseInt(params.id, 10);
  if (!semesterId) {
    return json({ ok: false, error: "invalid_semester_id" }, 400);
  }

  await syncGroupstuCourses(env.DB);

  const { results } = await env.DB.prepare(
    "SELECT id, name, created_at FROM courses WHERE semester_id = ? ORDER BY created_at DESC"
  ).bind(semesterId).all();

  return json({ ok: true, courses: results });
}
