const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/auth.routes');
const doctorRoutes = require('./routes/doctor.routes');
const appointmentRoutes = require('./routes/appointment.routes');
const staffRoutes = require('./routes/staff.routes');
const { allowedOrigins } = require('./config/client');

const app = express();

// CLIENT_ORIGIN can list several origins separated by commas,
// e.g. "http://127.0.0.1:5500,http://localhost:5500" (Live Server uses either).
app.use(cors({ origin: allowedOrigins() }));
app.use(express.json({ limit: '100kb' }));

app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/auth', authRoutes);
app.use('/doctors', doctorRoutes);
app.use('/appointments', appointmentRoutes);
app.use('/staff', staffRoutes);

app.use((_req, res) => res.status(404).json({ message: 'Route not found' }));

// Express 5 sends errors thrown in async handlers here automatically
app.use((err, _req, res, _next) => {
  if (err.code === 11000) {
    return res.status(409).json({ message: 'That time was just booked by someone else. Please pick another slot.' });
  }
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({ message: err.message });
  }
  if (err.status) {
    return res.status(err.status).json({ message: err.message });
  }
  console.error(err);
  res.status(500).json({ message: 'Something went wrong' });
});

module.exports = app;
