const API = "/api";
let session = JSON.parse(localStorage.getItem("session") || "null");
let currentType = "url";

const $ = (id) => document.getElementById(id);

// Resolves which course this page instance belongs to. The course link a
// teacher shares carries ?course=<id> in the URL — that's the source of
// truth for real students. It's cached in localStorage so a page reload
// (or a bookmarked link without the param) keeps working within the same
// browser/course.
function getUrlCourseId() {
  return new URLSearchParams(location.search).get("course") || null;
}

function getCourseId() {
  return getUrlCourseId() || localStorage.getItem("currentCourseId") || null;
}

// Indices line up between zh/en so a language switch re-renders the same
// quote in the other language instead of jumping to a different one.
const QUOTES = {
  zh: [
    "偉大的作品源自於一次次的修改。",
    "創意不是靈光一閃，而是持續累積的結果。",
    "先完成，再完美。",
    "每一次分享都是成長的開始。",
    "做中學，錯中改。",
    "你的作品，值得被看見。",
    "行動勝過完美的計畫。",
    "今天的練習，是明天的實力。",
    "河流因為繞過石頭，才找到了海。",
    "種一棵樹最好的時間是十年前，其次是現在。",
    "凡是能被想像的，終將能被實現。",
    "不是因為看見希望才堅持，是堅持了才看見希望。",
    "慢慢來，比較快。",
    "真正的學習，發生在舒適圈之外。",
    "作品是思考留下的痕跡。",
  ],
  en: [
    "Great work comes from revision after revision.",
    "Creativity is accumulation, not a flash of luck.",
    "Done is better than perfect.",
    "Every share is the start of growth.",
    "Learn by doing, improve by failing.",
    "Your work deserves to be seen.",
    "Action beats the perfect plan.",
    "Today's practice is tomorrow's skill.",
    "A river finds the sea by bending around every stone.",
    "The best time to plant a tree was ten years ago; the next best time is now.",
    "Whatever can be imagined can eventually be built.",
    "It's not hope that keeps you going — it's going that reveals the hope.",
    "Slow is smooth, and smooth is fast.",
    "Real learning happens just outside the comfort zone.",
    "A body of work is the visible trace of thought.",
  ],
};

let quoteIndex = null;

// Always shows the Chinese quote with its English translation beneath it,
// regardless of the site's language toggle — picked fresh on every load.
function pickQuote() {
  if (quoteIndex === null) quoteIndex = Math.floor(Math.random() * QUOTES.zh.length);
  $("quoteTextZh").textContent = QUOTES.zh[quoteIndex];
  $("quoteTextEn").textContent = QUOTES.en[quoteIndex];
}

let idLabelText = null;

function applyIdLabel() {
  // Login form labels are fixed to match groupstu (姓名（帳號） / 學號（密碼）).
}

function applySortIdLabel() {
  const sortIdBtn = document.querySelector('[data-sort="id"]');
  if (sortIdBtn) {
    sortIdBtn.textContent = idLabelText || t("sort_id");
  }
}

document.querySelectorAll(".lang-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    // i18n.js's own click handler (registered on DOMContentLoaded, so it
    // runs after this one) calls setLang() — defer to the next tick so
    // getLang() below already reflects the new language.
    setTimeout(() => {
      applyIdLabel();
      applySortIdLabel();
      updateAuthButtonLabel();
      renderStudentReviewStatus(lastAssignmentsData);
    }, 0);
  });
});

function renderHeaderCourseSwitcher(courses, activeCourseId) {
  const select = $("headerCourseSelect");
  if (!select) return;
  if (!Array.isArray(courses) || courses.length === 0) {
    select.classList.add("hidden");
    return;
  }

  select.innerHTML = "";
  const activeStr = activeCourseId ? String(activeCourseId) : "";
  const hasMatch = courses.some((c) => String(c.id) === activeStr);

  if (!hasMatch) {
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = t("switch_course_placeholder");
    placeholder.disabled = true;
    placeholder.selected = true;
    select.appendChild(placeholder);
  }

  const bySemester = new Map();
  courses.forEach((c) => {
    const sem = c.semester_name || "—";
    if (!bySemester.has(sem)) bySemester.set(sem, []);
    bySemester.get(sem).push(c);
  });

  bySemester.forEach((items, semName) => {
    const group = document.createElement("optgroup");
    group.label = semName;
    items.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = String(c.id);
      opt.textContent = c.name;
      if (String(c.id) === activeStr) opt.selected = true;
      group.appendChild(opt);
    });
    select.appendChild(group);
  });

  select.classList.remove("hidden");
}

