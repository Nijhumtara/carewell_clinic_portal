// Where the frontend lives. Used for CORS and for redirects (email verification).

function allowedOrigins() {
  return (process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5500,http://localhost:5500')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
}

// Full URL of the folder that holds login.html.
// If Live Server is opened at the project root, set FRONTEND_URL=http://127.0.0.1:5500/frontend
function frontendUrl() {
  return (process.env.FRONTEND_URL || allowedOrigins()[0]).replace(/\/$/, '');
}

module.exports = { allowedOrigins, frontendUrl };
