const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendEmail } = require('../utils/mailer');
const { frontendUrl } = require('../config/client');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function signToken(user, rememberMe) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, process.env.JWT_SECRET, {
    // "Remember me" keeps the user logged in longer
    expiresIn: rememberMe ? '30d' : '1d',
  });
}

function isClinicEmail(email) {
  const domain = (process.env.STAFF_EMAIL_DOMAIN || '').toLowerCase();
  return Boolean(domain) && email.endsWith(`@${domain}`);
}

// POST /auth/register
// Body: { firstName, lastName, email, password, role, acceptTerms, phone?, dateOfBirth? }
async function register(req, res) {
  const { firstName, lastName, email, password, role = 'patient', acceptTerms, phone, dateOfBirth } =
    req.body || {};

  const errors = {};
  if (!firstName || !firstName.trim()) errors.firstName = 'First name is required';
  if (!lastName || !lastName.trim()) errors.lastName = 'Last name is required';
  if (!email || !EMAIL_RE.test(email)) errors.email = 'A valid email is required';
  if (!password || password.length < 8 || !/\d/.test(password)) {
    errors.password = 'Use at least 8 characters, including a number';
  }
  if (!['patient', 'staff'].includes(role)) errors.role = 'Choose patient or clinic staff';
  if (acceptTerms !== true) errors.acceptTerms = 'Please accept the Terms of service and Privacy policy';
  if (phone && !/^\+?[0-9\s()-]{7,20}$/.test(phone)) errors.phone = 'Enter a valid phone number';

  let dob;
  if (dateOfBirth) {
    dob = new Date(dateOfBirth);
    if (Number.isNaN(dob.getTime()) || dob > new Date()) errors.dateOfBirth = 'Enter a valid date of birth';
  }

  const normalizedEmail = (email || '').trim().toLowerCase();
  // Design: "Clinic staff? Use your clinic-issued email to register."
  if (role === 'staff' && !errors.email && !isClinicEmail(normalizedEmail)) {
    errors.email = `Staff must register with a @${process.env.STAFF_EMAIL_DOMAIN} email`;
  }

  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Please fix the highlighted fields', errors });
  }

  if (await User.exists({ email: normalizedEmail })) {
    return res
      .status(409)
      .json({ message: 'An account with this email already exists', errors: { email: 'Already registered' } });
  }

  const user = new User({
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    email: normalizedEmail,
    passwordHash: await bcrypt.hash(password, 12),
    role,
    phone: phone?.trim(),
    dateOfBirth: dob,
    termsAcceptedAt: new Date(),
  });

  if (role === 'staff') {
    // Typing a clinic address is not enough: staff must click a link sent to that inbox.
    const rawToken = crypto.randomBytes(32).toString('hex');
    user.emailVerifyTokenHash = sha256(rawToken); // store only the hash
    user.emailVerifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await user.save();

    const link = `${process.env.API_PUBLIC_URL || 'http://localhost:5000'}/auth/verify-email?token=${rawToken}`;
    await sendEmail({
      to: user.email,
      subject: 'Verify your Carewell staff account',
      text: `Hi ${user.firstName},\n\nConfirm your staff account within 24 hours:\n${link}`,
    });
    return res.status(201).json({
      requiresVerification: true,
      message: 'Account created. Check your clinic email for a verification link.',
    });
  }

  await user.save();
  res.status(201).json({ token: signToken(user, false), role: user.role, user });
}

// GET /auth/verify-email?token=...  (the link in the staff email)
async function verifyEmail(req, res) {
  const token = String(req.query.token || '');
  const user = await User.findOne({
    emailVerifyTokenHash: sha256(token),
    emailVerifyExpires: { $gt: new Date() },
  });
  const client = frontendUrl();
  if (!token || !user) return res.redirect(`${client}/login.html?verified=0`);

  user.emailVerified = true;
  user.emailVerifyTokenHash = undefined;
  user.emailVerifyExpires = undefined;
  await user.save();
  res.redirect(`${client}/login.html?verified=1`);
}

// POST /auth/login
// Body: { email, password, rememberMe? }
async function login(req, res) {
  const { email, password, rememberMe = false } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
  // Same message for "no such user" and "wrong password", so attackers can't discover which emails exist
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }
  if (user.role === 'staff' && !user.emailVerified) {
    return res.status(403).json({ message: 'Please verify your clinic email before logging in' });
  }

  // Frontend: role === 'staff' -> /dashboard, otherwise -> /book
  res.json({ token: signToken(user, Boolean(rememberMe)), role: user.role, user });
}

// GET /auth/me  (frontend calls this on page refresh to restore the session + fill the header avatar)
async function me(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json({ user });
}

module.exports = { register, verifyEmail, login, me };
