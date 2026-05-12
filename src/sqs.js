const { SQSClient, SendMessageCommand } = require('@aws-sdk/client-sqs');

const client = new SQSClient({ region: process.env.AWS_REGION || 'eu-west-1' });
const QUEUE_URL = process.env.SQS_QUEUE_URL;

async function publishEvent(event) {
  if (!QUEUE_URL) {
    console.warn('[SQS] QUEUE_URL not set — skipping publish (dev mode)');
    return;
  }

  const crypto = require('crypto');
  const deduplicationId = crypto
    .createHash('sha256')
    .update(`${event.type}:${event.postId}:${event.actorId}`)
    .digest('hex');

  // Convert all values to strings for SQS compatibility
  const normalizedEvent = {
    ...event,
    actorId:   String(event.actorId),
    postId:    String(event.postId),
    authorId:  String(event.authorId),
    followers: event.followers ? event.followers.map(String) : [],
  };

  const cmd = new SendMessageCommand({
    QueueUrl:               QUEUE_URL,
    MessageBody:            JSON.stringify(normalizedEvent),
    MessageGroupId:         String(event.authorId),
    MessageDeduplicationId: deduplicationId,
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
    console.error('[SQS] Publish failed:', err.message);
  }
}

module.exports = { publishEvent };
