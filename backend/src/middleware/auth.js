const jwt = require('jsonwebtoken');

// Checks the "Authorization: Bearer <token>" header and sets req.user = { id, role }
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ message: 'Not logged in' });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch {
    return res.status(401).json({ message: 'Session expired or invalid, please log in again' });
  }
}

// Usage: router.get('/staff/schedule', requireAuth, requireRole('staff'), handler)
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have access to this page' });
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
