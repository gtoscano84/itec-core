import { Hono } from 'hono';
import { z } from 'zod';
import { db } from '../db/client.js';
import {
  webhookEvents,
  messages,
  conversations,
  contacts,
  channels,
} from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { logger } from '../lib/logger.js';
import { webhookEventsTotal, failuresTotal } from '../lib/metrics.js';
import { config } from '../config.js';

export const webhooksRouter = new Hono();

// Helper to verify webhook signature (placeholder)
function verifyWebhookSignature(body: string, signature?: string): boolean {
  // TODO: Implement actual signature verification based on FluxChat docs
  // For now, check if secret matches (basic validation)
  if (config.NODE_ENV === 'production' && !signature) {
    return false;
  }
  // In production, implement HMAC verification
  return true;
}

// Helper to generate event key for deduplication
function generateEventKey(provider: string, msgId: string, type: string, timestamp?: number): string {
  const ts = timestamp || Date.now();
  return `${provider}:${msgId}:${type}:${ts}`;
}

// POST /webhooks/fluxchat - Process webhooks
webhooksRouter.post('/fluxchat', async (c) => {
  const requestId = c.req.header('x-request-id') || 'unknown';
  const signature = c.req.header('x-fluxchat-signature');
  
  logger.info({ requestId }, 'Received webhook');
  console.log('\n🔔 WEBHOOK RECIBIDO:', new Date().toISOString());

  try {
    const rawBody = await c.req.text();
    console.log('📦 Payload:', rawBody);
    
    const body = JSON.parse(rawBody);
    console.log('📋 Body parseado:', JSON.stringify(body, null, 2));
    
    // Detectar formato: Meta Cloud API o FluxChat
    const isMetaFormat = body.object === 'whatsapp_business_account' && body.entry;
    console.log('🔍 Formato detectado:', isMetaFormat ? 'Meta Cloud API' : 'FluxChat');

    if (isMetaFormat) {
      // **FORMATO META CLOUD API**
      const metaWebhookSchema = z.object({
        object: z.string(),
        entry: z.array(z.object({
          id: z.string(),
          changes: z.array(z.object({
            field: z.string(),
            value: z.object({
              messaging_product: z.string().optional(),
              metadata: z.object({
                display_phone_number: z.string(),
                phone_number_id: z.string(),
              }),
              contacts: z.array(z.any()).optional(),
              messages: z.array(z.object({
                from: z.string(),
                id: z.string(),
                timestamp: z.string(),
                type: z.string(),
                text: z.object({
                  body: z.string(),
                }).optional(),
              })).optional(),
              statuses: z.array(z.any()).optional(),
            }),
          })),
        })),
      });

      const parsed = metaWebhookSchema.safeParse(body);
      
      if (!parsed.success) {
        console.log('❌ Validación Meta falló:', parsed.error);
        logger.warn({ requestId, errors: parsed.error }, 'Invalid Meta webhook payload');
        return c.json({ error: 'Invalid payload' }, 400);
      }

      const webhook = parsed.data;
      console.log('✅ Webhook Meta validado');

      // Process each entry and change
      for (const entry of webhook.entry) {
        for (const change of entry.changes) {
          if (change.value.messages) {
            // Process inbound messages
            for (const message of change.value.messages) {
              const eventKey = generateEventKey(
                'meta',
                message.id,
                'message',
                parseInt(message.timestamp)
              );

              // Check for duplicates
              const existingEvent = await db.query.webhookEvents.findFirst({
                where: eq(webhookEvents.eventKey, eventKey),
              });

              if (existingEvent) {
                console.log('⚠️  Mensaje duplicado, omitiendo...');
                continue;
              }

              // Store webhook event
              await db.insert(webhookEvents).values({
                provider: 'meta',
                eventKey,
                raw: body,
              });

              console.log('💬 Procesando mensaje de Meta...');
              console.log('📞 From:', message.from, '-> To:', change.value.metadata.display_phone_number);

              // Transform to internal format and process
              const internalData = {
                from: '+' + message.from,
                to: '+' + change.value.metadata.display_phone_number,
                timestamp: parseInt(message.timestamp) * 1000,
                message: {
                  type: message.type,
                  text: message.text,
                },
                wa_message_id: message.id,
              };

              await processInboundMessage(internalData, requestId);

              // Mark as processed
              await db
                .update(webhookEvents)
                .set({ processedAt: new Date() })
                .where(eq(webhookEvents.eventKey, eventKey));

              console.log('✨ Mensaje Meta procesado exitosamente');
            }
          }

          if (change.value.statuses) {
            // Process status updates
            for (const status of change.value.statuses) {
              console.log('📊 Procesando estado de Meta:', status);
              // TODO: Implement status update processing
            }
          }
        }
      }

      webhookEventsTotal.inc({ provider: 'meta', type: 'message' });
      console.log('✨ Webhook Meta completado\n');

      return c.json({ status: 'ok' });

    } else {
      // **FORMATO FLUXCHAT ORIGINAL**
      
      // Verify signature
      if (!verifyWebhookSignature(rawBody, signature)) {
        logger.warn({ requestId }, 'Invalid webhook signature');
        failuresTotal.inc({ type: 'webhook_verification', reason: 'invalid_signature' });
        return c.json({ error: 'Invalid signature' }, 401);
      }

      const webhookSchema = z.object({
        type: z.enum(['message', 'status']),
        data: z.object({
          message_id: z.string().optional(),
          wa_message_id: z.string().optional(),
          status: z.string().optional(),
          from: z.string().optional(),
          to: z.string().optional(),
          timestamp: z.number().optional(),
          message: z.any().optional(),
        }),
      });

      const parsed = webhookSchema.safeParse(body);
      
      if (!parsed.success) {
        logger.warn({ requestId, errors: parsed.error }, 'Invalid webhook payload');
        return c.json({ error: 'Invalid payload' }, 400);
      }

      const webhook = parsed.data;
      console.log('✅ Webhook FluxChat validado - Tipo:', webhook.type);
      console.log('📞 From:', webhook.data.from, '-> To:', webhook.data.to);
      
      // Generate event key for deduplication
      const eventKey = generateEventKey(
        'fluxchat',
        webhook.data.message_id || webhook.data.wa_message_id || 'unknown',
        webhook.type,
        webhook.data.timestamp
      );

      // Check if we already processed this event
      const existingEvent = await db.query.webhookEvents.findFirst({
        where: eq(webhookEvents.eventKey, eventKey),
      });

      if (existingEvent) {
        logger.info({ requestId, eventKey }, 'Webhook already processed (dedupe)');
        webhookEventsTotal.inc({ provider: 'fluxchat', type: 'duplicate' });
        return c.json({ status: 'ok', message: 'Already processed' });
      }

      // Store webhook event for deduplication
      await db.insert(webhookEvents).values({
        provider: 'fluxchat',
        eventKey,
        raw: body,
      });

      // Process based on type
      if (webhook.type === 'status') {
        console.log('📊 Procesando actualización de estado...');
        await processStatusUpdate(webhook.data, requestId);
      } else if (webhook.type === 'message') {
        console.log('💬 Procesando mensaje entrante...');
        await processInboundMessage(webhook.data, requestId);
      }

      // Mark as processed
      await db
        .update(webhookEvents)
        .set({ processedAt: new Date() })
        .where(eq(webhookEvents.eventKey, eventKey));

      webhookEventsTotal.inc({ provider: 'fluxchat', type: webhook.type });

      logger.info({ requestId, eventKey, type: webhook.type }, 'Webhook processed successfully');
      console.log('✨ Webhook FluxChat procesado exitosamente\n');

      return c.json({ status: 'ok' });
    }
  } catch (error) {
    console.log('❌ ERROR procesando webhook:', error);
    logger.error({ requestId, error }, 'Error processing webhook');
    failuresTotal.inc({ type: 'webhook_processing', reason: error instanceof Error ? error.message : 'unknown' });
    
    return c.json({ error: 'Processing failed' }, 500);
  }
});

