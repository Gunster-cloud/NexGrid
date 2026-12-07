import type { HostKind } from '@/server/host';
import type { Actor } from '@/server/tenancy';

/**
 * Último salto de x-forwarded-for, senão x-real-ip, senão ''.
 * O Traefik (único proxy confiável) acrescenta o endereço real do cliente ao final da lista;
 * os saltos anteriores podem ter sido forjados pelo cliente.
 */
export function clientIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  if (forwarded) return forwarded;
  return headers.get('x-real-ip')?.trim() ?? '';
}

/**
 * O actor só vale no host em que faz sentido:
 * - app.: dono ou equipe da agência;
 * - <slug>.: pessoa do cliente cujo slug é o do host (hostClientId = id desse cliente).
 */
export function actorMatchesHost(
  actor: Actor,
  host: HostKind,
  hostClientId: string | null,
): boolean {
  if (host.kind === 'app') return actor.role === 'owner' || actor.role === 'staff';
  if (host.kind === 'client') {
    return actor.role === 'client' && hostClientId !== null && actor.clientId === hostClientId;
  }
  return false;
}
