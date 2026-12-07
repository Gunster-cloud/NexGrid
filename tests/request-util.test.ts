import { describe, expect, it } from 'vitest';
import { actorMatchesHost, clientIp } from '@/server/request-util';
import type { Actor } from '@/server/tenancy';

const h = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] ?? null });

describe('clientIp', () => {
  it('usa o último salto de x-forwarded-for (o que o proxy confiável acrescentou)', () => {
    expect(clientIp(h({ 'x-forwarded-for': '6.6.6.6 , 203.0.113.9 ', 'x-real-ip': '1.1.1.1' }))).toBe('203.0.113.9');
    expect(clientIp(h({ 'x-forwarded-for': '203.0.113.9' }))).toBe('203.0.113.9');
  });
  it('cai para x-real-ip e depois para vazio', () => {
    expect(clientIp(h({ 'x-real-ip': '198.51.100.7' }))).toBe('198.51.100.7');
    expect(clientIp(h({}))).toBe('');
    expect(clientIp(h({ 'x-forwarded-for': '' }))).toBe('');
  });
});

const staff: Actor = { userId: 'u1', agencyId: 'a1', role: 'staff', clientId: null };
const owner: Actor = { ...staff, role: 'owner' };
const pessoa: Actor = { userId: 'u2', agencyId: 'a1', role: 'client', clientId: 'c-vila' };

describe('actorMatchesHost', () => {
  it('agência só vale em app.', () => {
    expect(actorMatchesHost(owner, { kind: 'app' }, null)).toBe(true);
    expect(actorMatchesHost(staff, { kind: 'app' }, null)).toBe(true);
    expect(actorMatchesHost(staff, { kind: 'client', slug: 'vila' }, 'c-vila')).toBe(false);
  });
  it('pessoa de cliente só vale no próprio cliente', () => {
    expect(actorMatchesHost(pessoa, { kind: 'client', slug: 'vila' }, 'c-vila')).toBe(true);
    expect(actorMatchesHost(pessoa, { kind: 'client', slug: 'outro' }, 'c-outro')).toBe(false);
    expect(actorMatchesHost(pessoa, { kind: 'client', slug: 'x' }, null)).toBe(false);
    expect(actorMatchesHost(pessoa, { kind: 'app' }, null)).toBe(false);
  });
  it('host desconhecido nunca vale', () => {
    expect(actorMatchesHost(owner, { kind: 'unknown' }, null)).toBe(false);
  });
});
