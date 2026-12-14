const Appointment = require('../models/Appointment');
const Doctor = require('../models/Doctor');
const User = require('../models/User');
const { nextSeq } = require('../models/Counter');
const { findSlot, displayFor } = require('../utils/time');
const { buildFeatures, scoreRisk } = require('../services/risk');
const { sendEmail } = require('../utils/mailer');

const MAX_UPCOMING = 3; // a patient can hold at most 3 future bookings
const CHANGE_LIMIT_MS = 24 * 60 * 60 * 1000; // reschedule/cancel only more than 24 hours before

const httpError = (status, message) => Object.assign(new Error(message), { status });

// What the screens get for one appointment: raw data + ready-to-show text
function present(appt) {
  const json = appt.toJSON();
  json.display = displayFor(appt.appointmentAt, appt.durationMinutes);
  json.canChange = appt.status === 'scheduled' && appt.appointmentAt - Date.now() > CHANGE_LIMIT_MS;
  return json;
}

// Checks that a requested start time is a real, free, future slot of this doctor
function checkSlot(doctor, startsAt) {
  const at = new Date(startsAt);
  if (Number.isNaN(at.getTime())) throw httpError(400, 'Pick a date and time');
  if (at <= new Date()) throw httpError(400, 'That time has already passed');
  const slot = findSlot(doctor, at);
  if (!slot) throw httpError(400, `${doctor.name} does not work at that time`);
  return { at, minutes: slot.minutes };
}

// Loads an appointment the caller is allowed to change (its patient, or any staff member)
async function loadForChange(req) {
  const appt = await Appointment.findById(req.params.id);
  if (!appt) throw httpError(404, 'Appointment not found');
  if (req.user.role !== 'staff' && !appt.patient.equals(req.user.id)) {
    throw httpError(404, 'Appointment not found'); // don't reveal that it exists
  }
  return appt;
}

// POST /appointments   (patient)
// Body: { doctorId, visitType, startsAt, notes? }   startsAt = the slot's startsAt from /availability
async function createAppointment(req, res) {
  const { doctorId, visitType, startsAt, notes } = req.body || {};

  const doctor = await Doctor.findOne({ _id: doctorId, active: true });
  if (!doctor) throw httpError(400, 'Choose a doctor');
  if (!doctor.visitTypes.includes(visitType)) throw httpError(400, 'Choose a visit type');
  const { at, minutes } = checkSlot(doctor, startsAt);

  const patient = await User.findById(req.user.id);
  if (!patient) throw httpError(401, 'Please log in again');

  const upcoming = await Appointment.countDocuments({
    patient: patient._id, status: 'scheduled', appointmentAt: { $gt: new Date() },
  });
  if (upcoming >= MAX_UPCOMING) {
    throw httpError(409, `You already have ${MAX_UPCOMING} upcoming appointments. Cancel one to book another.`);
  }
  if (await Appointment.exists({ patient: patient._id, status: 'scheduled', appointmentAt: at })) {
    throw httpError(409, 'You already have an appointment at that time');
  }

  const bookedAt = new Date();
  const appt = new Appointment({
    code: `CW-${await nextSeq('appointment')}`,
    patient: patient._id,
    doctor: doctor._id,
    visitType,
    notes: notes?.trim() || undefined,
    appointmentAt: at,
    durationMinutes: minutes,
    bookedAt,
  });
  appt.features = await buildFeatures({ patient, appointmentAt: at, bookedAt });

  // 1. Save first: the unique index rejects a double booking here (-> 409 in app.js)
  await appt.save();

  // 2. Then score. If the ML service is down, risk stays null ("Not scored").
  appt.risk = await scoreRisk(appt.features);
  await appt.save();

  await appt.populate('doctor', 'name specialty');
  res.status(201).json({ appointment: present(appt) });
}

// GET /appointments/mine   (patient)
async function myAppointments(req, res) {
  const list = await Appointment.find({ patient: req.user.id })
    .sort({ appointmentAt: -1 })
    .populate('doctor', 'name specialty')
    .select('-features -risk'); // patients don't see their risk score
  res.json({ appointments: list.map(present) });
}

