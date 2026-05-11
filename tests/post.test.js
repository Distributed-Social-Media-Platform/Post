/**
 * Integration tests for Post Service.
 *
 * The tests run against a real PostgreSQL instance (spun up by GitHub Actions
 * as a service container, or locally via docker-compose).
 *
 * SQS is stubbed via jest.mock so tests never hit AWS.
 * Auth middleware is stubbed so tests don't need a live Auth Service.
 */

// ── Stub SQS ──────────────────────────────────────────────────────────────────
jest.mock('../src/sqs', () => ({
  publishEvent: jest.fn().mockResolvedValue({ MessageId: 'mock-msg-id' }),
}));

// ── Stub Auth middleware ──────────────────────────────────────────────────────
jest.mock('../src/middleware/auth', () => ({
  authenticate: (req, _res, next) => {
    req.user = { userId: 'user-abc', email: 'test@example.com' };
    next();
  },
}));

const request = require('supertest');
const app     = require('../src/app');
const { pool } = require('../src/db');
const { publishEvent } = require('../src/sqs');

beforeAll(async () => {
  // Clean tables before the suite
  await pool.query('DELETE FROM likes');
  await pool.query('DELETE FROM follows');
  await pool.query('DELETE FROM posts');
});

afterAll(async () => {
  await pool.end();
});

// ── POST /posts ───────────────────────────────────────────────────────────────
describe('POST /posts', () => {
  it('creates a post and returns 201', async () => {
    const res = await request(app)
      .post('/posts')
      .send({ content: 'Hello world!' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ content: 'Hello world!', user_id: 'user-abc' });
    expect(res.body.id).toBeDefined();
  });

  it('fires a POST_CREATED SQS event', async () => {
    publishEvent.mockClear();
    await request(app).post('/posts').send({ content: 'Event test' });
    expect(publishEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'POST_CREATED' }),
    );
  });

  it('returns 400 for empty content', async () => {
    const res = await request(app).post('/posts').send({ content: '   ' });
    expect(res.status).toBe(400);
  });
});

// ── GET /posts/:userId ────────────────────────────────────────────────────────
describe('GET /posts/:userId', () => {
  it('returns posts for a user', async () => {
    const res = await request(app).get('/posts/user-abc');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.posts)).toBe(true);
    expect(res.body.posts.length).toBeGreaterThan(0);
  });

  it('returns empty array for unknown user', async () => {
    const res = await request(app).get('/posts/nobody-999');
    expect(res.status).toBe(200);
    expect(res.body.posts).toHaveLength(0);
  });
});

// ── POST /follow & DELETE /follow ────────────────────────────────────────────
describe('Follow graph', () => {
  it('creates a follow relationship', async () => {
    const res = await request(app).post('/follow').send({ followeeId: 'user-xyz' });
    expect(res.status).toBe(201);
    expect(res.body.following).toBe(true);
  });

  it('is idempotent — duplicate follow returns 201 without error', async () => {
    const res = await request(app).post('/follow').send({ followeeId: 'user-xyz' });
    expect(res.status).toBe(201);
  });

  it('prevents self-follow', async () => {
    const res = await request(app).post('/follow').send({ followeeId: 'user-abc' });
    expect(res.status).toBe(400);
  });

  it('unfollows a user', async () => {
    const res = await request(app).delete('/follow').send({ followeeId: 'user-xyz' });
    expect(res.status).toBe(200);
    expect(res.body.following).toBe(false);
  });

  it('returns 404 when follow does not exist', async () => {
    const res = await request(app).delete('/follow').send({ followeeId: 'user-xyz' });
    expect(res.status).toBe(404);
  });
});