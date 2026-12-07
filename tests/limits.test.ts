import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/server/db';
import { LIMITS, isBlocked, logAccess } from '@/server/auth/limits';
import { createTestDb } from './helpers/db';

let db: Db;

const T0 = new Date('2026-01-01T12:00:00Z');

function at(minutes: number) {
  return new Date(T0.getTime() + minutes * 60_000);
}

async function fail(email: string, ip: string, when: Date) {
  await logAccess(
    db,
    { email, event: 'login_fail', ip, userAgent: 'teste' },
    when,
  );
}

beforeAll(async () => {
  db = await createTestDb();
});

describe('limites de tentativas', () => {
  it('usa os limites combinados', () => {
    expect(LIMITS).toEqual({
      perEmail: { failures: 8, minutes: 15 },
      perIp: { failures: 30, minutes: 15 },
    });
  });

  it('bloqueia o e-mail após 8 falhas e libera depois de 16 minutos', async () => {
    const email = 'Pessoa@Exemplo.com';
    for (let i = 0; i < 7; i++) await fail(email, '10.0.0.1', at(i));
    expect(await isBlocked(db, { email, ip: '10.0.0.9' }, at(8))).toBe(false);
    await fail(email, '10.0.0.1', at(8));
    expect(
      await isBlocked(db, { email: ' pessoa@exemplo.com ', ip: '10.0.0.9' }, at(9)),
    ).toBe(true);
    expect(await isBlocked(db, { email, ip: '10.0.0.9' }, at(8 + 16))).toBe(false);
  });

  it('só conta login_fail', async () => {
    const email = 'ok@exemplo.com';
    for (let i = 0; i < 10; i++) {
      await logAccess(
        db,
        { email, event: 'login_ok', ip: '10.0.0.2', userAgent: 'teste' },
        at(i),
      );
    }
    expect(await isBlocked(db, { email, ip: '10.0.0.2' }, at(11))).toBe(false);
  });

  it('bloqueia o IP após 30 falhas com e-mails diferentes, sem afetar outro IP', async () => {
    for (let i = 0; i < 30; i++) await fail(`user${i}@exemplo.com`, '10.0.0.3', at(i % 10));
    expect(await isBlocked(db, { email: 'novo@exemplo.com', ip: '10.0.0.3' }, at(11))).toBe(true);
    expect(await isBlocked(db, { email: 'novo@exemplo.com', ip: '10.0.0.4' }, at(11))).toBe(false);
  });
});