async function switchToCourse(newCourseId, { pushUrl = true } = {}) {
  if (!newCourseId) return;
  const currentId = getCourseId();
  if (String(currentId) === String(newCourseId)) return;

  if (session) {
    doLogout();
  }
  localStorage.setItem("currentCourseId", String(newCourseId));
  if (pushUrl) {
    const url = new URL(location.href);
    url.searchParams.set("course", String(newCourseId));
    history.pushState(null, "", url.pathname + url.search);
  }
  await loadCourseInfo();
  await loadGallery();
}

const headerCourseSelectEl = $("headerCourseSelect");
if (headerCourseSelectEl) {
  headerCourseSelectEl.addEventListener("change", async (e) => {
    await switchToCourse(e.target.value, { pushUrl: true });
  });
}

window.addEventListener("popstate", async () => {
  const urlCourseId = getUrlCourseId();
  if (urlCourseId) {
    localStorage.setItem("currentCourseId", urlCourseId);
  }
  if (session) {
    doLogout();
  }
  await loadCourseInfo();
  await loadGallery();
});

async function loadCourseInfo() {
  try {
    const courseId = getCourseId();
    const url = courseId ? `${API}/settings?course_id=${courseId}` : `${API}/settings`;
    const res = await fetch(url);
    const data = await res.json();
    idLabelText = data.id_label && data.id_label.trim() ? data.id_label.trim() : null;
    applyIdLabel();
    applySortIdLabel();
    $("courseSemesterText").textContent = data.semester || "—";
    $("courseNameText").textContent = data.course_name || "—";
    $("courseGoalText").textContent = data.course_goal || "—";
    $("announcementText").textContent = data.announcement || "—";
    $("courseSubmissionCountText").textContent = data.submission_count ?? 0;
    $("platformTotalCountText").textContent = data.platform_total_count ?? 0;
    renderHeaderCourseSwitcher(data.courses, courseId);
  } catch (e) {
    /* non-fatal */
  }
}

// ---------- Auth modal ----------
function updateAuthButtonLabel() {
  const loggedIn = !!(session && session.name);
  $("authButton").textContent = loggedIn ? session.name : t("student_login_btn");
  $("headerLogoutBtn").classList.toggle("hidden", !loggedIn);
}

function doLogout() {
  session = null;
  lastAssignmentsData = null;
  localStorage.removeItem("session");
  $("studentId").value = "";
  $("uploadPassword").value = "";
  updateAuthButtonLabel();
  renderStudentReviewStatus(null);
  closeModal();
}

function showCourseStep() {
  $("courseStep").classList.remove("hidden");
  $("passwordStep").classList.add("hidden");
  $("submitStep").classList.add("hidden");
  loadSemesterOptions();
}

function showPasswordStep() {
  $("courseStep").classList.add("hidden");
  $("passwordStep").classList.remove("hidden");
  $("submitStep").classList.add("hidden");
}

async function showSubmitStep() {
  $("courseStep").classList.add("hidden");
  $("passwordStep").classList.add("hidden");
  $("submitStep").classList.remove("hidden");
  $("sessionIdText").textContent = `${idLabelText || t("student_id")}：${session.studentId}`;
  $("studentName").value = session.name || "";
  await loadMySubmission();
  await loadAssignments();
}

function formatEnrollmentError(data) {
  const actual = data && data.enrolledCourseName ? `（你的修課班級為「${data.enrolledCourseName}」）` : "";
  return `你不在本課程修課名單中${actual}，請切換至正確班級後再登入操作。`;
}

function ensureSessionMatchesCourse() {
  if (!session || session.isSimulation) return;
  const currentCourseId = getCourseId();
  if (!currentCourseId || !session.courseId || String(session.courseId) !== String(currentCourseId)) {
    session = null;
    lastAssignmentsData = null;
    localStorage.removeItem("session");
    updateAuthButtonLabel();
    renderStudentReviewStatus(null);
  }
}

function openModal() {
  ensureSessionMatchesCourse();
  $("authModalOverlay").classList.remove("hidden");
  if (session && session.studentId) {
    showSubmitStep();
  } else if (getCourseId()) {
    showPasswordStep();
  } else {
    showCourseStep();
  }
}

