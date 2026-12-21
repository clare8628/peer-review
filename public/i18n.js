const I18N = {
  zh: {
    app_title: "成果與同儕互評系統",
    step_pick_course: "選擇學年度與課程",
    pick_semester: "學年度",
    pick_course: "課程",
    confirm_btn: "確認",
    pick_course_error: "請選擇學年度與課程",
    change_course_link: "重新選擇學年度／課程",
    step_login: "學生登入",
    login_account_label: "姓名（帳號）",
    login_password_label: "學號（密碼）",
    student_id: "學號",
    student_name: "姓名",
    verify_btn: "登入",
    login_error: "姓名或學號不正確，或不在本課程修課名單中",
    step_submit: "上傳我的作品",
    type_text: "文字",
    type_url: "網址",
    title_label: "作品標題",
    title_required_error: "請填寫作品標題",
    text_label: "文字內容",
    url_label: "作品網址",
    submit_btn: "送出作業",
    resubmit_btn: "更新作業",
    submit_success: "作業已送出！",
    my_submission: "我目前的作業",
    step_review: "互評同學作業",
    review_not_ready: "老師尚未開放互評，請稍後再回來查看。",
    review_expired: "互評已截止，無法再進行評分。",
    review_progress: "互評進度",
    rate_label: "評分",
    comment_label: "留言回饋（選填）",
    submit_review_btn: "送出評分",
    update_review_btn: "更新評分",
    review_saved: "已送出評分！",
    completed_badge: "已完成",
    pending_badge: "待評分",
    anonymous_note: "為了讓大家安心互評，作者身份完全匿名。",
    logout: "登出",
    loading: "載入中...",
    teacher_login: "教師登入",
    student_login_btn: "學生登入",
    switch_course_placeholder: "選擇課程...",
    gallery_empty: "目前還沒有作品上傳，敬請期待。",
    untitled_work: "未命名作品",
    by_label: "作者：%s",
    delete_submission_btn: "刪除我的作業",
    delete_confirm: "確定要刪除你的作業嗎？此動作無法復原。",
    sort_label: "排序：",
    sort_time: "時間",
    sort_id: "學號",
    sort_group: "組別",
    sort_stars: "星等",
    group_individual_label: "個人",
    course_goal_label: "課程目標",
    announcement_label: "課程公告",
    semester_label: "學期",
    course_name_label: "課程名稱",
    submission_count_label: "目前參與課程的作品數",
    platform_total_label: "本平台服務人次",
    header_review_pending: "📝 待評 %s 份",
    header_review_done: "✅ 互評完成",
    header_review_waiting: "⏳ 等待他組作品",
    banner_review_open_title: "老師已開放互評",
    banner_review_pending_desc: "你還有 %1 份作品需要評分（已完成 %2 ／ 規定 %3 份）",
    banner_review_done_desc: "已完成全部 %1 份互評任務（已評 %2 份）",
    banner_review_waiting_desc: "目前尚無其他組別／同學的作品可評分（本課程目標需評 %1 份），請待同學上傳後再回來評分。",
    banner_review_deadline: "截止：%s",
    banner_review_cta: "🚀 前往互評",
    banner_review_cta_done: "查看／修改評分",
    open_review_workspace: "🚀 進入全螢幕互評工作台",
  },
  en: {
    app_title: "Assignment Peer Review Platform",
    step_pick_course: "Choose Academic Year & Course",
    pick_semester: "Academic Year",
    pick_course: "Course",
    confirm_btn: "Confirm",
    pick_course_error: "Please choose an academic year and course",
    change_course_link: "Change academic year / course",
    step_login: "Student Login",
    login_account_label: "Name (Account)",
    login_password_label: "Student ID (Password)",
    student_id: "Student ID",
    student_name: "Name",
    verify_btn: "Sign in",
    login_error: "Invalid name or student ID, or not enrolled in this course",
    step_submit: "Upload My Work",
    type_text: "Text",
    type_url: "URL",
    title_label: "Title",
    title_required_error: "Please enter a title for your work",
    text_label: "Text content",
    url_label: "Project URL",
    submit_btn: "Submit",
    resubmit_btn: "Update Submission",
    submit_success: "Submitted successfully!",
    my_submission: "My current submission",
    step_review: "Review Classmates' Work",
    review_not_ready: "Peer review hasn't been opened yet. Please check back later.",
    review_expired: "Peer review has closed (past deadline).",
    review_progress: "Review Progress",
    rate_label: "Rating",
    comment_label: "Comment (optional)",
    submit_review_btn: "Submit Review",
    update_review_btn: "Update Review",
    review_saved: "Review saved!",
    completed_badge: "Done",
    pending_badge: "Pending",
    anonymous_note: "Author identities are fully anonymous for honest feedback.",
    logout: "Log out",
    loading: "Loading...",
    teacher_login: "Teacher Login",
    student_login_btn: "Student Login",
    switch_course_placeholder: "Switch course...",
    gallery_empty: "No projects have been uploaded yet — check back soon.",
    untitled_work: "Untitled project",
    by_label: "By %s",
    delete_submission_btn: "Delete my submission",
    delete_confirm: "Delete your submission? This cannot be undone.",
    sort_label: "Sort by: ",
    sort_time: "Time",
    sort_id: "ID",
    sort_group: "Group",
    sort_stars: "Rating",
    group_individual_label: "Individual",
    course_goal_label: "Course Goal",
    announcement_label: "Announcements",
    semester_label: "Semester",
    course_name_label: "Course Name",
    submission_count_label: "Current Submissions",
    platform_total_label: "Platform Total Served",
    header_review_pending: "📝 %s to evaluate",
    header_review_done: "✅ Reviews Done",
    header_review_waiting: "⏳ Waiting for works",
    banner_review_open_title: "Peer Review Is Open",
    banner_review_pending_desc: "You have %1 exercise(s) left to evaluate (%2 / %3 completed)",
    banner_review_done_desc: "All %1 required evaluations completed (%2 evaluated)",
    banner_review_waiting_desc: "No classmates' submissions are available to evaluate yet (course target: %1). Please check back once others upload.",
    banner_review_deadline: "Deadline: %s",
    banner_review_cta: "🚀 Start Evaluating",
    banner_review_cta_done: "View / Edit Reviews",
    open_review_workspace: "🚀 Open Full-Screen Review Workspace",
  },
};

function getLang() {
  return localStorage.getItem("lang") || "zh";
}

function setLang(lang) {
  localStorage.setItem("lang", lang);
  applyI18n();
}

function t(key) {
  const lang = getLang();
  return (I18N[lang] && I18N[lang][key]) || I18N.zh[key] || key;
}

function applyI18n() {
  const lang = getLang();
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.getAttribute("data-i18n"));
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = t(el.getAttribute("data-i18n-placeholder"));
  });
  document.querySelectorAll(".lang-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === lang);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  applyI18n();
  document.querySelectorAll(".lang-tab").forEach((btn) => {
    btn.addEventListener("click", () => setLang(btn.dataset.lang));
  });
});
