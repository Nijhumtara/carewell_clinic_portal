// The bridge between the booking flow and the Python ML service.
// The features here MUST mean exactly the same thing as in ml_service/train.py,
// otherwise the model sees numbers it was never trained on (train/serve skew).
const Appointment = require('../models/Appointment');
const { toClinic } = require('../utils/time');

// Built from the database, never from what the browser sends.
async function buildFeatures({ patient, appointmentAt, bookedAt = new Date() }) {
  const visit = toClinic(appointmentAt).startOf('day');
  const booked = toClinic(bookedAt).startOf('day');

  let age = null;
  if (patient.dateOfBirth) {
    age = Math.floor(visit.diff(toClinic(patient.dateOfBirth).startOf('day'), 'years').years);
  }

  // Only visits whose outcome was already known when this one was booked (no peeking at the future)
  const history = await Appointment.aggregate([
    { $match: { patient: patient._id, status: { $in: ['attended', 'no_show'] }, appointmentAt: { $lt: bookedAt } } },
    { $group: { _id: '$status', n: { $sum: 1 } } },
  ]);
  const count = (s) => history.find((h) => h._id === s)?.n || 0;

  return {
    leadDays: Math.max(0, Math.round(visit.diff(booked, 'days').days)),
    weekday: visit.weekday - 1, // luxon 1 = Monday -> 0 = Monday, like pandas .dayofweek
    age,
    prevAppointments: count('attended') + count('no_show'),
    prevNoShows: count('no_show'),
  };
}

// Asks the ML service for a score. Returns null on any problem:
// a booking must never fail just because the model is down.
async function scoreRisk(features) {
  const url = process.env.ML_SERVICE_URL;
  if (!url) return null;
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': process.env.ML_API_KEY || '' },
      body: JSON.stringify(features),
      signal: AbortSignal.timeout(Number(process.env.ML_TIMEOUT_MS) || 2000),
    });
    if (!res.ok) {
      console.warn(`ML service answered ${res.status}`);
      return null;
    }
    const { score, label, modelVersion } = await res.json();
    if (typeof score !== 'number' || !['low', 'medium', 'high'].includes(label)) return null;
    return { score, label, modelVersion, scoredAt: new Date() };
  } catch (err) {
    console.warn(`ML service unreachable: ${err.message}`);
    return null;
  }
}

module.exports = { buildFeatures, scoreRisk };
