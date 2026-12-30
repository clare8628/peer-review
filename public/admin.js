const API = "/api";
const $ = (id) => document.getElementById(id);
let adminUsername = sessionStorage.getItem("adminUsername") || "";
let adminPassword = sessionStorage.getItem("adminPassword") || "";
let currentCourseId = sessionStorage.getItem("currentCourseId") || null;

function authHeaders() {
  return {
    "Content-Type": "application/json",
    "x-admin-username": adminUsername,
    "x-admin-password": adminPassword,
  };
}

// Single pure-client helper to keep header subtitle in sync with zero extra API calls.
function updateCourseSub(semester, courseName, courseId) {
  const parts = [];
  if (semester) parts.push(semester);
  if (courseName) parts.push(courseName);
  if (courseId) parts.push(`課程ID: ${courseId}`);
  $("courseSub").textContent = parts.join(" · ");
}

document.querySelectorAll(".eye-toggle").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = $(btn.dataset.target);
    if (!input) return;
    const reveal = input.type === "password";
    input.type = reveal ? "text" : "password";
    btn.textContent = reveal ? "🙈" : "👁";
  });
});

$("adminLoginBtn").addEventListener("click", async () => {
  const user = $("adminUsername").value.trim();
  const pw = $("adminPassword").value.trim();
  const res = await fetch(`${API}/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: user, password: pw }),
  });
  const data = await res.json();
  if (!data.ok) {
    $("adminLoginError").classList.remove("hidden");
    return;
  }
  adminUsername = user;
  adminPassword = pw;
  sessionStorage.setItem("adminUsername", user);
  sessionStorage.setItem("adminPassword", pw);

  if (currentCourseId) {
    enterDashboard();
  } else {
    await showCourseSelector();
  }
});

function showSysSettingsNotice(success, message) {
  const el = $("sysSettingsNotice");
  el.textContent = message;
  el.classList.remove("hidden", "success", "error");
  el.classList.add(success ? "success" : "error");
  clearTimeout(showSysSettingsNotice._t);
  showSysSettingsNotice._t = setTimeout(() => el.classList.add("hidden"), 3000);
}

function openSystemSettingsModal() {
  $("sysAdminUsername").value = adminUsername || "";
  $("sysAdminPassword").value = adminPassword || "";
  $("sysAdminPassword").type = "password";
  $("sysSettingsNotice").classList.add("hidden");
  $("systemSettingsModal").classList.remove("hidden");
}

function closeSystemSettingsModal() {
  $("systemSettingsModal").classList.add("hidden");
}

$("systemSettingsBtn").addEventListener("click", openSystemSettingsModal);
$("closeSystemSettingsBtn").addEventListener("click", closeSystemSettingsModal);
$("systemSettingsModal").addEventListener("click", (e) => {
  if (e.target === $("systemSettingsModal")) closeSystemSettingsModal();
});

$("saveSystemSettingsBtn").addEventListener("click", async () => {
  const nextUser = $("sysAdminUsername").value.trim();
  const nextPw = $("sysAdminPassword").value.trim();
  if (!nextUser || !nextPw) {
    showSysSettingsNotice(false, "請填寫教師帳號與密碼");
    return;
  }
  $("saveSystemSettingsBtn").disabled = true;
  try {
    const res = await fetch(`${API}/admin/settings`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        admin_username: nextUser,
        admin_password: nextPw,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showSysSettingsNotice(false, "儲存失敗，請再試一次");
      return;
    }
    adminUsername = nextUser;
    adminPassword = nextPw;
    sessionStorage.setItem("adminUsername", adminUsername);
    sessionStorage.setItem("adminPassword", adminPassword);
    showSysSettingsNotice(true, "系統設定已儲存！");
  } catch (e) {
    showSysSettingsNotice(false, "儲存失敗，請檢查網路連線");
  } finally {
    $("saveSystemSettingsBtn").disabled = false;
  }
});

$("switchCourseBtn").addEventListener("click", async () => {
  $("dashboard").classList.add("hidden");
  await showCourseSelector();
});

function setPreviewMode(mode) {
  const isMobile = mode === "mobile";
  $("previewFrameWrap").classList.toggle("mobile", isMobile);
  $("previewDesktopBtn").classList.toggle("active", !isMobile);
  $("previewMobileBtn").classList.toggle("active", isMobile);
}

function openFrontendPreview(customUrl) {
  if (!currentCourseId) return;
  const url = typeof customUrl === "string" && customUrl ? customUrl : `/?course=${encodeURIComponent(currentCourseId)}`;
  $("previewUrlLabel").textContent = `${location.origin}${url}`;
  $("previewOpenNewTab").href = url;
  $("frontendPreviewFrame").src = url;
  setPreviewMode("desktop");
  $("frontendPreviewModal").classList.remove("hidden");
}

function closeFrontendPreview() {
  $("frontendPreviewModal").classList.add("hidden");
  $("frontendPreviewFrame").src = "about:blank";
}

$("previewFrontendBtn").addEventListener("click", () => openFrontendPreview());
$("closeFrontendPreviewBtn").addEventListener("click", closeFrontendPreview);
$("frontendPreviewModal").addEventListener("click", (e) => {
  if (e.target === $("frontendPreviewModal")) closeFrontendPreview();
});
$("previewDesktopBtn").addEventListener("click", () => setPreviewMode("desktop"));
$("previewMobileBtn").addEventListener("click", () => setPreviewMode("mobile"));
$("previewRefreshBtn").addEventListener("click", () => {
  if (!currentCourseId) return;
  $("frontendPreviewFrame").src = `/?course=${encodeURIComponent(currentCourseId)}`;
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("frontendPreviewModal").classList.contains("hidden")) closeFrontendPreview();
  if (!$("systemSettingsModal").classList.contains("hidden")) closeSystemSettingsModal();
});

$("logoutBtn").addEventListener("click", () => {
  sessionStorage.removeItem("adminUsername");
  sessionStorage.removeItem("adminPassword");
  sessionStorage.removeItem("currentCourseId");
  location.reload();
});

let lastSubmissionCount = 0;
let lastStatsItems = [];

async function loadSemesters() {
  const res = await fetch(`${API}/semesters`);
  const data = await res.json();
  if (!data.ok) return [];
  return data.semesters || [];
}

async function loadCoursesBySemester(semesterId) {
  const res = await fetch(`${API}/semesters/${semesterId}/courses`);
  const data = await res.json();
  if (!data.ok) return [];
  return data.courses || [];
}

async function displayCoursesAsCards(semesterId) {
  const courses = await loadCoursesBySemester(semesterId);
  const coursesList = $("coursesList");
  coursesList.innerHTML = "";

  if (courses.length === 0) {
    coursesList.innerHTML = '<p style="grid-column: 1/-1; text-align: center; color: var(--muted);">此學期暫無課程</p>';
    $("courseListContainer").style.display = "none";
    return;
  }

  courses.forEach(course => {
    const card = document.createElement("div");
    card.className = "course-card";
    card.innerHTML = `<h3>${escapeHtml(course.name)}</h3>`;
    card.addEventListener("click", async () => {
      currentCourseId = course.id;
      sessionStorage.setItem("currentCourseId", course.id);
      localStorage.setItem("currentCourseId", course.id);

      // 保存預設學期
      try {
        await fetch(`${API}/admin/settings`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ default_semester_id: semesterId }),
        });
      } catch (e) {}

      enterDashboard();
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "course-card-delete-btn";
    deleteBtn.textContent = "✕";
    deleteBtn.title = "刪除課程";
    deleteBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm(`確定要刪除課程「${course.name}」嗎？\n此課程的所有作業、互評與統計資料將一併永久刪除，此動作無法復原。`)) return;

      deleteBtn.disabled = true;
      try {
        const res = await fetch(`${API}/admin/courses?course_id=${course.id}`, {
          method: "DELETE",
          headers: authHeaders(),
        });
        const data = await res.json();
        if (data.ok) {
          if (currentCourseId == course.id) {
            currentCourseId = null;
            sessionStorage.removeItem("currentCourseId");
            localStorage.removeItem("currentCourseId");
          }
          await displayCoursesAsCards(semesterId);
        } else {
          alert("刪除失敗，請稍後再試。");
          deleteBtn.disabled = false;
        }
      } catch (err) {
        alert("刪除失敗，請檢查網路連線。");
        deleteBtn.disabled = false;
      }
    });
    card.appendChild(deleteBtn);

    coursesList.appendChild(card);
  });

  $("courseListContainer").style.display = "block";
  $("fallbackCourseSelect").style.display = "none";
}

async function showCourseSelector() {
  $("adminLoginCard").classList.add("hidden");
  $("courseSelectorCard").style.display = "block";
  $("previewFrontendBtn").classList.add("hidden");
  $("toggleStudentSimBtn").classList.add("hidden");
  $("studentSimPanel").classList.add("hidden");
  $("systemSettingsBtn").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
  $("switchCourseBtn").classList.add("hidden");
  $("courseSub").textContent = "請選擇要管理的課程";

  const semesters = await loadSemesters();
  const semesterSelect = $("semesterSelect");
  semesterSelect.innerHTML = '<option value="">-- 選擇學期 --</option>';
  semesters.forEach(sem => {
    const opt = document.createElement("option");
    opt.value = sem.id;
    opt.textContent = sem.name;
    semesterSelect.appendChild(opt);
  });

  // 獲取預設學期並自動加載課程卡片
  try {
    const res = await fetch(`${API}/settings`);
    const settings = await res.json();
    const defaultSemesterId = settings.default_semester_id || 1;
    if (defaultSemesterId && semesterSelect.querySelector(`option[value="${defaultSemesterId}"]`)) {
      semesterSelect.value = defaultSemesterId;
      await displayCoursesAsCards(defaultSemesterId);
    }
  } catch (e) {}
}

// Bind course-selector controls once at startup (not inside showCourseSelector)
// so repeated "切換課程" clicks don't stack duplicate listeners and API calls.
$("semesterSelect").addEventListener("change", async (e) => {
  const semesterId = parseInt(e.target.value, 10);
  if (!semesterId) {
    $("courseListContainer").style.display = "none";
    return;
  }
  await displayCoursesAsCards(semesterId);
});

$("createSemesterBtn").addEventListener("click", async () => {
  const name = prompt("請輸入新學期名稱（例如：115學年度第1學期）");
  if (!name || !name.trim()) return;
  const res = await fetch(`${API}/admin/semesters`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ name: name.trim() }),
  });
  const data = await res.json();
  if (data.ok) {
    await showCourseSelector();
  } else {
    alert(data.error === "duplicate_name" ? "此學期已存在" : "建立失敗");
  }
});

$("createCourseBtn").addEventListener("click", async () => {
  const semesterId = parseInt($("semesterSelect").value, 10);
  if (!semesterId) {
    alert("請先選擇學期");
    return;
  }
  const name = prompt("請輸入新課程名稱（例如：網路行銷）");
  if (!name || !name.trim()) return;
  const res = await fetch(`${API}/admin/courses`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ semester_id: semesterId, name: name.trim() }),
  });
  const data = await res.json();
  if (data.ok) {
    await showCourseSelector();
  } else {
    alert(data.error === "duplicate_course" ? "此課程已存在" : "建立失敗");
  }
});

$("selectCourseBtn").addEventListener("click", async () => {
  const courseId = parseInt($("courseSelect").value, 10);
  const semesterId = parseInt($("semesterSelect").value, 10);
  if (!courseId) {
    alert("請選擇課程");
    return;
  }

  // 保存預設學期到遠程設置
  if (semesterId) {
    try {
      await fetch(`${API}/admin/settings`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ default_semester_id: semesterId }),
      });
    } catch (e) {}
  }

  currentCourseId = courseId;
  sessionStorage.setItem("currentCourseId", courseId);
  localStorage.setItem("currentCourseId", courseId);
  enterDashboard();
});

async function enterDashboard() {
  userEditedReviewsPerStudent = false;
  $("adminLoginCard").classList.add("hidden");
  $("courseSelectorCard").style.display = "none";
  $("mainWrap").classList.add("wide");
  $("dashboard").classList.remove("hidden");
  $("previewFrontendBtn").classList.remove("hidden");
  $("toggleStudentSimBtn").classList.remove("hidden");
  $("studentSimPanel").classList.add("hidden");
  $("systemSettingsBtn").classList.remove("hidden");
  $("switchCourseBtn").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
  await loadStats();
  await loadSettings();
}

let lastUnitStats = null;
let userEditedReviewsPerStudent = false;

$("setReviewsPerStudent").addEventListener("input", () => {
  userEditedReviewsPerStudent = true;
});

function renderUnitStats({ forceFill = false } = {}) {
  const badge = $("unitCountBadge");
  const detail = $("unitCountDetail");
  const input = $("setReviewsPerStudent");
  if (!lastUnitStats) {
    if (badge) badge.textContent = "";
    if (detail) detail.textContent = "";
    return;
  }
  const u = lastUnitStats;
  if (badge) {
    badge.textContent = `目前共 ${u.totalUnits} 單位（${u.groupUnits} 組＋${u.soloUnits} 個人）`;
  }
  if (detail) {
    const submittedText =
      u.submittedUnits > 0
        ? `已繳交 ${u.submittedUnits} 單位（${u.submittedGroupUnits} 組＋${u.submittedSoloUnits} 個人）`
        : "已繳交 0 單位";
    const basisLabel = u.basisType === "submitted" ? "已繳交單位數" : "總單位數";
    detail.textContent = `${submittedText}｜依${basisLabel}自動建議：${u.recommendedReviews} 份（高覆蓋觀摩型）`;
  }
  if (input) {
    input.placeholder = `建議 ${u.recommendedReviews} 份（留空 = 自動套用建議值）`;
    if (forceFill || (!userEditedReviewsPerStudent && document.activeElement !== input)) {
      input.value = String(u.recommendedReviews);
    }
  }
}

async function loadSettings() {
  if (!currentCourseId) return;

  const res = await fetch(`${API}/admin/course-settings?course_id=${currentCourseId}`, {
    headers: authHeaders(),
  });
  const data = await res.json();
  if (!data.ok) return;

  const s = data.settings;
  $("setSemester").value = data.semester || "";
  $("setCourseName").value = s.course_name || "";
  $("setClassSize").value = s.class_size || "";
  if (lastUnitStats && !userEditedReviewsPerStudent) {
    $("setReviewsPerStudent").value = String(lastUnitStats.recommendedReviews);
  } else {
    $("setReviewsPerStudent").value =
      s.reviews_per_student !== null && s.reviews_per_student !== undefined && String(s.reviews_per_student).trim() !== ""
        ? String(s.reviews_per_student)
        : "3";
  }
  renderUnitStats();
  $("statsIdHeader").textContent = "學號";
  $("statsNameHeader").textContent = "姓名";
  $("setCourseGoal").value = s.course_goal || "";
  $("setAnnouncement").value = s.announcement || "";
  currentReviewDeadline = s.review_deadline || "";
  if ($("reviewDeadlineInput")) {
    $("reviewDeadlineInput").value = isoToDatetimeLocalValue(currentReviewDeadline);
  }
  renderReviewToggleState();

  updateCourseSub(data.semester || "", s.course_name || "", currentCourseId);

  const courseUrl = `${location.origin}/?course=${currentCourseId}`;
  $("courseUrlDisplay").value = courseUrl;
}

$("copyCourseUrlBtn").addEventListener("click", async () => {
  const url = $("courseUrlDisplay").value;
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    const btn = $("copyCourseUrlBtn");
    const original = btn.textContent;
    btn.textContent = "已複製！";
    setTimeout(() => (btn.textContent = original), 1500);
  } catch (e) {
    alert("複製失敗，請手動選取網址");
  }
});

async function runGroupstuSync(btn, courseId = null) {
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = "同步中…";
  try {
    const res = await fetch(`${API}/admin/sync-groupstu`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(courseId ? { course_id: courseId } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "sync_failed");
    }
    let msg = `已同步 ${data.coursesSynced} 門課程、${data.studentsSynced} 位學生`;
    if (courseId) {
      userEditedReviewsPerStudent = false;
      if (data.unitStats) {
        lastUnitStats = data.unitStats;
        renderUnitStats({ forceFill: true });
        const u = data.unitStats;
        msg += `｜共 ${u.totalUnits} 單位（${u.groupUnits} 組＋${u.soloUnits} 個人），已自動設定互評預設 ${u.recommendedReviews} 份`;
      }
      await loadStats();
      await loadSettings();
      localStorage.setItem("settingsUpdated", Date.now().toString());
      showSaveNotice(true, msg);
    } else {
      await showCourseSelector();
      alert(msg);
    }
  } catch (e) {
    const errMsg = `同步失敗：${e.message || "請稍後再試"}`;
    if (courseId) showSaveNotice(false, errMsg);
    else alert(errMsg);
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

$("syncGroupstuCoursesBtn").addEventListener("click", () => {
  runGroupstuSync($("syncGroupstuCoursesBtn"), null);
});

$("syncGroupstuStudentsBtn").addEventListener("click", () => {
  if (!currentCourseId) return;
  runGroupstuSync($("syncGroupstuStudentsBtn"), currentCourseId);
});

function showSaveNotice(success, message) {
  const el = $("settingsSaved");
  el.textContent = message;
  el.classList.remove("hidden", "success", "error");
  el.classList.add(success ? "success" : "error");
  clearTimeout(showSaveNotice._t);
  showSaveNotice._t = setTimeout(() => el.classList.add("hidden"), 3000);
}

$("saveSettingsBtn").addEventListener("click", async () => {
  if (!currentCourseId) {
    showSaveNotice(false, "請先選擇課程");
    return;
  }

  $("saveSettingsBtn").disabled = true;
  try {
    const body = {
      course_id: currentCourseId,
      course_name: $("setCourseName").value.trim(),
      class_size: $("setClassSize").value.trim(),
      reviews_per_student: $("setReviewsPerStudent").value.trim(),
      course_goal: $("setCourseGoal").value.trim(),
      announcement: $("setAnnouncement").value.trim(),
    };

    const res = await fetch(`${API}/admin/course-settings`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.ok) {
      showSaveNotice(false, "儲存失敗，請再試一次");
      return;
    }

    // Immediately sync header subtitle locally (0 extra API calls)
    updateCourseSub($("setSemester").value.trim(), body.course_name, currentCourseId);

    // Notify frontend to reload settings (for immediate grouping mode update)
    localStorage.setItem("settingsUpdated", Date.now().toString());
    showSaveNotice(true, "已儲存！");
  } catch (e) {
    showSaveNotice(false, "儲存失敗，請檢查網路連線");
  } finally {
    $("saveSettingsBtn").disabled = false;
  }
});

let currentReviewOpen = false;
let currentReviewManualOpen = false;
let currentReviewExpired = false;
let currentReviewDeadline = "";

function isoToDatetimeLocalValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDeadlineDisplay(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DEADLINE_ANNOUNCEMENT_RE = /^開放同儕互評，截止時間：.*$/gm;

function syncDeadlineToAnnouncement(existingAnnouncement, formattedDeadline) {
  const cleaned = String(existingAnnouncement || "")
    .replace(DEADLINE_ANNOUNCEMENT_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!formattedDeadline) return cleaned;
  const line = `開放同儕互評，截止時間：${formattedDeadline}`;
  return cleaned ? `${line}\n${cleaned}` : line;
}

function renderReviewToggleState() {
  const openBtn = $("openReviewBtn");
  const closeBtn = $("closeReviewBtn");
  const txt = $("reviewStatusText");
  const deadlineLabel = formatDeadlineDisplay(currentReviewDeadline);

  if (openBtn) {
    if (currentReviewOpen) {
      openBtn.textContent = "💾 更新截止時間";
    } else if (currentReviewManualOpen && currentReviewExpired) {
      openBtn.textContent = "▶️ 重新開放互評";
    } else {
      openBtn.textContent = "▶️ 開放互評";
    }
  }
  if (closeBtn) {
    closeBtn.classList.toggle("hidden", !currentReviewManualOpen);
  }
  if (txt) {
    if (currentReviewOpen) {
      txt.textContent = deadlineLabel
        ? `目前狀態：🟢 已開放互評（截止時間：${deadlineLabel}）`
        : "目前狀態：🟢 已開放互評（無截止時間限制）";
    } else if (currentReviewManualOpen && currentReviewExpired) {
      txt.textContent = `目前狀態：🟠 互評已截止（截止時間：${deadlineLabel}）`;
    } else {
      txt.textContent = "目前狀態：🔴 尚未開放互評";
    }
  }
}

function showAssignNotice(success, message) {
  const el = $("assignNotice");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden", "success", "error");
  el.classList.add(success ? "success" : "error");
}

$("clearDeadlineBtn").addEventListener("click", () => {
  if ($("reviewDeadlineInput")) {
    $("reviewDeadlineInput").value = "";
  }
});

$("openReviewBtn").addEventListener("click", async () => {
  if (!currentCourseId) return;
  const rawLocal = ($("reviewDeadlineInput")?.value || "").trim();
  let deadlineIso = "";
  if (rawLocal) {
    const parsed = new Date(rawLocal);
    if (Number.isNaN(parsed.getTime())) {
      showAssignNotice(false, "請輸入有效的截止日期時間");
      return;
    }
    if (parsed.getTime() <= Date.now()) {
      showAssignNotice(false, "截止日期時間必須晚於現在時間");
      return;
    }
    deadlineIso = parsed.toISOString();
  }

  const formattedDeadline = formatDeadlineDisplay(deadlineIso);
  const updatedAnnouncement = syncDeadlineToAnnouncement($("setAnnouncement").value, formattedDeadline);

  $("openReviewBtn").disabled = true;
  if ($("closeReviewBtn")) $("closeReviewBtn").disabled = true;
  try {
    const res = await fetch(`${API}/admin/course-settings`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        course_id: currentCourseId,
        assignment_generated: "1",
        review_deadline: deadlineIso,
        announcement: updatedAnnouncement,
        reviews_per_student: ($("setReviewsPerStudent")?.value || "").trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      currentReviewManualOpen = true;
      currentReviewExpired = false;
      currentReviewOpen = true;
      currentReviewDeadline = deadlineIso;
      $("setAnnouncement").value = updatedAnnouncement;
      renderReviewToggleState();
      localStorage.setItem("settingsUpdated", Date.now().toString());
      showAssignNotice(
        true,
        formattedDeadline
          ? `已開放互評（截止：${formattedDeadline}），並自動更新課程公告！`
          : "已開放自由選評互評！"
      );
      await loadStats();
    } else {
      showAssignNotice(false, "設定失敗，請再試一次");
    }
  } finally {
    $("openReviewBtn").disabled = false;
    if ($("closeReviewBtn")) $("closeReviewBtn").disabled = false;
  }
});

$("closeReviewBtn").addEventListener("click", async () => {
  if (!currentCourseId) return;
  const updatedAnnouncement = syncDeadlineToAnnouncement($("setAnnouncement").value, "");

  $("openReviewBtn").disabled = true;
  $("closeReviewBtn").disabled = true;
  try {
    const res = await fetch(`${API}/admin/course-settings`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        course_id: currentCourseId,
        assignment_generated: "0",
        review_deadline: "",
        announcement: updatedAnnouncement,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      currentReviewManualOpen = false;
      currentReviewExpired = false;
      currentReviewOpen = false;
      currentReviewDeadline = "";
      if ($("reviewDeadlineInput")) $("reviewDeadlineInput").value = "";
      $("setAnnouncement").value = updatedAnnouncement;
      renderReviewToggleState();
      localStorage.setItem("settingsUpdated", Date.now().toString());
      showAssignNotice(true, "已關閉互評並移除公告中的截止時間");
      await loadStats();
    } else {
      showAssignNotice(false, "關閉失敗，請再試一次");
    }
  } finally {
    $("openReviewBtn").disabled = false;
    $("closeReviewBtn").disabled = false;
  }
});

const clearReviewsBtnEl = $("clearReviewsBtn");
if (clearReviewsBtnEl) {
  clearReviewsBtnEl.addEventListener("click", async () => {
    if (!currentCourseId) return;
    const ok = confirm(
      "確定要清除本課程所有的「互評評分與留言紀錄」嗎？\n\n✅ 學生已上傳的作品成果會完整保留，不會被刪除。\n⚠️ 此操作僅清除互評分數與留言，無法復原。"
    );
    if (!ok) return;

    clearReviewsBtnEl.disabled = true;
    try {
      const res = await fetch(`${API}/admin/clear-reviews`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ course_id: currentCourseId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        localStorage.setItem("settingsUpdated", Date.now().toString());
        showAssignNotice(
          true,
          `已清除 ${data.deletedReviews || 0} 筆互評紀錄（所有學生作品成果均完整保留）`
        );
        await loadStats();
      } else {
        showAssignNotice(false, "清除互評紀錄失敗，請再試一次");
      }
    } finally {
      clearReviewsBtnEl.disabled = false;
    }
  });
}

let lastRoster = [];
let rosterFilter = "all";
let rosterGroupFilter = "all";
let rosterSearch = "";

function parseGroupNum(name) {
  const m = String(name || "").match(/\d+/);
  return m ? parseInt(m[0], 10) : 9999;
}

function populateRosterGroupFilter(roster) {
  const sel = $("rosterGroupFilter");
  if (!sel) return;
  const groupCounts = new Map();
  let unassignedCount = 0;
  for (const s of roster) {
    if (s.groupName) {
      groupCounts.set(s.groupName, (groupCounts.get(s.groupName) || 0) + 1);
    } else {
      unassignedCount += 1;
    }
  }
  const names = [...groupCounts.keys()].sort((a, b) => {
    const diff = parseGroupNum(a) - parseGroupNum(b);
    return diff !== 0 ? diff : a.localeCompare(b, "zh-Hant");
  });
  const prev = rosterGroupFilter;
  sel.innerHTML = `<option value="all">全部組別 (${names.length} 組)</option>`;
  names.forEach((g) => {
    const opt = document.createElement("option");
    opt.value = g;
    opt.textContent = `${g} (${groupCounts.get(g)}人)`;
    sel.appendChild(opt);
  });
  if (unassignedCount > 0) {
    const opt = document.createElement("option");
    opt.value = "__unassigned__";
    opt.textContent = `未分組 (${unassignedCount}人)`;
    sel.appendChild(opt);
  }
  if ([...sel.options].some((o) => o.value === prev)) {
    sel.value = prev;
  } else {
    rosterGroupFilter = "all";
    sel.value = "all";
  }
}

function renderRoster() {
  const tbody = $("rosterBody");
  if (!tbody) return;
  const q = rosterSearch.trim().toLowerCase();
  const filtered = lastRoster
    .filter((s) => {
      if (rosterFilter === "submitted" && !s.submitted) return false;
      if (rosterFilter === "can_vote" && !(s.assignedTotal > 0)) return false;
      if (rosterFilter === "done" && s.status !== "done") return false;
      if (rosterGroupFilter === "__unassigned__" && s.groupName) return false;
      if (rosterGroupFilter !== "all" && rosterGroupFilter !== "__unassigned__" && s.groupName !== rosterGroupFilter) {
        return false;
      }
      if (q) {
        const idMatch = String(s.studentId || "").toLowerCase().includes(q);
        const nameMatch = String(s.name || "").toLowerCase().includes(q);
        const grpMatch = String(s.groupName || "").toLowerCase().includes(q);
        if (!idMatch && !nameMatch && !grpMatch) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ga = a.groupName ? parseGroupNum(a.groupName) : 99999;
      const gb = b.groupName ? parseGroupNum(b.groupName) : 99999;
      if (ga !== gb) return ga - gb;
      if ((a.groupName || "") !== (b.groupName || "")) return (a.groupName || "").localeCompare(b.groupName || "", "zh-Hant");
      const ra = a.isLeader ? 0 : a.isVice ? 1 : 2;
      const rb = b.isLeader ? 0 : b.isVice ? 1 : 2;
      if (ra !== rb) return ra - rb;
      return String(a.studentId || "").localeCompare(String(b.studentId || ""));
    });

  tbody.innerHTML = "";
  if (filtered.length === 0) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td colspan="6" style="text-align:center;color:var(--muted);padding:18px;">目前無符合條件的學生資料</td>`;
    tbody.appendChild(tr);
    return;
  }

  filtered.forEach((s) => {
    const tr = document.createElement("tr");
    let voteBadge = currentReviewOpen
      ? `<span class="roster-badge synced">尚無可評他組作品</span>`
      : `<span class="roster-badge synced">互評尚未開放</span>`;
    if (s.status === "done") {
      voteBadge = `<span class="roster-badge done">✅ 已完成投票 (${s.assignedDone}/${s.assignedTotal})</span>`;
    } else if (s.status === "can_vote") {
      voteBadge = `<span class="roster-badge can-vote">🗳️ 可投票 (${s.assignedDone}/${s.assignedTotal})</span>`;
    } else if (s.status === "submitted") {
      voteBadge = `<span class="roster-badge submitted">📤 已繳交（互評未開放）</span>`;
    }
    const groupCell = s.groupName
      ? `<span class="roster-badge group">${escapeHtml(s.groupName)}</span>`
      : `<span style="color:var(--muted);">未分組</span>`;
    const roleTag = s.isLeader
      ? `<span class="roster-badge leader">👑 組長</span>`
      : s.isVice
        ? `<span class="roster-badge vice">副組長</span>`
        : "";
    tr.innerHTML = `
      <td>${groupCell}</td>
      <td>${escapeHtml(s.studentId)}</td>
      <td>${escapeHtml(s.name)}${roleTag}</td>
      <td><span class="roster-badge done">✅ 已同步</span></td>
      <td>${s.submitted ? "已繳交" : '<span style="color:var(--muted);">未繳交</span>'}</td>
      <td>${voteBadge}</td>
    `;
    tbody.appendChild(tr);
  });
}

function setRightTab(tab) {
  const isRoster = tab === "roster";
  $("tabStatsBtn").classList.toggle("active", !isRoster);
  $("tabRosterBtn").classList.toggle("active", isRoster);
  $("statsTabPanel").classList.toggle("hidden", isRoster);
  $("rosterTabPanel").classList.toggle("hidden", !isRoster);
}

$("tabStatsBtn").addEventListener("click", () => setRightTab("stats"));
$("tabRosterBtn").addEventListener("click", () => setRightTab("roster"));

document.querySelectorAll(".roster-kpi").forEach((btn) => {
  btn.addEventListener("click", () => {
    rosterFilter = btn.dataset.filter || "all";
    document.querySelectorAll(".roster-kpi").forEach((b) => b.classList.toggle("active", b === btn));
    renderRoster();
  });
});

$("rosterGroupFilter").addEventListener("change", (e) => {
  rosterGroupFilter = e.target.value || "all";
  renderRoster();
});

$("rosterSearchInput").addEventListener("input", (e) => {
  rosterSearch = e.target.value || "";
  renderRoster();
});

async function loadStats() {
  const url = currentCourseId
    ? `${API}/admin/stats?course_id=${currentCourseId}`
    : `${API}/admin/stats`;
  const res = await fetch(url, { headers: authHeaders() });
  const data = await res.json();
  if (!data.ok) return;

  lastSubmissionCount = data.submissionCount || 0;
  lastStatsItems = data.items || [];
  lastRoster = data.roster || [];
  if (data.unitStats) {
    lastUnitStats = data.unitStats;
    renderUnitStats();
  }
  currentReviewOpen = !!data.reviewOpen;
  currentReviewManualOpen = data.reviewManualOpen !== undefined ? !!data.reviewManualOpen : currentReviewOpen;
  currentReviewExpired = !!data.reviewExpired;
  if (data.reviewDeadline !== undefined) {
    currentReviewDeadline = data.reviewDeadline || "";
    if ($("reviewDeadlineInput") && document.activeElement !== $("reviewDeadlineInput")) {
      $("reviewDeadlineInput").value = isoToDatetimeLocalValue(currentReviewDeadline);
    }
  }
  renderReviewToggleState();
  const rs = data.rosterSummary || { total: lastRoster.length, groupCount: 0, submitted: 0, canVote: 0, done: 0, isLinked: false };
  $("rosterTabCount").textContent = rs.total;
  $("kpiTotal").textContent = rs.total;
  $("kpiSubmitted").textContent = rs.submitted;
  $("kpiCanVote").textContent = rs.canVote;
  $("kpiDone").textContent = rs.done;
  $("rosterLinkHint").textContent = rs.isLinked
    ? `已連結 groupstu（${rs.groupCount || 0} 組），學生可直接以分組系統帳密登入`
    : "本機課程（未連結 groupstu）";
  populateRosterGroupFilter(lastRoster);
  renderRoster();
  $("submissionCount").textContent = data.submissionCount;
  const pct = data.totalAssignments ? Math.round((data.completedAssignments / data.totalAssignments) * 100) : 0;
  $("assignProgressFill").style.width = pct + "%";
  $("assignProgressText").textContent = `${data.completedAssignments} / ${data.totalAssignments}`;
  populateSimulateSelect(lastRoster.length ? lastRoster : lastStatsItems);

  const tbody = $("statsBody");
  tbody.innerHTML = "";
  data.items.forEach((item) => {
    const tr = document.createElement("tr");

    const typeLabel = { text: "文字", url: "網址" }[item.type] || item.type;
    const avg = item.avgStars !== null ? item.avgStars.toFixed(1) + " ★" : "-";

    const commentsHtml = item.reviews
      .map((r) => `<div>★${r.stars}${r.comment ? " - " + escapeHtml(r.comment) : ""}</div>`)
      .join("");

    const groupBadge = item.groupName
      ? ` <span class="roster-badge group">${escapeHtml(item.groupName)}</span>`
      : "";
    tr.innerHTML = `
      <td>${escapeHtml(item.studentId)}</td>
      <td>${escapeHtml(item.studentName)}${groupBadge}</td>
      <td>${typeLabel}</td>
      <td>${escapeHtml(item.title || "-")}</td>
      <td>${avg}</td>
      <td>${item.reviewCount}</td>
      <td><div class="comments-list">${commentsHtml || "-"}</div></td>
      <td></td>
    `;

    const actionsCell = tr.lastElementChild;
    actionsCell.className = "row-actions";

    if (item.type === "url" && isSafeUrl(item.content)) {
      const linkA = document.createElement("a");
      linkA.className = "link-btn";
      linkA.href = item.content;
      linkA.target = "_blank";
      linkA.rel = "noopener";
      linkA.textContent = "連結";
      actionsCell.appendChild(linkA);
    }

    const editBtn = document.createElement("button");
    editBtn.className = "link-btn";
    editBtn.textContent = "編輯";
    editBtn.addEventListener("click", async () => {
      const idLabel = $("statsIdHeader").textContent || "識別碼";
      const newStudentId = prompt(`編輯${idLabel}`, item.studentId || "");
      if (newStudentId === null || !newStudentId.trim()) return;

      const nameLabel = $("statsNameHeader").textContent || "姓名";
      const newName = prompt(`編輯${nameLabel}`, item.studentName || "");
      if (newName === null || !newName.trim()) return;

      let newType = prompt("編輯類型（輸入 text 或 url）", item.type);
      if (newType === null) return;
      newType = newType.trim().toLowerCase();
      if (!["text", "url"].includes(newType)) {
        alert("類型只能是 text 或 url");
        return;
      }

      const newTitle = prompt("編輯標題", item.title || "");
      if (newTitle === null || !newTitle.trim()) return;

      const newContent = prompt(
        newType === "url" ? "編輯網址" : "編輯文字內容",
        item.content || ""
      );
      if (newContent === null || !newContent.trim()) return;

      editBtn.disabled = true;
      try {
        const res = await fetch(`${API}/admin/submissions`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            id: item.submissionId,
            studentId: newStudentId.trim(),
            name: newName.trim(),
            type: newType,
            title: newTitle.trim(),
            content: newContent.trim(),
          }),
        });
        const data = await res.json();
        if (data.ok) {
          await loadStats();
        } else if (data.error === "duplicate_id") {
          alert(`${idLabel}「${newStudentId.trim()}」已被其他作業使用，請改用其他值。`);
        } else {
          alert("儲存失敗，請稍後再試。");
        }
      } finally {
        editBtn.disabled = false;
      }
    });
    actionsCell.appendChild(editBtn);

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "link-btn";
    deleteBtn.textContent = "刪除";
    deleteBtn.addEventListener("click", async () => {
      if (!confirm(`確定要刪除「${item.studentName}」的作業嗎？此動作無法復原。`)) return;
      deleteBtn.disabled = true;
      try {
        const res = await fetch(`${API}/admin/submissions?id=${item.submissionId}`, {
          method: "DELETE",
          headers: authHeaders(),
        });
        const data = await res.json();
        if (data.ok) await loadStats();
      } finally {
        deleteBtn.disabled = false;
      }
    });
    actionsCell.appendChild(deleteBtn);

    tbody.appendChild(tr);
  });
}

