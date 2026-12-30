const API = "/api";
const $ = (id) => document.getElementById(id);

const STAR_HINTS = {
  1: "1★ 尚需大幅補強：內容不完整、連結無法開啟或未達基本要求",
  2: "2★ 基本完成：已繳交基本內容，但結構、美觀或完整度有明顯改進空間",
  3: "3★ 符合要求：達到作業標準，表現中規中矩、清楚易懂",
  4: "4★ 表現優良：內容完整且具巧思或亮點，整體呈現用心",
  5: "5★ 非常傑出：創意、品質與完成度俱佳，非常值得同學參考學習",
};

const params = new URLSearchParams(location.search);
const courseId = params.get("course") || localStorage.getItem("currentCourseId") || "";
const simStudentId = (params.get("simulateStudentId") || "").trim();
const simStudentName = (params.get("simulateName") || "").trim();
const isSimulation = !!simStudentId;

let studentSession = null;
if (isSimulation) {
  studentSession = { studentId: simStudentId, name: simStudentName || simStudentId };
} else {
  try {
    const parsed = JSON.parse(localStorage.getItem("session") || "null");
    if (
      parsed &&
      parsed.studentId &&
      parsed.courseId &&
      (!courseId || String(parsed.courseId) === String(courseId))
    ) {
      studentSession = parsed;
    } else {
      studentSession = null;
    }
  } catch (e) {
    studentSession = null;
  }
}

let allItems = [];
let doneCount = 0;
let requiredReviews = 0;
let activeFilter = "all";
let selectedSubmissionId = null;

// Draft state for currently selected item
let draftStars = 0;
let draftComment = "";
let isDirty = false;

function isSafeUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch (e) {
    return false;
  }
}

// Protect against accidental tab close / navigation when there are unsaved changes
window.addEventListener("beforeunload", (e) => {
  if (isDirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// Explicitly do nothing on Escape so students never lose their review screen
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.stopPropagation();
  }
});

function setDirty(flag) {
  isDirty = !!flag;
  $("ratingEditedHint").classList.toggle("hidden", !isDirty);
}

function showStateMessage(title, desc, showBack = true) {
  $("reviewWorkspace").classList.add("hidden");
  $("reviewStateMessage").classList.remove("hidden");
  $("reviewStateTitle").textContent = title;
  $("reviewStateDesc").textContent = desc;
  const backUrl = courseId ? `/?course=${encodeURIComponent(courseId)}` : "/";
  $("reviewStateAction").href = backUrl;
  $("reviewStateAction").classList.toggle("hidden", !showBack);
}

function updateProgressUI() {
  const remaining = Math.max(0, requiredReviews - doneCount);
  $("kpiDoneCount").textContent = String(doneCount);
  $("kpiRemainCount").textContent = String(remaining);
  $("kpiRequiredCount").textContent = String(requiredReviews);
  const pct = requiredReviews > 0 ? Math.min(100, Math.round((doneCount / requiredReviews) * 100)) : 0;
  $("reviewProgressFill").style.width = `${pct}%`;

  const pendingCount = allItems.filter((i) => !i.completed).length;
  $("countAll").textContent = String(allItems.length);
  $("countPending").textContent = String(pendingCount);
  $("countDone").textContent = String(doneCount);
}

function getFilteredItems() {
  if (activeFilter === "pending") return allItems.filter((i) => !i.completed);
  if (activeFilter === "done") return allItems.filter((i) => i.completed);
  return allItems;
}

