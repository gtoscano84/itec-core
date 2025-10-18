import { Hono } from 'hono';
import { register } from '../lib/metrics.js';

export const metricsRouter = new Hono();

metricsRouter.get('/metrics', async (c) => {
  const metrics = await register.metrics();
  return c.text(metrics, 200, {
    'Content-Type': register.contentType,
  });
});