// ---------- Step 0: pick semester + course (imported from 學生分組系統) ----------
async function loadSemesterOptions() {
  $("courseStepError").classList.add("hidden");
  try {
    const res = await fetch(`${API}/semesters`);
    const data = await res.json();
    const sel = $("pickSemesterSelect");
    sel.innerHTML = "";
    (data.semesters || []).forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.name;
      sel.appendChild(opt);
    });
    if (sel.options.length) {
      await loadCourseOptionsFor(sel.value);
    } else {
      $("pickCourseSelect").innerHTML = "";
    }
  } catch (e) {
    $("courseStepError").textContent = t("pick_course_error");
    $("courseStepError").classList.remove("hidden");
  }
}

async function loadCourseOptionsFor(semesterId) {
  const sel = $("pickCourseSelect");
  sel.innerHTML = "";
  if (!semesterId) return;
  try {
    const res = await fetch(`${API}/semesters/${semesterId}/courses`);
    const data = await res.json();
    (data.courses || []).forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
  } catch (e) {
    /* non-fatal */
  }
}

$("pickSemesterSelect").addEventListener("change", (e) => loadCourseOptionsFor(e.target.value));

$("pickCourseConfirmBtn").addEventListener("click", async () => {
  const courseId = $("pickCourseSelect").value;
  $("courseStepError").classList.add("hidden");
  if (!courseId) {
    $("courseStepError").textContent = t("pick_course_error");
    $("courseStepError").classList.remove("hidden");
    return;
  }
  localStorage.setItem("currentCourseId", courseId);
  await loadCourseInfo();
  await loadGallery();
  showPasswordStep();
});

$("changeCourseLink").addEventListener("click", (e) => {
  e.preventDefault();
  showCourseStep();
});

function closeModal() {
  $("authModalOverlay").classList.add("hidden");
}

$("authButton").addEventListener("click", openModal);
$("authModalClose").addEventListener("click", closeModal);
$("authModalOverlay").addEventListener("click", (e) => {
  if (e.target.id === "authModalOverlay") closeModal();
});

$("logoutBtn").addEventListener("click", doLogout);
$("headerLogoutBtn").addEventListener("click", doLogout);

// ---------- Step A: verify identity against 學生分組系統 ----------
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const account = $("studentId").value.trim();
  const password = $("uploadPassword").value.trim();
  const courseId = getCourseId();
  $("loginError").classList.add("hidden");

  if (!account || !password || !courseId) {
    $("loginError").textContent = t("login_error");
    $("loginError").classList.remove("hidden");
    return;
  }

  $("verifyBtn").disabled = true;
  try {
    const res = await fetch(`${API}/groupstu-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courseId, account, password }),
    });
    const data = await res.json();
    if (!data.ok) {
      const codeErrors = new Set(["missing_fields", "course_not_linked", "wrong_credentials", "login_failed"]);
      $("loginError").textContent = (data.error && !codeErrors.has(data.error)) ? data.error : t("login_error");
      $("loginError").classList.remove("hidden");
      return;
    }
    session = { studentId: data.studentId, name: data.name, courseId: String(data.courseId || courseId) };
    localStorage.setItem("session", JSON.stringify(session));
    $("uploadPassword").value = "";
    updateAuthButtonLabel();
    await showSubmitStep();
  } finally {
    $("verifyBtn").disabled = false;
  }
});

// ---------- Step B: submit work ----------
$("submitWorkBtn").addEventListener("click", async () => {
  const name = $("studentName").value.trim();
  const title = $("workTitle").value.trim();
  const problem = $("workProblem").value.trim();
  const features = $("workFeatures").value.trim();
  const url = $("workUrl").value.trim();
  $("submitError").classList.add("hidden");

  if (!name) return;
  if (!title) {
    $("submitError").textContent = t("title_required_error");
    $("submitError").classList.remove("hidden");
    return;
  }
  if (!problem) {
    $("submitError").textContent = "請填寫「解決的問題（需求）」。";
    $("submitError").classList.remove("hidden");
    return;
  }
  if (!features) {
    $("submitError").textContent = "請填寫「主要功能」。";
    $("submitError").classList.remove("hidden");
    return;
  }
  if (!url) {
    $("submitError").textContent = "請填寫「作品網址」。";
    $("submitError").classList.remove("hidden");
    return;
  }

  const payload = {
    studentId: session.studentId,
    name,
    type: "url",
    title,
    problem,
    features,
    content: url,
    courseId: getCourseId(),
  };

  $("submitWorkBtn").disabled = true;
  try {
    const res = await fetch(`${API}/submissions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.ok) {
      session = { ...session, studentId: session.studentId, name };
      if (!session.isSimulation) {
        localStorage.setItem("session", JSON.stringify(session));
      }
      updateAuthButtonLabel();
      $("submitNotice").classList.remove("hidden");
      await loadMySubmission();
      await loadGallery();
      await loadCourseInfo();
    } else {
      if (data.error === "not_enrolled_in_course") {
        const msg = formatEnrollmentError(data);
        doLogout();
        openModal();
        $("loginError").textContent = msg;
        $("loginError").classList.remove("hidden");
        return;
      }
      $("submitError").textContent = data.error || "送出失敗，請稍後再試。";
      $("submitError").classList.remove("hidden");
    }
  } finally {
    $("submitWorkBtn").disabled = false;
  }
});