// PATCH /appointments/:id/cancel   (the patient, more than 24 h before; or staff at any time)
async function cancelAppointment(req, res) {
  const appt = await loadForChange(req);
  if (appt.status !== 'scheduled') throw httpError(409, 'Only upcoming appointments can be cancelled');
  if (req.user.role !== 'staff' && appt.appointmentAt - Date.now() <= CHANGE_LIMIT_MS) {
    throw httpError(409, 'Less than 24 hours away. Please call (212) 555-0140 to change it.');
  }
  appt.status = 'cancelled';
  appt.cancelledAt = new Date();
  await appt.save();
  await appt.populate('doctor', 'name specialty');
  res.json({ appointment: present(appt) });
}

// PATCH /appointments/:id/reschedule   Body: { startsAt }   (same doctor, new time)
async function rescheduleAppointment(req, res) {
  const appt = await loadForChange(req);
  if (appt.status !== 'scheduled') throw httpError(409, 'Only upcoming appointments can be rescheduled');
  if (req.user.role !== 'staff' && appt.appointmentAt - Date.now() <= CHANGE_LIMIT_MS) {
    throw httpError(409, 'Less than 24 hours away. Please call (212) 555-0140 to change it.');
  }

  const doctor = await Doctor.findById(appt.doctor);
  const { at, minutes } = checkSlot(doctor, req.body?.startsAt);
  if (+at === +appt.appointmentAt) throw httpError(400, 'That is already your appointment time');

  const patient = await User.findById(appt.patient);
  appt.rescheduledFrom = appt.appointmentAt;
  appt.appointmentAt = at;
  appt.durationMinutes = minutes;
  appt.bookedAt = new Date(); // lead time now counts from the new booking
  appt.reminderSent = false;
  appt.reminderSentAt = undefined;
  appt.features = await buildFeatures({ patient, appointmentAt: at, bookedAt: appt.bookedAt });
  await appt.save(); // unique index -> 409 if the new slot was just taken

  appt.risk = await scoreRisk(appt.features); // new time, new risk
  await appt.save();
  await appt.populate('doctor', 'name specialty');
  res.json({ appointment: present(appt) });
}

// PATCH /appointments/:id/outcome   Body: { status: "attended" | "no_show" }   (staff)
async function markOutcome(req, res) {
  const { status } = req.body || {};
  if (!['attended', 'no_show'].includes(status)) throw httpError(400, 'status must be attended or no_show');

  const appt = await Appointment.findById(req.params.id);
  if (!appt) throw httpError(404, 'Appointment not found');
  if (appt.status === 'cancelled') throw httpError(409, 'This appointment was cancelled');
  if (appt.appointmentAt > new Date()) throw httpError(409, 'You can mark the outcome once the visit has started');

  appt.status = status;
  appt.outcomeMarkedBy = req.user.id;
  appt.outcomeMarkedAt = new Date();
  await appt.save();
  res.json({ appointment: present(appt) });
}

// POST /appointments/:id/reminder   (staff)
async function sendReminder(req, res) {
  const appt = await Appointment.findById(req.params.id).populate('patient doctor');
  if (!appt) throw httpError(404, 'Appointment not found');
  if (appt.status !== 'scheduled' || appt.appointmentAt <= new Date()) {
    throw httpError(409, 'Reminders are only for upcoming appointments');
  }

  const when = displayFor(appt.appointmentAt, appt.durationMinutes);
  await sendEmail({
    to: appt.patient.email,
    subject: `Reminder: your Carewell visit on ${when.date}`,
    text:
      `Hi ${appt.patient.firstName},\n\n` +
      `This is a reminder of your ${appt.visitType.toLowerCase()} with ${appt.doctor.name} ` +
      `on ${when.longDate} at ${when.range} (${when.zone}).\n` +
      `Booking code: ${appt.code}\n\n` +
      `Can't make it? Please cancel or reschedule in the patient portal, or call (212) 555-0140.`,
  });

  appt.reminderSent = true;
  appt.reminderSentAt = new Date();
  await appt.save();
  res.json({ ok: true, reminderSentAt: appt.reminderSentAt });
}

module.exports = {
  createAppointment, myAppointments, cancelAppointment, rescheduleAppointment, markOutcome, sendReminder,
};
