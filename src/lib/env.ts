import { z } from 'zod';

const schema = {
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(1),
  AUTH_GOOGLE_ID: z.string().min(1),
  AUTH_GOOGLE_SECRET: z.string().min(1),
  PM_EMAIL: z.string().email(),
  CRON_SECRET: z.string().min(1),
  ENCRYPTION_KEY: z.string().min(1),
  GOOGLE_SERVICE_ACCOUNT_JSON: z.string().min(1),
  ANTHROPIC_API_KEY: z.string().min(1),
  APP_URL: z.string().url(),
} as const;

type Env = { [K in keyof typeof schema]: z.infer<(typeof schema)[K]> };

// Lazy: each key is validated only when accessed, so importing in tests never throws.
export const env = Object.defineProperties(
  {} as Env,
  Object.fromEntries(
    (Object.keys(schema) as (keyof typeof schema)[]).map((key) => [
      key,
      {
        enumerable: true,
        get() {
          const parsed = schema[key].safeParse(process.env[key]);
          if (!parsed.success) {
            throw new Error(`Invalid or missing env var ${key}: ${parsed.error.issues[0]?.message}`);
          }
          return parsed.data;
        },
      },
    ]),
  ),
) as Env;
