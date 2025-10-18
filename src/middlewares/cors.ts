import { cors as honoCors } from 'hono/cors';
import { allowedOrigins } from '../config.js';

export const cors = () =>
  honoCors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : '*',
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
  });
