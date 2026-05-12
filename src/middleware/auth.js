const axios = require('axios');

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://auth-service';

// Converts integer id to a deterministic UUID-like format
// e.g. 3 → "00000000-0000-0000-0000-000000000003"
function toUUID(id) {
  return `00000000-0000-0000-0000-${String(id).padStart(12, '0')}`;
}

async function authenticate(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }

  const token = authHeader.slice(7);

  try {
    const { data } = await axios.get(`${AUTH_SERVICE_URL}/validate`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 3000,
    });

    const rawId = data.user_id || data.userId || data.id;

    req.user = {
      userId: toUUID(rawId),
      email:  data.email,
    };

    next();
  } catch (err) {
    const status = err.response?.status || 502;
    const message = status === 401
      ? 'Invalid or expired token'
      : 'Auth service unavailable';
    return res.status(status).json({ error: message });
  }
}

module.exports = { authenticate };
