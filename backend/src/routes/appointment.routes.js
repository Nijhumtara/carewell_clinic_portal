const { Router } = require('express');
const c = require('../controllers/appointment.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = Router();
router.use(requireAuth); // every appointment route needs a logged-in user

// Patients
router.post('/', requireRole('patient'), c.createAppointment);
router.get('/mine', requireRole('patient'), c.myAppointments);

// The patient who owns it (24-hour rule) or staff
router.patch('/:id/cancel', c.cancelAppointment);
router.patch('/:id/reschedule', c.rescheduleAppointment);

// Staff only
router.patch('/:id/outcome', requireRole('staff'), c.markOutcome);
router.post('/:id/reminder', requireRole('staff'), c.sendReminder);

module.exports = router;
