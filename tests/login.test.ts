import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from '@/server/db';
import { accessLog, sessions, users } from '@/server/db/schema';
import { MemoryMailer } from '@/server/email/mailer';
import { hashPassword } from '@/server/auth/password';
import { getActorFromSession } from '@/server/auth/sessions';
import { LIMITS } from '@/server/auth/limits';
import { finishLogin as finishReal, logout, startAgencyLogin, startClientLogin } from '@/server/auth/login';
import { createTestDb } from './helpers/db';
import { makeAgency, makeClient, makeUser } from './helpers/factories';

const SECRET = 'segredo-de-teste';
const PASSWORD = 'senha-forte-123';

let db: Db;
let agencyId: string;
let clientId: string;
let mailer: MemoryMailer;
let n = 0;

const ctx = (over: { ip?: string } = {}) => ({
  db,
  mailer,
  secret: SECRET,
  ip: over.ip ?? `10.0.0.${++n}`,
  userAgent: 'vitest',
});
type U = { id: string; email: string; role: string };
/** Atalho: usuário real (e-mail vem dele) ou id solto (sem e-mail), no host do papel do usuário. */
const finishLogin = (
  c: ReturnType<typeof ctx>,
  who: U | string,
  code: string,
  remember: boolean,
  kind?: 'app' | 'client',
) => {
  const u = typeof who === 'string' ? { id: who, email: '', role: 'client' } : who;
  return finishReal(c, { userId: u.id, email: u.email }, code, remember, kind ?? (u.role === 'client' ? 'client' : 'app'));
};
const codeFrom = (i = mailer.sent.length - 1) => mailer.sent[i].text.match(/\d{6}/)![0];
const events = async (email: string) =>
  (await db.select().from(accessLog).where(eq(accessLog.email, email))).map((r) => r.event);

beforeAll(async () => {
  db = await createTestDb();
  agencyId = (await makeAgency(db)).id;
  clientId = (await makeClient(db, agencyId, { name: 'Vila', slug: 'vila' })).id;
  await makeClient(db, agencyId, { slug: 'outro' });
});

async function newClientUser(email: string, status: 'active' | 'removed' = 'active') {
  return makeUser(db, { agencyId, clientId, role: 'client', email, status });
}
async function newStaff(email: string, status: 'active' | 'removed' = 'active') {
  return makeUser(db, {
    agencyId,
    role: 'staff',
    email,
    status,
    passwordHash: await hashPassword(PASSWORD),
  });
}