function renderPreview(container, item) {
  container.innerHTML = "";
  if (item.title) {
    const h = document.createElement("h3");
    h.textContent = item.title;
    container.appendChild(h);
  }
  if (item.problem) {
    const p = document.createElement("div");
    p.className = "text-block";
    p.style.marginBottom = "8px";
    const strong = document.createElement("strong");
    strong.textContent = "解決的問題（需求）：";
    p.appendChild(strong);
    p.appendChild(document.createTextNode("\n" + item.problem));
    container.appendChild(p);
  }
  if (item.features) {
    const f = document.createElement("div");
    f.className = "text-block";
    f.style.marginBottom = "8px";
    const strong = document.createElement("strong");
    strong.textContent = "主要功能：";
    f.appendChild(strong);
    f.appendChild(document.createTextNode("\n" + item.features));
    container.appendChild(f);
  }
  if (item.type === "text") {
    const div = document.createElement("div");
    div.className = "text-block";
    div.textContent = item.content;
    container.appendChild(div);
  } else if (item.content) {
    const a = document.createElement("a");
    a.href = item.content;
    a.target = "_blank";
    a.rel = "noopener";
    a.className = "url-block";
    a.textContent = item.content;
    container.appendChild(a);
  }
}

async function loadMySubmission() {
  const courseId = getCourseId();
  const courseParam = courseId ? `&courseId=${courseId}` : "";
  const res = await fetch(`${API}/submissions?studentId=${encodeURIComponent(session.studentId)}${courseParam}`);
  const data = await res.json();
  if (res.status === 403 && data.error === "not_enrolled_in_course") {
    const msg = formatEnrollmentError(data);
    session = null;
    lastAssignmentsData = null;
    localStorage.removeItem("session");
    updateAuthButtonLabel();
    renderStudentReviewStatus(null);
    showPasswordStep();
    $("loginError").textContent = msg;
    $("loginError").classList.remove("hidden");
    return;
  }
  const role = data.role || { canUpload: true, hasEffectiveGroup: false, groupName: "", isLeader: false, leaderName: "" };

  const uploadSec = $("uploadFormSection");
  const noticeEl = $("memberUploadNotice");
  const deleteRow = $("deleteSubmissionRow");
  const headingEl = $("mySubmissionHeading");

  if (!role.canUpload) {
    if (uploadSec) uploadSec.classList.add("hidden");
    if (deleteRow) deleteRow.classList.add("hidden");
    if (noticeEl) {
      noticeEl.textContent = `你所屬的「${role.groupName}」由組長「${role.leaderName}」負責上傳作品；你可直接往下進行同儕互評。`;
      noticeEl.classList.remove("hidden");
    }
    if (headingEl) headingEl.textContent = `${role.groupName} 目前的作品`;
  } else {
    if (uploadSec) uploadSec.classList.remove("hidden");
    if (deleteRow) deleteRow.classList.remove("hidden");
    if (noticeEl) {
      if (role.hasEffectiveGroup && role.isLeader) {
        noticeEl.textContent = `👑 你是「${role.groupName}」組長，可代表本組上傳、修改或刪除作品。`;
        noticeEl.classList.remove("hidden");
      } else if (role.hasEffectiveGroup && role.isVice) {
        noticeEl.textContent = `⭐ 你是「${role.groupName}」副組長，可代表本組上傳、修改或刪除作品。`;
        noticeEl.classList.remove("hidden");
      } else {
        noticeEl.classList.add("hidden");
      }
    }
    if (headingEl) headingEl.textContent = role.hasEffectiveGroup && (role.isLeader || role.isVice) ? `${role.groupName} 目前的作品` : t("my_submission");
  }

  if (data.ok && data.submission) {
    $("mySubmissionBlock").classList.remove("hidden");
    $("submitWorkBtn").textContent = t("resubmit_btn");
    $("workTitle").value = data.submission.title || "";
    $("workProblem").value = data.submission.problem || "";
    $("workFeatures").value = data.submission.features || "";
    $("workUrl").value = data.submission.type === "url" ? (data.submission.content || "") : "";
    renderPreview($("mySubmissionPreview"), data.submission);
  } else {
    $("mySubmissionBlock").classList.add("hidden");
    $("submitWorkBtn").textContent = t("submit_btn");
  }
}