// ---------- Simulate student login & voting (teacher testing tool) ----------
// Reuses the same public /api/assignments + /api/reviews endpoints that
// real students hit — those endpoints only ever trust a studentId param,
// so "simulating a login" just means the teacher picks a studentId from
// the course roster and drives the same review UI on their behalf.
let simRosterCache = [];

function getSimulatedStudentRoleInfo(student) {
  if (!student) return null;
  const grp = String(student.groupName || "").trim();
  if (!grp) {
    return {
      category: "未分組",
      badgeClass: "cat-ungrouped",
      hasEffectiveGroup: false,
      canUpload: true,
      detail: "此學生尚未加入任何分組。",
      rights: "權利：自動視為個人一組，可自行上傳／修改／刪除個人作品；互評時僅排除自己。",
    };
  }
  const leader = simRosterCache.find(
    (s) => String(s.groupName || "").trim() === grp && s.isLeader
  );
  if (!leader) {
    return {
      category: "無效分組(無組長)",
      badgeClass: "cat-invalid-group",
      hasEffectiveGroup: false,
      canUpload: true,
      detail: `原組別「${grp}」目前未指定組長。`,
      rights: "權利：自動視為個人一組，可自行上傳／修改／刪除個人作品；互評時僅排除自己。",
    };
  }
  const leaderName = leader.name || leader.studentName || leader.studentId;
  if (student.isLeader || student.isVice) {
    const roleName = student.isLeader ? "組長 👑" : "副組長 ⭐";
    return {
      category: "有效分組(有組長)-組長或副組長",
      badgeClass: "cat-leader",
      hasEffectiveGroup: true,
      canUpload: true,
      detail: `組別：「${grp}」｜身份：${roleName}（組長：${leaderName}）`,
      rights: "權利：可代表本組上傳／修改／刪除作品；互評時自動排除自己與同組。",
    };
  }
  return {
    category: "有效分組(有組長)-一般組員",
    badgeClass: "cat-member",
    hasEffectiveGroup: true,
    canUpload: false,
    detail: `組別：「${grp}」｜由組長「${leaderName}」負責上傳作品`,
    rights: "權利：隱藏上傳表單，顯示本組作品唯讀預覽；可直接進行同儕互評（排除自己與同組）。",
  };
}

