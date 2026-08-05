import { json, optionsResponse, getSettings } from "../_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const settings = await getSettings(env.DB);
  const { username, password } = body;
  if (
    !username ||
    !password ||
    username !== settings.admin_username ||
    password !== settings.admin_password
  ) {
    return json({ ok: false }, 401);
  }
  return json({ ok: true });
}