function renderSidebar() {
  const list = $("reviewSidebarList");
  list.innerHTML = "";
  const items = getFilteredItems();

  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "review-sidebar-empty";
    empty.textContent =
      activeFilter === "pending"
        ? "太棒了！目前沒有未評分作品。"
        : activeFilter === "done"
        ? "尚未評分任何作品。"
        : "目前沒有可互評的作品。";
    list.appendChild(empty);
    return;
  }

  items.forEach((item, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "review-sidebar-item" +
      (item.completed ? " is-done" : "") +
      (item.submissionId === selectedSubmissionId ? " is-active" : "");

    const top = document.createElement("div");
    top.className = "rsi-top";

    const num = document.createElement("span");
    num.className = "rsi-num";
    num.textContent = `#${idx + 1}`;
    top.appendChild(num);

    const status = document.createElement("span");
    status.className = "rsi-status " + (item.completed ? "done" : "pending");
    status.textContent = item.completed ? `已評 ★${item.stars}` : "未評分";
    top.appendChild(status);

    const title = document.createElement("div");
    title.className = "rsi-title";
    title.textContent = item.title || "（未命名作品）";

    btn.appendChild(top);
    btn.appendChild(title);

    btn.addEventListener("click", () => {
      if (item.submissionId === selectedSubmissionId) return;
      if (isDirty && !confirm("目前這份作品有尚未儲存的評分或留言，確定要切換到其他作品嗎？")) {
        return;
      }
      selectSubmission(item.submissionId);
    });

    list.appendChild(btn);
  });
}

function updateStarDisplay(hoverVal = 0) {
  const showVal = hoverVal || draftStars;
  const starsWrap = $("detailStars");
  Array.from(starsWrap.children).forEach((s, idx) => {
    s.classList.toggle("on", idx < showVal);
  });

  const hintEl = $("starLiveHint");
  if (showVal >= 1 && showVal <= 5) {
    hintEl.textContent = STAR_HINTS[showVal];
    hintEl.classList.add("has-value");
  } else {
    hintEl.textContent = "請點選 1 ～ 5 顆星";
    hintEl.classList.remove("has-value");
  }

  document.querySelectorAll("#starGuideGrid .star-guide-item").forEach((el) => {
    const v = Number(el.dataset.star);
    el.classList.toggle("active", v === showVal);
  });
}

function showDetailMsg(text, type = "success") {
  const el = $("detailActionMsg");
  el.textContent = text;
  el.className = `notice ${type}`;
  el.classList.remove("hidden");
}

function clearDetailMsg() {
  $("detailActionMsg").classList.add("hidden");
}

