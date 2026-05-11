const axios = require('axios');

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://auth-service';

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

    // Auth service returns user_id (snake_case) — map to userId (camelCase)
    req.user = {
      userId: data.user_id || data.userId || data.id,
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
