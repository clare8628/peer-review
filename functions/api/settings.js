import { json, optionsResponse, getSettings, getCourseSettings, getReviewStatus } from "./_utils.js";

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const courseId = parseInt(url.searchParams.get("course_id"), 10);

  let settings;
  let semester = "";
  let courseTitle = "";

  if (courseId) {
    // Get course-specific settings
    settings = await getCourseSettings(env.DB, courseId);

    // Get course name and semester name
    const courseData = await env.DB.prepare(
      "SELECT c.name AS course_name, s.name AS semester_name FROM courses c LEFT JOIN semesters s ON c.semester_id = s.id WHERE c.id = ?"
    ).bind(courseId).first();

    semester = courseData?.semester_name || "";
    courseTitle = courseData?.course_name || "";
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

  // Platform-wide page view count, regardless of which course this
  // request is for — incremented separately via POST /api/track-view.
  const viewsRow = await env.DB.prepare("SELECT count FROM page_views WHERE id = 1").first();

  // Lightweight course list for the header course-switcher dropdown (avoids an extra Worker request).
  const { results: courses } = await env.DB.prepare(
    `SELECT c.id, c.name, s.name AS semester_name
     FROM courses c
     JOIN semesters s ON c.semester_id = s.id
     ORDER BY s.created_at DESC, c.created_at DESC`
  ).all();

  const reviewStatus = getReviewStatus(settings);

  return json({
    semester: semester || settings.semester,
    course_name: courseTitle || settings.course_name || "",
    class_size: settings.class_size,
    reviews_per_student: settings.reviews_per_student,
    id_label: settings.id_label,
    course_goal: settings.course_goal,
    announcement: settings.announcement,
    review_open: reviewStatus.isOpen,
    review_deadline: reviewStatus.deadline,
    submission_count: countRow?.count || 0,
    platform_total_count: viewsRow?.count || 0,
    courses: courses || [],
  });
}
