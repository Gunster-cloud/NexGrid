import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { env } from '@/server/env';
import { verifyPending } from '@/server/auth/pending';
import { COOKIE_PENDENTE } from '@/server/cookies';
import { getRequestContext } from '@/server/request';
import { confirmarCodigo } from '../actions';

const ERROS: Record<string, string> = {
  codigo: 'Código inválido ou expirado.',
  bloqueado: 'Muitas tentativas. Tente novamente em alguns minutos.',
};

export default async function CodigoPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { host, actor } = await getRequestContext();
  if (host.kind === 'unknown') notFound();
  if (actor) redirect('/');

  const bruto = (await cookies()).get(COOKIE_PENDENTE)?.value;
  if (!bruto || !verifyPending(bruto, env().AUTH_SECRET)) redirect('/entrar');

  const { erro } = await searchParams;
  const mensagem = erro && Object.hasOwn(ERROS, erro) ? ERROS[erro] : undefined;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <h1 className="text-2xl font-semibold">Digite o código</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Se o e-mail estiver cadastrado, enviamos um código de 6 dígitos. Ele vale por 10 minutos.
      </p>
      {mensagem && (
        <p role="alert" className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-800">
          {mensagem}
        </p>
      )}
      <form action={confirmarCodigo} className="mt-6">
        <label className="block text-sm font-medium">
          Código
          <input
            name="codigo"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoComplete="one-time-code"
            className="mt-1 w-full rounded border border-neutral-300 px-3 py-2 text-center text-xl tracking-widest text-neutral-900 focus:border-neutral-900 focus:outline-none"
          />
        </label>
        {host.kind === 'app' && (
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input name="lembrar" type="checkbox" />
            Lembrar este aparelho por 30 dias
          </label>
        )}
        <button
          type="submit"
          className="mt-6 w-full rounded bg-neutral-900 px-4 py-2 font-medium text-white hover:bg-neutral-700"
        >
          Confirmar
        </button>
      </form>
      <a href="/entrar" className="mt-4 text-center text-sm text-neutral-600 underline">
        Voltar
      </a>
    </main>
  );
}
