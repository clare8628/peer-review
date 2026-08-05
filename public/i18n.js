const I18N = {
  zh: {
    app_title: "作業同儕互評平台",
    step_login: "① 驗證身份",
    upload_password: "上傳密碼",
    student_id: "學號",
    student_name: "姓名",
    login_btn: "驗證並進入",
    login_error: "密碼錯誤或欄位未填寫",
    step_submit: "② 上傳我的作業",
    type_text: "文字",
    type_url: "網址",
    title_label: "作品標題（選填）",
    text_label: "文字內容",
    url_label: "作品網址",
    submit_btn: "送出作業",
    resubmit_btn: "更新作業",
    submit_success: "作業已送出！",
    my_submission: "我目前的作業",
    step_review: "③ 互評同學作業",
    review_not_ready: "老師尚未開放互評，請稍後再回來查看。",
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
    gallery_title: "作品展示",
    gallery_subtitle: "目前所有同學上傳的網址作品，歡迎互相參觀。",
    gallery_empty: "目前還沒有作品上傳，敬請期待。",
    untitled_work: "未命名作品",
    by_label: "作者：%s",
    delete_submission_btn: "刪除我的作業",
    delete_confirm: "確定要刪除你的作業嗎？此動作無法復原。",
  },
  en: {
    app_title: "Assignment Peer Review Platform",
    step_login: "① Verify Identity",
    upload_password: "Upload Password",
    student_id: "Student ID",
    student_name: "Name",
    login_btn: "Verify & Continue",
    login_error: "Wrong password or missing fields",
    step_submit: "② Upload My Work",
    type_text: "Text",
    type_url: "URL",
    title_label: "Title (optional)",
    text_label: "Text content",
    url_label: "Project URL",
    submit_btn: "Submit",
    resubmit_btn: "Update Submission",
    submit_success: "Submitted successfully!",
    my_submission: "My current submission",
    step_review: "③ Review Classmates' Work",
    review_not_ready: "Peer review hasn't been opened yet. Please check back later.",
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
    gallery_title: "Project Gallery",
    gallery_subtitle: "Browse the URL projects your classmates have submitted so far.",
    gallery_empty: "No projects have been uploaded yet — check back soon.",
    untitled_work: "Untitled project",
    by_label: "By %s",
    delete_submission_btn: "Delete my submission",
    delete_confirm: "Delete your submission? This cannot be undone.",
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
  const toggle = document.getElementById("langToggle");
  if (toggle) toggle.textContent = lang === "zh" ? "EN" : "中文";
}

document.addEventListener("DOMContentLoaded", () => {
  applyI18n();
  const toggle = document.getElementById("langToggle");
  if (toggle) {
    toggle.addEventListener("click", () => {
      setLang(getLang() === "zh" ? "en" : "zh");
    });
  }
});
