// All clinic times live here, so every route converts the same way.
// MongoDB stores UTC; the schedule ("09:30") and the screens use clinic local time.
const { DateTime } = require('luxon');

const zone = () => process.env.CLINIC_TIMEZONE || 'America/New_York';

// "2026-12-09" -> start of that day in clinic time (or null if invalid)
function clinicDay(isoDate) {
  const d = DateTime.fromISO(isoDate, { zone: zone() });
  return d.isValid ? d.startOf('day') : null;
}

const clinicNow = () => DateTime.now().setZone(zone());
const toClinic = (jsDate) => DateTime.fromJSDate(jsDate).setZone(zone());

// Every slot a doctor works on one clinic day, from the weekly schedule.
// Doctor.schedule uses weekday 0 = Sunday ... 6 = Saturday (same as JS getDay()).
function slotsForDay(doctor, day) {
  const weekday = day.weekday % 7; // luxon: 1 = Monday ... 7 = Sunday
  const slots = [];
  for (const block of doctor.schedule.filter((b) => b.weekday === weekday)) {
    const [sh, sm] = block.startTime.split(':').map(Number);
    const [eh, em] = block.endTime.split(':').map(Number);
    let start = day.set({ hour: sh, minute: sm });
    const end = day.set({ hour: eh, minute: em });
    while (start.plus({ minutes: block.slotMinutes }) <= end) {
      slots.push({ start, minutes: block.slotMinutes });
      start = start.plus({ minutes: block.slotMinutes });
    }
  }
  return slots.sort((a, b) => a.start - b.start);
}

// Is this exact start time one of the doctor's slots? Returns the slot or null.
function findSlot(doctor, jsDate) {
  const local = toClinic(jsDate);
  return slotsForDay(doctor, local.startOf('day')).find((s) => +s.start === +local) || null;
}

// "9:00 AM"
const timeLabel = (dt) => dt.toFormat('h:mm a');

// "10:30–11:00 AM" or "11:30 AM–12:00 PM"
function rangeLabel(start, end) {
  return start.toFormat('a') === end.toFormat('a')
    ? `${start.toFormat('h:mm')}–${end.toFormat('h:mm a')}`
    : `${start.toFormat('h:mm a')}–${end.toFormat('h:mm a')}`;
}

// Short zone name for the screens, e.g. "ET" for New York
function zoneLabel() {
  const abbr = clinicNow().toFormat('ZZZZ'); // "EST" / "EDT"
  return /^E[SD]T$/.test(abbr) ? 'ET' : abbr;
}

// Ready-to-show strings, so the frontend never has to do timezone maths
function displayFor(appointmentAt, durationMinutes) {
  const start = toClinic(appointmentAt);
  const end = start.plus({ minutes: durationMinutes });
  return {
    date: start.toFormat('LLL d, yyyy'), // "Oct 14, 2026"
    longDate: start.toFormat('cccc, LLLL d, yyyy'), // "Wednesday, October 14, 2026"
    time: timeLabel(start), // "10:30 AM"
    range: rangeLabel(start, end), // "10:30–11:00 AM"
    iso: start.toFormat('HH:mm'), // "10:30"
    zone: zoneLabel(), // "ET"
  };
}

module.exports = { zone, clinicDay, clinicNow, toClinic, slotsForDay, findSlot, timeLabel, displayFor, zoneLabel };
