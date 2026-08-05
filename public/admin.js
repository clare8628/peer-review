const API = "/api";
const $ = (id) => document.getElementById(id);
let adminUsername = sessionStorage.getItem("adminUsername") || "";
let adminPassword = sessionStorage.getItem("adminPassword") || "";

function authHeaders() {
  return {
    "Content-Type": "application/json",
    "x-admin-username": adminUsername,
    "x-admin-password": adminPassword,
  };
}

async function loadCourseInfo() {
  try {
    const res = await fetch(`${API}/settings`);
    const data = await res.json();
    $("courseSub").textContent = `${data.course_name || ""} · ${data.semester || ""}`;
  } catch (e) {}
}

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
  enterDashboard();
});

$("logoutBtn").addEventListener("click", () => {
  sessionStorage.removeItem("adminUsername");
  sessionStorage.removeItem("adminPassword");
  location.reload();
});

async function enterDashboard() {
  $("adminLoginCard").classList.add("hidden");
  $("settingsCard").classList.remove("hidden");
  $("assignCard").classList.remove("hidden");
  $("statsCard").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
  await loadSettings();
  await loadStats();
}

async function loadSettings() {
  const res = await fetch(`${API}/admin/settings`, { headers: authHeaders() });
  const data = await res.json();
  if (!data.ok) return;
  const s = data.settings;
  $("setSemester").value = s.semester || "";
  $("setCourseName").value = s.course_name || "";
  $("setClassSize").value = s.class_size || "";
  $("setUploadPassword").value = s.upload_password || "";
  $("setAdminUsername").value = s.admin_username || "";
  $("setAdminPassword").value = s.admin_password || "";
  $("setReviewsPerStudent").value = s.reviews_per_student || "";
  $("setIdLabel").value = s.id_label || "";
  $("statsIdHeader").textContent = s.id_label || "學號";
}

$("saveSettingsBtn").addEventListener("click", async () => {
  const body = {
    semester: $("setSemester").value.trim(),
    course_name: $("setCourseName").value.trim(),
    class_size: $("setClassSize").value.trim(),
    upload_password: $("setUploadPassword").value.trim(),
    admin_username: $("setAdminUsername").value.trim(),
    admin_password: $("setAdminPassword").value.trim(),
    reviews_per_student: $("setReviewsPerStudent").value.trim(),
    id_label: $("setIdLabel").value.trim(),
  };
  const res = await fetch(`${API}/admin/settings`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (data.ok) {
    adminUsername = body.admin_username;
    adminPassword = body.admin_password;
    sessionStorage.setItem("adminUsername", adminUsername);
    sessionStorage.setItem("adminPassword", adminPassword);
    $("settingsSaved").classList.remove("hidden");
    setTimeout(() => $("settingsSaved").classList.add("hidden"), 2500);
    loadCourseInfo();
  }
});

$("generateBtn").addEventListener("click", async () => {
  $("generateBtn").disabled = true;
  try {
    const res = await fetch(`${API}/admin/generate-assignments`, {
      method: "POST",
      headers: authHeaders(),
    });
    const data = await res.json();
    if (data.ok) {
      $("assignNotice").textContent = `已產生 ${data.newAssignments} 筆新的互評任務`;
      $("assignNotice").classList.remove("hidden");
      await loadStats();
    } else {
      $("assignNotice").textContent = data.error === "not_enough_submissions"
        ? "作業數量不足，至少需要 2 份作業才能互評"
        : "發生錯誤";
      $("assignNotice").classList.remove("hidden");
    }
  } finally {
    $("generateBtn").disabled = false;
  }
});

async function loadStats() {
  const res = await fetch(`${API}/admin/stats`, { headers: authHeaders() });
  const data = await res.json();
  if (!data.ok) return;

  $("submissionCount").textContent = data.submissionCount;
  const pct = data.totalAssignments ? Math.round((data.completedAssignments / data.totalAssignments) * 100) : 0;
  $("assignProgressFill").style.width = pct + "%";
  $("assignProgressText").textContent = `${data.completedAssignments} / ${data.totalAssignments}`;

  const tbody = $("statsBody");
  tbody.innerHTML = "";
  data.items.forEach((item) => {
    const tr = document.createElement("tr");

    const typeLabel = { text: "文字", url: "網址" }[item.type] || item.type;
    const avg = item.avgStars !== null ? item.avgStars.toFixed(1) + " ★" : "-";

    const commentsHtml = item.reviews
      .map((r) => `<div>★${r.stars}${r.comment ? " - " + escapeHtml(r.comment) : ""}</div>`)
      .join("");

    tr.innerHTML = `
      <td>${escapeHtml(item.studentId)}</td>
      <td>${escapeHtml(item.studentName)}</td>
      <td>${typeLabel}</td>
      <td>${escapeHtml(item.title || "-")}</td>
      <td>${avg}</td>
      <td>${item.reviewCount}</td>
      <td><div class="comments-list">${commentsHtml || "-"}</div></td>
      <td></td>
    `;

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
    tr.lastElementChild.appendChild(deleteBtn);

    tbody.appendChild(tr);
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

(async function init() {
  await loadCourseInfo();
  if (adminUsername && adminPassword) {
    const res = await fetch(`${API}/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: adminUsername, password: adminPassword }),
    });
    const data = await res.json();
    if (data.ok) {
      enterDashboard();
    }
  }
})();
