import { timingSafeEqual } from 'node:crypto';
import { hashToken } from './tokens';

/** O cookie `ng_pendente` vale 10 minutos, o mesmo prazo do código de acesso. */
export const PENDING_TTL_MS = 10 * 60_000;

/** Valor assinado: `<userId>.<expiraEmMs>.<hmac>`. O id nunca vai na URL. */
export function signPending(
  userId: string,
  secret: string,
  now: Date = new Date(),
  ttlMs: number = PENDING_TTL_MS,
): string {
  const payload = `${userId}.${now.getTime() + ttlMs}`;
  return `${payload}.${hashToken(payload, secret)}`;
}

/** Devolve o id do usuário, ou null se o valor foi adulterado ou expirou. */
export function verifyPending(
  value: string,
  secret: string,
  now: Date = new Date(),
): string | null {
  const partes = value.split('.');
  if (partes.length !== 3) return null;
  const [userId, expira, assinatura] = partes;
  if (!userId || !/^\d+$/.test(expira)) return null;

  const esperado = Buffer.from(hashToken(`${userId}.${expira}`, secret));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;

  return Number(expira) > now.getTime() ? userId : null;
}
