// ---------- 1. Data ----------
// Filled from the API (needs api.js loaded first):
//   GET /staff/schedule -> today's appointments,  GET /staff/reports -> no-show rates
const me = requireLogin("staff");
let appointments = [];
let weeks = [];      // [{ label: "Aug 31", rate: 12 }, ...] last 6 completed weeks
let byDoctor = [];   // [{ label: "Dr. Sarah Chen", rate: 7 }, ...]
let byTime = [];     // [{ label: "Morning (9–12)", rate: 7 }, ...]
let zoneLabel = "ET";

// One API row -> the shape this page was designed with
function toRow(a) {
  return {
    apiId: a._id,
    time: a.time, iso: a.iso,
    patient: a.patient, id: a.code,
    doctor: a.doctor, visit: a.visit,
    status: a.statusLabel,            // "Confirmed" | "Completed" | "No-show"
    risk: a.risk,                     // "High" | "Medium" | "Low" | null
    reminderSent: a.reminderSent,
    started: a.started,               // outcome can only be marked once the visit has started
  };
}

let todayKey = null;   // today's date in clinic time, from the server, e.g. "2026-12-14"

// date = "2026-12-16" to show another day; empty = today
async function loadData(date = "") {
  try {
    const query = date ? `?date=${date}` : "";
    const [schedule, reports] = await Promise.all([api(`/staff/schedule${query}`), api("/staff/reports")]);
    appointments = schedule.appointments.map(toRow);
    zoneLabel = schedule.zoneLabel;
    if (!todayKey) {
      todayKey = schedule.date;
      $("today-date").textContent = schedule.longDate;
    }
    $("schedule-date").value = schedule.date;
    $("schedule-title").textContent =
      schedule.date === todayKey ? "Today’s schedule" : `Schedule · ${schedule.longDate}`;
    ({ weeks, byDoctor, byTime } = reports);
  } catch (err) {
    $("rows").innerHTML = `<tr><td colspan="6">${esc(err.message)}</td></tr>`;
    return;
  }
  renderRows();
  renderStats();
  showReport("week");
  renderOutreach();
}

// risk can be null when the ML service was down at booking time -> shown as "Not scored"
const riskText = risk => risk || "Not scored";
const riskClass = risk => (risk ? risk.toLowerCase() : "none");

// ---------- 2. Helpers ----------
const $ = id => document.getElementById(id);   // shortcut for getElementById

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// ---------- 3. Table rows ----------
function renderRows() {
  if (appointments.length === 0) {
    $("rows").innerHTML = `<tr><td colspan="6" class="sub">No appointments today.</td></tr>`;
  } else $("rows").innerHTML = appointments.map((a, index) => `
    <tr>
      <td><time datetime="${a.iso}">${a.time}</time></td>
      <td>
        <span class="name">${esc(a.patient)}</span>
        <span class="sub">${a.id}</span>
      </td>
      <td>
        <span class="name">${esc(a.doctor)}</span>
        <span class="sub">${esc(a.visit)}</span>
      </td>
      <td><span class="pill ${a.status.toLowerCase().replace(" ", "-")}">${a.status}</span></td>
      <td>
        <span class="pill risk ${riskClass(a.risk)}">${riskText(a.risk)}</span>
        ${a.reminderSent ? '<span class="sub reminder-note"><i class="fa-solid fa-check"></i> Reminder sent</span>' : ""}
      </td>
      <td>
        <button class="row-menu" type="button" data-index="${index}" aria-haspopup="menu" aria-label="More actions for ${esc(a.patient)}">
          <i class="fa-solid fa-ellipsis"></i>
        </button>
      </td>
    </tr>`).join("");

  $("schedule-sub").textContent = `${plural(appointments.length, "appointment")} · ${zoneLabel}`;
  $("schedule-foot").textContent = `Showing all ${plural(appointments.length, "appointment")} today`;
}

