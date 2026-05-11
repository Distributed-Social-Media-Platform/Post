require('dotenv').config();
const app   = require('./app');
const { pool } = require('./db');

const PORT = process.env.PORT || 3001;

pool.query('SELECT 1')
  .then(() => {
    console.log('PostgreSQL connected');
    app.listen(PORT, () => console.log(`Post Service listening on :${PORT}`));
  })
  .catch((err) => {
    console.error('DB connection failed:', err.message);
    process.exit(1);
  });
