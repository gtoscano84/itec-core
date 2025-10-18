import { Counter, Registry } from 'prom-client';

export const register = new Registry();

// Request counter
export const requestsTotal = new Counter({
  name: 'itec_core_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'path', 'status'],
  registers: [register],
});

// Messages sent counter
export const messagesSentTotal = new Counter({
  name: 'itec_core_messages_sent_total',
  help: 'Total number of messages sent',
  labelNames: ['channel', 'type', 'status'],
  registers: [register],
});

// Webhook events counter
export const webhookEventsTotal = new Counter({
  name: 'itec_core_webhook_events_total',
  help: 'Total number of webhook events received',
  labelNames: ['provider', 'type'],
  registers: [register],
});

// Failures counter
export const failuresTotal = new Counter({
  name: 'itec_core_failures_total',
  help: 'Total number of failures',
  labelNames: ['type', 'reason'],
  registers: [register],
});
