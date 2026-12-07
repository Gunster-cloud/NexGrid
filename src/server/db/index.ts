import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import postgres from 'postgres';
import { PGlite } from '@electric-sql/pglite';
import { env } from '../env';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let instance: Db | undefined;

/**
 * Singleton. DATABASE_URL começando com `pglite:` abre um PGlite em arquivo
 * (desenvolvimento, ex.: `pglite:./.data/dev`); caso contrário usa postgres-js.
 */
export function getDb(): Db {
  if (!instance) {
    const url = env().DATABASE_URL;
    instance = url.startsWith('pglite:')
      ? drizzlePglite(new PGlite(url.slice('pglite:'.length)), { schema })
      : drizzlePostgres(postgres(url), { schema });
  }
  return instance;
}
