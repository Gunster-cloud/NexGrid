import { describe, expect, it } from 'vitest';
import { createTestDb } from './helpers/db';
import { agencies, clients, users } from '@/server/db/schema';
import { normalizeEmail } from '@/server/email-util';

async function novaAgencia() {
  const db = await createTestDb();
  const [agencia] = await db
    .insert(agencies)
    .values({ name: 'Agência Teste', slug: 'agencia-teste' })
    .returning();
  return { db, agencia };
}

describe('esquema do banco', () => {
  it('rejeita dois usuários com o mesmo (agency_id, client_id nulo, email)', async () => {
    const { db, agencia } = await novaAgencia();
    const base = { agencyId: agencia.id, email: 'dono@agencia.com', name: 'Dono', role: 'owner' as const };
    await db.insert(users).values(base);
    await expect(db.insert(users).values(base)).rejects.toThrow();
  });

  it('rejeita role=client sem client_id', async () => {
    const { db, agencia } = await novaAgencia();
    await expect(
      db.insert(users).values({
        agencyId: agencia.id,
        clientId: null,
        email: 'ana@cliente.com',
        name: 'Ana',
        role: 'client',
      }),
    ).rejects.toThrow();
  });

  it('rejeita client_id em usuário que não é client', async () => {
    const { db, agencia } = await novaAgencia();
    const [cliente] = await db
      .insert(clients)
      .values({ agencyId: agencia.id, name: 'Cliente', slug: 'cliente' })
      .returning();
    await expect(
      db.insert(users).values({
        agencyId: agencia.id,
        clientId: cliente.id,
        email: 'staff@agencia.com',
        name: 'Staff',
        role: 'staff',
      }),
    ).rejects.toThrow();
  });

  it('aceita usuário client com client_id', async () => {
    const { db, agencia } = await novaAgencia();
    const [cliente] = await db
      .insert(clients)
      .values({ agencyId: agencia.id, name: 'Cliente', slug: 'cliente' })
      .returning();
    const [u] = await db
      .insert(users)
      .values({
        agencyId: agencia.id,
        clientId: cliente.id,
        email: 'ana@cliente.com',
        name: 'Ana',
        role: 'client',
      })
      .returning();
    expect(u.status).toBe('active');
  });
});

describe('normalizeEmail', () => {
  it('apara espaços e coloca em minúsculas', () => {
    expect(normalizeEmail(' Ana@Cliente.COM ')).toBe('ana@cliente.com');
  });
});