$("deleteSubmissionBtn").addEventListener("click", async () => {
  if (!confirm(t("delete_confirm"))) return;
  $("deleteSubmissionBtn").disabled = true;
  try {
    const courseId = getCourseId();
    const courseParam = courseId ? `&courseId=${courseId}` : "";
    const res = await fetch(`${API}/submissions?studentId=${encodeURIComponent(session.studentId)}${courseParam}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (data.ok) {
      $("workTitle").value = "";
      $("workProblem").value = "";
      $("workFeatures").value = "";
      $("workUrl").value = "";
      await loadMySubmission();
      await loadGallery();
      await loadCourseInfo();
    }
  } finally {
    $("deleteSubmissionBtn").disabled = false;
  }
});

function formatReviewDeadline(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

let lastAssignmentsData = null;

function buildReviewWorkspaceUrl(courseId) {
  const q = new URLSearchParams();
  if (courseId) q.set("course", courseId);
  if (session && session.isSimulation) {
    q.set("simulateStudentId", session.studentId);
    if (session.name) q.set("simulateName", session.name);
  }
  return `/review.html${q.toString() ? "?" + q.toString() : ""}`;
}

function renderStudentReviewStatus(data) {
  const headerBadge = $("headerReviewBadge");
  const mainBanner = $("studentReviewBanner");
  const modalBanner = $("modalReviewBanner");

  if (!session || !session.studentId || !data || !data.generated) {
    if (headerBadge) headerBadge.classList.add("hidden");
    if (mainBanner) mainBanner.classList.add("hidden");
    if (modalBanner) modalBanner.classList.add("hidden");
    return;
  }

  const courseId = getCourseId();
  const reviewUrl = buildReviewWorkspaceUrl(courseId);
  const items = data.items || [];
  const eligibleCount = data.eligibleCount ?? items.length;
  const doneCount = data.doneCount ?? items.filter((i) => i.completed).length;
  const requiredReviews = data.requiredReviews ?? items.length;
  const targetReviews = data.targetReviews ?? requiredReviews;
  const isWaiting = eligibleCount === 0 || requiredReviews === 0;
  const remaining = Math.max(0, requiredReviews - doneCount);
  const isDone = !isWaiting && remaining === 0;
  const deadlineText = formatReviewDeadline(data.reviewDeadline);

  const descText = isWaiting
    ? t("banner_review_waiting_desc").replace("%1", String(targetReviews))
    : isDone
    ? t("banner_review_done_desc")
        .replace("%1", String(requiredReviews))
        .replace("%2", String(doneCount))
    : t("banner_review_pending_desc")
        .replace("%1", String(remaining))
        .replace("%2", String(doneCount))
        .replace("%3", String(requiredReviews));

  const fullDesc = deadlineText
    ? `${descText}｜${t("banner_review_deadline").replace("%s", deadlineText)}`
    : descText;

  const badgeText = isWaiting
    ? t("header_review_waiting")
    : isDone
    ? t("header_review_done")
    : t("header_review_pending").replace("%s", String(remaining));
  const ctaLabel = isDone ? t("banner_review_cta_done") : t("banner_review_cta");

  if (headerBadge) {
    headerBadge.href = isWaiting ? "#" : reviewUrl;
    headerBadge.textContent = badgeText;
    headerBadge.classList.toggle("is-done", isDone);
    headerBadge.classList.toggle("is-waiting", isWaiting);
    headerBadge.classList.remove("hidden");
  }

  if (mainBanner) {
    mainBanner.classList.toggle("is-done", isDone);
    mainBanner.classList.toggle("is-waiting", isWaiting);
    $("studentReviewBadge").textContent = badgeText;
    $("studentReviewTitle").textContent = t("banner_review_open_title");
    $("studentReviewDesc").textContent = fullDesc;
    const cta = $("studentReviewCta");
    cta.href = reviewUrl;
    cta.textContent = ctaLabel;
    cta.classList.toggle("hidden", isWaiting);
    mainBanner.classList.remove("hidden");
  }

  if (modalBanner) {
    modalBanner.classList.toggle("is-done", isDone);
    modalBanner.classList.toggle("is-waiting", isWaiting);
    $("modalReviewTitle").textContent = t("banner_review_open_title");
    $("modalReviewDesc").textContent = fullDesc;
    const mCta = $("modalReviewCta");
    mCta.href = reviewUrl;
    mCta.textContent = ctaLabel;
    mCta.classList.toggle("hidden", isWaiting);
    modalBanner.classList.remove("hidden");
  }

  const progressTextEl = $("progressText");
  if (progressTextEl && !$("reviewProgressBlock").classList.contains("hidden")) {
    progressTextEl.textContent = fullDesc;
  }
  const openBtn = $("openReviewWorkspaceBtn");
  if (openBtn) {
    openBtn.href = reviewUrl;
    openBtn.textContent = t("open_review_workspace");
    openBtn.classList.toggle("hidden", isWaiting);
  }
}

async function fetchAssignmentsData() {
  if (!session || !session.studentId) return null;
  const courseId = getCourseId();
  const courseParam = courseId ? `&courseId=${courseId}` : "";
  const res = await fetch(`${API}/assignments?studentId=${encodeURIComponent(session.studentId)}${courseParam}`);
  const data = await res.json();
  lastAssignmentsData = data;
  return data;
}

async function refreshStudentReviewBanner() {
  if (!session || !session.studentId) {
    lastAssignmentsData = null;
    renderStudentReviewStatus(null);
    return;
  }
  try {
    const data = await fetchAssignmentsData();
    renderStudentReviewStatus(data);
  } catch (e) {
    /* non-fatal */
  }
}

// ---------- Peer review ----------
async function loadAssignments() {
  const data = await fetchAssignmentsData();
  renderStudentReviewStatus(data);

  if (!data || !data.generated) {
    const notice = $("reviewNotReady");
    const dl = formatReviewDeadline(data && data.reviewDeadline);
    notice.textContent = data && data.expired
      ? (dl ? `${t("review_expired")}（截止時間：${dl}）` : t("review_expired"))
      : t("review_not_ready");
    notice.classList.remove("hidden");
    $("reviewProgressBlock").classList.add("hidden");
    $("reviewList").innerHTML = "";
    return;
  }
  $("reviewNotReady").classList.add("hidden");

  const items = data.items || [];
  const doneCount = data.doneCount ?? items.filter((i) => i.completed).length;
  const requiredReviews = data.requiredReviews ?? items.length;
  $("reviewProgressBlock").classList.remove("hidden");
  const pct = requiredReviews ? Math.min(100, Math.round((doneCount / requiredReviews) * 100)) : 0;
  $("progressFill").style.width = pct + "%";
  renderStudentReviewStatus(data);

  const list = $("reviewList");
  list.innerHTML = "";
  return;

  items.forEach((item) => {
    const el = document.createElement("div");
    el.className = "review-item" + (item.completed ? " completed" : "");

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = item.completed ? t("completed_badge") : t("pending_badge");
    badge.style.background = item.completed ? "var(--accent)" : "var(--primary)";
    el.appendChild(badge);

    const previewDiv = document.createElement("div");
    previewDiv.className = "submission-preview";
    el.appendChild(previewDiv);
    renderPreview(previewDiv, item);

    const starsLabel = document.createElement("label");
    starsLabel.textContent = t("rate_label");
    el.appendChild(starsLabel);

    const starsDiv = document.createElement("div");
    starsDiv.className = "stars";
    let rating = Number(item.stars) || 0;
    for (let i = 1; i <= 5; i++) {
      const s = document.createElement("span");
      s.textContent = "★";
      s.dataset.value = i;
      s.className = "star" + (i <= rating ? " on" : "");
      s.addEventListener("click", () => {
        rating = i;
        Array.from(starsDiv.children).forEach((c, idx) => {
          c.classList.toggle("on", idx < rating);
        });
      });
      starsDiv.appendChild(s);
    }
    el.appendChild(starsDiv);

    const commentLabel = document.createElement("label");
    commentLabel.textContent = t("comment_label");
    el.appendChild(commentLabel);

    const commentBox = document.createElement("textarea");
    commentBox.value = item.comment || "";
    el.appendChild(commentBox);

    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";
    const submitBtn = document.createElement("button");
    submitBtn.className = "btn";
    if (!item.completed && quotaReached) {
      submitBtn.textContent = `已達互評份數上限 (${requiredReviews} 份)`;
      submitBtn.disabled = true;
    } else {
      submitBtn.textContent = item.completed ? t("update_review_btn") : t("submit_review_btn");
    }
    submitBtn.addEventListener("click", async () => {
      if (!rating) return;
      submitBtn.disabled = true;
      try {
        const res2 = await fetch(`${API}/reviews`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseId,
            submissionId: item.submissionId,
            studentId: session.studentId,
            stars: rating,
            comment: commentBox.value.trim(),
          }),
        });
        const d = await res2.json();
        if (d.ok) {
          await loadAssignments();
        } else if (d.error === "cannot_review_own_group" || d.error === "cannot_review_self") {
          alert("不可評分自己或同組組員的作品");
        } else if (d.error === "review_quota_reached") {
          alert(`已完成規定的 ${requiredReviews} 份互評`);
          await loadAssignments();
        } else if (d.error === "review_expired") {
          alert(t("review_expired"));
          await loadAssignments();
        } else if (d.error === "review_closed") {
          alert(t("review_not_ready"));
          await loadAssignments();
        }
      } finally {
        if (item.completed || !quotaReached) submitBtn.disabled = false;
      }
    });
    btnRow.appendChild(submitBtn);

    if (item.completed) {
      const cancelBtn = document.createElement("button");
      cancelBtn.className = "btn danger";
      cancelBtn.textContent = "取消此筆評分";
      cancelBtn.addEventListener("click", async () => {
        if (!confirm("確定要取消這筆評分並釋出投票名額嗎？")) return;
        cancelBtn.disabled = true;
        try {
          const courseQuery = courseId ? `&courseId=${encodeURIComponent(courseId)}` : "";
          const delRes = await fetch(
            `${API}/reviews?studentId=${encodeURIComponent(session.studentId)}&submissionId=${encodeURIComponent(item.submissionId)}${courseQuery}`,
            { method: "DELETE" }
          );
          const delData = await delRes.json().catch(() => ({}));
          if (delData.ok) {
            await loadAssignments();
          } else {
            alert("取消失敗，請稍後再試");
          }
        } finally {
          cancelBtn.disabled = false;
        }
      });
      btnRow.appendChild(cancelBtn);
    }

    el.appendChild(btnRow);

    list.appendChild(el);
  });
}

// ---------- Public gallery ----------
function isSafeUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch (e) {
    return false;
  }
}

// mshots may still be generating the screenshot on first request; retry a
// few times with a cache-busting param (its response is cached for 12h,
// so a plain re-request would just replay the "generating" placeholder).
// Requesting a tall viewport (capped ~2x width by mshots) captures more of
// the page than just the fold, so hovering can reveal it further down.
function loadThumbWithRetry(img, targetUrl, attempt = 0) {
  const base = `https://s.wordpress.com/mshots/v1/${encodeURIComponent(targetUrl)}?w=480&h=960`;
  img.src = attempt === 0 ? base : `${base}&_retry=${attempt}`;
  const delays = [4000, 8000, 15000];
  if (attempt < delays.length) {
    setTimeout(() => loadThumbWithRetry(img, targetUrl, attempt + 1), delays[attempt]);
  }
}

// On hover, slowly scroll the tall thumbnail up inside its clipped box so
// the rest of the captured page comes into view; reset when the mouse leaves.
function setupThumbHoverScroll(img, wrap) {
  const recalc = () => {
    if (!img.naturalWidth || !img.clientWidth || !wrap.clientHeight) return;
    // Calculate how much the image exceeds the container height
    const renderedHeight = img.clientWidth * (img.naturalHeight / img.naturalWidth);
    const excessHeight = Math.max(0, renderedHeight - wrap.clientHeight);
    // Apply negative shift so image scrolls up on hover
    img.style.setProperty("--hover-shift", `-${excessHeight}px`);
  };

  // Try multiple strategies to ensure calculation happens after render
  const delayedRecalc = () => {
    requestAnimationFrame(() => {
      Promise.resolve().then(recalc);
    });
  };

  img.addEventListener("load", delayedRecalc);
  // For cached/already loaded images
  if (img.complete) {
    setTimeout(delayedRecalc, 100);
  }
  window.addEventListener("resize", delayedRecalc);
}

let galleryItems = [];
let currentSort = "time";

function sortItems(items, mode) {
  const arr = items.slice();
  if (mode === "id") {
    arr.sort((a, b) =>
      (a.studentId || "").localeCompare(b.studentId || "", undefined, { numeric: true })
    );
  } else if (mode === "group") {
    arr.sort((a, b) => {
      const ga = (a.groupName || "").trim();
      const gb = (b.groupName || "").trim();
      if (ga && !gb) return -1;
      if (!ga && gb) return 1;
      if (ga && gb) {
        const cmp = ga.localeCompare(gb, undefined, { numeric: true });
        if (cmp !== 0) return cmp;
      }
      return (a.studentId || "").localeCompare(b.studentId || "", undefined, { numeric: true });
    });
  } else if (mode === "stars") {
    arr.sort((a, b) => (b.avgStars ?? -1) - (a.avgStars ?? -1));
  } else {
    arr.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }
  return arr;
}

document.querySelectorAll(".sort-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".sort-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentSort = btn.dataset.sort;
    renderGallery();
  });
});

