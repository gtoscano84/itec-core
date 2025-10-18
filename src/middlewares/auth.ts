import { createMiddleware } from 'hono/factory';
import { config } from '../config.js';

export const bearerAuth = () =>
  createMiddleware(async (c, next) => {
    const auth = c.req.header('Authorization');

    if (!auth || !auth.startsWith('Bearer ')) {
      return c.json(
        {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Missing or invalid Authorization header',
          },
        },
        401
      );
    }

    const token = auth.substring(7); // Remove "Bearer "

    if (token !== config.ERP_BASE_TOKEN) {
      return c.json(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'Invalid token',
          },
        },
        403
      );
    }

    await next();
  });
