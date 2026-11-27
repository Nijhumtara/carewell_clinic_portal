// ---------- 1. Data ----------
// Later, this comes from your API: fetch('/staff/schedule?date=...')
const appointments = [
  { time: "9:00 AM",  iso: "09:00", patient: "Mia Johnson",    id: "CW-1038", doctor: "Dr. Sarah Chen", visit: "General checkup",   status: "Completed", risk: "Low" },
  { time: "9:30 AM",  iso: "09:30", patient: "Noah Williams",  id: "CW-1039", doctor: "Dr. James Patel", visit: "Skin consultation", status: "Completed", risk: "Medium" },
  { time: "10:30 AM", iso: "10:30", patient: "Alex Morgan",    id: "CW-1042", doctor: "Dr. Sarah Chen", visit: "Follow-up",         status: "Confirmed", risk: "Low" },
  { time: "11:00 AM", iso: "11:00", patient: "Ethan Davis",    id: "CW-1043", doctor: "Dr. Sarah Chen", visit: "General checkup",   status: "Confirmed", risk: "High" },
  { time: "1:30 PM",  iso: "13:30", patient: "Olivia Wilson",  id: "CW-1046", doctor: "Dr. James Patel", visit: "Skin consultation", status: "Confirmed", risk: "Medium" },
  { time: "2:30 PM",  iso: "14:30", patient: "Liam Brown",     id: "CW-1047", doctor: "Dr. Sarah Chen", visit: "Follow-up",         status: "Confirmed", risk: "Low" }
];

// No-show rate (%) for the last 6 completed weeks
const weeks = [
  { label: "Aug 31", rate: 12 },
  { label: "Sep 7",  rate: 10.5 },
  { label: "Sep 14", rate: 14 },
  { label: "Sep 21", rate: 8 },
  { label: "Sep 28", rate: 9 },
  { label: "Oct 5",  rate: 6 }
];

// ---------- 2. Helpers ----------
const $ = id => document.getElementById(id);   // shortcut for getElementById

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// ---------- 3. Table rows ----------
function renderRows() {
  $("rows").innerHTML = appointments.map(a => `
    <tr>
      <td><time datetime="${a.iso}">${a.time}</time></td>
      <td>
        <span class="name">${a.patient}</span>
        <span class="sub">${a.id}</span>
      </td>
      <td>
        <span class="name">${a.doctor}</span>
        <span class="sub">${a.visit}</span>
      </td>
      <td><span class="pill ${a.status.toLowerCase()}">${a.status}</span></td>
      <td><span class="pill risk ${a.risk.toLowerCase()}">${a.risk}</span></td>
      <td>
        <button class="row-menu" type="button" aria-label="More actions for ${a.patient}">
          <i class="fa-solid fa-ellipsis"></i>
        </button>
      </td>
    </tr>`).join("");

  $("schedule-sub").textContent = `${plural(appointments.length, "appointment")} · Eastern Time (ET)`;
  $("schedule-foot").textContent = `Showing all ${plural(appointments.length, "appointment")} today`;
}

// ---------- 4. Summary cards (all calculated from the data) ----------
function renderStats() {
  const total = appointments.length;
  const doctors = new Set(appointments.map(a => a.doctor)).size;   // Set keeps unique names
  const completed = appointments.filter(a => a.status === "Completed").length;
  const high = appointments.filter(a => a.risk === "High").length;
  const medium = appointments.filter(a => a.risk === "Medium").length;

  const last = weeks[weeks.length - 1].rate;
  const previous = weeks[weeks.length - 2].rate;
  const change = Math.round((previous - last) * 10) / 10;   // positive = improved

  $("stat-total").textContent = total;
  $("stat-total-sub").textContent = `Across ${plural(doctors, "doctor")}`;

  $("stat-completed").textContent = completed;
  $("stat-completed-sub").textContent = `${plural(total - completed, "visit")} remaining`;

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
  const left = 34, right = 292, top = 12, bottom = 124;   // the plot area inside a 300 x 150 canvas
  const maxRate = 20;

  // Turn a data value into a position on the canvas
  const x = i => left + (i * (right - left)) / (weeks.length - 1);
  const y = rate => bottom - (rate / maxRate) * (bottom - top);

  // Horizontal grid lines and their % labels
  const grid = [0, 10, 20].map(v => `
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

// ---------- 6. Outreach card ----------
function renderOutreach() {
  const patient = appointments.find(a => a.risk === "High");   // first high-risk visit
  if (!patient) {
    $("outreach").hidden = true;    // nothing to follow up on today
    return;
  }

  const firstName = patient.patient.split(" ")[0];
  $("outreach-text").textContent =
    `${firstName}’s ${patient.time} visit has a high no-show risk. ` +
    `A quick reminder can help keep care on track.`;

  $("reminder-btn").addEventListener("click", event => {
    const btn = event.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> Reminder sent';
    // later: fetch('/appointments/:id/reminder', { method: 'POST' })
  });
}

// ---------- 7. Start ----------
$("today-date").textContent = new Date().toLocaleDateString("en-US", {
  weekday: "short", month: "long", day: "numeric", year: "numeric"
});

renderRows();
renderStats();
renderChart();
renderOutreach();