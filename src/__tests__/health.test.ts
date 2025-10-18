import { describe, it, expect } from 'vitest';
import { app } from '../app.js';

describe('Health endpoint', () => {
  it('should return health status', async () => {
    const res = await app.request('/health');
    expect([200, 503]).toContain(res.status);
    
    const data = await res.json() as { status: string; db: string };
    expect(data).toHaveProperty('status');
    expect(data).toHaveProperty('db');
  });

  it('should return OpenAPI spec', async () => {
    const res = await app.request('/openapi.json');
    expect(res.status).toBe(200);
    
    const spec = await res.json() as { openapi: string; info: { title: string } };
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBe('itec-core API');
  });
});
