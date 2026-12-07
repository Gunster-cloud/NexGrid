import { describe, expect, it } from 'vitest';
import { PENDING_TTL_MS, pendingHostOf, signPending, verifyPending } from '@/server/auth/pending';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const ID = '0b6f4d0e-1c2a-4f6e-9a55-3f1f0c7a9d11';
const T0 = new Date('2026-01-01T12:00:00Z');
const P = { userId: ID, email: 'ana@x.com', host: 'client:vila' };

describe('cookie ng_pendente assinado', () => {
  it('assina e verifica id, e-mail e host dentro do prazo', () => {
    const v = signPending({ ...P, email: ' Ana@X.com ' }, SECRET, T0);
    expect(verifyPending(v, SECRET, new Date(T0.getTime() + 60_000))).toEqual(P);
  });

  it('expira após 10 minutos', () => {
    const v = signPending(P, SECRET, T0);
    expect(verifyPending(v, SECRET, new Date(T0.getTime() + PENDING_TTL_MS - 1))).toEqual(P);
    expect(verifyPending(v, SECRET, new Date(T0.getTime() + PENDING_TTL_MS))).toBeNull();
  });

  it('rejeita conteúdo adulterado (id, e-mail, host, expiração) e assinatura trocada', () => {
    const v = signPending(P, SECRET, T0);
    const [corpo, sig] = v.split('.');
    const json = JSON.parse(Buffer.from(corpo, 'base64url').toString());
    const refaz = (o: object) => `${Buffer.from(JSON.stringify(o)).toString('base64url')}.${sig}`;
    expect(verifyPending(refaz({ ...json, u: '11111111-1111-4111-8111-111111111111' }), SECRET, T0)).toBeNull();
    expect(verifyPending(refaz({ ...json, e: 'outra@x.com' }), SECRET, T0)).toBeNull();
    expect(verifyPending(refaz({ ...json, h: 'app' }), SECRET, T0)).toBeNull();
    expect(verifyPending(refaz({ ...json, x: json.x + 3_600_000 }), SECRET, T0)).toBeNull();
    expect(verifyPending(`${corpo}.${'0'.repeat(sig.length)}`, SECRET, T0)).toBeNull();
  });

  it('rejeita assinatura de outro segredo e valores malformados', () => {
    const v = signPending(P, SECRET, T0);
    expect(verifyPending(v, 'outro-segredo-qualquer-com-32-caracteres!', T0)).toBeNull();
    for (const ruim of ['', 'abc', `${ID}.x.y`, `${ID}.123`, `${v}.a`]) {
      expect(verifyPending(ruim, SECRET, T0)).toBeNull();
    }
  });

  it('amarra ao host: app, cliente por slug; desconhecido não amarra', () => {
    expect(pendingHostOf({ kind: 'app' })).toBe('app');
    expect(pendingHostOf({ kind: 'client', slug: 'vila' })).toBe('client:vila');
    expect(pendingHostOf({ kind: 'unknown' })).toBeNull();
  });
});
