import {
  pgTable,
  uuid,
  text,
  varchar,
  boolean,
  timestamp,
  jsonb,
  integer,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Channels - configuración del número WABA/canal
export const channels = pgTable('channels', {
  id: uuid('id').primaryKey().defaultRandom(),
  provider: varchar('provider', { length: 50 }).notNull(), // 'fluxchat' | 'meta' | 'bsp'
  wabaPhoneId: varchar('waba_phone_id', { length: 255 }),
  displayPhoneNumber: varchar('display_phone_number', { length: 50 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// Contacts - destinatarios
export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    waId: varchar('wa_id', { length: 255 }).notNull().unique(),
    phoneE164: varchar('phone_e164', { length: 50 }).notNull().unique(),
    optIn: boolean('opt_in').notNull().default(false),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    waIdIdx: index('contacts_wa_id_idx').on(table.waId),
    phoneIdx: index('contacts_phone_e164_idx').on(table.phoneE164),
  })
);

// Conversations - hilo y ventana 24h
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 20 }).notNull().default('open'), // 'open' | 'closed'
    category: varchar('category', { length: 50 }).notNull().default('unknown'), // 'utility' | 'marketing' | 'authentication' | 'unknown'
    openedAt: timestamp('opened_at').notNull().defaultNow(),
    closedAt: timestamp('closed_at'),
    lastMessageAt: timestamp('last_message_at'),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    contactStatusIdx: index('conversations_contact_status_idx').on(
      table.contactId,
      table.status
    ),
    lastMessageIdx: index('conversations_last_message_at_idx').on(
      table.lastMessageAt
    ),
  })
);

// Messages - mensajes del hilo
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    direction: varchar('direction', { length: 10 }).notNull(), // 'in' | 'out'
    type: varchar('type', { length: 50 }).notNull(), // 'template' | 'text' | 'media'
    status: varchar('status', { length: 20 }).notNull().default('queued'), // 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'received'
    body: jsonb('body').notNull(),
    providerMsgId: varchar('provider_msg_id', { length: 255 }), // WAMID o ID del proveedor
    clientMsgId: varchar('client_msg_id', { length: 255 }), // ID desde ERP para idempotencia
    sentAt: timestamp('sent_at'),
    deliveredAt: timestamp('delivered_at'),
    readAt: timestamp('read_at'),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    conversationCreatedIdx: index('messages_conversation_created_idx').on(
      table.conversationId,
      table.createdAt
    ),
    providerMsgIdIdx: index('messages_provider_msg_id_idx').on(
      table.providerMsgId
    ),
    // Índice único parcial para idempotencia (solo cuando client_msg_id no es null)
    clientMsgIdUnique: uniqueIndex('messages_client_msg_id_unique').on(
      table.clientMsgId
    ),
  })
);

// Delivery attempts - reintentos y errores
export const deliveryAttempts = pgTable('delivery_attempts', {
  id: uuid('id').primaryKey().defaultRandom(),
  messageId: uuid('message_id')
    .notNull()
    .references(() => messages.id, { onDelete: 'cascade' }),
  attemptNo: integer('attempt_no').notNull(),
  statusCode: integer('status_code'),
  error: text('error'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Templates - plantillas sincronizadas por canal
export const templates = pgTable(
  'templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    language: varchar('language', { length: 10 }).notNull(),
    category: varchar('category', { length: 50 }).notNull(),
    status: varchar('status', { length: 20 }).notNull(), // 'approved' | 'rejected' | 'pending'
    definition: jsonb('definition').notNull(),
    providerTemplateId: varchar('provider_template_id', { length: 255 }),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    // Único por (channel_id, name, language)
    channelNameLangUnique: uniqueIndex('templates_channel_name_lang_unique').on(
      table.channelId,
      table.name,
      table.language
    ),
  })
);

// Webhook events - deduplicación
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: varchar('provider', { length: 50 }).notNull(),
    eventKey: varchar('event_key', { length: 500 }).notNull().unique(), // Clave para dedupe
    raw: jsonb('raw').notNull(),
    receivedAt: timestamp('received_at').notNull().defaultNow(),
    processedAt: timestamp('processed_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    eventKeyIdx: index('webhook_events_event_key_idx').on(table.eventKey),
  })
);

// Provider objects - mapeo de IDs externos (broadcast/schedule/...)
export const providerObjects = pgTable(
  'provider_objects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: varchar('provider', { length: 50 }).notNull(),
    objectType: varchar('object_type', { length: 50 }).notNull(), // 'broadcast' | 'schedule' | ...
    externalId: varchar('external_id', { length: 255 }).notNull(),
    internalId: uuid('internal_id'),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    providerObjectUnique: uniqueIndex('provider_objects_unique').on(
      table.provider,
      table.objectType,
      table.externalId
    ),
  })
);

// Relations
export const channelsRelations = relations(channels, ({ many }) => ({
  conversations: many(conversations),
  templates: many(templates),
}));

export const contactsRelations = relations(contacts, ({ many }) => ({
  conversations: many(conversations),
}));

export const conversationsRelations = relations(
  conversations,
  ({ one, many }) => ({
    contact: one(contacts, {
      fields: [conversations.contactId],
      references: [contacts.id],
    }),
    channel: one(channels, {
      fields: [conversations.channelId],
      references: [channels.id],
    }),
    messages: many(messages),
  })
);

export const messagesRelations = relations(messages, ({ one, many }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  deliveryAttempts: many(deliveryAttempts),
}));

export const deliveryAttemptsRelations = relations(
  deliveryAttempts,
  ({ one }) => ({
    message: one(messages, {
      fields: [deliveryAttempts.messageId],
      references: [messages.id],
    }),
  })
);

export const templatesRelations = relations(templates, ({ one }) => ({
  channel: one(channels, {
    fields: [templates.channelId],
    references: [channels.id],
  }),
}));