// Helper: Process status updates
async function processStatusUpdate(data: any, requestId: string) {
  const { message_id, wa_message_id, status } = data;
  const providerMsgId = wa_message_id || message_id;

  if (!providerMsgId) {
    logger.warn({ requestId }, 'Status update missing message ID');
    return;
  }

  // Find message by provider_msg_id
  const message = await db.query.messages.findFirst({
    where: eq(messages.providerMsgId, providerMsgId),
  });

  if (!message) {
    logger.warn({ requestId, providerMsgId }, 'Message not found for status update');
    return;
  }

  // Map FluxChat status to our status
  const statusMap: Record<string, string> = {
    sent: 'sent',
    delivered: 'delivered',
    read: 'read',
    failed: 'failed',
  };

  const mappedStatus = statusMap[status] || status;

  // Update message status
  const updateData: any = { status: mappedStatus };

  if (mappedStatus === 'delivered') {
    updateData.deliveredAt = new Date();
  } else if (mappedStatus === 'read') {
    updateData.readAt = new Date();
  }

  await db
    .update(messages)
    .set(updateData)
    .where(eq(messages.id, message.id));

  logger.info(
    { requestId, messageId: message.id, status: mappedStatus },
    'Message status updated'
  );
}

// Helper: Process inbound messages
async function processInboundMessage(data: any, requestId: string) {
  const { from, to, timestamp, message, wa_message_id } = data;

  if (!from || !to) {
    logger.warn({ requestId }, 'Inbound message missing from/to');
    return;
  }

  // Get or create contact
  let contact = await db.query.contacts.findFirst({
    where: eq(contacts.phoneE164, from),
  });

  if (!contact) {
    const waId = from.replace('+', '');
    const result = await db
      .insert(contacts)
      .values({
        waId,
        phoneE164: from,
        optIn: true,
      })
      .returning();

    if (!result[0]) {
      throw new Error('Failed to create contact');
    }

    contact = result[0];
    logger.info({ requestId, contactId: contact.id }, 'Created contact from inbound');
  }

  // Find channel by display phone number
  const channel = await db.query.channels.findFirst({
    where: eq(channels.displayPhoneNumber, to),
  });

  if (!channel) {
    logger.warn({ requestId, to }, 'Channel not found for inbound message');
    return;
  }

  // Get or create conversation
  let conversation = await db.query.conversations.findFirst({
    where: eq(conversations.contactId, contact.id),
  });

  if (!conversation) {
    const result = await db
      .insert(conversations)
      .values({
        contactId: contact.id,
        channelId: channel.id,
        status: 'open',
        category: 'unknown',
      })
      .returning();

    if (!result[0]) {
      throw new Error('Failed to create conversation');
    }

    conversation = result[0];
    logger.info({ requestId, conversationId: conversation.id }, 'Created conversation from inbound');
  }

  // Create inbound message
  const messageBody = {
    text: message?.text?.body || message?.body || 'No content',
    type: message?.type || 'text',
  };

  const result = await db
    .insert(messages)
    .values({
      conversationId: conversation.id,
      direction: 'in',
      type: 'text',
      status: 'received',
      body: messageBody,
      providerMsgId: wa_message_id,
    })
    .returning();

  if (!result[0]) {
    throw new Error('Failed to create inbound message');
  }

  const newMessage = result[0];

  // Update conversation last_message_at
  await db
    .update(conversations)
    .set({
      lastMessageAt: new Date(),
      status: 'open',
    })
    .where(eq(conversations.id, conversation.id));

  logger.info(
    { requestId, messageId: newMessage.id, from },
    'Inbound message created'
  );
}

