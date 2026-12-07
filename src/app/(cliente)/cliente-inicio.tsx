import { getDb } from '@/server/db';
import { listClients } from '@/server/repo/clients';
import type { Actor } from '@/server/tenancy';
import { sair } from '../entrar/actions';

export async function ClienteInicio({ actor }: { actor: Actor }) {
  const [cliente] = await listClients(getDb(), actor);

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{cliente?.name}</h1>
        <form action={sair}>
          <button type="submit" className="rounded border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100">
            Sair
          </button>
        </form>
      </header>
      <p className="mt-6 text-sm text-neutral-600">Em breve você verá aqui as publicações para aprovar.</p>
    </main>
  );
}
