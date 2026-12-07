// Sem dependências: roda também no middleware (edge runtime).

export type HostKind = { kind: 'app' } | { kind: 'client'; slug: string } | { kind: 'unknown' };

const LABEL = /^[a-z0-9-]+$/;

export function parseHost(host: string, baseDomain: string): HostKind {
  const h = host.trim().toLowerCase().replace(/:\d+$/, '');
  const base = baseDomain.trim().toLowerCase();
  const sufixo = `.${base}`;

  if (!h.endsWith(sufixo)) return { kind: 'unknown' };

  const prefixo = h.slice(0, -sufixo.length);
  if (prefixo === 'app') return { kind: 'app' };
  if (LABEL.test(prefixo)) return { kind: 'client', slug: prefixo };
  return { kind: 'unknown' };
}
