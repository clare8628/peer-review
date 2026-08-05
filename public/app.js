const API = "/api";
let session = JSON.parse(localStorage.getItem("session") || "null");
let currentType = "text";

const $ = (id) => document.getElementById(id);

let idLabelText = null;

function applyIdLabel() {
  const el = $("studentIdLabel");
  if (el) el.textContent = idLabelText || t("student_id");
}

async function loadCourseInfo() {
  try {
    const res = await fetch(`${API}/settings`);
    const data = await res.json();
    $("courseTitle").textContent = data.course_name || t("app_title");
    $("courseSub").textContent = data.semester || "";
    idLabelText = data.id_label && data.id_label.trim() ? data.id_label.trim() : null;
    applyIdLabel();
  } catch (e) {
    /* non-fatal */
  }
}

if ($("langToggle")) {
  $("langToggle").addEventListener("click", applyIdLabel);
}

function showStep(step) {
  $("loginCard").classList.toggle("hidden", step !== "login");
  $("submitCard").classList.toggle("hidden", step !== "main");
  $("reviewCard").classList.toggle("hidden", step !== "main");
  $("sessionBar").classList.toggle("hidden", step !== "main");
  if (step === "main" && session) {
    $("sessionName").textContent = session.name;
  }
}

$("logoutBtn").addEventListener("click", () => {
  session = null;
  localStorage.removeItem("session");
  $("uploadPassword").value = "";
  $("studentId").value = "";
  $("studentName").value = "";
  showStep("login");
});

// ---------- Login ----------
$("loginBtn").addEventListener("click", async () => {
  const uploadPassword = $("uploadPassword").value.trim();
  const studentId = $("studentId").value.trim();
  const studentName = $("studentName").value.trim();
  $("loginError").classList.add("hidden");

  if (!uploadPassword || !studentId || !studentName) {
    $("loginError").textContent = t("login_error");
    $("loginError").classList.remove("hidden");
    return;
  }

  try {
    const res = await fetch(`${API}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, name: studentName, uploadPassword }),
    });
    const data = await res.json();
    if (!data.ok) {
      $("loginError").textContent = t("login_error");
      $("loginError").classList.remove("hidden");
      return;
    }
    session = { studentId: data.studentId, name: data.name };
    localStorage.setItem("session", JSON.stringify(session));
    afterLogin();
  } catch (e) {
    $("loginError").textContent = t("login_error");
    $("loginError").classList.remove("hidden");
  }
});

async function afterLogin() {
  showStep("main");
  await loadMySubmission();
  await loadAssignments();
}

// ---------- Submit work ----------
document.querySelectorAll(".type-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".type-tab").forEach((t2) => t2.classList.remove("active"));
    tab.classList.add("active");
    currentType = tab.dataset.type;
    $("fieldText").classList.toggle("hidden", currentType !== "text");
    $("fieldUrl").classList.toggle("hidden", currentType !== "url");
  });
});

$("submitWorkBtn").addEventListener("click", async () => {
  const title = $("workTitle").value.trim();
  const payload = {
    studentId: session.studentId,
    name: session.name,
    type: currentType,
    title,
  };

  if (currentType === "text") {
    payload.content = $("workText").value.trim();
    if (!payload.content) return;
  } else if (currentType === "url") {
    payload.content = $("workUrl").value.trim();
    if (!payload.content) return;
  }

  $("submitWorkBtn").disabled = true;
  try {
    const res = await fetch(`${API}/submissions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.ok) {
      $("submitNotice").classList.remove("hidden");
      await loadMySubmission();
      await loadGallery();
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
  if (item.type === "text") {
    const div = document.createElement("div");
    div.className = "text-block";
    div.textContent = item.content;
    container.appendChild(div);
  } else if (item.type === "url") {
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
  const res = await fetch(`${API}/submissions?studentId=${encodeURIComponent(session.studentId)}`);
  const data = await res.json();
  if (data.ok && data.submission) {
    $("mySubmissionBlock").classList.remove("hidden");
    $("submitWorkBtn").textContent = t("resubmit_btn");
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
    const res = await fetch(`${API}/submissions?studentId=${encodeURIComponent(session.studentId)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (data.ok) {
      $("workTitle").value = "";
      $("workText").value = "";
      $("workUrl").value = "";
      await loadMySubmission();
      await loadGallery();
    }
  } finally {
    $("deleteSubmissionBtn").disabled = false;
  }
});

// ---------- Peer review ----------
async function loadAssignments() {
  const res = await fetch(`${API}/assignments?studentId=${encodeURIComponent(session.studentId)}`);
  const data = await res.json();

  if (!data.generated) {
    $("reviewNotReady").classList.remove("hidden");
    $("reviewProgressBlock").classList.add("hidden");
    $("reviewList").innerHTML = "";
    return;
  }
  $("reviewNotReady").classList.add("hidden");

  const items = data.items || [];
  const doneCount = items.filter((i) => i.completed).length;
  $("reviewProgressBlock").classList.remove("hidden");
  const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;
  $("progressFill").style.width = pct + "%";
  $("progressText").textContent = `${doneCount} / ${items.length}`;

  const list = $("reviewList");
  list.innerHTML = "";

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
    let rating = 0;
    for (let i = 1; i <= 5; i++) {
      const s = document.createElement("span");
      s.textContent = "★";
      s.dataset.value = i;
      s.className = "star";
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
    el.appendChild(commentBox);

    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";
    const submitBtn = document.createElement("button");
    submitBtn.className = "btn";
    submitBtn.textContent = item.completed ? t("update_review_btn") : t("submit_review_btn");
    submitBtn.addEventListener("click", async () => {
      if (!rating) return;
      submitBtn.disabled = true;
      try {
        const res2 = await fetch(`${API}/reviews`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assignmentId: item.assignmentId,
            studentId: session.studentId,
            stars: rating,
            comment: commentBox.value.trim(),
          }),
        });
        const d = await res2.json();
        if (d.ok) {
          await loadAssignments();
        }
      } finally {
        submitBtn.disabled = false;
      }
    });
    btnRow.appendChild(submitBtn);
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
    if (!img.naturalWidth || !img.clientWidth) return;
    const renderedHeight = img.clientWidth * (img.naturalHeight / img.naturalWidth);
    const shift = Math.max(0, renderedHeight - wrap.clientHeight);
    img.style.setProperty("--hover-shift", `-${shift}px`);
  };
  img.addEventListener("load", recalc);
  if (img.complete) recalc();
  window.addEventListener("resize", recalc);
}

async function loadGallery() {
  try {
    const res = await fetch(`${API}/gallery`);
    const data = await res.json();
    const items = (data.ok && data.items) || [];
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

      const body = document.createElement("div");
      body.className = "card-body";

      const h = document.createElement("h3");
      h.textContent = item.title || t("untitled_work");
      body.appendChild(h);

      const author = document.createElement("p");
      author.className = "author";
      author.textContent = t("by_label").replace("%s", item.studentName);
      body.appendChild(author);

      card.appendChild(body);
      grid.appendChild(card);
    });
  } catch (e) {
    /* non-fatal */
  }
}

// ---------- Init ----------
(async function init() {
  await loadCourseInfo();
  await loadGallery();
  if (session && session.studentId) {
    afterLogin();
  } else {
    showStep("login");
  }
})();
