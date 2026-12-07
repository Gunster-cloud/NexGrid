import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { users, type UserRow } from '@/server/db/schema';
import { normalizeEmail } from '@/server/email-util';
import { getClientBySlug } from '@/server/repo/clients';
import type { Mailer } from '@/server/email/mailer';
import { loginCodeEmail } from '@/server/email/templates';
import { issueLoginCode, verifyLoginCode } from './codes';
import { isBlocked, isIpBlocked, logAccess, type AccessEntry } from './limits';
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

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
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
  // O limite por IP sempre vale. O por e-mail cede só a quem prova ser o dono:
  // senha certa + aparelho confiável válido (senão qualquer um trancaria o dono de fora).
  if (await isIpBlocked(ctx.db, ctx.ip, ctx.now)) {
    await log(ctx, norm, 'locked');
    return { status: 'blocked' };
  }
  const emailBlocked = await isBlocked(ctx.db, { email: norm, ip: ctx.ip }, ctx.now);
  if (emailBlocked && !deviceToken) {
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
  const credentialsOk = Boolean(user && user.passwordHash && passwordOk);

  // A checagem do aparelho não depende do resultado da senha (sem sinal de tempo/consulta).
  const deviceOk = deviceToken
    ? await isTrustedDevice(ctx.db, user?.id ?? NIL_UUID, deviceToken, ctx.secret, ctx.now)
    : false;
  const trusted = credentialsOk && deviceOk;

  if (emailBlocked && !trusted) {
    // Sem prova de dono, o bloqueio por e-mail segue valendo. Conta como falha (login_fail)
    // para que tentativas com aparelho falso encham o limite por IP.
    await log(ctx, norm, 'login_fail', user);
    return { status: 'blocked' };
  }
  if (!credentialsOk || !user) {
    await log(ctx, norm, 'login_fail', user);
    return { status: 'invalid' };
  }

  if (trusted) {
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

/**
 * Conclui o login. O e-mail vem do valor pendente assinado (nunca do formulário) e é
 * usado nos dois ramos (usuário real ou id desconhecido), para que o bloqueio e o
 * registro sejam idênticos e a resposta não revele se o e-mail existe.
 * `hostKind` é o tipo do host atual: agência só entra em `app`, cliente só em `client`.
 */
export async function finishLogin(
  ctx: LoginCtx,
  pending: { userId: string; email: string },
  code: string,
  remember: boolean,
  hostKind: 'app' | 'client',
): Promise<{
  status: 'ok' | 'invalid' | 'expired' | 'too_many' | 'blocked';
  sessionToken?: string;
  deviceToken?: string;
}> {
  const norm = normalizeEmail(pending.email);
  const [user] = UUID_RE.test(pending.userId)
    ? await ctx.db.select().from(users).where(eq(users.id, pending.userId))
    : [];
  const known = user && user.email === norm ? user : undefined;

  if (await isBlocked(ctx.db, { email: norm, ip: ctx.ip }, ctx.now)) {
    await log(ctx, norm, 'locked', known);
    return { status: 'blocked' };
  }
  const roleOk = known && (hostKind === 'app' ? known.role !== 'client' : known.role === 'client');
  if (!known || known.status !== 'active' || !roleOk) {
    await log(ctx, norm, 'login_fail', known);
    return { status: 'invalid' };
  }

  const result = await verifyLoginCode(ctx.db, known.id, code, ctx.secret, ctx.now);
  if (result !== 'ok') {
    await log(ctx, norm, 'login_fail', known);
    return { status: result };
  }

  const sessionToken = await createSession(
    ctx.db,
    known.id,
    { ip: ctx.ip, userAgent: ctx.userAgent },
    ctx.secret,
    ctx.now,
  );
  const deviceToken = remember
    ? await createTrustedDevice(ctx.db, known.id, ctx.secret, ctx.now)
    : undefined;
  await log(ctx, norm, 'login_ok', known);
  return { status: 'ok', sessionToken, deviceToken };
}

export async function logout(ctx: LoginCtx, sessionToken: string): Promise<void> {
  const actor = await getActorFromSession(ctx.db, sessionToken, ctx.secret, ctx.now);
  await revokeSession(ctx.db, sessionToken, ctx.secret);
  if (!actor) return;
  const [user] = await ctx.db.select().from(users).where(eq(users.id, actor.userId));
  if (user) await log(ctx, user.email, 'logout', user);
}
