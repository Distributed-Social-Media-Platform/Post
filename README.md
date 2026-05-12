# Post Service

Part of the social networking platform capstone project. Handles post creation, follow graph management, likes, and publishes events to SQS for the Feed Service to consume.

---

## Tech Stack

- **Runtime** — Node.js 20, Express
- **Database** — PostgreSQL (Amazon RDS)
- **Queue** — Amazon SQS FIFO
- **Container** — Docker
- **Orchestration** — AWS EKS (Kubernetes)
- **CI/CD** — GitHub Actions → ECR → EKS

---

## Base URL

### Production (EKS)
```
http://ab01db7070e7449539e7ad168fbe4855-1647301746.eu-west-1.elb.amazonaws.com:3001
```

### Local development
```
http://localhost:3001
```

---

## Authentication

All endpoints except `GET /health` and `GET /posts/:userId` and `GET /follow/:userId/followers` require a valid JWT in the Authorization header.

JWT is obtained from the Auth Service (`POST /login`).

```
Authorization: Bearer <token>
```

The token is validated by calling the Auth Service at:
```
GET http://auth-service/validate
```

---

## Endpoints

### Health Check

#### `GET /health`
Check if the service is running.

**Auth required:** No

**Response**
```json
{
  "status": "ok"
}
```

---

### Posts

#### `POST /posts`
Create a new post. Publishes a `POST_CREATED` event to SQS including the list of followers for fan-out.

**Auth required:** Yes

