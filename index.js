// --------Navigation--------
const navLinks = document.querySelectorAll(".nav-link");

// Loop through them and find the one that matches the current URL
navLinks.forEach((link) => {
  if (link.href === window.location.href) {
    link.classList.add("active"); // Turns it blue
  }
});

// ======== Choose Doctors ========

// Keep each doctor and their department together in one object
const doctors = [
  { name: "Dr. Sarah Chen", department: "General Medicine" },
  { name: "Dr. Omar Faroq", department: "Surgery" },
  { name: "Dr. Arohi Ruhi", department: "Psychiatry" },
];
const visitTypes = ["General Checkup", "Heart Disease"];

const doctorSelect = document.getElementById("doctor_list");
const visitSelect = document.getElementById("visit_type_list");

function doctorVisit() {
  // Doctors dropdown
  let doctorHtml = "";
  doctors.forEach((doc) => {
    doctorHtml += `<option value="${doc.name}">${doc.name} - ${doc.department}</option>`;
  });
  doctorSelect.innerHTML = doctorHtml;

  // Visit type dropdown
  let visitHtml = "";
  visitTypes.forEach((v) => {
    visitHtml += `<option value="${v}">${v}</option>`;
  });
  visitSelect.innerHTML = visitHtml;
}

doctorVisit();

// ======== Pick Date and Time ========

// ---------- 1. Data ----------
// The time slots, written out by hand (no loops or time formatting needed)
const TIMES = [
  "9:00 AM",
  "9:30 AM",
  "10:00 AM",
  "10:30 AM",
  "11:00 AM",
  "11:30 AM",
  "1:00 PM",
  "1:30 PM",
  "2:00 PM",
];

// DEMO ONLY: fake "already booked" rule.
// Replace with real data from your server later.
function isBooked(date, i) {
  return (date.getDate() * 5 + i * 3) % 7 === 0;
}

// ---------- 2. State ----------
const today = new Date();
today.setHours(0, 0, 0, 0); // ignore the time, keep only the date

let viewDate = new Date(today.getFullYear(), today.getMonth(), 1); // month being shown
let selectedDate = today;
let selectedTime = null; // e.g. "9:30 AM", or null

// ---------- 3. Calendar ----------
function renderCalendar() {
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  document.getElementById("month-title").textContent =
    viewDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  // Disable "previous" while showing the current month
  document.getElementById("prev").disabled = viewDate <= today;

  // Weekday letters, then empty cells so day 1 lands on the right weekday
  let html = "MTWTFSS"
    .split("")
    .map((d) => `<span class="weekday">${d}</span>`)
    .join("");
  html += "<span></span>".repeat((new Date(year, month, 1).getDay() + 6) % 7);

  // One button per day
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);

    let cls = "day";
    if (date.toDateString() === today.toDateString()) cls += " today";
    if (date.toDateString() === selectedDate.toDateString()) cls += " selected";

    html += `<button class="${cls}" data-day="${day}" ${date < today ? "disabled" : ""}>${day}</button>`;
  }

  document.getElementById("calendar").innerHTML = html;
}

// ---------- 4. Time slots ----------
function renderSlots() {
  let html = "";
  let available = 0;

  TIMES.forEach((time, i) => {
    const booked = isBooked(selectedDate, i);
    if (!booked) available++;

    const cls = time === selectedTime ? "slot selected" : "slot";
    html += `<button class="${cls}" ${booked ? "disabled" : ""}>${time}</button>`;
  });

  document.getElementById("slots").innerHTML = html;

  document.getElementById("slots-title").textContent =
    selectedDate.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    });

  document.getElementById("slots-meta").textContent =
    `${available} available appointment${available === 1 ? "" : "s"} · 30 min each`;
}

// ---------- 5. Events ----------
document.getElementById("calendar").addEventListener("click", (event) => {
  const btn = event.target.closest(".day");
  if (!btn) return;

  selectedDate = new Date(
    viewDate.getFullYear(),
    viewDate.getMonth(),
    Number(btn.dataset.day),
  );
  selectedTime = null; // new date, so clear the chosen time
  renderCalendar();
  renderSlots();
});

document.getElementById("slots").addEventListener("click", (event) => {
  const btn = event.target.closest(".slot");
  if (!btn) return;

  selectedTime = btn.textContent; // the button text IS the time
  renderSlots();
  console.log("Selected:", selectedDate.toDateString(), selectedTime);
});

function changeMonth(step) {
  // step is -1 or +1
  viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + step, 1);
  renderCalendar();
}

document
  .getElementById("prev")
  .addEventListener("click", () => changeMonth(-1));
document.getElementById("next").addEventListener("click", () => changeMonth(1));

// ---------- 6. Start ----------
renderCalendar();
renderSlots();
