import { json, optionsResponse, getSettings, getCourseSettings } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const courseId = parseInt(url.searchParams.get("course_id"), 10);

  let settings;
  let semester = "";

  if (courseId) {
    // Get course-specific settings
    settings = await getCourseSettings(env.DB, courseId);

    // Get semester name
    const courseData = await env.DB.prepare(
      "SELECT c.semester_id, s.name FROM courses c LEFT JOIN semesters s ON c.semester_id = s.id WHERE c.id = ?"
    ).bind(courseId).first();

    semester = courseData?.name || "";
  } else {
    // Get global settings
    settings = await getSettings(env.DB);
  }

  const countQuery = courseId
    ? "SELECT COUNT(*) as count FROM submissions WHERE course_id = ?"
    : "SELECT COUNT(*) as count FROM submissions";
  const countRow = courseId
    ? await env.DB.prepare(countQuery).bind(courseId).first()
    : await env.DB.prepare(countQuery).first();

  // Platform-wide total, regardless of which course this request is for —
  // each submissions row is one student's participation in one course.
  const totalRow = await env.DB.prepare("SELECT COUNT(*) as count FROM submissions").first();

  return json({
    semester: semester || settings.semester,
    course_name: settings.course_name,
    class_size: settings.class_size,
    reviews_per_student: settings.reviews_per_student,
    id_label: settings.id_label,
    course_goal: settings.course_goal,
    announcement: settings.announcement,
    submission_count: countRow?.count || 0,
    platform_total_count: totalRow?.count || 0,
  });
}