let currentSimFrameUrl = "";

function clearStudentSimFrame() {
  currentSimFrameUrl = "";
  const frame = $("studentSimFrame");
  if (frame && frame.src !== "about:blank") {
    frame.src = "about:blank";
  }
}

function buildStudentSimUrl(sid) {
  if (!sid || !currentCourseId) return "";
  const student = simRosterCache.find((i) => i.studentId === sid);
  const name = student ? student.name || student.studentName || "" : "";
  const q = new URLSearchParams({
    course: String(currentCourseId),
    simulateStudentId: sid,
    simulateName: name,
    simulateAction: "upload",
  });
  return `/?${q.toString()}`;
}

function updateHeaderSimActions() {
  const sel = $("headerSimStudentSelect");
  const card = $("headerSimIdentityCard");
  const badge = $("headerSimCategoryBadge");
  const detailEl = $("headerSimDetailText");
  const rightsEl = $("headerSimRightsText");
  const frame = $("studentSimFrame");
  const openNewTab = $("headerSimOpenNewTab");
  if (!sel || !card || !frame) return;

  const sid = sel.value;
  if (!sid) {
    card.classList.add("hidden");
    clearStudentSimFrame();
    return;
  }

  const student = simRosterCache.find((i) => i.studentId === sid);
  const info = getSimulatedStudentRoleInfo(student);
  if (!info) {
    card.classList.add("hidden");
    clearStudentSimFrame();
    return;
  }

  card.classList.remove("hidden");
  badge.textContent = info.category;
  badge.className = `sim-category-badge ${info.badgeClass}`;
  detailEl.textContent = info.detail;
  rightsEl.textContent = info.rights;

  const panel = $("studentSimPanel");
  const url = buildStudentSimUrl(sid);
  if (openNewTab && url) openNewTab.href = url;
  if (panel && !panel.classList.contains("hidden") && url && url !== currentSimFrameUrl) {
    currentSimFrameUrl = url;
    frame.src = url;
  }
}

