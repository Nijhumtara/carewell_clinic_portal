const { Router } = require('express');
const { schedule, reports } = require('../controllers/staff.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = Router();
router.use(requireAuth, requireRole('staff'));

router.get('/schedule', schedule);
router.get('/reports', reports);

module.exports = router;
