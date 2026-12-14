// Booking page. Needs api.js loaded first.
const me = requireLogin("patient");

// ======== 1. State ========
let doctors = []; // from GET /doctors
let monthDays = {}; // "2026-12-09" -> [{ time, startsAt, available }], from /availability
let zoneLabel = "ET";

const today = new Date();
today.setHours(0, 0, 0, 0); // ignore the time, keep only the date

let viewDate = new Date(today.getFullYear(), today.getMonth(), 1); // month being shown
let selectedDate = today;
let selectedSlot = null; // { time: "9:30 AM", startsAt: "2026-12-09T14:30:00.000Z" }

// Reschedule mode, opened from My appointments: index.html?reschedule=<id>&code=CW-1042&doctor=<doctorId>
const params = new URLSearchParams(window.location.search);
const rescheduleId = params.get("reschedule");

const doctorSelect = document.getElementById("doctor_list");
const visitSelect = document.getElementById("visit_type_list");
const $ = (id) => document.getElementById(id);

// "2026-12-09" for a calendar date (the calendar shows clinic dates)
const dateKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monthKey = (d) => dateKey(d).slice(0, 7);
const currentDoctor = () => doctors.find((d) => d._id === doctorSelect.value);

// ======== 2. Doctors and visit types ========
async function loadDoctors() {
  const data = await api("/doctors");
  doctors = data.doctors;
  doctorSelect.innerHTML = doctors
    .map((d) => `<option value="${d._id}">${esc(d.name)} - ${esc(d.specialty)}</option>`)
    .join("");

  if (rescheduleId && doctors.some((d) => d._id === params.get("doctor"))) {
    doctorSelect.value = params.get("doctor");
    doctorSelect.disabled = true; // same doctor, only the time changes
    visitSelect.disabled = true;
  }
  fillVisitTypes();
}

function fillVisitTypes() {
  const doctor = currentDoctor();
  visitSelect.innerHTML = (doctor?.visitTypes || [])
    .map((v) => `<option value="${esc(v)}">${esc(v)}</option>`)
    .join("");
  updateSummary();
}

// ======== 3. Availability for the month on screen ========
async function loadMonth() {
  monthDays = {};
  renderCalendar();
  try {
    const data = await api(`/doctors/${doctorSelect.value}/availability?month=${monthKey(viewDate)}`);
    zoneLabel = data.zoneLabel || "ET";
    data.days.forEach((day) => (monthDays[day.date] = day.slots));
  } catch (err) {
    showBookingError(err.message);
  }
  // First visit to this month: jump to the first day that still has free times
  const sameMonth = monthKey(selectedDate) === monthKey(viewDate);
  if (!sameMonth || !hasFreeSlot(selectedDate)) {
    const firstFree = Object.keys(monthDays).sort().find((k) => monthDays[k].some((s) => s.available));
    if (firstFree) selectedDate = new Date(`${firstFree}T00:00:00`);
  }
  renderCalendar();
  renderSlots();
}

const slotsFor = (date) => monthDays[dateKey(date)] || [];
const isClosed = (date) => slotsFor(date).length === 0; // doctor doesn't work that day
const hasFreeSlot = (date) => slotsFor(date).some((s) => s.available);
const isFullyBooked = (date) => !isClosed(date) && !hasFreeSlot(date);

// ======== 4. Calendar ========
function renderCalendar() {
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  $("month-title").textContent = viewDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  // Disable "previous" while showing the current month
  $("prev").disabled = viewDate <= today;

  // Weekday letters, then empty cells so day 1 lands on the right weekday
  let html = "MTWTFSS".split("").map((d) => `<span class="weekday">${d}</span>`).join("");
  html += "<span></span>".repeat((new Date(year, month, 1).getDay() + 6) % 7);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const past = date < today;
    const full = !past && isFullyBooked(date);
    const closed = !past && isClosed(date);

    let cls = "day";
    if (date.toDateString() === today.toDateString()) cls += " today";
    if (date.toDateString() === selectedDate.toDateString()) cls += " selected";
    if (full) cls += " full"; // fully booked: looks different from past days

    const title = full ? ' title="Fully booked"' : closed ? ' title="No appointments this day"' : "";
    html += `<button class="${cls}" data-day="${day}" ${past || full || closed ? "disabled" : ""}${title}>${day}</button>`;
  }
  $("calendar").innerHTML = html;
}

