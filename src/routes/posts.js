const router  = require('express').Router();
const { pool } = require('../db');
const { publishEvent } = require('../sqs');
const { authenticate } = require('../middleware/auth');

// ── POST /posts ───────────────────────────────────────────────────────────────
// Create a new post (requires JWT).
// After writing to Postgres we fire-and-forget a POST_CREATED event to SQS.
// The Feed Service consumes this event and fans out the post to every follower's feed.
router.post('/', authenticate, async (req, res) => {
  const { content, mediaUrl } = req.body;
  const { userId } = req.user;

  if (!content || typeof content !== 'string' || content.trim() === '') {
    return res.status(400).json({ error: 'content is required' });
  }

  const client = await pool.connect();
  try {
    const { rows } = await client.query(
      `INSERT INTO posts (user_id, content, media_url)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, content, media_url, created_at`,
      [userId, content.trim(), mediaUrl || null],
    );

    const post = rows[0];

    // Publish to SQS — non-blocking; failure is logged, not propagated
    publishEvent({
      type:      'POST_CREATED',
      actorId:   userId,
      postId:    post.id,
      authorId:  userId,
      content:   post.content,
      mediaUrl:  post.media_url,
      timestamp: post.created_at.toISOString(),
    });

    return res.status(201).json(post);
  } catch (err) {
    console.error('[POST /posts]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// ── GET /posts/:userId ────────────────────────────────────────────────────────
// Returns all posts for a given user, newest first.
// Public endpoint — no JWT required (consumers such as the Feed Service call this).
router.get('/:userId', async (req, res) => {
  const { userId } = req.params;
  const limit  = Math.min(parseInt(req.query.limit  || '20'), 100);
  const offset = parseInt(req.query.offset || '0');

  try {
    const { rows } = await pool.query(
      `SELECT id, user_id, content, media_url, like_count, created_at
       FROM   posts
       WHERE  user_id = $1
       ORDER  BY created_at DESC
       LIMIT  $2 OFFSET $3`,
      [userId, limit, offset],
    );

    return res.json({ posts: rows, limit, offset });
  } catch (err) {
    console.error('[GET /posts/:userId]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;