-- Run once against your RDS PostgreSQL instance before deploying the service.
-- Apply with:  psql $DATABASE_URL -f migrations/001_init.sql

BEGIN;

-- ── Posts ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS posts (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL,
    content     TEXT        NOT NULL CHECK (char_length(content) BETWEEN 1 AND 5000),
    media_url   TEXT,
    like_count  INTEGER     NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_posts_user_id_created ON posts (user_id, created_at DESC);

-- ── Follows ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS follows (
    follower_id UUID        NOT NULL,
    followee_id UUID        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (follower_id, followee_id)
);

-- Fast lookup: "who follows user X?" (fan-out on write)
CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows (followee_id);
-- Fast lookup: "who does user X follow?" (profile page)
CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows (follower_id);

-- ── Likes ─────────────────────────────────────────────────────────────────────
-- Separate table prevents double-likes and lets us query who liked a post.
CREATE TABLE IF NOT EXISTS likes (
    post_id     UUID        NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id     UUID        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (post_id, user_id)   -- composite PK = unique constraint
);

COMMIT;