import { randomUUID } from 'node:crypto';
import type { Db } from '@/server/db';
import {
  agencies,
  clients,
  users,
  type AgencyRow,
  type ClientRow,
  type UserRow,
} from '@/server/db/schema';
import { normalizeEmail } from '@/server/email-util';

export async function makeAgency(db: Db, over: Partial<typeof agencies.$inferInsert> = {}): Promise<AgencyRow> {
  const n = randomUUID().slice(0, 8);
  const [row] = await db
    .insert(agencies)
    .values({ name: `Agência ${n}`, slug: `agencia-${n}`, ...over })
    .returning();
  return row;
}

export async function makeClient(
  db: Db,
  agencyId: string,
  over: Partial<typeof clients.$inferInsert> = {},
): Promise<ClientRow> {
  const n = randomUUID().slice(0, 8);
  const [row] = await db
    .insert(clients)
    .values({ agencyId, name: `Cliente ${n}`, slug: `cliente-${n}`, ...over })
    .returning();
  return row;
}

type UserOver = Partial<typeof users.$inferInsert> & {
  agencyId: string;
  role: UserRow['role'];
};

export async function makeUser(db: Db, over: UserOver): Promise<UserRow> {
  if (over.role === 'client' && !over.clientId) {
    throw new Error('makeUser: role "client" exige clientId');
  }
  const n = randomUUID().slice(0, 8);
  const [row] = await db
    .insert(users)
    .values({
      name: `Usuário ${n}`,
      ...over,
      email: normalizeEmail(over.email ?? `user-${n}@exemplo.com`),
    })
    .returning();
  return row;
}
