import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { clients, type ClientRow } from '@/server/db/schema';
import { AccessDenied, type Actor } from '@/server/tenancy';

export async function listClients(db: Db, actor: Actor): Promise<ClientRow[]> {
  if (actor.role === 'client') {
    if (actor.clientId === null) throw new AccessDenied();
    return db
      .select()
      .from(clients)
      .where(and(eq(clients.id, actor.clientId), eq(clients.agencyId, actor.agencyId)))
      .orderBy(asc(clients.name));
  }
  return db.select().from(clients).where(eq(clients.agencyId, actor.agencyId)).orderBy(asc(clients.name));
}

/** Sem escopo: usado somente para resolver o host (<slug>.BASE_DOMAIN). */
export async function getClientBySlug(db: Db, slug: string): Promise<ClientRow | null> {
  const [row] = await db.select().from(clients).where(eq(clients.slug, slug)).limit(1);
  return row ?? null;
}