function renderGallery() {
  const items = sortItems(galleryItems, currentSort);
  const grid = $("galleryGrid");
  grid.innerHTML = "";
  $("galleryEmpty").classList.toggle("hidden", items.length > 0);

  items.forEach((item) => {
    const safe = isSafeUrl(item.url);
    const card = document.createElement(safe ? "a" : "div");
    card.className = "gallery-card";
    if (safe) {
      card.href = item.url;
      card.target = "_blank";
      card.rel = "noopener";
    }

    const thumbWrap = document.createElement("div");
    thumbWrap.className = "thumb-wrap";
    if (safe) {
      const img = document.createElement("img");
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = item.title || t("untitled_work");
      img.addEventListener("error", () => thumbWrap.classList.add("thumb-fallback"));
      thumbWrap.appendChild(img);
      loadThumbWithRetry(img, item.url);
      setupThumbHoverScroll(img, thumbWrap);
    } else {
      thumbWrap.classList.add("thumb-fallback");
    }
    card.appendChild(thumbWrap);

    const plaque = document.createElement("div");
    plaque.className = "plaque";

    const h = document.createElement("h3");
    h.textContent = item.title || t("untitled_work");
    plaque.appendChild(h);

    const author = document.createElement("p");
    author.className = "author";
    if (item.groupName) {
      author.textContent = `${item.groupName} · ${item.studentName}`;
    } else if (currentSort === "group") {
      author.textContent = `${t("group_individual_label")} · ${item.studentName}`;
    } else {
      author.textContent = item.studentName;
    }
    plaque.appendChild(author);

    if (item.avgStars !== null && item.avgStars !== undefined) {
      const rating = document.createElement("p");
      rating.className = "rating";
      rating.textContent = `★ ${item.avgStars.toFixed(1)}`;
      plaque.appendChild(rating);
    }

    card.appendChild(plaque);
    grid.appendChild(card);
  });
}