describe('login de cliente', () => {
  it('caminho feliz: envia o código ao e-mail normalizado e abre a sessão', async () => {
    mailer = new MemoryMailer();
    const user = await newClientUser('ana@x.com');
    const r = await startClientLogin(ctx(), 'vila', ' Ana@X.com');
    expect(r).toEqual({ status: 'code_sent', pendingUserId: user.id });
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toBe('ana@x.com');
    expect(mailer.sent[0].text).toContain('Vila');

    const f = await finishLogin(ctx(), user, codeFrom(), false);
    expect(f.status).toBe('ok');
    expect(f.deviceToken).toBeUndefined();
    const actor = await getActorFromSession(db, f.sessionToken!, SECRET);
    expect(actor).toMatchObject({ userId: user.id, role: 'client', clientId });
    expect(await events('ana@x.com')).toEqual(expect.arrayContaining(['code_sent', 'login_ok']));
  });

  it('código errado → invalid e registra login_fail', async () => {
    mailer = new MemoryMailer();
    const user = await newClientUser('errado@x.com');
    await startClientLogin(ctx(), 'vila', 'errado@x.com');
    const real = codeFrom();
    const wrong = real === '000000' ? '111111' : '000000';
    expect((await finishLogin(ctx(), user, wrong, false)).status).toBe('invalid');
    expect(await events('errado@x.com')).toContain('login_fail');
  });

  it('slug de outro cliente → code_sent sem e-mail e sem pendingUserId', async () => {
    mailer = new MemoryMailer();
    await newClientUser('ana2@x.com');
    const r = await startClientLogin(ctx(), 'outro', 'ana2@x.com');
    expect(r).toEqual({ status: 'code_sent' });
    expect(mailer.sent).toHaveLength(0);
  });

  it('e-mail desconhecido e slug inexistente → mesma resposta, sem e-mail', async () => {
    mailer = new MemoryMailer();
    expect(await startClientLogin(ctx(), 'vila', 'ninguem@x.com')).toEqual({ status: 'code_sent' });
    expect(await startClientLogin(ctx(), 'nao-existe', 'ninguem@x.com')).toEqual({ status: 'code_sent' });
    expect(mailer.sent).toHaveLength(0);
    expect(await events('ninguem@x.com')).toEqual(['login_fail', 'login_fail']);
  });

  it('usuário removido se comporta como e-mail desconhecido', async () => {
    mailer = new MemoryMailer();
    await newClientUser('removido@x.com', 'removed');
    expect(await startClientLogin(ctx(), 'vila', 'removido@x.com')).toEqual({ status: 'code_sent' });
    expect(mailer.sent).toHaveLength(0);
  });

  it('agência não consegue entrar pelo fluxo de cliente', async () => {
    mailer = new MemoryMailer();
    await newStaff('equipe-cli@nexgrid.com');
    expect(await startClientLogin(ctx(), 'vila', 'equipe-cli@nexgrid.com')).toEqual({ status: 'code_sent' });
    expect(mailer.sent).toHaveLength(0);
  });

  it('8 inícios de login seguidos bloqueiam o 9º, com e-mail real ou desconhecido', async () => {
    mailer = new MemoryMailer();
    await newClientUser('real9@x.com');
    for (const email of ['real9@x.com', 'fantasma9@x.com']) {
      for (let i = 0; i < LIMITS.perEmail.failures; i++) {
        expect((await startClientLogin(ctx(), 'vila', email)).status).toBe('code_sent');
      }
      expect(await startClientLogin(ctx(), 'vila', email)).toEqual({ status: 'blocked' });
    }
  });

  it('após 8 falhas do e-mail → blocked, registra locked e não envia', async () => {
    mailer = new MemoryMailer();
    const u = await newClientUser('alvo@x.com');
    await startClientLogin(ctx(), 'vila', 'alvo@x.com');
    for (let i = 0; i < LIMITS.perEmail.failures; i++) {
      await finishLogin(ctx(), u, '12345x', false);
    }
    mailer = new MemoryMailer();
    const r = await startClientLogin(ctx(), 'vila', 'alvo@x.com');
    expect(r).toEqual({ status: 'blocked' });
    expect(mailer.sent).toHaveLength(0);
    expect(await events('alvo@x.com')).toContain('locked');
    expect((await finishLogin(ctx(), u, '123456', false)).status).toBe('blocked');
  });
});

