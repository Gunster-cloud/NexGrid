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

function hostFromHeaders(h: Headers): HostKind {
  const baseDomain = env().BASE_DOMAIN;
  const raw = h.get('x-ng-host');
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as HostKind;
      if (parsed.kind === 'app' || parsed.kind === 'unknown') return { kind: parsed.kind };
      if (parsed.kind === 'client' && typeof parsed.slug === 'string') return parsed;
    } catch {
      // cai no cálculo direto abaixo
    }
  }
  return parseHost(h.get('host') ?? '', baseDomain);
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
