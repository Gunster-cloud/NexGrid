import { and, eq, lt } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { sessions, trustedDevices, users } from '@/server/db/schema';
import type { Actor } from '@/server/tenancy';
import { hashToken, randomToken } from './tokens';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const TRUSTED_DEVICE_DAYS = 30;
/** Só regrava last_seen_at se estiver mais velho que isto (evita uma escrita por requisição). */
const REFRESH_AFTER_MS = 60_000;

export const SESSION_RULES = {
  client: { idleDays: 30, maxDays: 90 },
  agency: { idleHours: 12, maxDays: 7 },
} as const;

type Role = Actor['role'];

function limitsFor(role: Role): { idleMs: number; maxMs: number } {
  if (role === 'client') {
    const r = SESSION_RULES.client;
    return { idleMs: r.idleDays * DAY_MS, maxMs: r.maxDays * DAY_MS };
  }
  const r = SESSION_RULES.agency;
  return { idleMs: r.idleHours * HOUR_MS, maxMs: r.maxDays * DAY_MS };
}

/** Cria a sessão e devolve o token bruto (cookie `ng_sessao`). Só o hash vai ao banco. */
export async function createSession(
  db: Db,
  userId: string,
  meta: { ip: string; userAgent: string },
  secret: string,
  now: Date = new Date(),
): Promise<string> {
  const [user] = await db
    .select({ role: users.role, status: users.status })
    .from(users)
    .where(eq(users.id, userId));
  if (!user || user.status !== 'active') {
    throw new Error('Usuário inexistente ou inativo.');
  }
  const token = randomToken();
  await db.insert(sessions).values({
    tokenHash: hashToken(token, secret),
    userId,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + limitsFor(user.role).maxMs),
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return token;
}

/**
 * Resolve o Actor da sessão. Null se o token for desconhecido, a sessão tiver
 * passado do limite absoluto ou ficado ociosa demais, ou o usuário não estiver ativo.
 */
export async function getActorFromSession(
  db: Db,
  token: string,
  secret: string,
  now: Date = new Date(),
): Promise<Actor | null> {
  const [row] = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      lastSeenAt: sessions.lastSeenAt,
      userId: users.id,
      agencyId: users.agencyId,
      role: users.role,
      clientId: users.clientId,
      status: users.status,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, hashToken(token, secret)));
  if (!row || row.status !== 'active') return null;

  const t = now.getTime();
  if (row.expiresAt.getTime() <= t) return null;
  if (t - row.lastSeenAt.getTime() > limitsFor(row.role).idleMs) return null;

  if (t - row.lastSeenAt.getTime() > REFRESH_AFTER_MS) {
    await db
      .update(sessions)
      .set({ lastSeenAt: now })
      .where(
        and(eq(sessions.id, row.sessionId), lt(sessions.lastSeenAt, new Date(t - REFRESH_AFTER_MS))),
      );
  }
  return { userId: row.userId, agencyId: row.agencyId, role: row.role, clientId: row.clientId };
}

export async function revokeSession(db: Db, token: string, secret: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token, secret)));
}

/** Remover o acesso mata tudo: sessões e aparelhos confiáveis do usuário. */
export async function revokeUserSessions(db: Db, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(trustedDevices).where(eq(trustedDevices.userId, userId));
  });
}

/** Aparelho confiável por 30 dias (cookie `ng_aparelho`); pula só a etapa do código. */
export async function createTrustedDevice(
  db: Db,
  userId: string,
  secret: string,
  now: Date = new Date(),
): Promise<string> {
  const token = randomToken();
  await db.insert(trustedDevices).values({
    tokenHash: hashToken(token, secret),
    userId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + TRUSTED_DEVICE_DAYS * DAY_MS),
  });
  return token;
}

export async function isTrustedDevice(
  db: Db,
  userId: string,
  token: string,
  secret: string,
  now: Date = new Date(),
): Promise<boolean> {
  const [row] = await db
    .select({ expiresAt: trustedDevices.expiresAt })
    .from(trustedDevices)
    .innerJoin(users, eq(users.id, trustedDevices.userId))
    .where(
      and(
        eq(trustedDevices.tokenHash, hashToken(token, secret)),
        eq(trustedDevices.userId, userId),
        eq(users.status, 'active'),
      ),
    );
  return !!row && row.expiresAt.getTime() > now.getTime();
}