describe('login da agência', () => {
  it('senha certa sem aparelho → code_sent com brand NexGrid; finishLogin abre sessão de agência', async () => {
    mailer = new MemoryMailer();
    const user = await newStaff('equipe@nexgrid.com');
    const r = await startAgencyLogin(ctx(), ' Equipe@NexGrid.com ', PASSWORD);
    expect(r).toEqual({ status: 'code_sent', pendingUserId: user.id });
    expect(mailer.sent[0].to).toBe('equipe@nexgrid.com');
    expect(mailer.sent[0].text).toContain('NexGrid');
    const f = await finishLogin(ctx(), user, codeFrom(), false);
    expect(f.status).toBe('ok');
    expect(await getActorFromSession(db, f.sessionToken!, SECRET)).toMatchObject({ role: 'staff', clientId: null });
  });

  it('senha errada e e-mail desconhecido → invalid, sem e-mail, registrando login_fail', async () => {
    mailer = new MemoryMailer();
    await newStaff('equipe2@nexgrid.com');
    expect(await startAgencyLogin(ctx(), 'equipe2@nexgrid.com', 'errada')).toEqual({ status: 'invalid' });
    expect(await startAgencyLogin(ctx(), 'nao@nexgrid.com', PASSWORD)).toEqual({ status: 'invalid' });
    expect(mailer.sent).toHaveLength(0);
    expect(await events('equipe2@nexgrid.com')).toContain('login_fail');
    expect(await events('nao@nexgrid.com')).toContain('login_fail');
  });

  it('usuário removido → invalid; cliente com senha → invalid', async () => {
    mailer = new MemoryMailer();
    await newStaff('saiu@nexgrid.com', 'removed');
    expect(await startAgencyLogin(ctx(), 'saiu@nexgrid.com', PASSWORD)).toEqual({ status: 'invalid' });
    await makeUser(db, {
      agencyId,
      clientId,
      role: 'client',
      email: 'cli-senha@x.com',
      passwordHash: await hashPassword(PASSWORD),
    });
    expect(await startAgencyLogin(ctx(), 'cli-senha@x.com', PASSWORD)).toEqual({ status: 'invalid' });
    expect(mailer.sent).toHaveLength(0);
  });

  it('remember: true devolve deviceToken e o próximo login pula o código', async () => {
    mailer = new MemoryMailer();
    const user = await newStaff('lembra@nexgrid.com');
    await startAgencyLogin(ctx(), 'lembra@nexgrid.com', PASSWORD);
    const f = await finishLogin(ctx(), user, codeFrom(), true);
    expect(f.status).toBe('ok');
    expect(f.deviceToken).toBeTruthy();

    mailer = new MemoryMailer();
    const r = await startAgencyLogin(ctx(), 'lembra@nexgrid.com', PASSWORD, f.deviceToken);
    expect(r.status).toBe('logged_in');
    expect(mailer.sent).toHaveLength(0);
    expect(await getActorFromSession(db, r.sessionToken!, SECRET)).toMatchObject({ userId: user.id });
    // senha errada com aparelho confiável continua inválida
    expect(await startAgencyLogin(ctx(), 'lembra@nexgrid.com', 'errada', f.deviceToken)).toEqual({
      status: 'invalid',
    });
  });

  it('aparelho de usuário removido não entra', async () => {
    mailer = new MemoryMailer();
    const user = await newStaff('vaisair@nexgrid.com');
    await startAgencyLogin(ctx(), 'vaisair@nexgrid.com', PASSWORD);
    const f = await finishLogin(ctx(), user, codeFrom(), true);
    await db.update(users).set({ status: 'removed' }).where(eq(users.id, user.id));
    mailer = new MemoryMailer();
    const r = await startAgencyLogin(ctx(), 'vaisair@nexgrid.com', PASSWORD, f.deviceToken);
    expect(r).toEqual({ status: 'invalid' });
    expect(mailer.sent).toHaveLength(0);
  });

  it('após 8 falhas → blocked mesmo com a senha certa', async () => {
    mailer = new MemoryMailer();
    await newStaff('forca@nexgrid.com');
    for (let i = 0; i < LIMITS.perEmail.failures; i++) {
      expect((await startAgencyLogin(ctx(), 'forca@nexgrid.com', 'errada')).status).toBe('invalid');
    }
    expect(await startAgencyLogin(ctx(), 'forca@nexgrid.com', PASSWORD)).toEqual({ status: 'blocked' });
    expect(mailer.sent).toHaveLength(0);
    expect(await events('forca@nexgrid.com')).toContain('locked');
  });

  it('bloqueio por IP vale para qualquer e-mail', async () => {
    mailer = new MemoryMailer();
    await newStaff('ip@nexgrid.com');
    const ip = '203.0.113.9';
    for (let i = 0; i < LIMITS.perIp.failures; i++) {
      await startAgencyLogin(ctx({ ip }), `x${i}@nexgrid.com`, 'errada');
    }
    expect(await startAgencyLogin(ctx({ ip }), 'ip@nexgrid.com', PASSWORD)).toEqual({ status: 'blocked' });
  });
});

