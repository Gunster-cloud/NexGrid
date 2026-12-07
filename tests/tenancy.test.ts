import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db';
import type { ClientRow } from '@/server/db/schema';
import { AccessDenied, assertClientAccess, type Actor } from '@/server/tenancy';
import { getClientBySlug, listClients } from '@/server/repo/clients';
import { createTestDb } from './helpers/db';
import { makeAgency, makeClient, makeUser } from './helpers/factories';

let db: Db;
let a1: ClientRow, a2: ClientRow, b1: ClientRow, b2: ClientRow;
let ownerA: Actor, staffA: Actor, personA1: Actor, ownerB: Actor;

beforeAll(async () => {
  db = await createTestDb();
  const agA = await makeAgency(db);
  const agB = await makeAgency(db);
  a1 = await makeClient(db, agA.id, { name: 'A1' });
  a2 = await makeClient(db, agA.id, { name: 'A2' });
  b1 = await makeClient(db, agB.id, { name: 'B1' });
  b2 = await makeClient(db, agB.id, { name: 'B2' });
  const toActor = (u: { id: string; agencyId: string; role: Actor['role']; clientId: string | null }): Actor => ({
    userId: u.id,
    agencyId: u.agencyId,
    role: u.role,
    clientId: u.clientId,
  });
  ownerA = toActor(await makeUser(db, { agencyId: agA.id, role: 'owner' }));
  staffA = toActor(await makeUser(db, { agencyId: agA.id, role: 'staff' }));
  personA1 = toActor(await makeUser(db, { agencyId: agA.id, role: 'client', clientId: a1.id }));
  ownerB = toActor(await makeUser(db, { agencyId: agB.id, role: 'owner' }));
});

describe('listClients', () => {
  it('owner da agência A lista exatamente os 2 clientes de A', async () => {
    const rows = await listClients(db, ownerA);
    expect(rows.map((c) => c.id).sort()).toEqual([a1.id, a2.id].sort());
  });
  it('staff vê os clientes da própria agência', async () => {
    expect((await listClients(db, staffA)).map((c) => c.name)).toEqual(['A1', 'A2']);
  });
  it('pessoa do cliente A1 lista só [A1]', async () => {
    expect((await listClients(db, personA1)).map((c) => c.id)).toEqual([a1.id]);
  });
  it('owner de B não vê clientes de A', async () => {
    const ids = (await listClients(db, ownerB)).map((c) => c.id);
    expect(ids).toEqual([b1.id, b2.id]);
  });
  it('pessoa de cliente sem clientId é negada', async () => {
    await expect(listClients(db, { ...personA1, clientId: null })).rejects.toBeInstanceOf(AccessDenied);
  });
});

describe('assertClientAccess', () => {
  it('owner de A não acessa cliente B1', () => {
    expect(() => assertClientAccess(ownerA, b1)).toThrow(AccessDenied);
  });
  it('pessoa de A1 não acessa cliente A2', () => {
    expect(() => assertClientAccess(personA1, a2)).toThrow(AccessDenied);
  });
  it('permite owner/staff na mesma agência e pessoa no próprio cliente', () => {
    expect(() => assertClientAccess(ownerA, a2)).not.toThrow();
    expect(() => assertClientAccess(staffA, a1)).not.toThrow();
    expect(() => assertClientAccess(personA1, a1)).not.toThrow();
  });
  it('pessoa de cliente com clientId nulo é negada', () => {
    expect(() => assertClientAccess({ ...personA1, clientId: null }, a1)).toThrow(AccessDenied);
  });
  it('mensagem em português', () => {
    expect(() => assertClientAccess(ownerA, b1)).toThrow('Acesso negado.');
  });
});

describe('getClientBySlug', () => {
  it('resolve por slug, sem escopo', async () => {
    expect((await getClientBySlug(db, b2.slug))?.id).toBe(b2.id);
    expect(await getClientBySlug(db, 'nao-existe')).toBeNull();
  });
});
