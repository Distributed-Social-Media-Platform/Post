const router  = require('express').Router();
const { pool } = require('../db');
const { authenticate } = require('../middleware/auth');

// ── POST /follow ──────────────────────────────────────────────────────────────
// Follow another user.
// ON CONFLICT DO NOTHING makes this idempotent (safe to retry).
router.post('/', authenticate, async (req, res) => {
  const { followeeId } = req.body;
  const followerId = req.user.userId;

  if (!followeeId) {
    return res.status(400).json({ error: 'followeeId is required' });
  }
  if (followerId === followeeId) {
    return res.status(400).json({ error: 'Cannot follow yourself' });
  }

  try {
    await pool.query(
      `INSERT INTO follows (follower_id, followee_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [followerId, followeeId],
    );

    return res.status(201).json({ followerId, followeeId, following: true });
  } catch (err) {
    console.error('[POST /follow]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── DELETE /follow ────────────────────────────────────────────────────────────
// Unfollow a user.
router.delete('/', authenticate, async (req, res) => {
  const { followeeId } = req.body;
  const followerId = req.user.userId;

  if (!followeeId) {
    return res.status(400).json({ error: 'followeeId is required' });
  }

  try {
    const { rowCount } = await pool.query(
      `DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2`,
      [followerId, followeeId],
    );

    if (rowCount === 0) {
      return res.status(404).json({ error: 'Follow relationship not found' });
    }

    return res.json({ followerId, followeeId, following: false });
  } catch (err) {
    console.error('[DELETE /follow]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /follow/:userId/followers ─────────────────────────────────────────────
// Returns list of users who follow :userId — used by the Feed Service to fan-out.
router.get('/:userId/followers', async (req, res) => {
  const { userId } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT follower_id FROM follows WHERE followee_id = $1`,
      [userId],
    );
    return res.json({ followers: rows.map(r => r.follower_id) });
  } catch (err) {
    console.error('[GET /follow/:userId/followers]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;