function renderSimStudentOptions() {
  const headerSel = $("headerSimStudentSelect");
  if (!headerSel) return;
  const searchVal = ($("headerSimSearchInput") ? $("headerSimSearchInput").value : "").trim().toLowerCase();
  const prev = headerSel.value;

  const filtered = simRosterCache.filter((item) => {
    if (!searchVal) return true;
    const hay = `${item.groupName || ""} ${item.studentId || ""} ${item.name || item.studentName || ""}`.toLowerCase();
    return hay.includes(searchVal);
  });

  headerSel.innerHTML = `<option value="">— 請選擇模擬學生（共 ${filtered.length} 位）—</option>`;

  filtered.forEach((item) => {
    const displayName = item.name || item.studentName || "";
    const grpPrefix = item.groupName ? `[${item.groupName}] ` : "[未分組] ";
    const roleMark = item.isLeader ? " 👑組長" : item.isVice ? " ⭐副組長" : "";
    const opt = document.createElement("option");
    opt.value = item.studentId;
    opt.textContent = `${grpPrefix}${item.studentId} ${displayName}${roleMark}`;
    headerSel.appendChild(opt);
  });

  if (prev && filtered.some((i) => i.studentId === prev)) {
    headerSel.value = prev;
  }
  updateHeaderSimActions();
}

