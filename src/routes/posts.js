const router  = require('express').Router();
const { pool } = require('../db');
const { publishEvent } = require('../sqs');
const { authenticate } = require('../middleware/auth');

router.post('/', authenticate, async (req, res) => {
  const { content, mediaUrl } = req.body;
  const { userId } = req.user;

  if (!content || typeof content !== 'string' || content.trim() === '') {
    return res.status(400).json({ error: 'content is required' });
  }

  const client = await pool.connect();
  try {
    // Step 1 — save post to RDS
    const { rows } = await client.query(
      `INSERT INTO posts (user_id, content, media_url)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, content, media_url, created_at`,
      [userId, content.trim(), mediaUrl || null],
    );

    const post = rows[0];

    // Step 2 — fetch followers of the author
    const { rows: followRows } = await client.query(
      `SELECT follower_id FROM follows WHERE followee_id = $1`,
      [userId],
    );

    const followers = followRows.map(r => r.follower_id);

    // Step 3 — publish to SQS with followers included
    publishEvent({
      type:      'POST_CREATED',
      actorId:   userId,
      postId:    post.id,
      authorId:  userId,
      content:   post.content,
      mediaUrl:  post.media_url,
      timestamp: post.created_at.toISOString(),
      followers, // ← included directly in the event
    });

    return res.status(201).json(post);
  } catch (err) {
    console.error('[POST /posts]', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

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
