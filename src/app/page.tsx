import { redirect } from 'next/navigation';
import { getRequestContext } from '@/server/request';
import { PainelInicio } from './(painel)/painel-inicio';
import { ClienteInicio } from './(cliente)/cliente-inicio';

// "/" é uma só rota: o host decide entre painel da agência e página do cliente.
export default async function Home() {
  const { host, actor } = await getRequestContext();
  if (!actor) redirect('/entrar');
  return host.kind === 'app' ? <PainelInicio actor={actor} /> : <ClienteInicio actor={actor} />;
}