describe('bloqueio por e-mail não tranca o dono com aparelho confiável', () => {
  async function dono(email: string) {
    mailer = new MemoryMailer();
    const user = await newStaff(email);
    await startAgencyLogin(ctx(), email, PASSWORD);
    const f = await finishLogin(ctx(), user, codeFrom(), true);
    return { user, device: f.deviceToken! };
  }
  async function encherEmail(email: string) {
    // o login de preparação já contou 1 code_sent
    for (let i = 0; i < LIMITS.perEmail.failures - 1; i++) {
      expect((await startAgencyLogin(ctx(), email, 'errada')).status).toBe('invalid');
    }
  }

  it('balde do e-mail cheio + aparelho válido + senha certa → logged_in', async () => {
    const { device } = await dono('dono1@nexgrid.com');
    await encherEmail('dono1@nexgrid.com');
    mailer = new MemoryMailer();
    const r = await startAgencyLogin(ctx(), 'dono1@nexgrid.com', PASSWORD, device);
    expect(r.status).toBe('logged_in');
    expect(r.sessionToken).toBeTruthy();
    expect(mailer.sent).toHaveLength(0);
  });

  it('balde cheio + senha certa sem aparelho → blocked; com aparelho mas senha errada → blocked', async () => {
    const { device } = await dono('dono2@nexgrid.com');
    await encherEmail('dono2@nexgrid.com');
    mailer = new MemoryMailer();
    expect(await startAgencyLogin(ctx(), 'dono2@nexgrid.com', PASSWORD)).toEqual({ status: 'blocked' });
    expect(await startAgencyLogin(ctx(), 'dono2@nexgrid.com', PASSWORD, 'aparelho-falso')).toEqual({ status: 'blocked' });
    expect(await startAgencyLogin(ctx(), 'dono2@nexgrid.com', 'errada', device)).toEqual({ status: 'blocked' });
    expect(mailer.sent).toHaveLength(0);
  });

  it('balde cheio + aparelho falso + senhas erradas: enchem o IP e depois cortam antes do argon2', async () => {
    await dono('dono4@nexgrid.com');
    await encherEmail('dono4@nexgrid.com');
    const ip = '203.0.113.88';
    for (let i = 0; i < LIMITS.perIp.failures; i++) {
      expect((await startAgencyLogin(ctx({ ip }), 'dono4@nexgrid.com', 'errada', 'aparelho-falso')).status).toBe('blocked');
    }
    const antes = (await db.select().from(accessLog).where(eq(accessLog.ip, ip))).length;
    expect(await startAgencyLogin(ctx({ ip }), 'dono4@nexgrid.com', PASSWORD, 'aparelho-falso')).toEqual({ status: 'blocked' });
    const linhas = await db.select().from(accessLog).where(eq(accessLog.ip, ip));
    expect(linhas).toHaveLength(antes + 1);
    expect(linhas.at(-1)!.event).toBe('locked'); // retorno antecipado do limite por IP
    expect(linhas.slice(0, LIMITS.perIp.failures).every((l) => l.event === 'login_fail')).toBe(true);
  });

  it('balde do IP cheio + aparelho válido → blocked', async () => {
    const { device } = await dono('dono3@nexgrid.com');
    const ip = '203.0.113.77';
    for (let i = 0; i < LIMITS.perIp.failures; i++) {
      await startAgencyLogin(ctx({ ip }), `z${i}@nexgrid.com`, 'errada');
    }
    expect(await startAgencyLogin(ctx({ ip }), 'dono3@nexgrid.com', PASSWORD, device)).toEqual({ status: 'blocked' });
  });
});

