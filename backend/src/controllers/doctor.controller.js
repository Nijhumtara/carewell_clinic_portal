const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const { clinicDay, clinicNow, slotsForDay, timeLabel, zone, zoneLabel } = require('../utils/time');

// GET /doctors  -> fills the "Choose doctor" and "Visit type" dropdowns
async function listDoctors(_req, res) {
  const doctors = await Doctor.find({ active: true }).sort({ name: 1 });
  res.json({ doctors });
}

// GET /doctors/:id/availability?month=2026-12
// Every working day of that month with its slots, each marked available or not.
// The booking page uses this for both the calendar (full days) and the time buttons.
async function availability(req, res) {
  const doctor = await Doctor.findOne({ _id: req.params.id, active: true });
  if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

  const now = clinicNow();
  const month = String(req.query.month || now.toFormat('yyyy-MM'));
  const first = /^\d{4}-\d{2}$/.test(month) ? clinicDay(`${month}-01`) : null;
  if (!first) return res.status(400).json({ message: 'month must look like 2026-12' });
  const last = first.endOf('month');

  // One query for the whole month: which start times are already taken?
  const taken = await Appointment.find(
    {
      doctor: doctor._id,
      status: 'scheduled',
      appointmentAt: { $gte: first.toJSDate(), $lte: last.toJSDate() },
    },
    { appointmentAt: 1 }
  );
  const takenSet = new Set(taken.map((a) => a.appointmentAt.getTime()));

  const days = [];
  for (let day = first; day <= last; day = day.plus({ days: 1 })) {
    if (day < now.startOf('day')) continue; // past days stay disabled on the calendar
    const slots = slotsForDay(doctor, day).map(({ start, minutes }) => ({
      time: timeLabel(start), // "9:30 AM", the button text
      startsAt: start.toUTC().toISO(), // send this back when booking
      minutes,
      available: start > now && !takenSet.has(start.toMillis()),
    }));
    if (slots.length) days.push({ date: day.toISODate(), slots });
  }

  res.json({ doctorId: doctor._id, month, timezone: zone(), zoneLabel: zoneLabel(), days });
}

module.exports = { listDoctors, availability };
