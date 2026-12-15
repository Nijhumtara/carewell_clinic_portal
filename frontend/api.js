// Shared by every page: talks to the backend and keeps the login.
// Load it BEFORE the page's own script:  <script src="api.js"></script>

// Where the Express backend runs.
// On your computer (Live Server) it uses localhost; on the live site it uses the deployed backend.
// After deploying the backend, put its URL here:
const LIVE_API = "https://carewell-api-3mdl.onrender.com";
const API_BASE = ["localhost", "127.0.0.1"].includes(window.location.hostname)
  ? "http://localhost:5000"
  : LIVE_API;

// ---------- 1. Login token ----------
// "Remember me" -> localStorage (survives closing the browser), otherwise sessionStorage.
const session = {
  save(token, user, remember) {
    const store = remember ? localStorage : sessionStorage;
    store.setItem("cw_token", token);
    store.setItem("cw_user", JSON.stringify(user));
  },
  token() {
    return localStorage.getItem("cw_token") || sessionStorage.getItem("cw_token");
  },
  user() {
    const raw = localStorage.getItem("cw_user") || sessionStorage.getItem("cw_user");
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  },
  clear() {
    ["cw_token", "cw_user"].forEach((k) => { localStorage.removeItem(k); sessionStorage.removeItem(k); });
  },
};

// ---------- 2. One function for every API call ----------
// api("/appointments/mine")  or  api("/appointments", { method: "POST", body: {...} })
// Returns the JSON answer. Throws an Error with the server's message when the request fails.
async function api(path, { method = "GET", body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = session.token();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(API_BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error("Can't reach the server. Is the backend running?");
  }

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    // Token expired: back to login
    session.clear();
    window.location.href = "login.html";
  }
  if (!res.ok) {
    const error = new Error(data.message || `Request failed (${res.status})`);
    error.status = res.status;
    error.fields = data.errors || {}; // per-field messages from /auth/register
    throw error;
  }
  return data;
}

// ---------- 3. Page guard + header ----------
// requireLogin("patient") at the top of a page: sends visitors to the right place
function requireLogin(role) {
  const user = session.user();
  if (!session.token() || !user) {
    window.location.href = "login.html";
    return null;
  }
  if (role && user.role !== role) {
    window.location.href = user.role === "staff" ? "clinic_dashboard.html" : "index.html";
    return null;
  }
  fillHeader(user);
  return user;
}

const homeFor = (role) => (role === "staff" ? "clinic_dashboard.html" : "index.html");

function fillHeader(user) {
  const box = document.querySelector(".header-info-container");
  if (!box) return;
  const initials = box.querySelector(".short-form");
  const name = box.querySelector("span");
  if (initials) initials.textContent = user.initials || "";
  if (name) name.textContent = user.fullName || "";

  const logout = box.querySelector(".log-out");
  if (logout) {
    logout.style.cursor = "pointer";
    logout.addEventListener("click", () => {
      session.clear();
      window.location.href = "login.html";
    });
  }
}

// ---------- 4. Navigation: highlight the current page ----------
document.querySelectorAll(".nav-link").forEach((link) => {
  if (link.href === window.location.href.split("?")[0]) link.classList.add("active");
});

// Escape text before putting it inside innerHTML (names and notes come from users)
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
