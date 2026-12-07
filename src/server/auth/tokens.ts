import { createHmac, randomBytes } from 'node:crypto';

/** HMAC-SHA256 em hex. Só o hash é guardado; o valor original nunca. */
export function hashToken(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

/** 32 bytes aleatórios em base64url. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}