// POST /webhooks/meta - Process Meta Cloud API webhooks
webhooksRouter.post('/meta', async (c) => {
  const requestId = c.req.header('x-request-id') || 'unknown';
  
  console.log('\n🔔 META WEBHOOK RECIBIDO:', new Date().toISOString());

  try {
    const rawBody = await c.req.text();
    console.log('📦 Meta Payload:', rawBody);
    
    const body = JSON.parse(rawBody);
    console.log('📋 Meta Body parseado:', JSON.stringify(body, null, 2));

    // Validate Meta webhook structure
    const metaWebhookSchema = z.object({
      object: z.string(),
      entry: z.array(z.object({
        id: z.string(),
        changes: z.array(z.object({
          field: z.string(),
          value: z.object({
            messaging_product: z.string().optional(),
            metadata: z.object({
              display_phone_number: z.string(),
              phone_number_id: z.string(),
            }),
            contacts: z.array(z.any()).optional(),
            messages: z.array(z.object({
              from: z.string(),
              id: z.string(),
              timestamp: z.string(),
              type: z.string(),
              text: z.object({
                body: z.string(),
              }).optional(),
            })).optional(),
            statuses: z.array(z.any()).optional(),
          }),
        })),
      })),
    });

    const parsed = metaWebhookSchema.safeParse(body);
    
    if (!parsed.success) {
      console.log('❌ Validación Meta falló:', parsed.error);
      logger.warn({ requestId, errors: parsed.error }, 'Invalid Meta webhook payload');
      return c.json({ error: 'Invalid payload' }, 400);
    }

    const webhook = parsed.data;
    console.log('✅ Meta Webhook validado');

    // Process each entry and change
    for (const entry of webhook.entry) {
      for (const change of entry.changes) {
        if (change.value.messages) {
          // Process inbound messages
          for (const message of change.value.messages) {
            const eventKey = generateEventKey(
              'meta',
              message.id,
              'message',
              parseInt(message.timestamp)
            );

            // Check for duplicates
            const existingEvent = await db.query.webhookEvents.findFirst({
              where: eq(webhookEvents.eventKey, eventKey),
            });

            if (existingEvent) {
              console.log('⚠️  Mensaje duplicado, omitiendo...');
              continue;
            }

            // Store webhook event
            await db.insert(webhookEvents).values({
              provider: 'meta',
              eventKey,
              raw: body,
            });

            console.log('💬 Procesando mensaje de Meta...');
            console.log('📞 From:', message.from, '-> To:', change.value.metadata.display_phone_number);

            // Transform to internal format and process
            const internalData = {
              from: '+' + message.from,
              to: '+' + change.value.metadata.display_phone_number,
              timestamp: parseInt(message.timestamp) * 1000,
              message: {
                type: message.type,
                text: message.text,
              },
              wa_message_id: message.id,
            };

            await processInboundMessage(internalData, requestId);

            // Mark as processed
            await db
              .update(webhookEvents)
              .set({ processedAt: new Date() })
              .where(eq(webhookEvents.eventKey, eventKey));

            console.log('✨ Mensaje Meta procesado exitosamente');
          }
        }

        if (change.value.statuses) {
          // Process status updates
          for (const status of change.value.statuses) {
            console.log('📊 Procesando estado de Meta:', status);
            // TODO: Implement status update processing
          }
        }
      }
    }

    webhookEventsTotal.inc({ provider: 'meta', type: 'message' });
    console.log('✨ Webhook Meta completado\n');

    return c.json({ status: 'ok' });
  } catch (error) {
    console.log('❌ ERROR procesando webhook Meta:', error);
    logger.error({ requestId, error }, 'Error processing Meta webhook');
    failuresTotal.inc({ type: 'webhook_processing', reason: error instanceof Error ? error.message : 'unknown' });
    
    return c.json({ error: 'Processing failed' }, 500);
  }
});

// GET /webhooks/meta/verify - Verification endpoint for Meta
webhooksRouter.get('/meta', async (c) => {
  const mode = c.req.query('hub.mode');
  const token = c.req.query('hub.verify_token');
  const challenge = c.req.query('hub.challenge');

  console.log('🔐 Meta verificación:', { mode, token, challenge });

  // TODO: Validar con el VERIFY_TOKEN de tu configuración
  if (mode === 'subscribe' && token) {
    console.log('✅ Verificación exitosa');
    return c.text(challenge || '');
  }

  return c.json({ error: 'Verification failed' }, 403);
});

// GET /webhooks/fluxchat/test - Test endpoint for development
webhooksRouter.get('/fluxchat/test', async (c) => {
  if (config.NODE_ENV === 'production') {
    return c.json({ error: 'Not available in production' }, 404);
  }

  return c.json({
    status: 'ok',
    message: 'FluxChat webhook endpoint is ready',
    env: config.NODE_ENV,
  });
});
