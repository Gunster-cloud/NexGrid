import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { loginCodes } from '@/server/db/schema';
import { hashToken, randomToken } from '@/server/auth/tokens';
import { issueLoginCode, verifyLoginCode } from '@/server/auth/codes';
import { createTestDb } from './helpers/db';
import { makeAgency, makeClient, makeUser } from './helpers/factories';

const SECRET = 'segredo-de-teste';
let db: Db;
let agencyId: string;
let clientId: string;

async function newUser() {
  return makeUser(db, { agencyId, clientId, role: 'client' });
}

function wrongCode(code: string) {
  return code === '000000' ? '111111' : '000000';
}

beforeAll(async () => {
  db = await createTestDb();
  agencyId = (await makeAgency(db)).id;
  clientId = (await makeClient(db, agencyId)).id;
});

describe('tokens', () => {
  it('hashToken é HMAC-SHA256 hex determinístico e depende do segredo', () => {
    const h = hashToken('abc', 's1');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken('abc', 's1')).toBe(h);
    expect(hashToken('abc', 's2')).not.toBe(h);
  });

  it('randomToken gera base64url de 32 bytes, sem repetição', () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(t);
  });
});

describe('códigos de acesso', () => {
  it('código novo verifica ok uma vez, depois invalid', async () => {
    const u = await newUser();
    const code = await issueLoginCode(db, u.id, SECRET);
    expect(code).toMatch(/^\d{6}$/);
    expect(await verifyLoginCode(db, u.id, code, SECRET)).toBe('ok');
    expect(await verifyLoginCode(db, u.id, code, SECRET)).toBe('invalid');
  });

  it('aos +11 min retorna expired', async () => {
    const u = await newUser();
    const now = new Date();
    const code = await issueLoginCode(db, u.id, SECRET, now);
    const later = new Date(now.getTime() + 11 * 60_000);
    expect(await verifyLoginCode(db, u.id, code, SECRET, later)).toBe('expired');
  });

  it('vale até 10 min', async () => {
    const u = await newUser();
    const now = new Date();
    const code = await issueLoginCode(db, u.id, SECRET, now);
    const later = new Date(now.getTime() + 9 * 60_000);
    expect(await verifyLoginCode(db, u.id, code, SECRET, later)).toBe('ok');
  });

  it('5 códigos errados e depois o certo retorna too_many', async () => {
    const u = await newUser();
    const code = await issueLoginCode(db, u.id, SECRET);
    for (let i = 0; i < 5; i++) {
      expect(await verifyLoginCode(db, u.id, wrongCode(code), SECRET)).toBe('invalid');
    }
    expect(await verifyLoginCode(db, u.id, code, SECRET)).toBe('too_many');
    expect(await verifyLoginCode(db, u.id, wrongCode(code), SECRET)).toBe('too_many');
  });

  it('4 errados ainda deixa o certo passar', async () => {
    const u = await newUser();
    const code = await issueLoginCode(db, u.id, SECRET);
    for (let i = 0; i < 4; i++) await verifyLoginCode(db, u.id, wrongCode(code), SECRET);
    expect(await verifyLoginCode(db, u.id, code, SECRET)).toBe('ok');
  });

  it('emite A e depois B: A invalid, B ok', async () => {
    const u = await newUser();
    const a = await issueLoginCode(db, u.id, SECRET);
    let b = await issueLoginCode(db, u.id, SECRET);
    while (b === a) b = await issueLoginCode(db, u.id, SECRET);
    expect(await verifyLoginCode(db, u.id, a, SECRET)).toBe('invalid');
    expect(await verifyLoginCode(db, u.id, b, SECRET)).toBe('ok');
  });

  it('o code_hash armazenado não é o código', async () => {
    const u = await newUser();
    const code = await issueLoginCode(db, u.id, SECRET);
    const [row] = await db.select().from(loginCodes).where(eq(loginCodes.userId, u.id));
    expect(row.codeHash).not.toBe(code);
    expect(row.codeHash).toBe(hashToken(code, SECRET));
  });

  it('formato inválido retorna invalid e conta como tentativa', async () => {
    const u = await newUser();
    const code = await issueLoginCode(db, u.id, SECRET);
    for (const bad of ['12345', '1234567', 'abcdef', '', ' 12345']) {
      expect(await verifyLoginCode(db, u.id, bad, SECRET)).toBe('invalid');
    }
    const [row] = await db.select().from(loginCodes).where(eq(loginCodes.userId, u.id));
    expect(row.attempts).toBe(5);
    expect(await verifyLoginCode(db, u.id, code, SECRET)).toBe('too_many');
  });

  it('sem código ativo retorna invalid', async () => {
    const u = await newUser();
    expect(await verifyLoginCode(db, u.id, '123456', SECRET)).toBe('invalid');
  });

  it('segredo diferente não verifica', async () => {
    const u = await newUser();
    const code = await issueLoginCode(db, u.id, SECRET);
    expect(await verifyLoginCode(db, u.id, code, 'outro-segredo')).toBe('invalid');
  });

  it('códigos de um usuário não afetam outro', async () => {
    const u1 = await newUser();
    const u2 = await newUser();
    const c1 = await issueLoginCode(db, u1.id, SECRET);
    await issueLoginCode(db, u2.id, SECRET);
    expect(await verifyLoginCode(db, u1.id, c1, SECRET)).toBe('ok');
  });

  it('20 palpites errados em paralelo: no máximo 5 tentativas, depois too_many', async () => {
    const u = await newUser();
    const code = await issueLoginCode(db, u.id, SECRET);
    const bad = wrongCode(code);
    const results = await Promise.all(
      Array.from({ length: 20 }, () => verifyLoginCode(db, u.id, bad, SECRET)),
    );
    expect(results.filter((r) => r === 'invalid')).toHaveLength(5);
    expect(results.filter((r) => r === 'too_many')).toHaveLength(15);
    const [row] = await db.select().from(loginCodes).where(eq(loginCodes.userId, u.id));
    expect(row.attempts).toBe(5);
    expect(await verifyLoginCode(db, u.id, code, SECRET)).toBe('too_many');
  });

  it('código expirado com 5 tentativas retorna too_many', async () => {
    const u = await newUser();
    const now = new Date();
    const code = await issueLoginCode(db, u.id, SECRET, now);
    for (let i = 0; i < 5; i++) await verifyLoginCode(db, u.id, wrongCode(code), SECRET, now);
    const later = new Date(now.getTime() + 11 * 60_000);
    expect(await verifyLoginCode(db, u.id, code, SECRET, later)).toBe('too_many');
  });

  it('no instante exato de expiração (expiresAt == now) retorna expired', async () => {
    const u = await newUser();
    const now = new Date();
    const code = await issueLoginCode(db, u.id, SECRET, now);
    const exact = new Date(now.getTime() + 10 * 60_000);
    expect(await verifyLoginCode(db, u.id, code, SECRET, exact)).toBe('expired');
  });
});