function renderDetail(item) {
  clearDetailMsg();
  if (!item) {
    $("detailWorkTitle").textContent = "請從左側選擇一份作品";
    $("detailWorkPreview").innerHTML = "";
    $("detailRatingCard").classList.add("hidden");
    return;
  }

  $("detailRatingCard").classList.remove("hidden");

  const badge = $("detailStatusBadge");
  badge.textContent = item.completed ? `已評分（★${item.stars}，可隨時修改）` : "待評分";
  badge.style.background = item.completed ? "var(--accent)" : "var(--primary)";

  $("detailWorkTitle").textContent = item.title || "（未命名作品）";

  // Build large work preview
  const preview = $("detailWorkPreview");
  preview.innerHTML = "";
  const infoBox = document.createElement("div");
  infoBox.className = "detail-text-content";
  infoBox.style.marginBottom = "12px";
  const problemText = (item.problem || "").trim() || "（尚未填寫）";
  const featuresText = (item.features || "").trim() || "（尚未填寫）";
  infoBox.textContent = `【解決的問題（需求）】\n${problemText}\n\n【主要功能】\n${featuresText}`;
  preview.appendChild(infoBox);
  if (item.type === "text") {
    const block = document.createElement("div");
    block.className = "detail-text-content";
    block.textContent = item.content || "";
    preview.appendChild(block);
  } else if (item.type === "url" && isSafeUrl(item.content)) {
    const bar = document.createElement("div");
    bar.className = "detail-url-bar";

    const link = document.createElement("a");
    link.href = item.content;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "detail-url-link";
    link.textContent = item.content;
    bar.appendChild(link);

    const openBtn = document.createElement("a");
    openBtn.href = item.content;
    openBtn.target = "_blank";
    openBtn.rel = "noopener noreferrer";
    openBtn.className = "btn";
    openBtn.style.textDecoration = "none";
    openBtn.style.whiteSpace = "nowrap";
    openBtn.textContent = "↗ 新分頁檢視完整作品";
    bar.appendChild(openBtn);
    preview.appendChild(bar);

    // Embedded preview iframe with note (some sites block iframe via X-Frame-Options)
    const frameWrap = document.createElement("div");
    frameWrap.className = "detail-iframe-wrap";
    const iframe = document.createElement("iframe");
    iframe.src = item.content;
    iframe.title = item.title || "作品預覽";
    iframe.loading = "lazy";
    iframe.referrerPolicy = "no-referrer";
    frameWrap.appendChild(iframe);
    preview.appendChild(frameWrap);

    const tip = document.createElement("p");
    tip.className = "detail-iframe-tip";
    tip.textContent = "提示：若上方預覽區因目標網站安全限制無法顯示，請點擊右上角「↗ 新分頁檢視完整作品」開啟瀏覽，再回到本頁評分。";
    preview.appendChild(tip);
  } else {
    const p = document.createElement("p");
    p.className = "subtitle";
    p.textContent = "（此作品無可預覽內容）";
    preview.appendChild(p);
  }

  // Initialize draft state
  draftStars = Number(item.stars) || 0;
  draftComment = item.comment || "";
  setDirty(false);

  // Build star picker
  const starsWrap = $("detailStars");
  starsWrap.innerHTML = "";
  for (let i = 1; i <= 5; i++) {
    const s = document.createElement("button");
    s.type = "button";
    s.className = "star star-btn" + (i <= draftStars ? " on" : "");
    s.textContent = "★";
    s.setAttribute("aria-label", `${i} 顆星`);
    s.addEventListener("mouseenter", () => updateStarDisplay(i));
    s.addEventListener("mouseleave", () => updateStarDisplay(0));
    s.addEventListener("click", () => {
      draftStars = i;
      updateStarDisplay(0);
      setDirty(draftStars !== (Number(item.stars) || 0) || $("detailComment").value.trim() !== (item.comment || "").trim());
    });
    starsWrap.appendChild(s);
  }
  updateStarDisplay(0);

  const commentBox = $("detailComment");
  commentBox.value = draftComment;
  commentBox.oninput = () => {
    draftComment = commentBox.value;
    setDirty(draftStars !== (Number(item.stars) || 0) || draftComment.trim() !== (item.comment || "").trim());
  };

  // Quota & buttons
  const quotaReached = requiredReviews > 0 && doneCount >= requiredReviews;
  const submitBtn = $("detailSubmitBtn");
  const cancelBtn = $("detailCancelBtn");
  const quotaHint = $("detailQuotaHint");

  if (!item.completed && quotaReached) {
    submitBtn.textContent = `已達互評上限 (${requiredReviews} 份)`;
    submitBtn.disabled = true;
    quotaHint.textContent = "你已完成規定份數；若想改評這份，請先取消另一份已評分作品。";
  } else {
    submitBtn.textContent = item.completed ? "儲存修改（更新星數與留言）" : "送出評分";
    submitBtn.disabled = false;
    quotaHint.textContent = item.completed
      ? "可隨時點選上方星星調整星數並按「儲存修改」。"
      : `還剩 ${Math.max(0, requiredReviews - doneCount)} 份未評。`;
  }

  cancelBtn.classList.toggle("hidden", !item.completed);

  // Update prev/next buttons
  const filtered = getFilteredItems();
  const idx = filtered.findIndex((i) => i.submissionId === item.submissionId);
  $("prevWorkBtn").disabled = idx <= 0;
  $("nextWorkBtn").disabled = idx < 0 || idx >= filtered.length - 1;
}