describe('finishLogin e logout', () => {
  it('sem código pendente ou id desconhecido → invalid e registra login_fail no e-mail e no IP', async () => {
    mailer = new MemoryMailer();
    const user = await newClientUser('sempendente@x.com');
    expect((await finishLogin(ctx(), user, '123456', false)).status).toBe('invalid');
    const ip = '198.51.100.7';
    const c = ctx({ ip });
    expect(
      (await finishReal(c, { userId: '00000000-0000-0000-0000-000000000000', email: ' Fantasma@X.com' }, '123456', false, 'client')).status,
    ).toBe('invalid');
    expect((await finishReal(c, { userId: 'nao-e-uuid', email: 'fantasma@x.com' }, '123456', false, 'client')).status).toBe(
      'invalid',
    );
    const rows = await db.select().from(accessLog).where(eq(accessLog.ip, ip));
    expect(rows.map((r) => [r.event, r.email])).toEqual([
      ['login_fail', 'fantasma@x.com'],
      ['login_fail', 'fantasma@x.com'],
    ]);
  });

  it('e-mail real e desconhecido dão a mesma sequência de status (inclusive quando surge blocked) e nada vai ao balde vazio', async () => {
    mailer = new MemoryMailer();
    await newClientUser('realseq@x.com');
    const rodar = async (email: string) => {
      const seq: string[] = [];
      let pendente: { userId: string; email: string } | undefined;
      for (let i = 0; i < LIMITS.perEmail.failures + 2; i++) {
        const c = ctx();
        const st = await startClientLogin(c, 'vila', email);
        seq.push(`start:${st.status}`);
        // como a ação: usa o id real quando existe; senão um UUID aleatório
        pendente = { userId: st.pendingUserId ?? randomUUID(), email };
        const wrong = i % 2 ? '111111' : '000000';
        seq.push(`fim:${(await finishReal(c, pendente, wrong, false, 'client')).status}`);
      }
      return seq;
    };
    const real = await rodar('realseq@x.com');
    const fantasma = await rodar('fantasmaseq@x.com');
    expect(fantasma).toEqual(real);
    expect(real.some((x) => x.endsWith('blocked'))).toBe(true);
    expect(await events('')).toEqual([]);
  });

  it('login pendente de cliente não vira sessão no host da agência (e vice-versa)', async () => {
    mailer = new MemoryMailer();
    const cli = await newClientUser('papel-cli@x.com');
    await startClientLogin(ctx(), 'vila', 'papel-cli@x.com');
    const code = codeFrom();
    expect((await finishLogin(ctx(), cli, code, true, 'app')).status).toBe('invalid');
    expect(await db.select().from(sessions).where(eq(sessions.userId, cli.id))).toHaveLength(0);

    const staff = await newStaff('papel-staff@nexgrid.com');
    await startAgencyLogin(ctx(), 'papel-staff@nexgrid.com', PASSWORD);
    const code2 = codeFrom();
    const r = await finishLogin(ctx(), staff, code2, true, 'client');
    expect(r).toEqual({ status: 'invalid' });
    expect(await db.select().from(sessions).where(eq(sessions.userId, staff.id))).toHaveLength(0);
  });

  it('usuário removido após o código ser enviado não abre sessão', async () => {
    mailer = new MemoryMailer();
    const user = await newClientUser('removido2@x.com');
    await startClientLogin(ctx(), 'vila', 'removido2@x.com');
    await db.update(users).set({ status: 'removed' }).where(eq(users.id, user.id));
    const f = await finishLogin(ctx(), user, codeFrom(), false);
    expect(f).toEqual({ status: 'invalid' });
    expect(await events('removido2@x.com')).toContain('login_fail');
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0);
  });

  it('código reutilizado → invalid', async () => {
    mailer = new MemoryMailer();
    const user = await newClientUser('reuso@x.com');
    await startClientLogin(ctx(), 'vila', 'reuso@x.com');
    const code = codeFrom();
    expect((await finishLogin(ctx(), user, code, false)).status).toBe('ok');
    expect((await finishLogin(ctx(), user, code, false)).status).toBe('invalid');
  });

  it('logout encerra a sessão e registra logout', async () => {
    mailer = new MemoryMailer();
    const user = await newClientUser('sair@x.com');
    await startClientLogin(ctx(), 'vila', 'sair@x.com');
    const f = await finishLogin(ctx(), user, codeFrom(), false);
    await logout(ctx(), f.sessionToken!);
    expect(await getActorFromSession(db, f.sessionToken!, SECRET)).toBeNull();
    expect(await events('sair@x.com')).toContain('logout');
  });
});
