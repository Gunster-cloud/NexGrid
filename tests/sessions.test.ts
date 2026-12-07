import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { sessions, trustedDevices, users } from '@/server/db/schema';
import { hashToken } from '@/server/auth/tokens';
import { hashPassword, verifyPassword } from '@/server/auth/password';
import {
  SESSION_RULES,
  createSession,
  createTrustedDevice,
  getActorFromSession,
  isTrustedDevice,
  revokeSession,
  revokeUserSessions,
} from '@/server/auth/sessions';
import { createTestDb } from './helpers/db';
import { makeAgency, makeClient, makeUser } from './helpers/factories';

const SECRET = 'segredo-de-teste';
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const T0 = new Date('2026-01-01T12:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (ms: number) => new Date(T0.getTime() + ms);

let db: Db;
let agencyId: string;
let clientId: string;

const newClientUser = () => makeUser(db, { agencyId, clientId, role: 'client' });
const newStaff = () => makeUser(db, { agencyId, role: 'staff' });

beforeAll(async () => {
  db = await createTestDb();
  agencyId = (await makeAgency(db)).id;
  clientId = (await makeClient(db, agencyId)).id;
});

describe('senhas', () => {
  it('verifyPassword é true para a senha certa e false para a errada', async () => {
    const hash = await hashPassword('senha-forte-123');
    expect(hash).not.toContain('senha-forte-123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).toContain('m=19456,t=2,');
    expect(await verifyPassword(hash, 'senha-forte-123')).toBe(true);
    expect(await verifyPassword(hash, 'senha-errada')).toBe(false);
  });

  it('verifyPassword é false (sem lançar) para hash inválido', async () => {
    expect(await verifyPassword('lixo', 'qualquer')).toBe(false);
  });
});

describe('sessões', () => {
  it('guarda só o hash do token e devolve o Actor com papel e clientId', async () => {
    const user = await newClientUser();
    const token = await createSession(db, user.id, META, SECRET, T0);
    const [row] = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(row.tokenHash).toBe(hashToken(token, SECRET));
    expect(row.tokenHash).not.toBe(token);
    expect(row.ip).toBe(META.ip);
    expect(row.userAgent).toBe(META.userAgent);
    expect(await getActorFromSession(db, token, SECRET, at(HOUR))).toEqual({
      userId: user.id,
      agencyId,
      role: 'client',
      clientId,
    });
  });

  it('Actor de equipe tem clientId nulo', async () => {
    const user = await newStaff();
    const token = await createSession(db, user.id, META, SECRET, T0);
    expect(await getActorFromSession(db, token, SECRET, at(HOUR))).toEqual({
      userId: user.id,
      agencyId,
      role: 'staff',
      clientId: null,
    });
  });

  it('token desconhecido → null', async () => {
    expect(await getActorFromSession(db, 'nao-existe', SECRET, T0)).toBeNull();
  });

  it('sessão de agência parada por 13 h → null; por 11 h → Actor', async () => {
    const user = await newStaff();
    const a = await createSession(db, user.id, META, SECRET, T0);
    expect(await getActorFromSession(db, a, SECRET, at(11 * HOUR))).not.toBeNull();
    const b = await createSession(db, user.id, META, SECRET, T0);
    expect(await getActorFromSession(db, b, SECRET, at(13 * HOUR))).toBeNull();
  });

  it('sessão de cliente parada por 29 dias → Actor; por 31 dias → null', async () => {
    const user = await newClientUser();
    const a = await createSession(db, user.id, META, SECRET, T0);
    expect(await getActorFromSession(db, a, SECRET, at(29 * DAY))).not.toBeNull();
    const b = await createSession(db, user.id, META, SECRET, T0);
    expect(await getActorFromSession(db, b, SECRET, at(31 * DAY))).toBeNull();
  });

  it('o limite absoluto vale mesmo com uso contínuo (agência 7 dias, cliente 90)', async () => {
    const staff = await newStaff();
    const s = await createSession(db, staff.id, META, SECRET, T0);
    for (let h = 10; h < 7 * 24; h += 10) {
      expect(await getActorFromSession(db, s, SECRET, at(h * HOUR))).not.toBeNull();
    }
    expect(await getActorFromSession(db, s, SECRET, at(7 * DAY + HOUR))).toBeNull();

    const cli = await newClientUser();
    const c = await createSession(db, cli.id, META, SECRET, T0);
    for (let d = 20; d < 90; d += 20) {
      expect(await getActorFromSession(db, c, SECRET, at(d * DAY))).not.toBeNull();
    }
    expect(await getActorFromSession(db, c, SECRET, at(90 * DAY + HOUR))).toBeNull();
  });

  it('usar a sessão renova a ociosidade; só grava se last_seen_at tiver mais de 60 s', async () => {
    const user = await newStaff();
    const token = await createSession(db, user.id, META, SECRET, T0);
    const seen = async () =>
      (await db.select().from(sessions).where(eq(sessions.tokenHash, hashToken(token, SECRET))))[0]
        .lastSeenAt;

    await getActorFromSession(db, token, SECRET, at(30_000));
    expect((await seen()).getTime()).toBe(T0.getTime());

    await getActorFromSession(db, token, SECRET, at(61_000));
    expect((await seen()).getTime()).toBe(at(61_000).getTime());

    // renovou: 10 h + 10 h depois da criação continua válida (ociosidade < 12 h)
    expect(await getActorFromSession(db, token, SECRET, at(10 * HOUR))).not.toBeNull();
    expect(await getActorFromSession(db, token, SECRET, at(20 * HOUR))).not.toBeNull();
  });

  it('usuário removido → null', async () => {
    const user = await newClientUser();
    const token = await createSession(db, user.id, META, SECRET, T0);
    await db.update(users).set({ status: 'removed' }).where(eq(users.id, user.id));
    expect(await getActorFromSession(db, token, SECRET, at(HOUR))).toBeNull();
  });

  it('createSession recusa usuário inexistente ou removido', async () => {
    const user = await newClientUser();
    await db.update(users).set({ status: 'removed' }).where(eq(users.id, user.id));
    await expect(createSession(db, user.id, META, SECRET, T0)).rejects.toThrow();
  });

  it('revokeSession encerra só aquela sessão', async () => {
    const user = await newStaff();
    const a = await createSession(db, user.id, META, SECRET, T0);
    const b = await createSession(db, user.id, META, SECRET, T0);
    await revokeSession(db, a, SECRET);
    expect(await getActorFromSession(db, a, SECRET, at(HOUR))).toBeNull();
    expect(await getActorFromSession(db, b, SECRET, at(HOUR))).not.toBeNull();
  });

  it('revokeUserSessions encerra todas as sessões do usuário e só dele', async () => {
    const user = await newClientUser();
    const other = await newClientUser();
    const a = await createSession(db, user.id, META, SECRET, T0);
    const b = await createSession(db, user.id, META, SECRET, T0);
    const o = await createSession(db, other.id, META, SECRET, T0);
    await revokeUserSessions(db, user.id);
    expect(await getActorFromSession(db, a, SECRET, at(HOUR))).toBeNull();
    expect(await getActorFromSession(db, b, SECRET, at(HOUR))).toBeNull();
    expect(await getActorFromSession(db, o, SECRET, at(HOUR))).not.toBeNull();
  });

  it('SESSION_RULES tem os valores combinados', () => {
    expect(SESSION_RULES).toEqual({
      client: { idleDays: 30, maxDays: 90 },
      agency: { idleHours: 12, maxDays: 7 },
    });
  });
});

describe('aparelhos confiáveis', () => {
  it('vale no dia 29, não vale no dia 31, e guarda só o hash', async () => {
    const user = await newClientUser();
    const token = await createDevice(user.id);
    const [row] = await db.select().from(trustedDevices).where(eq(trustedDevices.userId, user.id));
    expect(row.tokenHash).toBe(hashToken(token, SECRET));
    expect(await isTrustedDevice(db, user.id, token, SECRET, at(29 * DAY))).toBe(true);
    expect(await isTrustedDevice(db, user.id, token, SECRET, at(31 * DAY))).toBe(false);
  });

  it('não vale para outro usuário nem para token desconhecido', async () => {
    const user = await newClientUser();
    const other = await newClientUser();
    const token = await createDevice(user.id);
    expect(await isTrustedDevice(db, other.id, token, SECRET, at(DAY))).toBe(false);
    expect(await isTrustedDevice(db, user.id, 'outro-token', SECRET, at(DAY))).toBe(false);
  });

  it('não vale para usuário removido', async () => {
    const user = await newClientUser();
    const token = await createDevice(user.id);
    await db.update(users).set({ status: 'removed' }).where(eq(users.id, user.id));
    expect(await isTrustedDevice(db, user.id, token, SECRET, at(DAY))).toBe(false);
  });

  it('revokeUserSessions também apaga os aparelhos confiáveis do usuário (e só dele)', async () => {
    const user = await newClientUser();
    const other = await newClientUser();
    await createDevice(user.id);
    const otherToken = await createDevice(other.id);
    await revokeUserSessions(db, user.id);
    expect(await db.select().from(trustedDevices).where(eq(trustedDevices.userId, user.id))).toHaveLength(0);
    expect(await isTrustedDevice(db, other.id, otherToken, SECRET, at(DAY))).toBe(true);
  });
});

function createDevice(userId: string) {
  return createTrustedDevice(db, userId, SECRET, T0);
}
