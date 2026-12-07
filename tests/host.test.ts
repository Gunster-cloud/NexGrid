import { describe, expect, it } from 'vitest';
import { parseHost } from '@/server/host';

describe('parseHost', () => {
  it('reconhece o painel da agência em app.<base>', () => {
    expect(parseHost('app.nexgrid.com.br', 'nexgrid.com.br')).toEqual({ kind: 'app' });
  });

  it('reconhece página de cliente em <slug>.<base>, ignorando porta e caixa', () => {
    expect(parseHost('VilaDaMadeira.nexgrid.com.br:443', 'nexgrid.com.br')).toEqual({
      kind: 'client',
      slug: 'viladamadeira',
    });
  });

  it('trata subdomínios profundos como desconhecidos', () => {
    expect(parseHost('a.b.nexgrid.com.br', 'nexgrid.com.br')).toEqual({ kind: 'unknown' });
  });

  it('trata o domínio base puro como desconhecido', () => {
    expect(parseHost('nexgrid.com.br', 'nexgrid.com.br')).toEqual({ kind: 'unknown' });
  });

  it('trata outros domínios como desconhecidos', () => {
    expect(parseHost('vila.outrosite.com', 'nexgrid.com.br')).toEqual({ kind: 'unknown' });
    expect(parseHost('evilnexgrid.com.br', 'nexgrid.com.br')).toEqual({ kind: 'unknown' });
  });

  it('funciona em desenvolvimento com localhost', () => {
    expect(parseHost('vila.localhost:3000', 'localhost')).toEqual({
      kind: 'client',
      slug: 'vila',
    });
    expect(parseHost('app.localhost:3000', 'localhost')).toEqual({ kind: 'app' });
    expect(parseHost('localhost:3000', 'localhost')).toEqual({ kind: 'unknown' });
  });

  it('trata host vazio ou só com ponto como desconhecido', () => {
    expect(parseHost('', 'localhost')).toEqual({ kind: 'unknown' });
    expect(parseHost('.localhost', 'localhost')).toEqual({ kind: 'unknown' });
  });
});
