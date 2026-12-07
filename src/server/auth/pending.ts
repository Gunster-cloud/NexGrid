import { timingSafeEqual } from 'node:crypto';
import type { HostKind } from '@/server/host';
import { normalizeEmail } from '@/server/email-util';
import { hashToken } from './tokens';

/** O cookie `ng_pendente` vale 10 minutos, o mesmo prazo do código de acesso. */
export const PENDING_TTL_MS = 10 * 60_000;

/** Para onde o login pendente vale: `app` (painel da agência) ou `client:<slug>`. */
export type PendingHost = string;

export type Pending = {
  userId: string;
  /** E-mail normalizado que a pessoa digitou (existente ou não). */
  email: string;
  host: PendingHost;
};

/** Amarração ao host atual; null para host desconhecido. */
export function pendingHostOf(host: HostKind): PendingHost | null {
  if (host.kind === 'app') return 'app';
  if (host.kind === 'client') return `client:${host.slug}`;
  return null;
}

/**
 * Valor assinado: `<base64url(json)>.<hmac>`. O json leva `{u, e, h, x}` (id, e-mail
 * normalizado, host e expiração em ms). O id nunca vai na URL.
 */
export function signPending(
  p: Pending,
  secret: string,
  now: Date = new Date(),
  ttlMs: number = PENDING_TTL_MS,
): string {
  const corpo = Buffer.from(
    JSON.stringify({ u: p.userId, e: normalizeEmail(p.email), h: p.host, x: now.getTime() + ttlMs }),
  ).toString('base64url');
  return `${corpo}.${hashToken(corpo, secret)}`;
}

/** Devolve o conteúdo, ou null se o valor foi adulterado, está malformado ou expirou. */
export function verifyPending(
  value: string,
  secret: string,
  now: Date = new Date(),
): Pending | null {
  const partes = value.split('.');
  if (partes.length !== 2) return null;
  const [corpo, assinatura] = partes;
  if (!corpo || !assinatura) return null;

  const esperado = Buffer.from(hashToken(corpo, secret));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;

  try {
    const j = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (
      typeof j.u !== 'string' ||
      typeof j.e !== 'string' ||
      typeof j.h !== 'string' ||
      typeof j.x !== 'number'
    ) {
      return null;
    }
    return j.x > now.getTime() ? { userId: j.u, email: j.e, host: j.h } : null;
  } catch {
    return null;
  }
}
