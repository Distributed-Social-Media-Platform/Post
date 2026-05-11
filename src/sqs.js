const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');

const client = new SQSClient({ region: process.env.AWS_REGION || 'us-east-1' });

const QUEUE_URL = process.env.SQS_QUEUE_URL; // e.g. https://sqs.us-east-1.amazonaws.com/123456/feed-events

/**
 * Publish an event to SQS.
 *
 * Event shape
 * -----------
 * {
 *   type:      "POST_CREATED" | "POST_LIKED",
 *   actorId:   string,   // user who performed the action
 *   postId:    string,
 *   authorId:  string,   // owner of the post
 *   timestamp: string,   // ISO 8601
 * }
 *
 * MessageGroupId is set to authorId so that all events belonging to the same
 * author are ordered within the FIFO queue. This lets the Feed Service build
 * per-author timelines without race conditions.
 *
 * MessageDeduplicationId (SHA-256 of type+postId+actorId) gives us exactly-once
 * delivery within the 5-minute deduplication window — a first line of defence
 * against the Feed Service receiving duplicate messages.
 */
async function publishEvent(event) {
  if (!QUEUE_URL) {
    console.warn('[SQS] QUEUE_URL not set — skipping publish (dev mode)');
    return;
  }

  const body = JSON.stringify(event);

  // Build a deterministic deduplication ID from the event content
  const crypto = require('crypto');
  const deduplicationId = crypto
    .createHash('sha256')
    .update(`${event.type}:${event.postId}:${event.actorId}`)
    .digest('hex');

  const cmd = new SendMessageCommand({
    QueueUrl:               QUEUE_URL,
    MessageBody:            body,
    MessageGroupId:         event.authorId,      // FIFO ordering per author
    MessageDeduplicationId: deduplicationId,     // idempotent delivery
    MessageAttributes: {
      EventType: {
        DataType:    'String',
        StringValue: event.type,
      },
    },
  });

  try {
    const result = await client.send(cmd);
    console.log(`[SQS] Published ${event.type} | MessageId=${result.MessageId}`);
    return result;
  } catch (err) {
    // Log but don't crash the request — the write already succeeded in Postgres.
    // A dead-letter queue (DLQ) will catch messages that repeatedly fail.
    console.error('[SQS] Publish failed:', err.message);
  }
}

module.exports = { publishEvent };