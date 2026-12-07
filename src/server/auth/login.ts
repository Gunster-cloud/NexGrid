import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { users, type UserRow } from '@/server/db/schema';
import { normalizeEmail } from '@/server/email-util';
import { getClientBySlug } from '@/server/repo/clients';
import type { Mailer } from '@/server/email/mailer';
import { loginCodeEmail } from '@/server/email/templates';
import { issueLoginCode, verifyLoginCode } from './codes';
import { isBlocked, logAccess, type AccessEntry } from './limits';
import { verifyPassword } from './password';
import {
  createSession,
  createTrustedDevice,
  getActorFromSession,
  isTrustedDevice,
  revokeSession,
} from './sessions';

export type LoginCtx = {
  db: Db;
  mailer: Mailer;
  secret: string;
  ip: string;
  userAgent: string;
  now?: Date;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Hash argon2id descartável (mesmos parâmetros de hashPassword: m=19456,t=2,p=1).
// Quando o e-mail não existe, ainda verificamos uma senha contra ele para que
// o tempo de resposta não revele quais e-mails existem.
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$/062sZk+PTg5zX4bszq54w$6orJRA3VTP1jo7JCIsKGt19wZTlUVqPydCmxDDe4TEQ';

function log(
  ctx: LoginCtx,
  email: string,
  event: AccessEntry['event'],
  user?: Pick<UserRow, 'id' | 'agencyId'>,
): Promise<void> {
  return logAccess(
    ctx.db,
    {
      email,
      event,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      userId: user?.id,
      agencyId: user?.agencyId,
    },
    ctx.now,
  );
}

async function sendCode(ctx: LoginCtx, user: UserRow, brandName: string): Promise<void> {
  const code = await issueLoginCode(ctx.db, user.id, ctx.secret, ctx.now);
  await ctx.mailer.send({ to: user.email, ...loginCodeEmail({ code, brandName }) });
  await log(ctx, user.email, 'code_sent', user);
}

export async function startClientLogin(
  ctx: LoginCtx,
  slug: string,
  email: string,
): Promise<{ status: 'code_sent' | 'blocked'; pendingUserId?: string }> {
  const norm = normalizeEmail(email);
  if (await isBlocked(ctx.db, { email: norm, ip: ctx.ip }, ctx.now)) {
    await log(ctx, norm, 'locked');
    return { status: 'blocked' };
  }

  const client = await getClientBySlug(ctx.db, slug);
  const [user] = client
    ? await ctx.db
        .select()
        .from(users)
        .where(
          and(
            eq(users.clientId, client.id),
            eq(users.email, norm),
            eq(users.role, 'client'),
            eq(users.status, 'active'),
          ),
        )
        .limit(1)
    : [];
  if (!client || !user) {
    await log(ctx, norm, 'login_fail');
    return { status: 'code_sent' };
  }

  await sendCode(ctx, user, client.name);
  return { status: 'code_sent', pendingUserId: user.id };
}

export async function startAgencyLogin(
  ctx: LoginCtx,
  email: string,
  password: string,
  deviceToken?: string,
): Promise<{
  status: 'code_sent' | 'logged_in' | 'invalid' | 'blocked';
  pendingUserId?: string;
  sessionToken?: string;
}> {
  const norm = normalizeEmail(email);
  if (await isBlocked(ctx.db, { email: norm, ip: ctx.ip }, ctx.now)) {
    await log(ctx, norm, 'locked');
    return { status: 'blocked' };
  }

  const [user] = await ctx.db
    .select()
    .from(users)
    .where(
      and(
        eq(users.email, norm),
        inArray(users.role, ['owner', 'staff']),
        eq(users.status, 'active'),
      ),
    )
    .orderBy(asc(users.createdAt))
    .limit(1);

  const passwordOk = await verifyPassword(
    user?.passwordHash ?? DUMMY_HASH,
    password,
  );
  if (!user || !user.passwordHash || !passwordOk) {
    await log(ctx, norm, 'login_fail', user);
    return { status: 'invalid' };
  }

  if (deviceToken && (await isTrustedDevice(ctx.db, user.id, deviceToken, ctx.secret, ctx.now))) {
    const sessionToken = await createSession(
      ctx.db,
      user.id,
      { ip: ctx.ip, userAgent: ctx.userAgent },
      ctx.secret,
      ctx.now,
    );
    await log(ctx, norm, 'login_ok', user);
    return { status: 'logged_in', sessionToken };
  }

  await sendCode(ctx, user, 'NexGrid');
  return { status: 'code_sent', pendingUserId: user.id };
}

export async function finishLogin(
  ctx: LoginCtx,
  pendingUserId: string,
  code: string,
  remember: boolean,
): Promise<{
  status: 'ok' | 'invalid' | 'expired' | 'too_many' | 'blocked';
  sessionToken?: string;
  deviceToken?: string;
}> {
  const [user] = UUID_RE.test(pendingUserId)
    ? await ctx.db.select().from(users).where(eq(users.id, pendingUserId))
    : [];
  if (!user) {
    if (await isBlocked(ctx.db, { email: '', ip: ctx.ip }, ctx.now)) {
      await log(ctx, '', 'locked');
      return { status: 'blocked' };
    }
    await log(ctx, '', 'login_fail');
    return { status: 'invalid' };
  }

  if (await isBlocked(ctx.db, { email: user.email, ip: ctx.ip }, ctx.now)) {
    await log(ctx, user.email, 'locked', user);
    return { status: 'blocked' };
  }
  if (user.status !== 'active') {
    await log(ctx, user.email, 'login_fail', user);
    return { status: 'invalid' };
  }

  const result = await verifyLoginCode(ctx.db, user.id, code, ctx.secret, ctx.now);
  if (result !== 'ok') {
    await log(ctx, user.email, 'login_fail', user);
    return { status: result };
  }

  const sessionToken = await createSession(
    ctx.db,
    user.id,
    { ip: ctx.ip, userAgent: ctx.userAgent },
    ctx.secret,
    ctx.now,
  );
  const deviceToken = remember
    ? await createTrustedDevice(ctx.db, user.id, ctx.secret, ctx.now)
    : undefined;
  await log(ctx, user.email, 'login_ok', user);
  return { status: 'ok', sessionToken, deviceToken };
}

export async function logout(ctx: LoginCtx, sessionToken: string): Promise<void> {
  const actor = await getActorFromSession(ctx.db, sessionToken, ctx.secret, ctx.now);
  await revokeSession(ctx.db, sessionToken, ctx.secret);
  if (!actor) return;
  const [user] = await ctx.db.select().from(users).where(eq(users.id, actor.userId));
  if (user) await log(ctx, user.email, 'logout', user);
}
