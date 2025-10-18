import { z } from 'zod';
import { config as loadEnv } from 'dotenv';

// Cargar variables del archivo .env
loadEnv();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().default('8080'),
  DATABASE_URL: z.string(),
  ALLOW_ORIGINS: z.string().default(''),
  ERP_BASE_TOKEN: z.string(),
  ERP_BASE_URL: z.string(),
  FLUXCHAT_BASE_URL: z.string(),
  FLUXCHAT_API_KEY: z.string(),
  FLUXCHAT_WEBHOOK_SECRET: z.string(),
});

export type Env = z.infer<typeof envSchema>;

export const config = envSchema.parse(process.env);

export const allowedOrigins = config.ALLOW_ORIGINS
  ? config.ALLOW_ORIGINS.split(',').map(o => o.trim())
  : [];
