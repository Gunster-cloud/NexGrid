import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { abrirBanco, falhar } from './lib';

// Roda no início do contêiner, antes do servidor. Qualquer falha encerra com código != 0
// para o contêiner não subir com o banco em estado incerto.
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) falhar('DATABASE_URL não está definida.');

  if (url.startsWith('pglite:')) {
    await abrirBanco(); // desenvolvimento: aplica as migrações no PGlite
  } else {
    const cliente = postgres(url, { max: 1 });
    try {
      await migrate(drizzle(cliente), { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });
    } finally {
      await cliente.end();
    }
  }
  console.log('Migrações aplicadas.');
}

main().then(
  () => process.exit(0),
  (e: unknown) => falhar(e instanceof Error ? e.message : String(e)),
);
