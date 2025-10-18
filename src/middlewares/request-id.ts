import { createMiddleware } from 'hono/factory';
import { randomUUID } from 'crypto';

export const requestId = () =>
  createMiddleware(async (c, next) => {
    const reqId = c.req.header('x-request-id') || randomUUID();
    c.set('requestId', reqId);
    c.header('x-request-id', reqId);
    await next();
  });
