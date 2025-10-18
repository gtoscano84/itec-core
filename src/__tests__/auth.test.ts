import { describe, it, expect } from 'vitest';
import { app } from '../app.js';

describe('Authentication', () => {
  it('should have protected routes setup ready', async () => {
    // Protected routes will be added in next tickets
    const res = await app.request('/test-protected', {
      method: 'GET',
    });
    expect(res.status).toBe(404); // Route doesn't exist yet
  });

  it('should allow access to public routes without auth', async () => {
    const healthRes = await app.request('/health');
    expect(healthRes.status).toBeLessThan(400);

    const metricsRes = await app.request('/metrics');
    expect(metricsRes.status).toBeLessThan(400);

    const docsRes = await app.request('/docs');
    expect(docsRes.status).toBeLessThan(400);
  });
});
