import { existsSync } from 'node:fs';
import path from 'node:path';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { getDb, type Db } from '@/server/db';
import { env } from '@/server/env';
import type * as schema from '@/server/db/schema';

/** Carrega .env.local (se existir) e devolve o banco; em PGlite (dev) aplica as migrações antes. */
export async function abrirBanco(): Promise<Db> {
  const arquivo = path.resolve(process.cwd(), '.env.local');
  if (existsSync(arquivo)) process.loadEnvFile(arquivo);

  const db = getDb();
  if (env().DATABASE_URL.startsWith('pglite:')) {
    await migrate(db as unknown as PgliteDatabase<typeof schema>, {
      migrationsFolder: path.resolve(process.cwd(), 'drizzle'),
    });
  }
  return db;
}

/**
 * Lê a senha sem ecoar quando stdin é um terminal; senão lê a primeira linha de stdin
 * (uso não interativo). Nunca vem de argumento nem de variável de ambiente.
 */
export async function lerSenhaOculta(pergunta: string): Promise<string> {
  const entrada = process.stdin;
  if (!entrada.isTTY) {
    let dados = '';
    entrada.setEncoding('utf8');
    for await (const pedaco of entrada) dados += pedaco;
    return dados.split(/\r?\n/)[0] ?? '';
  }

  process.stdout.write(pergunta);
  return new Promise((resolve, reject) => {
    let senha = '';
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding('utf8');
    const fim = (): void => {
      entrada.setRawMode(false);
      entrada.pause();
      entrada.off('data', aoReceber);
      process.stdout.write('\n');
    };
    const aoReceber = (tecla: string): void => {
      for (const c of tecla) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          fim();
          resolve(senha);
          return;
        }
        if (c === '\u0003') {
          fim();
          reject(new Error('Cancelado.'));
          return;
        }
        if (c === '\u007f' || c === '\b') senha = senha.slice(0, -1);
        else senha += c;
      }
    };
    entrada.on('data', aoReceber);
  });
}

export const SLUG_RE = /^[a-z0-9-]+$/;

export function falhar(mensagem: string): never {
  console.error(`Erro: ${mensagem}`);
  process.exit(1);
}
