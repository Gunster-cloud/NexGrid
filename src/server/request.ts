import { cookies, headers } from 'next/headers';
import { getDb } from '@/server/db';
import { env } from '@/server/env';
import { parseHost, type HostKind } from '@/server/host';
import { getActorFromSession } from '@/server/auth/sessions';
import { getClientBySlug } from '@/server/repo/clients';
import type { Actor } from '@/server/tenancy';
import { COOKIE_SESSAO } from '@/server/cookies';
import { actorMatchesHost, clientIp } from '@/server/request-util';

export type RequestContext = {
  host: HostKind;
  actor: Actor | null;
  ip: string;
  userAgent: string;
};

// Sempre recalcula a partir do cabeçalho Host: não confia em x-ng-host (defesa em profundidade).
function hostFromHeaders(h: Headers): HostKind {
  return parseHost(h.get('host') ?? '', env().BASE_DOMAIN);
}

/** Lê host, cookie de sessão e cabeçalhos. Actor de outro host (ou de outro cliente) vira null. */
export async function getRequestContext(): Promise<RequestContext> {
  const h = await headers();
  const host = hostFromHeaders(h);
  const ip = clientIp(h);
  const userAgent = h.get('user-agent') ?? '';

  const token = (await cookies()).get(COOKIE_SESSAO)?.value;
  if (!token || host.kind === 'unknown') return { host, actor: null, ip, userAgent };

  const db = getDb();
  const actor = await getActorFromSession(db, token, env().AUTH_SECRET);
  if (!actor) return { host, actor: null, ip, userAgent };

  const hostClient = host.kind === 'client' ? await getClientBySlug(db, host.slug) : null;
  const ok = actorMatchesHost(actor, host, hostClient?.id ?? null);
  return { host, actor: ok ? actor : null, ip, userAgent };
}
