import { createMiddleware } from 'hono/factory';
import { logger as pinoLogger } from '../lib/logger.js';
import { requestsTotal } from '../lib/metrics.js';

export const logger = () =>
  createMiddleware(async (c, next) => {
    const start = Date.now();
    const requestId = c.get('requestId') || 'unknown';
    const method = c.req.method;
    const path = c.req.path;

    pinoLogger.info({ requestId, method, path }, 'Request started');

    await next();

    const duration = Date.now() - start;
    const status = c.res.status;

    // Track request metrics
    requestsTotal.inc({
      method,
      path,
      status: status.toString(),
    });

    pinoLogger.info(
      { requestId, method, path, status, duration },
      'Request completed'
    );
  });
