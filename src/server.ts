import { serve } from '@hono/node-server';
import { app } from './app.js';
import { config } from './config.js';
import { logger } from './lib/logger.js';

const port = parseInt(config.PORT, 10);

logger.info({ port, env: config.NODE_ENV }, 'Starting server');

serve({
  fetch: app.fetch,
  port,
});

logger.info({ port }, 'Server listening');
