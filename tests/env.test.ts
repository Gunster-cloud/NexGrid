import { describe, expect, it, vi, afterEach } from 'vitest';
import { loadEnv } from '@/server/env';

const SECRET_OK = 'a'.repeat(32);

const base = {
  DATABASE_URL: 'pglite:./data/dev',
  AUTH_SECRET: SECRET_OK,
  BASE_DOMAIN: 'localhost',
};

describe('loadEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('lança erro quando AUTH_SECRET tem menos de 32 caracteres', () => {
    expect(() => loadEnv({ ...base, AUTH_SECRET: 'curto' })).toThrow(/AUTH_SECRET/);
  });

  it('não inclui o valor do segredo na mensagem de erro', () => {
    const segredo = 'segredo-curto-123';
    let mensagem = '';
    try {
      loadEnv({ ...base, AUTH_SECRET: segredo });
    } catch (e) {
      mensagem = (e as Error).message;
    }
    expect(mensagem).toMatch(/AUTH_SECRET/);
    expect(mensagem).not.toContain(segredo);
  });

  it('lança erro quando MAIL_TRANSPORT=smtp e SMTP_HOST está ausente', () => {
    expect(() => loadEnv({ ...base, MAIL_TRANSPORT: 'smtp' })).toThrow(/SMTP_HOST/);
  });

  it('aceita MAIL_TRANSPORT=smtp quando SMTP_HOST está presente', () => {
    const env = loadEnv({ ...base, MAIL_TRANSPORT: 'smtp', SMTP_HOST: 'smtp.exemplo.com' });
    expect(env.MAIL_TRANSPORT).toBe('smtp');
    expect(env.SMTP_HOST).toBe('smtp.exemplo.com');
  });

  it('usa MAIL_TRANSPORT=log por padrão', () => {
    expect(loadEnv(base).MAIL_TRANSPORT).toBe('log');
  });

  it('usa o remetente padrão quando MAIL_FROM não é informado', () => {
    expect(loadEnv(base).MAIL_FROM).toBe('NexGrid <nao-responda@nexgrid.com.br>');
  });

  it('usa NODE_ENV=development por padrão', () => {
    expect(loadEnv(base).NODE_ENV).toBe('development');
  });

  it('converte SMTP_PORT para número', () => {
    const env = loadEnv({ ...base, SMTP_PORT: '587' });
    expect(env.SMTP_PORT).toBe(587);
  });

  it('rejeita MAIL_TRANSPORT desconhecido', () => {
    expect(() => loadEnv({ ...base, MAIL_TRANSPORT: 'pombo' })).toThrow(/MAIL_TRANSPORT/);
  });

  it('exige DATABASE_URL e BASE_DOMAIN', () => {
    expect(() => loadEnv({ AUTH_SECRET: SECRET_OK, BASE_DOMAIN: 'localhost' })).toThrow(/DATABASE_URL/);
    expect(() => loadEnv({ AUTH_SECRET: SECRET_OK, DATABASE_URL: 'pglite:./x' })).toThrow(/BASE_DOMAIN/);
  });
});

describe('env', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('lê process.env, falha sem configuração e cacheia a primeira leitura válida', async () => {
    vi.resetModules();
    vi.stubEnv('DATABASE_URL', base.DATABASE_URL);
    vi.stubEnv('AUTH_SECRET', SECRET_OK);
    vi.stubEnv('BASE_DOMAIN', 'localhost');
    vi.stubEnv('MAIL_TRANSPORT', '');
    vi.stubEnv('NODE_ENV', '');

    const mod = await import('@/server/env');
    const primeira = mod.env();
    expect(primeira.BASE_DOMAIN).toBe('localhost');

    vi.stubEnv('BASE_DOMAIN', 'outro.local');
    expect(mod.env()).toBe(primeira);
  });

  it('não cacheia falhas: lança erro e depois funciona quando a configuração é corrigida', async () => {
    vi.resetModules();
    vi.stubEnv('DATABASE_URL', base.DATABASE_URL);
    vi.stubEnv('AUTH_SECRET', 'curto');
    vi.stubEnv('BASE_DOMAIN', 'localhost');

    const mod = await import('@/server/env');
    expect(() => mod.env()).toThrow(/AUTH_SECRET/);

    vi.stubEnv('AUTH_SECRET', SECRET_OK);
    expect(mod.env().BASE_DOMAIN).toBe('localhost');
  });
});
