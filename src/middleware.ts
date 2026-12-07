import { NextResponse, type NextRequest } from 'next/server';
import { parseHost } from '@/server/host';

// Edge runtime: sem banco. Só host e presença do cookie; a sessão é validada em getRequestContext.
const COOKIE_SESSAO = 'ng_sessao';

function rotaPublica(pathname: string): boolean {
  return (
    pathname === '/entrar' ||
    pathname.startsWith('/entrar/') ||
    pathname === '/api/saude'
  );
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // A verificação de saúde (balanceador/Coolify) não depende do host.
  if (pathname === '/api/saude') {
    // Nunca deixa um x-ng-host vindo de fora chegar à rota.
    const limpos = new Headers(request.headers);
    limpos.delete('x-ng-host');
    return NextResponse.next({ request: { headers: limpos } });
  }

  const baseDomain = process.env.BASE_DOMAIN ?? '';
  const host = parseHost(request.headers.get('host') ?? '', baseDomain);
  if (host.kind === 'unknown') {
    return new NextResponse('Página não encontrada.', { status: 404 });
  }

  if (!rotaPublica(pathname) && !request.cookies.get(COOKIE_SESSAO)?.value) {
    // Monta a URL com o host da requisição (já validado): atrás do proxy, o host interno não pode vazar.
    const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'http';
    const hostHeader = request.headers.get('host') ?? '';
    return NextResponse.redirect(new URL('/entrar', `${proto === 'https' ? 'https' : 'http'}://${hostHeader}`));
  }

  const headers = new Headers(request.headers);
  headers.set('x-ng-host', JSON.stringify(host));
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
