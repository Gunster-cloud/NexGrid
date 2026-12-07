import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import postgres from 'postgres';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { env } from '../env';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Em `next dev` o módulo pode ser avaliado mais de uma vez; o PGlite em arquivo não
// pode ser aberto duas vezes, então o singleton fica no globalThis.
const g = globalThis as typeof globalThis & { __ngDb?: Db };

/**
 * Singleton. DATABASE_URL começando com `pglite:` abre um PGlite em arquivo
 * (desenvolvimento, ex.: `pglite:./.data/dev`); caso contrário usa postgres-js.
 */
export function getDb(): Db {
  if (!g.__ngDb) {
    const url = env().DATABASE_URL;
    if (url.startsWith('pglite:')) {
      const dir = url.slice('pglite:'.length);
      mkdirSync(path.dirname(path.resolve(dir)), { recursive: true });
      g.__ngDb = drizzlePglite(new PGlite(dir), { schema });
    } else {
      g.__ngDb = drizzlePostgres(postgres(url), { schema });
    }
  }
  return g.__ngDb;
}
