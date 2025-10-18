import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { db } from '../db/client.js';
import { templates, channels } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { logger } from '../lib/logger.js';

const listTemplatesQuery = z.object({
  channel_id: z.string().uuid().optional(),
  status: z.enum(['approved', 'rejected', 'pending']).optional(),
});

const syncTemplatesSchema = z.object({
  channel_id: z.string().uuid(),
  templates: z.array(
    z.object({
      name: z.string(),
      language: z.string(),
      category: z.string(),
      status: z.enum(['approved', 'rejected', 'pending']),
      definition: z.record(z.unknown()),
      provider_template_id: z.string().optional(),
    })
  ),
});

export const templatesRouter = new Hono();

// GET /templates - List templates
templatesRouter.get('/', zValidator('query', listTemplatesQuery), async (c) => {
  const requestId = c.req.header('x-request-id') || 'unknown';
  const query = c.req.valid('query');

  logger.info({ requestId, query }, 'Listing templates');

  try {
    let queryBuilder = db.select().from(templates);

    // Filter by channel_id
    if (query.channel_id) {
      queryBuilder = queryBuilder.where(
        eq(templates.channelId, query.channel_id)
      ) as any;
    }

    // Filter by status
    if (query.status) {
      const conditions = query.channel_id
        ? and(
            eq(templates.channelId, query.channel_id),
            eq(templates.status, query.status)
          )
        : eq(templates.status, query.status);

      queryBuilder = db.select().from(templates).where(conditions) as any;
    }

    const results = await queryBuilder;

    return c.json({
      data: results.map((t) => ({
        id: t.id,
        channel_id: t.channelId,
        name: t.name,
        language: t.language,
        category: t.category,
        status: t.status,
        definition: t.definition,
        provider_template_id: t.providerTemplateId,
        created_at: t.createdAt.toISOString(),
        updated_at: t.updatedAt.toISOString(),
      })),
      total: results.length,
    });
  } catch (error) {
    logger.error({ requestId, error }, 'Error listing templates');
    return c.json({ error: 'Failed to list templates' }, 500);
  }
});

// POST /templates/sync - Sync templates (idempotent upsert)
templatesRouter.post('/sync', zValidator('json', syncTemplatesSchema), async (c) => {
  const requestId = c.req.header('x-request-id') || 'unknown';
  const body = c.req.valid('json');

  logger.info(
    { requestId, channelId: body.channel_id, count: body.templates.length },
    'Syncing templates'
  );

  try {
    // Verify channel exists
    const channel = await db.query.channels.findFirst({
      where: eq(channels.id, body.channel_id),
    });

    if (!channel) {
      return c.json({ error: 'Channel not found' }, 404);
    }

    const synced = [];
    const errors = [];

    // Process each template (upsert)
    for (const tpl of body.templates) {
      try {
        // Check if template exists
        const existing = await db.query.templates.findFirst({
          where: and(
            eq(templates.channelId, body.channel_id),
            eq(templates.name, tpl.name),
            eq(templates.language, tpl.language)
          ),
        });

        if (existing) {
          // Update existing
          await db
            .update(templates)
            .set({
              category: tpl.category,
              status: tpl.status,
              definition: tpl.definition,
              providerTemplateId: tpl.provider_template_id,
              updatedAt: new Date(),
            })
            .where(eq(templates.id, existing.id));

          synced.push({ id: existing.id, action: 'updated', ...tpl });
        } else {
          // Insert new
          const result = await db
            .insert(templates)
            .values({
              channelId: body.channel_id,
              name: tpl.name,
              language: tpl.language,
              category: tpl.category,
              status: tpl.status,
              definition: tpl.definition,
              providerTemplateId: tpl.provider_template_id,
            })
            .returning();

          if (result[0]) {
            synced.push({ id: result[0].id, action: 'created', ...tpl });
          }
        }
      } catch (error) {
        logger.error(
          { requestId, template: tpl, error },
          'Error syncing template'
        );
        errors.push({
          template: tpl.name,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    logger.info(
      { requestId, synced: synced.length, errors: errors.length },
      'Templates sync completed'
    );

    return c.json({
      success: true,
      synced: synced.length,
      errors: errors.length > 0 ? errors : undefined,
      data: synced,
    });
  } catch (error) {
    logger.error({ requestId, error }, 'Error syncing templates');
    return c.json({ error: 'Failed to sync templates' }, 500);
  }
});
