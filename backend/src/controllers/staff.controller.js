const Appointment = require('../models/Appointment');
const { clinicDay, clinicNow, toClinic, displayFor, zoneLabel } = require('../utils/time');

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : null);

// GET /staff/schedule?date=2026-12-09   (default: today in clinic time)
// Rows for the dashboard table. Cancelled visits are left out.
async function schedule(req, res) {
  const day = req.query.date ? clinicDay(String(req.query.date)) : clinicNow().startOf('day');
  if (!day) return res.status(400).json({ message: 'date must look like 2026-12-09' });

  const list = await Appointment.find({
    appointmentAt: { $gte: day.toJSDate(), $lt: day.plus({ days: 1 }).toJSDate() },
    status: { $ne: 'cancelled' },
  })
    .sort({ appointmentAt: 1 })
    .populate('patient', 'firstName lastName')
    .populate('doctor', 'name');

  const rows = list.map((a) => {
    const d = displayFor(a.appointmentAt, a.durationMinutes);
    return {
      _id: a._id,
      code: a.code,
      time: d.time,
      iso: d.iso,
      appointmentAt: a.appointmentAt,
      patient: a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Deleted patient',
      doctor: a.doctor?.name || 'Unknown doctor',
      visit: a.visitType,
      status: a.status, // scheduled | attended | no_show
      statusLabel: a.statusLabel, // Confirmed | Completed | No-show
      risk: cap(a.risk?.label), // "High" | "Medium" | "Low" | null (= Not scored)
      riskScore: a.risk?.score ?? null,
      reminderSent: a.reminderSent,
      started: a.appointmentAt <= new Date(),
    };
  });

  res.json({ date: day.toISODate(), longDate: day.toFormat('ccc, LLLL d, yyyy'), zoneLabel: zoneLabel(), appointments: rows });
}

// No-show rate = no-shows / (attended + no-shows), in %. Cancelled and future visits don't count.
function rate(items) {
  const done = items.filter((a) => a.status === 'attended' || a.status === 'no_show');
  if (!done.length) return 0;
  const missed = done.filter((a) => a.status === 'no_show').length;
  return Math.round((missed / done.length) * 1000) / 10; // one decimal
}

// GET /staff/reports  -> the "No-show rate" card: by week, by doctor, by time of day
// Uses the last 6 completed weeks (Monday-Sunday, clinic time).
async function reports(_req, res) {
  const thisWeek = clinicNow().startOf('week'); // luxon weeks start on Monday
  const from = thisWeek.minus({ weeks: 6 });

  const items = await Appointment.find(
    { appointmentAt: { $gte: from.toJSDate(), $lt: thisWeek.toJSDate() }, status: { $in: ['attended', 'no_show'] } },
    { appointmentAt: 1, status: 1, doctor: 1 }
  ).populate('doctor', 'name');

  const weeks = [];
  for (let w = from; w < thisWeek; w = w.plus({ weeks: 1 })) {
    const inWeek = items.filter((a) => a.appointmentAt >= w.toJSDate() && a.appointmentAt < w.plus({ weeks: 1 }).toJSDate());
    weeks.push({ label: w.toFormat('LLL d'), rate: rate(inWeek), visits: inWeek.length });
  }

  const doctorNames = [...new Set(items.map((a) => a.doctor?.name).filter(Boolean))].sort();
  const byDoctor = doctorNames.map((name) => ({ label: name, rate: rate(items.filter((a) => a.doctor?.name === name)) }));

  const bucket = (a) => {
    const h = toClinic(a.appointmentAt).hour;
    return h < 12 ? 0 : h < 15 ? 1 : 2;
  };
  const byTime = ['Morning (9–12)', 'Afternoon (12–3)', 'Late (3–5)']
    .map((label, i) => ({ label, rate: rate(items.filter((a) => bucket(a) === i)), visits: items.filter((a) => bucket(a) === i).length }))
    .filter((b) => b.visits > 0);

  res.json({ weeks, byDoctor, byTime });
}

module.exports = { schedule, reports };
