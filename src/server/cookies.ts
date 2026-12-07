export const COOKIE_SESSAO = 'ng_sessao';
export const COOKIE_APARELHO = 'ng_aparelho';
export const COOKIE_PENDENTE = 'ng_pendente';

const DAY_S = 86_400;
export const DEVICE_COOKIE_MAX_AGE_S = 30 * DAY_S;
export const PENDING_COOKIE_MAX_AGE_S = 10 * 60;

/** HttpOnly, SameSite=Lax, Secure em produção, path /. Sem domain: o cookie fica no host. */
export function cookieOptions(maxAgeS: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeS,
  };
}
