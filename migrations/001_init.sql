BEGIN;

CREATE TABLE IF NOT EXISTS posts (
    id          SERIAL      PRIMARY KEY,
    user_id     INTEGER     NOT NULL,
    content     TEXT        NOT NULL CHECK (char_length(content) BETWEEN 1 AND 5000),
    media_url   TEXT,
    like_count  INTEGER     NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_posts_user_id_created ON posts (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS follows (
    follower_id INTEGER     NOT NULL,
    followee_id INTEGER     NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (follower_id, followee_id)
);

CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows (followee_id);
CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows (follower_id);

CREATE TABLE IF NOT EXISTS likes (
    post_id     INTEGER     NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id     INTEGER     NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (post_id, user_id)
);

COMMIT;
