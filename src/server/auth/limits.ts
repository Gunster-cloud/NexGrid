import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { accessLog, type AccessEvent } from '@/server/db/schema';
import { normalizeEmail } from '@/server/email-util';

export const LIMITS = {
  perEmail: { failures: 8, minutes: 15 },
  perIp: { failures: 30, minutes: 15 },
} as const;

export type AccessEntry = {
  agencyId?: string;
  userId?: string;
  email: string;
  event: AccessEvent;
  ip: string;
  userAgent: string;
};

/** Registra uma tentativa de acesso (quem, quando, IP e navegador). */
export async function logAccess(
  db: Db,
  e: AccessEntry,
  now: Date = new Date(),
): Promise<void> {
  await db.insert(accessLog).values({
    agencyId: e.agencyId ?? null,
    userId: e.userId ?? null,
    email: normalizeEmail(e.email),
    event: e.event,
    ip: e.ip,
    userAgent: e.userAgent,
    createdAt: now,
  });
}

async function countFailures(
  db: Db,
  column: typeof accessLog.email | typeof accessLog.ip,
  value: string,
  minutes: number,
  now: Date,
): Promise<number> {
  const since = new Date(now.getTime() - minutes * 60_000);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(accessLog)
    .where(
      and(
        eq(column, value),
        eq(accessLog.event, 'login_fail'),
        gt(accessLog.createdAt, since),
      ),
    );
  return row?.n ?? 0;
}

/** Bloqueia por excesso de falhas de login por e-mail ou por IP na janela. */
export async function isBlocked(
  db: Db,
  p: { email: string; ip: string },
  now: Date = new Date(),
): Promise<boolean> {
  const byEmail = await countFailures(
    db,
    accessLog.email,
    normalizeEmail(p.email),
    LIMITS.perEmail.minutes,
    now,
  );
  if (byEmail >= LIMITS.perEmail.failures) return true;
  const byIp = await countFailures(db, accessLog.ip, p.ip, LIMITS.perIp.minutes, now);
  return byIp >= LIMITS.perIp.failures;
}
