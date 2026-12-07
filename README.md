# NexGrid

NexGrid é um SaaS multi-agência de aprovação de posts: a agência cria e envia os posts, e o cliente aprova (ou pede ajustes) na própria página, em `<cliente>.nexgrid.com.br`. O painel da agência fica em `app.nexgrid.com.br`.

## Desenvolvimento

Requisitos: Node 24 e npm 11. Não precisa de Docker nem de Postgres local: em desenvolvimento o banco é um arquivo PGlite.

1. `npm install`
2. Copie `.env.example` para `.env.local` e preencha:
   - `AUTH_SECRET`: texto aleatório com 32+ caracteres;
   - `DATABASE_URL=pglite:./.data/dev`;
   - `BASE_DOMAIN=localhost`;
   - `MAIL_TRANSPORT=log` (os e-mails com o código de acesso aparecem no console).
3. Crie a agência e uma pessoa de cliente (veja abaixo). Rode os scripts **antes** de iniciar o servidor: o arquivo PGlite só pode ser aberto por um processo por vez.
4. `npm run dev` e acesse `http://app.localhost:3000` (agência) ou `http://<cliente>.localhost:3000` (cliente).

Outros comandos: `npm test`, `npm run build`, `npm run lint`.

## Scripts

Nenhum script aceita senha por argumento ou variável de ambiente: ela é pedida no terminal (sem eco) ou lida da entrada padrão.

```bash
# cria a agência e o dono (pede a senha, mínimo 12 caracteres)
npm run criar-agencia -- --nome "Minha Agência" --slug minha-agencia --email dono@exemplo.com

# cria o cliente (se ainda não existir) e uma pessoa dele; o acesso é por código enviado ao e-mail
npm run criar-pessoa-cliente -- --agencia minha-agencia --cliente-nome "Vila" --cliente-slug vila --email pessoa@exemplo.com --nome "Maria"
```