// ======== 5. Time slots ========
function renderSlots() {
  const slots = slotsFor(selectedDate);
  const available = slots.filter((s) => s.available).length;

  $("slots").innerHTML = slots
    .map((s) => {
      const cls = s.startsAt === selectedSlot?.startsAt ? "slot selected" : "slot";
      return `<button class="${cls}" data-starts="${s.startsAt}" ${s.available ? "" : "disabled"}>${s.time}</button>`;
    })
    .join("");

  // Empty state: no free slots on this day
  $("slots").hidden = available === 0;
  $("slots-empty").hidden = available !== 0;

  $("slots-title").textContent = selectedDate.toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric",
  });
  const minutes = slots[0]?.minutes || 30;
  $("slots-meta").textContent =
    `${available} available appointment${available === 1 ? "" : "s"} · ${minutes} min each · ${zoneLabel}`;
  updateSummary();
}

// ======== 6. "Your appointment" summary card ========
function updateSummary() {
  const doctor = currentDoctor();
  if (doctor) {
    $("sum-initials").textContent = doctor.initials;
    $("sum-doctor").textContent = doctor.name;
    $("sum-specialty").textContent = doctor.specialty;
  }
  $("sum-date").textContent = selectedDate.toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });
  $("sum-time").textContent = selectedSlot ? `${selectedSlot.time} (${zoneLabel})` : "Pick a time";
  const minutes = slotsFor(selectedDate)[0]?.minutes || 30;
  $("sum-visit").textContent = `${minutes} minutes · ${visitSelect.value || "Choose a visit type"}`;
}

// ======== 7. Events ========
doctorSelect.addEventListener("change", () => {
  selectedSlot = null;
  fillVisitTypes();
  loadMonth();
});
visitSelect.addEventListener("change", updateSummary);

$("calendar").addEventListener("click", (event) => {
  const btn = event.target.closest(".day");
  if (!btn) return;
  selectedDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), Number(btn.dataset.day));
  selectedSlot = null; // new date, so clear the chosen time
  renderCalendar();
  renderSlots();
});

$("slots").addEventListener("click", (event) => {
  const btn = event.target.closest(".slot");
  if (!btn) return;
  selectedSlot = { time: btn.textContent, startsAt: btn.dataset.starts };
  $("booking-error").hidden = true;
  renderSlots();
});

function changeMonth(step) {
  viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + step, 1);
  selectedSlot = null;
  loadMonth();
}
$("prev").addEventListener("click", () => changeMonth(-1));
$("next").addEventListener("click", () => changeMonth(1));

// ======== 8. Confirm booking ========
function showBookingError(message) {
  const error = $("booking-error");
  error.textContent = message;
  error.hidden = false;
}

const confirmButton = document.querySelector("#your-appointment-button button");
confirmButton.addEventListener("click", async () => {
  if (!selectedSlot) {
    showBookingError("Please pick a time first.");
    return;
  }
  confirmButton.disabled = true;
  try {
    const data = rescheduleId
      ? await api(`/appointments/${rescheduleId}/reschedule`, { method: "PATCH", body: { startsAt: selectedSlot.startsAt } })
      : await api("/appointments", {
          method: "POST",
          body: {
            doctorId: doctorSelect.value,
            visitType: visitSelect.value,
            startsAt: selectedSlot.startsAt,
            notes: $("feedback").value,
          },
        });

    const a = data.appointment;
    $("booking-error").hidden = true;
    $("confirmed-code").textContent = a.code;
    $("confirmed-when").textContent = `${a.display.longDate} at ${a.display.range} (${a.display.zone}) with ${a.doctor.name}`;
    $("your-appointment-button").hidden = true;
    $("booking-confirmed").hidden = false;
  } catch (err) {
    showBookingError(err.message); // e.g. "You already have 3 upcoming appointments."
    if (err.status === 409) {
      selectedSlot = null;
      loadMonth(); // someone else may have taken the slot: refresh
    }
  } finally {
    confirmButton.disabled = false;
  }
});

// ======== 9. Start ========
if (rescheduleId) {
  const note = $("reschedule-note");
  note.textContent = `Rescheduling ${params.get("code") || "your appointment"}: pick a new date and time.`;
  note.hidden = false;
  confirmButton.lastChild.textContent = " Confirm new time";
}

if (me) {
  loadDoctors()
    .then(loadMonth)
    .catch((err) => showBookingError(err.message));
}
