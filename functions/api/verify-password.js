import { json, optionsResponse, requireUploadAuth } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

// Gates entry to the submission form. Deliberately doesn't touch the
// students/submissions tables — that only happens once a name and work
// are actually submitted.
export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const { studentId, uploadPassword } = body;

  if (!studentId || !uploadPassword) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  const okPassword = await requireUploadAuth(uploadPassword, env.DB);
  if (!okPassword) {
    return json({ ok: false, error: "wrong_password" }, 401);
  }

  return json({ ok: true, studentId: studentId.trim() });
}
