import { describe, it, expect } from 'vitest';
import { app } from '../app.js';

describe('Metrics endpoint', () => {
  it('should return prometheus metrics', async () => {
    const res = await app.request('/metrics');
    expect(res.status).toBe(200);
    
    const contentType = res.headers.get('content-type');
    expect(contentType).toContain('text/plain');
    
    const text = await res.text();
    expect(text).toContain('itec_core_requests_total');
    expect(text).toContain('itec_core_messages_sent_total');
    expect(text).toContain('itec_core_webhook_events_total');
    expect(text).toContain('itec_core_failures_total');
  });
});
