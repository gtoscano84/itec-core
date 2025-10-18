import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { db } from '../db/client.js';
import { channels, contacts, conversations, messages } from '../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { ProviderFactory } from '../providers/ProviderFactory.js';
import { logger } from '../lib/logger.js';
import { messagesSentTotal, failuresTotal } from '../lib/metrics.js';

// Validation schemas
const sendMessageSchema = z.object({
  client_msg_id: z.string().min(1),
  phone_e164: z.string().regex(/^\+[1-9]\d{1,14}$/),
  type: z.enum(['text', 'template']),
  text: z.object({ body: z.string() }).optional(),
  template: z
    .object({
      name: z.string(),
      language: z.string(),
      components: z.array(z.any()).optional(),
    })
    .optional(),
  channel_id: z.string().uuid().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const listMessagesQuery = z.object({
  conversation_id: z.string().uuid().optional(),
  page: z.string().optional().default('1'),
  page_size: z.string().optional().default('50'),
});

export const messagesRouter = new Hono();

// POST /messages - Send message (idempotent)
messagesRouter.post('/', zValidator('json', sendMessageSchema), async (c) => {
  const requestId = c.req.header('x-request-id') || 'unknown';
  const body = c.req.valid('json');

  logger.info(
    { requestId, clientMsgId: body.client_msg_id },
    'Processing send message request'
  );

  try {
    // Check for existing message (idempotency)
    const existing = await db.query.messages.findFirst({
      where: eq(messages.clientMsgId, body.client_msg_id),
    });

    if (existing) {
      logger.info(
        { requestId, clientMsgId: body.client_msg_id, messageId: existing.id },
        'Message already exists (idempotent)'
      );

      return c.json({
        id: existing.id,
        status: existing.status,
        provider_msg_id: existing.providerMsgId,
        created_at: existing.createdAt.toISOString(),
      });
    }

    // Get or create contact
    let contact = await db.query.contacts.findFirst({
      where: eq(contacts.phoneE164, body.phone_e164),
    });

    if (!contact) {
      const waId = body.phone_e164.replace('+', '');
      const result = await db
        .insert(contacts)
        .values({
          waId,
          phoneE164: body.phone_e164,
          optIn: true,
        })
        .returning();

      if (!result[0]) {
        throw new Error('Failed to create contact');
      }

      contact = result[0];
      logger.info({ requestId, contactId: contact.id }, 'Created new contact');
    }

    // Get channel
    let channelId = body.channel_id;
    if (!channelId) {
      const defaultChannel = await db.query.channels.findFirst({
        where: eq(channels.isActive, true),
      });

      if (!defaultChannel) {
        return c.json(
          { error: { code: 'NO_CHANNEL', message: 'No active channel found' } },
          500
        );
      }

      channelId = defaultChannel.id;
    }

    const channel = await db.query.channels.findFirst({
      where: eq(channels.id, channelId),
    });

    if (!channel) {
      return c.json(
        { error: { code: 'CHANNEL_NOT_FOUND', message: 'Channel not found' } },
        400
      );
    }

    // Get or create conversation
    let conversation = await db.query.conversations.findFirst({
      where: and(
        eq(conversations.contactId, contact.id),
        eq(conversations.channelId, channelId),
        eq(conversations.status, 'open')
      ),
    });

    if (!conversation) {
      const result = await db
        .insert(conversations)
        .values({
          contactId: contact.id,
          channelId,
          status: 'open',
          category: 'utility',
        })
        .returning();

      if (!result[0]) {
        throw new Error('Failed to create conversation');
      }

      conversation = result[0];
      logger.info(
        { requestId, conversationId: conversation.id },
        'Created new conversation'
      );
    }

    // Create message in queued state
    const messageBody =
      body.type === 'text' ? { text: body.text } : { template: body.template };

    const messageResult = await db
      .insert(messages)
      .values({
        conversationId: conversation.id,
        direction: 'out',
        type: body.type,
        status: 'queued',
        body: messageBody,
        clientMsgId: body.client_msg_id,
        metadata: body.metadata,
      })
      .returning();

    if (!messageResult[0]) {
      throw new Error('Failed to create message');
    }

    const message = messageResult[0];

    logger.info(
      { requestId, messageId: message.id, clientMsgId: body.client_msg_id },
      'Message created in queued state'
    );

    // Send via provider
    try {
      const provider = ProviderFactory.getProvider(
        channel.provider as 'fluxchat' | 'meta' | 'bsp'
      );

      const sendRequest = {
        to: body.phone_e164,
        type: body.type,
        text: body.text,
        template: body.template,
      };

      const providerResponse =
        body.type === 'text'
          ? await provider.sendText(sendRequest)
          : await provider.sendTemplate(sendRequest);

      // Update message with provider response
      await db
        .update(messages)
        .set({
          status: 'sent',
          providerMsgId: providerResponse.providerMsgId,
          sentAt: new Date(),
        })
        .where(eq(messages.id, message.id));

      // Update conversation last_message_at
      await db
        .update(conversations)
        .set({
          lastMessageAt: new Date(),
        })
        .where(eq(conversations.id, conversation.id));

      logger.info(
        {
          requestId,
          messageId: message.id,
          providerMsgId: providerResponse.providerMsgId,
        },
        'Message sent successfully'
      );

      // Metrics
      messagesSentTotal.inc({
        channel: channel.provider,
        type: body.type,
        status: 'sent',
      });

      return c.json({
        id: message.id,
        status: 'sent',
        provider_msg_id: providerResponse.providerMsgId,
        created_at: message.createdAt.toISOString(),
      });
    } catch (error) {
      // Update message to failed
      await db
        .update(messages)
        .set({
          status: 'failed',
        })
        .where(eq(messages.id, message.id));

      logger.error({ requestId, messageId: message.id, error }, 'Failed to send message');

      failuresTotal.inc({
        type: 'message_send',
        reason: error instanceof Error ? error.message : 'unknown',
      });

      return c.json(
        {
          error: {
            code: 'SEND_FAILED',
            message: error instanceof Error ? error.message : 'Failed to send message',
          },
        },
        500
      );
    }
  } catch (error) {
    logger.error({ requestId, error }, 'Error processing message');

    failuresTotal.inc({
      type: 'message_processing',
      reason: error instanceof Error ? error.message : 'unknown',
    });

    return c.json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: error instanceof Error ? error.message : 'Internal error',
        },
      },
      500
    );
  }
});

// GET /messages - List messages
messagesRouter.get('/', zValidator('query', listMessagesQuery), async (c) => {
  const query = c.req.valid('query');

  const pageNum = parseInt(query.page, 10);
  const pageSizeNum = parseInt(query.page_size, 10);
  const offset = (pageNum - 1) * pageSizeNum;

  try {
    let queryBuilder = db.select().from(messages).limit(pageSizeNum).offset(offset);

    if (query.conversation_id) {
      queryBuilder = queryBuilder.where(
        eq(messages.conversationId, query.conversation_id)
      ) as any;
    }

    const results = await queryBuilder.orderBy(desc(messages.createdAt));

    return c.json({
      data: results.map((m) => ({
        id: m.id,
        conversation_id: m.conversationId,
        direction: m.direction,
        type: m.type,
        status: m.status,
        body: m.body,
        provider_msg_id: m.providerMsgId,
        client_msg_id: m.clientMsgId,
        created_at: m.createdAt.toISOString(),
      })),
      pagination: {
        page: pageNum,
        page_size: pageSizeNum,
        total: results.length,
      },
    });
  } catch (error) {
    logger.error({ error }, 'Error listing messages');
    return c.json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Failed to list messages',
        },
      },
      500
    );
  }
});