async function loadGallery() {
  try {
    const courseId = getCourseId();
    const url = courseId ? `${API}/gallery?course_id=${courseId}` : `${API}/gallery`;
    const res = await fetch(url);
    const data = await res.json();
    galleryItems = (data.ok && data.items) || [];
    renderGallery();
  } catch (e) {
    /* non-fatal */
  }
}

// Listen for changes from backend (admin.html) via localStorage
window.addEventListener("storage", async (e) => {
  if (e.key === "settingsUpdated") {
    await loadCourseInfo();
    await refreshStudentReviewBanner();
    return;
  }
  // Only follow cross-tab currentCourseId changes when this tab isn't
  // pinned to a specific ?course=<id> in its URL.
  if (e.key === "currentCourseId" && !getUrlCourseId() && e.newValue !== e.oldValue) {
    await loadCourseInfo();
  }
});

async function trackPageView() {
  try {
    await fetch(`${API}/track-view`, { method: "POST" });
  } catch (e) {
    /* non-fatal */
  }
}

// ---------- Init ----------
(async function init() {
  // Cache ?course=<id> once on page load (never inside getCourseId(), which
  // would otherwise trigger a cross-tab storage event ping-pong loop when
  // two tabs with different ?course= params are open simultaneously).
  const urlCourseId = getUrlCourseId();
  if (urlCourseId && localStorage.getItem("currentCourseId") !== urlCourseId) {
    localStorage.setItem("currentCourseId", urlCourseId);
  }
  ensureSessionMatchesCourse();
  await trackPageView();
  await loadCourseInfo();
  pickQuote();
  await loadGallery();

  // Teacher simulation entry: ?simulateStudentId=...&simulateName=...&simulateAction=upload
  const urlParams = new URLSearchParams(location.search);
  const simSid = (urlParams.get("simulateStudentId") || "").trim();
  const simName = (urlParams.get("simulateName") || "").trim();
  const simAction = (urlParams.get("simulateAction") || "").trim();
  if (simSid) {
    session = { studentId: simSid, name: simName || simSid, isSimulation: true };
    updateAuthButtonLabel();
    await refreshStudentReviewBanner();
    if (simAction === "upload") {
      await openModal();
    }
    return;
  }

  updateAuthButtonLabel();
  await refreshStudentReviewBanner();
})();
