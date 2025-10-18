import { OpenAPIHono } from '@hono/zod-openapi';
import { swaggerUI } from '@hono/swagger-ui';
import { requestId } from './middlewares/request-id.js';
import { logger } from './middlewares/logger.js';
import { cors } from './middlewares/cors.js';
import { bearerAuth } from './middlewares/auth.js';
import { errorHandler } from './middlewares/error-handler.js';
import { healthRouter } from './routes/health.js';
import { metricsRouter } from './routes/metrics.js';

export const app = new OpenAPIHono();

// Global middlewares
app.use('*', requestId());
app.use('*', logger());
app.use('*', cors());

// Public routes (no auth)
import { webhooksRouter } from './routes/webhooks.js';

app.route('/', healthRouter);
app.route('/', metricsRouter);
app.route('/webhooks', webhooksRouter);

// OpenAPI documentation
app.doc('/openapi.json', () => ({
  openapi: '3.1.0',
  info: {
    title: 'itec-core API',
    version: '1.0.0',
    description: 'WhatsApp messaging service with provider abstraction',
  },
  servers: [
    {
      url: 'http://localhost:8080',
      description: 'Development server',
    },
  ],
  security: [
    {
      bearerAuth: [],
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
}));

// Swagger UI
app.get('/docs', swaggerUI({ url: '/openapi.json' }));

// Protected routes group (with Bearer auth)
const protectedRoutes = new OpenAPIHono();
//protectedRoutes.use('*', bearerAuth());

// Import protected routes
import { messagesRouter } from './routes/messages.js';
import { templatesRouter } from './routes/templates.js';

protectedRoutes.route('/messages', messagesRouter);
protectedRoutes.route('/templates', templatesRouter);

// TODO: Add more protected routes in next tickets
// protectedRoutes.route('/conversations', conversationsRouter);

app.route('/', protectedRoutes);

// Error handler
app.onError(errorHandler);

// 404 handler
app.notFound((c) => {
  return c.json(
    {
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    },
    404
  );
});