**Request body**
```json
{
  "content": "hello world!",
  "mediaUrl": "https://example.com/image.jpg"
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| content | string | Yes | Post content (1–5000 chars) |
| mediaUrl | string | No | Optional media URL |

**Response `201`**
```json
{
  "id": 1,
  "user_id": 3,
  "content": "hello world!",
  "media_url": null,
  "created_at": "2026-05-12T03:53:31.750Z"
}
```

**SQS event published**
```json
{
  "type": "POST_CREATED",
  "actorId": "3",
  "postId": "1",
  "authorId": "3",
  "content": "hello world!",
  "mediaUrl": null,
  "timestamp": "2026-05-12T03:53:31.750Z",
  "followers": ["4", "6"]
}
```

**Errors**
| Status | Reason |
|---|---|
| 400 | Missing or empty content |
| 401 | Missing or invalid JWT |
| 500 | Internal server error |

---

#### `GET /posts/:userId`
Get all posts for a specific user, newest first.

**Auth required:** No

**URL params**
| Param | Type | Description |
|---|---|---|
| userId | integer | The user's ID |

**Query params**
| Param | Type | Default | Description |
|---|---|---|---|
| limit | integer | 20 | Max posts to return (max 100) |
| offset | integer | 0 | Pagination offset |

**Response `200`**
```json
{
  "posts": [
    {
      "id": 2,
      "user_id": 3,
      "content": "new post from user 3!",
      "media_url": null,
      "like_count": 0,
      "created_at": "2026-05-12T03:57:06.689Z"
    },
    {
      "id": 1,
      "user_id": 3,
      "content": "first post with integer user_id!",
      "media_url": null,
      "like_count": 1,
      "created_at": "2026-05-12T03:53:31.750Z"
    }
  ],
  "limit": 20,
  "offset": 0
}
```

**Errors**
| Status | Reason |
|---|---|
| 500 | Internal server error |

---

### Likes

#### `POST /likes/:postId`
Like a post. Idempotent — liking the same post twice has no effect. Publishes a `POST_LIKED` event to SQS.

**Auth required:** Yes

**URL params**
| Param | Type | Description |
|---|---|---|
| postId | integer | The post ID to like |

**Response `200`**
```json
{
  "postId": "1",
  "likedBy": 4,
  "alreadyLiked": false
}
```

**SQS event published**
```json
{
  "type": "POST_LIKED",
  "actorId": "4",
  "postId": "1",
  "authorId": "3",
  "likeCount": 1,
  "timestamp": "2026-05-12T04:00:00.000Z"
}
```

**Errors**
| Status | Reason |
|---|---|
| 401 | Missing or invalid JWT |
| 404 | Post not found |
| 500 | Internal server error |

---

### Follow Graph

#### `POST /follow`
Follow another user. Idempotent — following the same user twice has no effect.

**Auth required:** Yes

**Request body**
```json
{
  "followeeId": 3
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| followeeId | integer | Yes | ID of user to follow |

**Response `201`**
```json
{
  "followerId": 4,
  "followeeId": 3,
  "following": true
}
```

**Errors**
| Status | Reason |
|---|---|
| 400 | Missing followeeId or trying to follow yourself |
| 401 | Missing or invalid JWT |
| 500 | Internal server error |

---

#### `DELETE /follow`
Unfollow a user.

**Auth required:** Yes

**Request body**
```json
{
  "followeeId": 3
}
```

**Response `200`**
```json
{
  "followerId": 4,
  "followeeId": 3,
  "following": false
}
```

**Errors**
| Status | Reason |
|---|---|
| 400 | Missing followeeId |
| 401 | Missing or invalid JWT |
| 404 | Follow relationship not found |
| 500 | Internal server error |

---

#### `GET /follow/:userId/followers`
Get all followers of a user. Used by the Feed Service to fan-out posts.

**Auth required:** No

**URL params**
| Param | Type | Description |
|---|---|---|
| userId | integer | The user's ID |

**Response `200`**
```json
{
  "followers": [4, 6]
}
```

---

## SQS Events

The Post Service publishes two event types to the `feed-events.fifo` SQS queue.

### Queue details
```
Queue URL:  https://sqs.eu-west-1.amazonaws.com/882945281384/feed-events.fifo
Queue type: FIFO
Region:     eu-west-1
DLQ:        feed-events-dlq.fifo (after 3 failed retries)
```

### POST_CREATED
Published when a user creates a post. Includes the full followers list so the Feed Service doesn't need to make an extra HTTP call.

```json
{
  "type":      "POST_CREATED",
  "actorId":   "3",
  "postId":    "2",
  "authorId":  "3",
  "content":   "hello from user 3 to all followers!",
  "mediaUrl":  null,
  "timestamp": "2026-05-12T03:57:06.689Z",
  "followers": ["4", "6"]
}
```

### POST_LIKED
Published when a user likes a post.

```json
{
  "type":      "POST_LIKED",
  "actorId":   "4",
  "postId":    "1",
  "authorId":  "3",
  "likeCount": 1,
  "timestamp": "2026-05-12T04:00:00.000Z"
}
```

### FIFO guarantees
```
MessageGroupId:         authorId
                        all events from same author are ordered

MessageDeduplicationId: SHA-256(type + postId + actorId)
                        same event never delivered twice within 5 minutes
```

---

## Database Schema

### posts
| Column | Type | Description |
|---|---|---|
| id | SERIAL | Auto-increment primary key |
| user_id | INTEGER | Author's user ID (from Auth Service) |
| content | TEXT | Post content (1–5000 chars) |
| media_url | TEXT | Optional media URL |
| like_count | INTEGER | Total likes (default 0) |
| created_at | TIMESTAMPTZ | Creation timestamp |
| updated_at | TIMESTAMPTZ | Last update timestamp |

### follows
| Column | Type | Description |
|---|---|---|
| follower_id | INTEGER | User who is following |
| followee_id | INTEGER | User being followed |
| created_at | TIMESTAMPTZ | When the follow happened |

### likes
| Column | Type | Description |
|---|---|---|
| post_id | INTEGER | Post that was liked |
| user_id | INTEGER | User who liked it |
| created_at | TIMESTAMPTZ | When the like happened |

---

## Running Locally

### Prerequisites
- Node.js 20+
- Docker
- PostgreSQL (or Docker)

### Setup
```bash
# Install dependencies
npm install

# Copy env file
cp .env.example .env
# Fill in your RDS endpoint and SQS URL

# Run migration
psql "postgresql://postgres:PASSWORD@YOUR_RDS_ENDPOINT:5432/postdb?sslmode=require" \
  -f migrations/001_init.sql

# Start server
npm start
```

### Environment variables
| Variable | Description |
|---|---|
| PORT | Server port (default 3001) |
| DB_HOST | PostgreSQL host |
| DB_PORT | PostgreSQL port (default 5432) |
| DB_NAME | Database name |
| DB_USER | Database user |
| DB_PASSWORD | Database password |
| AUTH_SERVICE_URL | Auth Service base URL |
| SQS_QUEUE_URL | SQS queue URL |
| AWS_REGION | AWS region |
| AWS_ACCESS_KEY_ID | AWS access key |
| AWS_SECRET_ACCESS_KEY | AWS secret key |

---

## CI/CD Pipeline

Every push to `main` triggers:

```
push to main
      ↓
Build Docker image
      ↓
Push to Amazon ECR
      ↓
Create/update Kubernetes secret
      ↓
Deploy to EKS (rolling update, zero downtime)
      ↓
2 pods running in default namespace
```

---

## Project Structure

```
post-service/
├── src/
│   ├── server.js              — entry point
│   ├── app.js                 — Express app
│   ├── db.js                  — PostgreSQL pool
│   ├── sqs.js                 — SQS publisher
│   ├── middleware/
│   │   └── auth.js            — JWT validation
│   └── routes/
│       ├── posts.js           — POST /posts, GET /posts/:userId
│       ├── follow.js          — POST /follow, DELETE /follow
│       └── likes.js           — POST /likes/:postId
├── migrations/
│   └── 001_init.sql           — DB schema
├── k8s/
│   ├── deployment.yaml        — EKS deployment
│   └── service.yaml           — LoadBalancer service
├── .github/workflows/
│   └── ci-cd.yml              — GitHub Actions pipeline
├── Dockerfile
└── package.json
```