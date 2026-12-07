import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/server/db';
import { getClientBySlug } from '@/server/repo/clients';
import { getRequestContext } from '@/server/request';
import { entrarAgencia, entrarCliente } from './actions';

const ERROS: Record<string, string> = {
  credenciais: 'E-mail ou senha inválidos.',
  bloqueado: 'Muitas tentativas. Tente novamente em alguns minutos.',
};

const campo =
  'mt-1 w-full rounded border border-neutral-300 px-3 py-2 text-neutral-900 focus:border-neutral-900 focus:outline-none';
const botao = 'mt-6 w-full rounded bg-neutral-900 px-4 py-2 font-medium text-white hover:bg-neutral-700';

export default async function EntrarPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { host, actor } = await getRequestContext();
  if (actor) redirect('/');
  const { erro } = await searchParams;
  const mensagem = erro && Object.hasOwn(ERROS, erro) ? ERROS[erro] : undefined;

  let titulo: string;
  let dica: string | null = null;
  if (host.kind === 'app') {
    titulo = 'Entrar no NexGrid';
  } else if (host.kind === 'client') {
    const cliente = await getClientBySlug(getDb(), host.slug);
    if (!cliente) notFound();
    titulo = cliente.name;
    dica = 'Informe seu e-mail e enviaremos um código de acesso.';
  } else {
    notFound();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <h1 className="text-2xl font-semibold">{titulo}</h1>
      {dica && <p className="mt-2 text-sm text-neutral-600">{dica}</p>}
      {mensagem && (
        <p role="alert" className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-800">
          {mensagem}
        </p>
      )}
      <form action={host.kind === 'app' ? entrarAgencia : entrarCliente} className="mt-6">
        <label className="block text-sm font-medium">
          E-mail
          <input name="email" type="email" required autoComplete="email" className={campo} />
        </label>
        {host.kind === 'app' && (
          <label className="mt-4 block text-sm font-medium">
            Senha
            <input
              name="senha"
              type="password"
              required
              autoComplete="current-password"
              className={campo}
            />
          </label>
        )}
        <button type="submit" className={botao}>
          {host.kind === 'app' ? 'Entrar' : 'Enviar código'}
        </button>
      </form>
    </main>
  );
}