function populateSimulateSelect(items) {
  simRosterCache = Array.isArray(items) ? items : [];
  renderSimStudentOptions();
}

if ($("toggleStudentSimBtn")) {
  $("toggleStudentSimBtn").addEventListener("click", () => {
    const panel = $("studentSimPanel");
    if (!panel) return;
    const opening = panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !opening);
    if (opening) {
      renderSimStudentOptions();
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } else {
      clearStudentSimFrame();
    }
  });
}

if ($("closeStudentSimPanelBtn")) {
  $("closeStudentSimPanelBtn").addEventListener("click", () => {
    $("studentSimPanel").classList.add("hidden");
    clearStudentSimFrame();
  });
}

if ($("headerSimSearchInput")) {
  $("headerSimSearchInput").addEventListener("input", renderSimStudentOptions);
}

if ($("headerSimStudentSelect")) {
  $("headerSimStudentSelect").addEventListener("change", updateHeaderSimActions);
}

if ($("headerSimRefreshBtn")) {
  $("headerSimRefreshBtn").addEventListener("click", () => {
    const sid = $("headerSimStudentSelect") ? $("headerSimStudentSelect").value : "";
    const url = buildStudentSimUrl(sid);
    const frame = $("studentSimFrame");
    if (frame && url) {
      currentSimFrameUrl = url;
      frame.src = url;
    }
  });
}

function isSafeUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch (e) {
    return false;
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

(function setupDashboardResizer() {
  const container = $("dashboard");
  const left = $("dashboardLeft");
  const resizer = $("dashboardResizer");
  if (!container || !left || !resizer) return;

  const STORAGE_KEY = "adminDashboardLeftPct";
  const MIN_PCT = 20;
  const MAX_PCT = 50;

  function applyPct(pct) {
    left.style.flexBasis = pct + "%";
  }

  const saved = parseFloat(localStorage.getItem(STORAGE_KEY));
  applyPct(saved >= MIN_PCT && saved <= MAX_PCT ? saved : 30);

  let dragging = false;

  resizer.addEventListener("mousedown", (e) => {
    dragging = true;
    resizer.classList.add("dragging");
    document.body.style.userSelect = "none";
    e.preventDefault();
  });

  document.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const rect = container.getBoundingClientRect();
    const pct = Math.min(MAX_PCT, Math.max(MIN_PCT, ((e.clientX - rect.left) / rect.width) * 100));
    applyPct(pct);
  });

  document.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false;
    resizer.classList.remove("dragging");
    document.body.style.userSelect = "";
    localStorage.setItem(STORAGE_KEY, parseFloat(left.style.flexBasis));
  });
})();

(async function init() {
  if (adminUsername && adminPassword) {
    const res = await fetch(`${API}/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: adminUsername, password: adminPassword }),
    });
    const data = await res.json();
    if (data.ok) {
      if (currentCourseId) {
        enterDashboard();
      } else {
        await showCourseSelector();
      }
    }
  }
})();
