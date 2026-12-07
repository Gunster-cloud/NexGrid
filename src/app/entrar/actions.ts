'use server';

import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/server/db';
import { env } from '@/server/env';
import { createMailer } from '@/server/email/mailer';
import {
  finishLogin,
  logout,
  startAgencyLogin,
  startClientLogin,
  type LoginCtx,
} from '@/server/auth/login';
import { pendingHostOf, signPending, verifyPending } from '@/server/auth/pending';
import type { HostKind } from '@/server/host';
import { normalizeEmail } from '@/server/email-util';
import { SESSION_RULES } from '@/server/auth/sessions';
import {
  COOKIE_APARELHO,
  COOKIE_PENDENTE,
  COOKIE_SESSAO,
  DEVICE_COOKIE_MAX_AGE_S,
  PENDING_COOKIE_MAX_AGE_S,
  cookieOptions,
} from '@/server/cookies';
import { getRequestContext } from '@/server/request';

const DAY_S = 86_400;

function texto(form: FormData, campo: string): string {
  const v = form.get(campo);
  return typeof v === 'string' ? v : '';
}

async function loginCtx(): Promise<{ login: LoginCtx; host: Awaited<ReturnType<typeof getRequestContext>>['host'] }> {
  const { host, ip, userAgent } = await getRequestContext();
  const e = env();
  return { host, login: { db: getDb(), mailer: createMailer(e), secret: e.AUTH_SECRET, ip, userAgent } };
}

async function guardarPendente(userId: string, email: string, host: HostKind): Promise<void> {
  const amarrado = pendingHostOf(host);
  if (!amarrado) redirect('/entrar');
  const jar = await cookies();
  jar.set(
    COOKIE_PENDENTE,
    signPending({ userId, email: normalizeEmail(email), host: amarrado }, env().AUTH_SECRET),
    cookieOptions(PENDING_COOKIE_MAX_AGE_S),
  );
}

async function abrirSessao(token: string, agencia: boolean): Promise<void> {
  const maxDays = agencia ? SESSION_RULES.agency.maxDays : SESSION_RULES.client.maxDays;
  (await cookies()).set(COOKIE_SESSAO, token, cookieOptions(maxDays * DAY_S));
}

export async function entrarAgencia(form: FormData): Promise<void> {
  const { host, login } = await loginCtx();
  if (host.kind !== 'app') redirect('/entrar');

  const jar = await cookies();
  const r = await startAgencyLogin(
    login,
    texto(form, 'email'),
    texto(form, 'senha'),
    jar.get(COOKIE_APARELHO)?.value,
  );
  if (r.status === 'blocked') redirect('/entrar?erro=bloqueado');
  if (r.status === 'invalid') redirect('/entrar?erro=credenciais');
  if (r.status === 'logged_in' && r.sessionToken) {
    await abrirSessao(r.sessionToken, true);
    redirect('/');
  }
  if (r.pendingUserId) {
    await guardarPendente(r.pendingUserId, texto(form, 'email'), host);
    redirect('/entrar/codigo');
  }
  redirect('/entrar?erro=credenciais');
}

export async function entrarCliente(form: FormData): Promise<void> {
  const { host, login } = await loginCtx();
  if (host.kind !== 'client') redirect('/entrar');

  const r = await startClientLogin(login, host.slug, texto(form, 'email'));
  if (r.status === 'blocked') redirect('/entrar?erro=bloqueado');
  // Mesmo e-mail inexistente segue para a tela do código: a resposta não revela se ele existe.
  await guardarPendente(r.pendingUserId ?? randomUUID(), texto(form, 'email'), host);
  redirect('/entrar/codigo');
}

export async function confirmarCodigo(form: FormData): Promise<void> {
  const { host, login } = await loginCtx();
  if (host.kind === 'unknown') redirect('/entrar');

  const jar = await cookies();
  const bruto = jar.get(COOKIE_PENDENTE)?.value;
  const pendente = bruto ? verifyPending(bruto, login.secret) : null;
  if (!pendente) redirect('/entrar');
  // O login pendente vale só no host onde começou (agência em app., cliente no seu slug).
  // Outro host é tratado como código inválido.
  if (pendente.host !== pendingHostOf(host)) redirect('/entrar/codigo?erro=codigo');

  const r = await finishLogin(
    login,
    pendente,
    texto(form, 'codigo').replace(/\s/g, ''),
    // Aparelho confiável só existe no painel da agência (app.).
    host.kind === 'app' && form.get('lembrar') === 'on',
    host.kind,
  );
  if (r.status === 'blocked') redirect('/entrar/codigo?erro=bloqueado');
  // Inválido, expirado e tentativas esgotadas têm a mesma mensagem: assim um e-mail inexistente não se distingue.
  if (r.status !== 'ok' || !r.sessionToken) redirect('/entrar/codigo?erro=codigo');

  await abrirSessao(r.sessionToken, host.kind === 'app');
  if (host.kind === 'app' && r.deviceToken) {
    jar.set(COOKIE_APARELHO, r.deviceToken, cookieOptions(DEVICE_COOKIE_MAX_AGE_S));
  }
  jar.delete(COOKIE_PENDENTE);
  redirect('/');
}

export async function sair(): Promise<void> {
  // Sair não envia e-mail: não monta o mailer, assim funciona mesmo sem a configuração de e-mail.
  const { ip, userAgent } = await getRequestContext();
  const login: LoginCtx = {
    db: getDb(),
    mailer: { send: async () => {} },
    secret: env().AUTH_SECRET,
    ip,
    userAgent,
  };
  const jar = await cookies();
  const token = jar.get(COOKIE_SESSAO)?.value;
  if (token) await logout(login, token);
  jar.delete(COOKIE_SESSAO);
  redirect('/entrar');
}
