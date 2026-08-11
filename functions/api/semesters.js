import { json, optionsResponse } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    "SELECT id, name, created_at FROM semesters ORDER BY created_at DESC"
  ).all();
  return json({ ok: true, semesters: results });
}
