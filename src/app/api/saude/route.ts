import { sql } from 'drizzle-orm';
import { getDb } from '@/server/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (e) {
    // Só o tipo e a mensagem do erro: nada de configuração ou segredos.
    console.error('saude: falha no banco:', e instanceof Error ? `${e.name}: ${e.message}` : 'erro desconhecido');
    return Response.json({ ok: false }, { status: 503 });
  }
}