function selectSubmission(submissionId) {
  selectedSubmissionId = submissionId;
  const item = allItems.find((i) => i.submissionId === submissionId) || null;
  renderSidebar();
  renderDetail(item);
}

async function loadCourseInfo() {
  if (!courseId) return;
  try {
    const res = await fetch(`${API}/settings?courseId=${encodeURIComponent(courseId)}`);
    const data = await res.json();
    if (data && data.course_name) {
      $("reviewCourseTitle").textContent = `${data.course_name} — 同儕互評工作台`;
    }
  } catch (e) {
    // ignore
  }
}

async function loadAssignments(keepSelection = true) {
  if (!studentSession || !studentSession.studentId) {
    showStateMessage("尚未登入", "請先回到課程首頁完成學生登入後，再進入全螢幕互評工作台。");
    return;
  }

  const courseParam = courseId ? `&courseId=${encodeURIComponent(courseId)}` : "";
  const res = await fetch(`${API}/assignments?studentId=${encodeURIComponent(studentSession.studentId)}${courseParam}`);
  const data = await res.json();

  if (!data.ok || !data.generated) {
    if (data.expired) {
      const d = data.reviewDeadline ? new Date(data.reviewDeadline) : null;
      const pad = (n) => String(n).padStart(2, "0");
      const dl = d && !Number.isNaN(d.getTime())
        ? `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
        : "";
      showStateMessage("互評已截止", dl ? `本課程同儕互評已於 ${dl} 截止，無法再進行評分。` : "本課程同儕互評已截止，無法再進行評分。");
    } else {
      showStateMessage("互評尚未開放", "老師尚未開放本課程的同儕互評，請稍後再回來查看。");
    }
    return;
  }

  const freshItems = data.items || [];
  // Preserve existing order on refresh so the list doesn't jump around after rating
  if (allItems.length > 0) {
    const freshMap = new Map(freshItems.map((i) => [i.submissionId, i]));
    const ordered = [];
    allItems.forEach((old) => {
      if (freshMap.has(old.submissionId)) {
        ordered.push(freshMap.get(old.submissionId));
        freshMap.delete(old.submissionId);
      }
    });
    freshMap.forEach((v) => ordered.push(v));
    allItems = ordered;
  } else {
    allItems = freshItems;
  }

  doneCount = data.doneCount ?? allItems.filter((i) => i.completed).length;
  requiredReviews = data.requiredReviews ?? allItems.length;

  $("reviewStateMessage").classList.add("hidden");
  $("reviewWorkspace").classList.remove("hidden");

  updateProgressUI();

  if (!keepSelection || !selectedSubmissionId || !allItems.some((i) => i.submissionId === selectedSubmissionId)) {
    const firstPending = allItems.find((i) => !i.completed);
    selectedSubmissionId = firstPending ? firstPending.submissionId : allItems[0]?.submissionId || null;
  }

  renderSidebar();
  const current = allItems.find((i) => i.submissionId === selectedSubmissionId) || null;
  renderDetail(current);
}

// Filter tabs
document.querySelectorAll("#reviewFilterTabs .filter-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    activeFilter = tab.dataset.filter;
    document.querySelectorAll("#reviewFilterTabs .filter-tab").forEach((t) => {
      t.classList.toggle("active", t === tab);
    });
    const filtered = getFilteredItems();
    if (filtered.length && !filtered.some((i) => i.submissionId === selectedSubmissionId)) {
      if (!isDirty || confirm("目前這份作品有尚未儲存的變更，確定切換嗎？")) {
        selectedSubmissionId = filtered[0].submissionId;
      }
    }
    renderSidebar();
    renderDetail(allItems.find((i) => i.submissionId === selectedSubmissionId) || null);
  });
});

// Prev / Next navigation
$("prevWorkBtn").addEventListener("click", () => {
  const filtered = getFilteredItems();
  const idx = filtered.findIndex((i) => i.submissionId === selectedSubmissionId);
  if (idx > 0) {
    if (isDirty && !confirm("目前有尚未儲存的評分或留言，確定切換嗎？")) return;
    selectSubmission(filtered[idx - 1].submissionId);
  }
});

$("nextWorkBtn").addEventListener("click", () => {
  const filtered = getFilteredItems();
  const idx = filtered.findIndex((i) => i.submissionId === selectedSubmissionId);
  if (idx >= 0 && idx < filtered.length - 1) {
    if (isDirty && !confirm("目前有尚未儲存的評分或留言，確定切換嗎？")) return;
    selectSubmission(filtered[idx + 1].submissionId);
  }
});

// Submit / Update rating
$("detailSubmitBtn").addEventListener("click", async () => {
  const item = allItems.find((i) => i.submissionId === selectedSubmissionId);
  if (!item) return;
  if (!draftStars) {
    showDetailMsg("請先點選 1 ～ 5 顆星再送出！", "error");
    return;
  }

  const btn = $("detailSubmitBtn");
  btn.disabled = true;
  clearDetailMsg();
  try {
    const res = await fetch(`${API}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId: courseId ? Number(courseId) : undefined,
        submissionId: item.submissionId,
        studentId: studentSession.studentId,
        stars: draftStars,
        comment: $("detailComment").value.trim(),
      }),
    });
    const d = await res.json();
    if (d.ok) {
      setDirty(false);
      await loadAssignments(true);
      showDetailMsg(item.completed ? "✅ 已更新星數與留言！" : "✅ 評分已送出！", "success");
    } else if (d.error === "review_quota_reached") {
      showDetailMsg(`已完成規定的 ${requiredReviews} 份互評`, "error");
      await loadAssignments(true);
    } else if (d.error === "review_expired") {
      showDetailMsg("互評已截止，無法再送出評分", "error");
      await loadAssignments(true);
    } else if (d.error === "review_closed") {
      showDetailMsg("互評已關閉", "error");
      await loadAssignments(true);
    } else {
      showDetailMsg(`送出失敗：${d.error || "請稍後再試"}`, "error");
    }
  } finally {
    btn.disabled = false;
  }
});

