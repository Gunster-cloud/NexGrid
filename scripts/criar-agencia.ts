import { parseArgs } from 'node:util';
import { eq } from 'drizzle-orm';
import { hashPassword } from '@/server/auth/password';
import { agencies, users } from '@/server/db/schema';
import { normalizeEmail } from '@/server/email-util';
import { abrirBanco, falhar, lerSenhaOculta, SLUG_RE } from './lib';

const MIN_SENHA = 12;
const USO =
  'Uso: node dist-scripts/criar-agencia.mjs --nome "Minha Agência" --slug minha-agencia --email dono@exemplo.com';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { nome: { type: 'string' }, slug: { type: 'string' }, email: { type: 'string' } },
  });
  const nome = values.nome?.trim();
  const slug = values.slug?.trim().toLowerCase();
  const email = values.email ? normalizeEmail(values.email) : '';
  if (!nome || !slug || !email) falhar(`faltam argumentos.\n${USO}`);
  if (!SLUG_RE.test(slug)) falhar('slug inválido: use só letras minúsculas, números e hífen.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) falhar('e-mail inválido.');

  const senha = await lerSenhaOculta('Senha do dono (mín. 12 caracteres): ');
  if (senha.length < MIN_SENHA) falhar(`a senha precisa ter pelo menos ${MIN_SENHA} caracteres.`);
  if (process.stdin.isTTY) {
    const confirmacao = await lerSenhaOculta('Repita a senha: ');
    if (confirmacao !== senha) falhar('as senhas não conferem.');
  }

  const db = await abrirBanco();
  const [existente] = await db.select({ id: agencies.id }).from(agencies).where(eq(agencies.slug, slug));
  if (existente) falhar(`já existe uma agência com o slug "${slug}".`);

  const passwordHash = await hashPassword(senha);
  await db.transaction(async (tx) => {
    const [agencia] = await tx.insert(agencies).values({ name: nome, slug }).returning();
    await tx.insert(users).values({
      agencyId: agencia.id,
      email,
      name: nome,
      role: 'owner',
      passwordHash,
    });
  });
  console.log(`Agência "${nome}" criada. Dono: ${email}`);
}

main().then(
  () => process.exit(0),
  (e: unknown) => falhar(e instanceof Error ? e.message : String(e)),
);