// ---------- 4. Summary cards (all calculated from the data) ----------
function renderStats() {
  const total = appointments.length;
  const doctors = new Set(appointments.map(a => a.doctor)).size;   // Set keeps unique names
  const completed = appointments.filter(a => a.status === "Completed").length;
  const noShows = appointments.filter(a => a.status === "No-show").length;
  const high = appointments.filter(a => a.risk === "High").length;
  const medium = appointments.filter(a => a.risk === "Medium").length;

  const last = weeks.length ? weeks[weeks.length - 1].rate : 0;
  const previous = weeks.length > 1 ? weeks[weeks.length - 2].rate : last;
  const change = Math.round((previous - last) * 10) / 10;   // positive = improved

  $("stat-total").textContent = total;
  $("stat-total-sub").textContent = `Across ${plural(doctors, "doctor")}`;

  $("stat-completed").textContent = completed;
  $("stat-completed-sub").textContent =
    `${plural(total - completed - noShows, "visit")} remaining` +
    (noShows ? ` · ${noShows} no-show` : "");

  $("stat-risk").textContent = high + medium;
  $("stat-risk-sub").textContent = `${high} high · ${medium} medium`;

  $("stat-rate").textContent = `${last}%`;
  $("stat-rate-sub").textContent =
    change === 0
      ? "No change vs. prior week"
      : `${change > 0 ? "↓" : "↑"} ${Math.abs(change)} pts vs. prior week`;

  // No-show rate card on the right
  $("rate-value").textContent = `${last}%`;

  const delta = $("rate-delta");
  delta.className = change < 0 ? "delta worse" : "delta";
  delta.innerHTML = `<i class="fa-solid fa-arrow-${change < 0 ? "up" : "down"}"></i> ${Math.abs(change)} pts`;

  $("rate-caption").textContent =
    `${last} of 100 visits were missed last week. ` +
    `${change < 0 ? "Up" : "Down"} from ${previous}% the week before.`;
}

// ---------- 5. Line chart, drawn as SVG ----------
function renderChart() {
  // New database: no finished visits yet, so there is no rate to draw
  if (!weeks.some(w => w.visits > 0)) {
    $("chart").innerHTML = `<p class="small muted">No finished visits yet. The chart fills in once staff mark visits as attended or no-show.</p>`;
    return;
  }
  const left = 34, right = 292, top = 12, bottom = 124;   // the plot area inside a 300 x 150 canvas
  // Top of the scale: at least 20%, rounded up to the next 10 so every point fits
  const maxRate = Math.max(20, Math.ceil(Math.max(...weeks.map(w => w.rate)) / 10) * 10);

  // Turn a data value into a position on the canvas
  const x = i => left + (i * (right - left)) / (weeks.length - 1);
  const y = rate => bottom - (rate / maxRate) * (bottom - top);

  // Horizontal grid lines and their % labels
  const grid = [0, maxRate / 2, maxRate].map(v => `
    <line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="#e1e7ef" stroke-width="1"/>
    <text x="${left - 6}" y="${y(v) + 3}" text-anchor="end" font-size="8" fill="#a9b2bf">${v}%</text>`).join("");

  // The line, the shaded area under it, and a dot on every week
  const points = weeks.map((w, i) => `${x(i)},${y(w.rate)}`).join(" ");
  const area = `${points} ${x(weeks.length - 1)},${bottom} ${x(0)},${bottom}`;

  const dots = weeks.map((w, i) =>
    `<circle cx="${x(i)}" cy="${y(w.rate)}" r="2.5" fill="#2468d4"/>`).join("");

  const labels = weeks.map((w, i) =>
    `<text x="${x(i)}" y="${bottom + 16}" text-anchor="middle" font-size="8" fill="#63758a">${w.label}</text>`).join("");

  $("chart").innerHTML = `
    <svg viewBox="0 0 300 150" role="img" aria-label="No-show rate by week, ${weeks[0].rate}% to ${weeks[weeks.length - 1].rate}%">
      ${grid}
      <polygon points="${area}" fill="#eaf2ff"/>
      <polyline points="${points}" fill="none" stroke="#2468d4" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
      ${labels}
    </svg>`;
}

// ---------- 5b. Report tabs: week (line chart), doctor and time of day (bars) ----------
const reportSubtitles = {
  week:   "By week · Last 6 completed weeks",
  doctor: "By doctor · Last 6 completed weeks",
  time:   "By time of day · Last 6 completed weeks"
};

function renderBars(items) {
  if (!items.length) {
    $("chart").innerHTML = `<p class="small muted">No finished visits yet.</p>`;
    return;
  }
  const maxRate = Math.max(20, ...items.map(item => item.rate));   // keeps bars inside the track
  $("chart").innerHTML = items.map(item => `
    <div class="bar-row">
      <span class="bar-label">${esc(item.label)}</span>
      <div class="bar-track"><div class="bar-fill" style="width: ${(item.rate / maxRate) * 100}%"></div></div>
      <span class="bar-value">${item.rate}%</span>
    </div>`).join("");
}

function showReport(type) {
  document.querySelectorAll(".report-tab").forEach(tab =>
    tab.setAttribute("aria-selected", tab.dataset.report === type ? "true" : "false"));
  $("report-sub").textContent = reportSubtitles[type];

  // The big "6%" and the caption belong to the weekly view only
  $("rate-row").hidden = type !== "week";
  $("rate-caption").hidden = type !== "week";

  if (type === "week") renderChart();
  if (type === "doctor") renderBars(byDoctor);
  if (type === "time") renderBars(byTime);
}

