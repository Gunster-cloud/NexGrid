import { randomInt, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { loginCodes } from '@/server/db/schema';
import { hashToken } from './tokens';

const CODE_TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;

export type VerifyResult = 'ok' | 'invalid' | 'expired' | 'too_many';

/**
 * Gera um código de 6 dígitos, guarda só o hash (validade de 10 min) e
 * invalida os códigos anteriores ainda não usados do usuário.
 */
export async function issueLoginCode(
  db: Db,
  userId: string,
  secret: string,
  now: Date = new Date(),
): Promise<string> {
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  await db.transaction(async (tx) => {
    await tx
      .update(loginCodes)
      .set({ usedAt: now })
      .where(and(eq(loginCodes.userId, userId), isNull(loginCodes.usedAt)));
    await tx.insert(loginCodes).values({
      userId,
      codeHash: hashToken(code, secret),
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
    });
  });
  return code;
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Verifica o último código não usado do usuário. */
export async function verifyLoginCode(
  db: Db,
  userId: string,
  code: string,
  secret: string,
  now: Date = new Date(),
): Promise<VerifyResult> {
  const [active] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.userId, userId), isNull(loginCodes.usedAt)))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  if (!active) return 'invalid';
  if (active.attempts >= MAX_ATTEMPTS) return 'too_many';
  if (active.expiresAt.getTime() <= now.getTime()) return 'expired';

  // Reserva a tentativa de forma atômica antes de comparar: requisições
  // paralelas não conseguem passar de MAX_ATTEMPTS palpites no total.
  const reserved = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(
      and(
        eq(loginCodes.id, active.id),
        isNull(loginCodes.usedAt),
        lt(loginCodes.attempts, MAX_ATTEMPTS),
      ),
    )
    .returning({ id: loginCodes.id });
  if (reserved.length === 0) return 'too_many';

  const matches = /^\d{6}$/.test(code) && sameHash(active.codeHash, hashToken(code, secret));
  if (!matches) return 'invalid';

  // Condicional: se outra requisição já consumiu o código, 0 linhas e 'invalid'.
  const used = await db
    .update(loginCodes)
    .set({ usedAt: now })
    .where(and(eq(loginCodes.id, active.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  return used.length === 1 ? 'ok' : 'invalid';
}
