import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { checkDbConnection } from '../db/client.js';

const healthRoute = createRoute({
  method: 'get',
  path: '/health',
  tags: ['System'],
  responses: {
    200: {
      description: 'Health check response',
      content: {
        'application/json': {
          schema: z.object({
            status: z.string(),
            db: z.string(),
          }),
        },
      },
    },
    503: {
      description: 'Service unavailable',
      content: {
        'application/json': {
          schema: z.object({
            status: z.string(),
            db: z.string(),
          }),
        },
      },
    },
  },
});

export const healthRouter = new OpenAPIHono();

healthRouter.openapi(healthRoute, async (c) => {
  const dbOk = await checkDbConnection();

  if (!dbOk) {
    return c.json(
      {
        status: 'error',
        db: 'down',
      },
      503
    );
  }

  return c.json({
    status: 'ok',
    db: 'up',
  });
});
