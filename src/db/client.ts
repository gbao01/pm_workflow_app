import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from '@/db/schema';
import { env } from '@/lib/env';

// Satisfied by both the Neon HTTP driver (prod) and PGlite (tests).
// Neon HTTP: no transactions, so `transaction` is omitted to make the compiler forbid it.
export type Db = Omit<PgDatabase<PgQueryResultHKT, typeof schema>, 'transaction'>;

let cached: Db | undefined;

export function getDb(): Db {
  cached ??= drizzle(neon(env.DATABASE_URL), { schema });
  return cached;
}
