const router  = require('express').Router();
const { pool } = require('../db');
const { publishEvent } = require('../sqs');
const { authenticate } = require('../middleware/auth');

// ── POST /likes/:postId ───────────────────────────────────────────────────────
// Like a post. Idempotent via ON CONFLICT DO NOTHING.
// Fires a POST_LIKED event so the Feed Service can push a notification
// and the Analytics Service can track engagement.
router.post('/:postId', authenticate, async (req, res) => {
  const { postId }  = req.params;
  const { userId }  = req.user;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Idempotent insert — ignore duplicate likes
    const { rowCount } = await client.query(
      `INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [postId, userId],
    );

    let post;
    if (rowCount > 0) {
      // Atomically increment counter
      const { rows } = await client.query(
        `UPDATE posts SET like_count = like_count + 1
         WHERE id = $1
         RETURNING id, user_id AS "authorId", like_count, created_at`,
        [postId],
      );

      if (rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Post not found' });
      }
      post = rows[0];
    }

    await client.query('COMMIT');

    if (rowCount > 0 && post) {
      publishEvent({
        type:      'POST_LIKED',
        actorId:   userId,
        postId,
        authorId:  post.authorId,
        likeCount: post.like_count,
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({ postId, likedBy: userId, alreadyLiked: rowCount === 0 });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[POST /likes/:postId]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

module.exports = router;