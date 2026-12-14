const { Router } = require('express');
const { register, verifyEmail, login, me } = require('../controllers/auth.controller');
const { requireAuth } = require('../middleware/auth');

const router = Router();

router.post('/register', register);
router.get('/verify-email', verifyEmail);
router.post('/login', login);
router.get('/me', requireAuth, me);
// Later: POST /auth/forgot-password and POST /auth/reset-password (for the "Forgot password?" link)

module.exports = router;
