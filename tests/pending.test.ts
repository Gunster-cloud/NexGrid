import { describe, expect, it } from 'vitest';
import { PENDING_TTL_MS, signPending, verifyPending } from '@/server/auth/pending';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const ID = '0b6f4d0e-1c2a-4f6e-9a55-3f1f0c7a9d11';
const T0 = new Date('2026-01-01T12:00:00Z');

describe('cookie ng_pendente assinado', () => {
  it('assina e verifica o id dentro do prazo', () => {
    const v = signPending(ID, SECRET, T0);
    expect(verifyPending(v, SECRET, new Date(T0.getTime() + 60_000))).toBe(ID);
  });

  it('expira após 10 minutos', () => {
    const v = signPending(ID, SECRET, T0);
    expect(verifyPending(v, SECRET, new Date(T0.getTime() + PENDING_TTL_MS - 1))).toBe(ID);
    expect(verifyPending(v, SECRET, new Date(T0.getTime() + PENDING_TTL_MS))).toBeNull();
  });

  it('rejeita id adulterado, expiração adulterada e assinatura trocada', () => {
    const v = signPending(ID, SECRET, T0);
    const [, exp, sig] = v.split('.');
    const outro = '11111111-1111-4111-8111-111111111111';
    expect(verifyPending(`${outro}.${exp}.${sig}`, SECRET, T0)).toBeNull();
    expect(verifyPending(`${ID}.${Number(exp) + 3_600_000}.${sig}`, SECRET, T0)).toBeNull();
    expect(verifyPending(`${ID}.${exp}.${'0'.repeat(sig.length)}`, SECRET, T0)).toBeNull();
  });

  it('rejeita assinatura de outro segredo e valores malformados', () => {
    const v = signPending(ID, SECRET, T0);
    expect(verifyPending(v, 'outro-segredo-qualquer-com-32-caracteres!', T0)).toBeNull();
    for (const ruim of ['', 'abc', `${ID}.x.y`, `${ID}.123`, `${ID}.123.a.b`]) {
      expect(verifyPending(ruim, SECRET, T0)).toBeNull();
    }
  });
});