document.querySelectorAll(".report-tab").forEach(tab =>
  tab.addEventListener("click", () => showReport(tab.dataset.report)));

// ---------- 6. Outreach card ----------
function renderOutreach() {
  const highRisk = appointments.filter(a => a.risk === "High");   // every high-risk visit
  if (highRisk.length === 0) {
    $("outreach").hidden = true;    // nothing to follow up on today
    return;
  }
  $("outreach").hidden = false;

  if (highRisk.length === 1) {
    const firstName = highRisk[0].patient.split(" ")[0];
    $("outreach-text").textContent =
      `${firstName}’s ${highRisk[0].time} visit has a high no-show risk. ` +
      `A quick reminder can help keep care on track.`;
    $("outreach-list").innerHTML = "";
  } else {
    $("outreach-text").textContent =
      `${highRisk.length} visits today have a high no-show risk. ` +
      `A quick reminder can help keep care on track.`;
    $("outreach-list").innerHTML = highRisk.map(a =>
      `<li>${a.time} · ${esc(a.patient)}${a.reminderSent ? ' <i class="fa-solid fa-check"></i>' : ""}</li>`).join("");
  }

  const unsent = highRisk.filter(a => !a.reminderSent && !a.started);
  const btn = $("reminder-btn");
  btn.disabled = unsent.length === 0;
  btn.innerHTML = unsent.length === 0
    ? `<i class="fa-solid fa-check"></i> ${highRisk.length === 1 ? "Reminder sent" : "Reminders sent"}`
    : `<i class="fa-regular fa-paper-plane"></i> ${unsent.length === 1 ? "Send visit reminder" : `Send ${unsent.length} reminders`}`;
}

$("reminder-btn").addEventListener("click", async () => {
  $("reminder-btn").disabled = true;
  const unsent = appointments.filter(a => a.risk === "High" && !a.reminderSent && !a.started);
  for (const a of unsent) {
    try {
      await api(`/appointments/${a.apiId}/reminder`, { method: "POST" });
      a.reminderSent = true;
    } catch (err) {
      alert(`${a.patient}: ${err.message}`);
    }
  }
  renderRows();
  renderOutreach();
});

// ---------- 6b. The ••• menu on each row ----------
const menu = $("menu-popup");
let menuIndex = null;   // which row the menu is open for

function closeMenu() {
  menu.hidden = true;
  menuIndex = null;
}

$("rows").addEventListener("click", event => {
  const btn = event.target.closest(".row-menu");
  if (!btn) return;
  event.stopPropagation();

  const index = Number(btn.dataset.index);
  if (menuIndex === index) { closeMenu(); return; }   // second click closes it
  menuIndex = index;

  const a = appointments[index];
  menu.querySelector('[data-menu="attended"]').disabled = !a.started || a.status === "Completed";
  menu.querySelector('[data-menu="no-show"]').disabled = !a.started || a.status === "No-show";
  menu.querySelector('[data-menu="reminder"]').disabled = a.started || Boolean(a.reminderSent);

  // Place the menu under the clicked button, lined up with its right edge
  const rect = btn.getBoundingClientRect();
  menu.hidden = false;
  menu.style.top = `${rect.bottom + window.scrollY + 4}px`;
  menu.style.left = `${rect.right + window.scrollX - menu.offsetWidth}px`;
});

menu.addEventListener("click", async event => {
  const item = event.target.closest("[data-menu]");
  if (!item || menuIndex === null) return;
  const a = appointments[menuIndex];
  closeMenu();

  try {
    if (item.dataset.menu === "reminder") {
      await api(`/appointments/${a.apiId}/reminder`, { method: "POST" });
      a.reminderSent = true;
    } else {
      const status = item.dataset.menu === "attended" ? "attended" : "no_show";
      const data = await api(`/appointments/${a.apiId}/outcome`, { method: "PATCH", body: { status } });
      a.status = data.appointment.statusLabel;
    }
  } catch (err) {
    alert(err.message);
  }

  renderRows();
  renderStats();
  renderOutreach();
});

document.addEventListener("click", event => {
  if (!menu.hidden && !menu.contains(event.target)) closeMenu();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeMenu();
});

// ---------- 7. Start ----------
// Pick another day in the date box -> load that day's schedule
$("schedule-date").addEventListener("change", (event) => loadData(event.target.value));

if (me) loadData();