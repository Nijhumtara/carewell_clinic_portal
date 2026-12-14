const { Router } = require('express');
const { listDoctors, availability } = require('../controllers/doctor.controller');

const router = Router();

// Public: patients see doctors and free times before (and while) logging in
router.get('/', listDoctors);
router.get('/:id/availability', availability);

module.exports = router;