// Cancel review
$("detailCancelBtn").addEventListener("click", async () => {
  const item = allItems.find((i) => i.submissionId === selectedSubmissionId);
  if (!item || !item.completed) return;
  if (!confirm("確定要取消這筆評分並釋出投票名額嗎？")) return;

  const btn = $("detailCancelBtn");
  btn.disabled = true;
  try {
    const courseQuery = courseId ? `&courseId=${encodeURIComponent(courseId)}` : "";
    const res = await fetch(
      `${API}/reviews?studentId=${encodeURIComponent(studentSession.studentId)}&submissionId=${encodeURIComponent(item.submissionId)}${courseQuery}`,
      { method: "DELETE" }
    );
    const d = await res.json().catch(() => ({}));
    if (d.ok) {
      setDirty(false);
      await loadAssignments(true);
      showDetailMsg("已取消此筆評分，名額已釋出。", "info");
    } else {
      showDetailMsg("取消失敗，請稍後再試。", "error");
    }
  } finally {
    btn.disabled = false;
  }
});

// Init
(function init() {
  const backUrl = courseId ? `/?course=${encodeURIComponent(courseId)}` : "/";
  $("backToCourseLink").href = backUrl;

  if (isSimulation) {
    $("simBanner").classList.remove("hidden");
    $("simBannerText").textContent = `🧑‍🏫 教師模擬模式：正在以「${studentSession.studentId} ${studentSession.name}」身份進行同儕互評`;
    $("backToCourseLink").classList.add("hidden");
    $("simCloseBtn").addEventListener("click", () => window.close());
  }

  if (studentSession) {
    $("reviewIdentitySub").textContent = `目前評分身份：${studentSession.studentId} ${studentSession.name || ""}`;
  }

  loadCourseInfo();
  loadAssignments(false);
})();
