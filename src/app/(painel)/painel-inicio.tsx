import { getDb } from '@/server/db';
import { listClients } from '@/server/repo/clients';
import type { Actor } from '@/server/tenancy';
import { sair } from '../entrar/actions';
import { agencies } from '@/server/db/schema';
import { eq } from 'drizzle-orm';

export async function PainelInicio({ actor }: { actor: Actor }) {
  const db = getDb();
  const [agencia] = await db.select({ name: agencies.name }).from(agencies).where(eq(agencies.id, actor.agencyId));
  const clientes = await listClients(db, actor);

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{agencia?.name ?? 'NexGrid'}</h1>
        <form action={sair}>
          <button type="submit" className="rounded border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100">
            Sair
          </button>
        </form>
      </header>
      <h2 className="mt-8 text-lg font-medium">Clientes</h2>
      {clientes.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-600">Nenhum cliente cadastrado.</p>
      ) : (
        <ul className="mt-2 divide-y divide-neutral-200 rounded border border-neutral-200">
          {clientes.map((c) => (
            <li key={c.id} className="px-4 py-3">
              {c.name} <span className="text-sm text-neutral-500">({c.slug})</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
