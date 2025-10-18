import { db } from './client.js';
import { channels, contacts, conversations, messages, templates } from './schema.js';
import { logger } from '../lib/logger.js';

async function seed() {
  logger.info('Starting seed...');

  try {
    // 1. Insertar canal de FluxChat
    const [channel] = await db
      .insert(channels)
      .values({
        provider: 'fluxchat',
        wabaPhoneId: 'demo-waba-id',
        displayPhoneNumber: '+51999999999',
        isActive: true,
        metadata: {
          description: 'FluxChat demo channel',
        },
      })
      .onConflictDoNothing()
      .returning();

    if (channel) {
      logger.info({ channelId: channel.id }, 'Demo channel created');

      // 2. Insertar plantillas de ejemplo
      const sampleTemplates = [
        {
          channelId: channel.id,
          name: 'order_confirmation',
          language: 'es',
          category: 'utility',
          status: 'approved',
          definition: {
            components: [
              {
                type: 'BODY',
                text: 'Hola {{1}}! Tu pedido #{{2}} ha sido confirmado.',
              },
            ],
          },
          providerTemplateId: 'tpl_order_confirm_es',
        },
        {
          channelId: channel.id,
          name: 'order_ready',
          language: 'es',
          category: 'utility',
          status: 'approved',
          definition: {
            components: [
              {
                type: 'BODY',
                text: 'Tu pedido #{{1}} está listo para recoger.',
              },
            ],
          },
          providerTemplateId: 'tpl_order_ready_es',
        },
        {
          channelId: channel.id,
          name: 'welcome_message',
          language: 'es',
          category: 'marketing',
          status: 'approved',
          definition: {
            components: [
              {
                type: 'BODY',
                text: '¡Bienvenido a nuestro servicio! Estamos aquí para ayudarte.',
              },
            ],
          },
          providerTemplateId: 'tpl_welcome_es',
        },
      ];

      for (const template of sampleTemplates) {
        await db.insert(templates).values(template).onConflictDoNothing();
      }

      logger.info({ count: sampleTemplates.length }, 'Sample templates created');

      // 3. Insertar contacto de ejemplo
      const [contact] = await db
        .insert(contacts)
        .values({
          waId: '51987654321',
          phoneE164: '+51987654321',
          optIn: true,
          metadata: {
            name: 'Demo Customer',
          },
        })
        .onConflictDoNothing()
        .returning();

      if (contact) {
        logger.info({ contactId: contact.id }, 'Demo contact created');

        // 4. Crear conversación de ejemplo
        const convResult = await db
          .insert(conversations)
          .values({
            contactId: contact.id,
            channelId: channel.id,
            status: 'open',
            category: 'utility',
            metadata: {
              source: 'seed',
            },
          })
          .returning();

        if (!convResult[0]) {
          throw new Error('Failed to create conversation');
        }

        const conversation = convResult[0];
        logger.info({ conversationId: conversation.id }, 'Demo conversation created');

        // 5. Insertar mensajes de ejemplo
        await db.insert(messages).values([
          {
            conversationId: conversation.id,
            direction: 'out',
            type: 'text',
            status: 'sent',
            body: {
              text: {
                body: '¡Hola! Bienvenido a nuestro servicio.',
              },
            },
            providerMsgId: 'wamid.demo001',
            clientMsgId: 'demo-welcome-1',
            sentAt: new Date(),
          },
          {
            conversationId: conversation.id,
            direction: 'in',
            type: 'text',
            status: 'received',
            body: {
              text: {
                body: 'Gracias, ¿cómo puedo hacer un pedido?',
              },
            },
            providerMsgId: 'wamid.demo002',
          },
        ]);

        logger.info('Demo messages created');
      }
    } else {
      logger.info('Demo channel already exists - skipping seed');
    }

    logger.info('Seed completed successfully');
  } catch (error) {
    logger.error({ error }, 'Seed failed');
    process.exit(1);
  }

  process.exit(0);
}

seed();
