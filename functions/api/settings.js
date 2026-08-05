import { json, optionsResponse, getSettings } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ env }) {
  const settings = await getSettings(env.DB);
  return json({
    semester: settings.semester,
    course_name: settings.course_name,
    class_size: settings.class_size,
    reviews_per_student: settings.reviews_per_student,
    id_label: settings.id_label,
    course_goal: settings.course_goal,
    announcement: settings.announcement,
  });
}
