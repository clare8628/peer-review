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
  $("headerSimBar").classList.add("hidden");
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
  $("adminLoginCard").classList.add("hidden");
  $("courseSelectorCard").style.display = "none";
  $("mainWrap").classList.add("wide");
  $("dashboard").classList.remove("hidden");
  $("previewFrontendBtn").classList.remove("hidden");
  $("headerSimBar").classList.remove("hidden");
  $("systemSettingsBtn").classList.remove("hidden");
  $("switchCourseBtn").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
  $("simulatePanel").classList.add("hidden");
  $("simulateReviewList").innerHTML = "";
  await loadStats();
  await loadSettings();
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
  $("setReviewsPerStudent").value = s.reviews_per_student ?? "3";
  $("setReviewsPerStudent").placeholder = `預設 3 份（留空 = 自動 ${Math.max(1, lastSubmissionCount - 1)} 份）`;
  $("statsIdHeader").textContent = "學號";
  $("statsNameHeader").textContent = "姓名";
  $("setCourseGoal").value = s.course_goal || "";
  $("setAnnouncement").value = s.announcement || "";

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
    const msg = `已同步 ${data.coursesSynced} 門課程、${data.studentsSynced} 位學生`;
    if (courseId) {
      await loadSettings();
      await loadStats();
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

function renderReviewToggleState() {
  const btn = $("toggleReviewBtn");
  const txt = $("reviewStatusText");
  if (btn) {
    btn.textContent = currentReviewOpen ? "⏸ 關閉互評" : "▶️ 開放互評";
  }
  if (txt) {
    txt.textContent = currentReviewOpen
      ? "目前狀態：🟢 已開放互評（學生可自由選評其他組作品）"
      : "目前狀態：🔴 尚未開放互評";
  }
}

$("toggleReviewBtn").addEventListener("click", async () => {
  if (!currentCourseId) return;
  $("toggleReviewBtn").disabled = true;
  try {
    const nextOpen = !currentReviewOpen;
    const res = await fetch(`${API}/admin/course-settings`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        course_id: currentCourseId,
        assignment_generated: nextOpen ? "1" : "0",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      currentReviewOpen = nextOpen;
      renderReviewToggleState();
      $("assignNotice").textContent = nextOpen ? "已開放自由選評互評！" : "已關閉互評";
      $("assignNotice").classList.remove("hidden");
      await loadStats();
    } else {
      $("assignNotice").textContent = "切換失敗，請再試一次";
      $("assignNotice").classList.remove("hidden");
    }
  } finally {
    $("toggleReviewBtn").disabled = false;
  }
});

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
  currentReviewOpen = !!data.reviewOpen;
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

function canSimulatedStudentUpload(student) {
  if (!student) return false;
  const grp = String(student.groupName || "").trim();
  if (!grp) return true;
  const groupHasLeader = simRosterCache.some(
    (s) => String(s.groupName || "").trim() === grp && s.isLeader
  );
  if (!groupHasLeader) return true;
  return !!student.isLeader;
}

function updateHeaderSimActions() {
  const sel = $("headerSimStudentSelect");
  const uploadBtn = $("headerSimUploadBtn");
  const reviewBtn = $("headerSimReviewBtn");
  const hint = $("headerSimRoleHint");
  if (!sel || !uploadBtn || !reviewBtn || !hint) return;

  const sid = sel.value;
  if (!sid) {
    uploadBtn.classList.add("hidden");
    reviewBtn.classList.add("hidden");
    hint.classList.add("hidden");
    return;
  }

  const student = simRosterCache.find((i) => i.studentId === sid);
  const canUpload = canSimulatedStudentUpload(student);

  uploadBtn.classList.toggle("hidden", !canUpload);
  reviewBtn.classList.remove("hidden");

  if (!canUpload) {
    hint.textContent = "組員（僅互評）";
    hint.classList.remove("hidden");
  } else if (student && student.isLeader) {
    hint.textContent = "👑 組長";
    hint.classList.remove("hidden");
  } else {
    hint.classList.add("hidden");
  }
}

function populateSimulateSelect(items) {
  simRosterCache = Array.isArray(items) ? items : [];
  const sel = $("simulateStudentSelect");
  const headerSel = $("headerSimStudentSelect");
  const previous = sel.value;
  const headerPrev = headerSel ? headerSel.value : "";

  sel.innerHTML = "";
  if (headerSel) headerSel.innerHTML = '<option value="">— 選擇學生 —</option>';

  if (!simRosterCache.length) {
    sel.innerHTML = '<option value="">（尚無學生名單）</option>';
    updateHeaderSimActions();
    return;
  }

  simRosterCache.forEach((item) => {
    const displayName = item.name || item.studentName || "";
    const grpPrefix = item.groupName ? `[${item.groupName}] ` : "";
    const leaderMark = item.isLeader ? " 👑" : "";
    const label = `${grpPrefix}${item.studentId} ${displayName}${leaderMark}`;

    const opt = document.createElement("option");
    opt.value = item.studentId;
    opt.textContent = label;
    sel.appendChild(opt);

    if (headerSel) {
      const opt2 = document.createElement("option");
      opt2.value = item.studentId;
      opt2.textContent = label;
      headerSel.appendChild(opt2);
    }
  });

  if (previous && simRosterCache.some((i) => i.studentId === previous)) {
    sel.value = previous;
  }
  if (headerSel && headerPrev && simRosterCache.some((i) => i.studentId === headerPrev)) {
    headerSel.value = headerPrev;
  }
  updateHeaderSimActions();
}

if ($("headerSimStudentSelect")) {
  $("headerSimStudentSelect").addEventListener("change", updateHeaderSimActions);
}

if ($("headerSimUploadBtn")) {
  $("headerSimUploadBtn").addEventListener("click", () => {
    const sid = $("headerSimStudentSelect").value;
    if (!sid || !currentCourseId) return;
    const student = simRosterCache.find((i) => i.studentId === sid);
    const name = student ? student.name || student.studentName || "" : "";
    const q = new URLSearchParams({
      course: String(currentCourseId),
      simulateStudentId: sid,
      simulateName: name,
      simulateAction: "upload",
    });
    openFrontendPreview(`/?${q.toString()}`);
  });
}

if ($("headerSimReviewBtn")) {
  $("headerSimReviewBtn").addEventListener("click", () => {
    const sid = $("headerSimStudentSelect").value;
    if (!sid || !currentCourseId) return;
    const student = simRosterCache.find((i) => i.studentId === sid);
    const name = student ? student.name || student.studentName || "" : "";
    const q = new URLSearchParams({
      course: String(currentCourseId),
      simulateStudentId: sid,
      simulateName: name,
    });
    window.open(`/review.html?${q.toString()}`, "_blank", "noopener");
  });
}

async function loadSimulateAssignments(studentId) {
  const courseParam = currentCourseId ? `&courseId=${currentCourseId}` : "";
  const res = await fetch(`${API}/assignments?studentId=${encodeURIComponent(studentId)}${courseParam}`);
  const data = await res.json();

  const items = data.generated ? data.items || [] : [];
  $("simulateReviewNotReady").classList.toggle("hidden", items.length > 0);

  const list = $("simulateReviewList");
  list.innerHTML = "";

  items.forEach((item) => {
    const el = document.createElement("div");
    el.className = "review-item" + (item.completed ? " completed" : "");

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = item.completed ? "已完成" : "待評分";
    badge.style.background = item.completed ? "var(--accent)" : "var(--primary)";
    el.appendChild(badge);

    const previewDiv = document.createElement("div");
    previewDiv.className = "submission-preview";
    if (item.title) {
      const h = document.createElement("h3");
      h.textContent = item.title;
      previewDiv.appendChild(h);
    }
    if (item.type === "text") {
      const div = document.createElement("div");
      div.className = "text-block";
      div.textContent = item.content;
      previewDiv.appendChild(div);
    } else if (item.type === "url" && isSafeUrl(item.content)) {
      const a = document.createElement("a");
      a.href = item.content;
      a.target = "_blank";
      a.rel = "noopener";
      a.className = "url-block";
      a.textContent = item.content;
      previewDiv.appendChild(a);
    }
    el.appendChild(previewDiv);

    const starsLabel = document.createElement("label");
    starsLabel.textContent = "評分";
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
    commentLabel.textContent = "留言回饋（選填）";
    el.appendChild(commentLabel);

    const commentBox = document.createElement("textarea");
    commentBox.value = item.comment || "";
    el.appendChild(commentBox);

    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";
    const submitBtn = document.createElement("button");
    submitBtn.className = "btn";
    const doneCount = data.doneCount ?? items.filter((i) => i.completed).length;
    const requiredReviews = data.requiredReviews ?? items.length;
    const quotaReached = requiredReviews > 0 && doneCount >= requiredReviews;
    if (!item.completed && quotaReached) {
      submitBtn.textContent = `已達上限 (${requiredReviews} 份)`;
      submitBtn.disabled = true;
    } else {
      submitBtn.textContent = item.completed ? "更新評分" : "送出評分";
    }
    submitBtn.addEventListener("click", async () => {
      if (!rating) return;
      submitBtn.disabled = true;
      try {
        const res2 = await fetch(`${API}/reviews`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseId: currentCourseId,
            submissionId: item.submissionId,
            studentId,
            stars: rating,
            comment: commentBox.value.trim(),
          }),
        });
        const d = await res2.json();
        if (d.ok) {
          await loadSimulateAssignments(studentId);
          await loadStats();
        } else if (d.error) {
          alert(`送出失敗：${d.error}`);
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
        cancelBtn.disabled = true;
        try {
          const courseQuery = currentCourseId ? `&courseId=${encodeURIComponent(currentCourseId)}` : "";
          const delRes = await fetch(
            `${API}/reviews?studentId=${encodeURIComponent(studentId)}&submissionId=${encodeURIComponent(item.submissionId)}${courseQuery}`,
            { method: "DELETE" }
          );
          const delData = await delRes.json().catch(() => ({}));
          if (delData.ok) {
            await loadSimulateAssignments(studentId);
            await loadStats();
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

$("simulateLoginBtn").addEventListener("click", async () => {
  const studentId = $("simulateStudentSelect").value;
  if (!studentId) {
    alert("請先選擇一位學生");
    return;
  }
  const student = simRosterCache.find((i) => i.studentId === studentId) || lastStatsItems.find((i) => i.studentId === studentId);
  const name = student ? student.name || student.studentName || "" : "";
  const q = new URLSearchParams({
    course: String(currentCourseId || ""),
    simulateStudentId: studentId,
    simulateName: name,
  });
  window.open(`/review.html?${q.toString()}`, "_blank", "noopener");
});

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
