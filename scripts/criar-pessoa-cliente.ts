import { parseArgs } from 'node:util';
import { and, eq } from 'drizzle-orm';
import { agencies, clients, users } from '@/server/db/schema';
import { normalizeEmail } from '@/server/email-util';
import { abrirBanco, falhar, SLUG_RE } from './lib';

const USO =
  'Uso: node dist-scripts/criar-pessoa-cliente.mjs --agencia slug-da-agencia --cliente-nome "Vila" --cliente-slug vila --email pessoa@exemplo.com --nome "Maria"';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      agencia: { type: 'string' },
      'cliente-nome': { type: 'string' },
      'cliente-slug': { type: 'string' },
      email: { type: 'string' },
      nome: { type: 'string' },
    },
  });
  const agenciaSlug = values.agencia?.trim().toLowerCase();
  const clienteNome = values['cliente-nome']?.trim();
  const clienteSlug = values['cliente-slug']?.trim().toLowerCase();
  const nome = values.nome?.trim();
  const email = values.email ? normalizeEmail(values.email) : '';
  if (!agenciaSlug || !clienteNome || !clienteSlug || !nome || !email) {
    falhar(`faltam argumentos.\n${USO}`);
  }
  if (!SLUG_RE.test(clienteSlug) || clienteSlug === 'app') {
    falhar('slug do cliente inválido: use só letras minúsculas, números e hífen (e não "app").');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) falhar('e-mail inválido.');

  const db = await abrirBanco();
  const [agencia] = await db.select().from(agencies).where(eq(agencies.slug, agenciaSlug));
  if (!agencia) falhar(`agência "${agenciaSlug}" não encontrada.`);

  let [cliente] = await db.select().from(clients).where(eq(clients.slug, clienteSlug));
  if (cliente && cliente.agencyId !== agencia.id) {
    falhar(`o slug "${clienteSlug}" já pertence a outra agência.`);
  }
  if (!cliente) {
    [cliente] = await db
      .insert(clients)
      .values({ agencyId: agencia.id, name: clienteNome, slug: clienteSlug })
      .returning();
    console.log(`Cliente "${clienteNome}" criado (${clienteSlug}).`);
  }

  const [existente] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.clientId, cliente.id), eq(users.email, email)));
  if (existente) falhar(`já existe uma pessoa com o e-mail ${email} neste cliente.`);

  await db.insert(users).values({
    agencyId: agencia.id,
    clientId: cliente.id,
    email,
    name: nome,
    role: 'client',
  });
  console.log(`Pessoa ${email} criada no cliente "${cliente.name}".`);
}

main().then(
  () => process.exit(0),
  (e: unknown) => falhar(e instanceof Error ? e.message : String(e)),
);
