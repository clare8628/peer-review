import { json, optionsResponse } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Increments the platform-wide page view counter by one. Fire-and-forget
// from the client on each front-page load — no course scoping, this is a
// single global count across the whole platform.
export async function onRequestPost({ env }) {
  await env.DB.prepare("UPDATE page_views SET count = count + 1 WHERE id = 1").run();
  const row = await env.DB.prepare("SELECT count FROM page_views WHERE id = 1").first();
  return json({ ok: true, count: row?.count || 0 });
}
