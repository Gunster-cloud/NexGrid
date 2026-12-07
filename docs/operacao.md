# Operação do NexGrid (Coolify)

O NexGrid roda no Coolify (Docker na VPS), atrás do Traefik. A imagem é construída pelo `Dockerfile` da raiz.

## Requisitos

- **PostgreSQL 15 ou mais novo** é obrigatório (as migrações usam `UNIQUE NULLS NOT DISTINCT`). Recomendado: **PostgreSQL 17**.
- **Não publique a porta 3000 do contêiner no host.** Todo o tráfego deve entrar pelo Traefik; só assim o `X-Forwarded-For` é confiável (veja "Proxy confiável").

## Variáveis de ambiente

Todas são lidas em tempo de execução (o build não precisa delas). Configure-as na aplicação, no Coolify. Marque `AUTH_SECRET` e `DATABASE_URL` só como variáveis de execução (deixe **Build Variable** desmarcado), para que não sejam injetadas no build.

| Variável | Obrigatória? | Exemplo | Significado |
| --- | --- | --- | --- |
| `DATABASE_URL` | Sim | `postgres://usuario:senha@nome-interno-do-postgres:5432/nexgrid` | Conexão com o PostgreSQL (use o endereço interno do recurso no Coolify). Em desenvolvimento, `pglite:./.data/dev` usa um banco em arquivo. |
| `AUTH_SECRET` | Sim | (gerado no Coolify) | Segredo (mínimo 32 caracteres) que assina cookies e códigos. Gere no terminal da VPS (terminal do servidor no Coolify) com `openssl rand -base64 48`, cole direto no campo da variável no Coolify e nunca o cole em chat, commit ou log. Trocá-lo derruba todas as sessões. |
| `BASE_DOMAIN` | Sim | `nexgrid.com.br` | Domínio base. `app.<BASE_DOMAIN>` é o painel da agência e `<slug>.<BASE_DOMAIN>` é a página de cada cliente. Em desenvolvimento, `localhost`. |
| `MAIL_TRANSPORT` | Não (padrão `log`) | `log` | `log` escreve os e-mails nos logs da aplicação; `smtp` envia de verdade. |
| `SMTP_HOST` | Só com `smtp` | `smtp.exemplo.com` | Servidor SMTP. |
| `SMTP_PORT` | Não | `587` | Porta SMTP. |
| `SMTP_USER` | Não | `nao-responda@nexgrid.com.br` | Usuário SMTP. |
| `SMTP_PASS` | Não | (segredo) | Senha SMTP. Só no Coolify. |
| `MAIL_FROM` | Não | `NexGrid <nao-responda@nexgrid.com.br>` | Remetente dos e-mails. |
| `NODE_ENV` | Não | `production` | Já definido na imagem. |

Já definidos na imagem (não precisa mexer): `PORT=3000`, `HOSTNAME=0.0.0.0`.

**Importante:** enquanto o envio de e-mail não existir (Plano 4), mantenha `MAIL_TRANSPORT=log`. Os códigos de acesso de 6 dígitos aparecem nos **logs da aplicação** no Coolify (procure por `--- e-mail (MAIL_TRANSPORT=log) ---`).

## Início do contêiner

O comando de início da imagem é:

```
node dist-scripts/migrar.mjs && exec node server.js
```

1. `migrar.mjs` aplica as migrações da pasta `drizzle/` com o migrador do drizzle-orm (postgres-js).
2. Se a migração falhar, o processo sai com código diferente de zero e o servidor **não** sobe (o Coolify mostra o erro nos logs).
3. Só então o `server.js` (Next standalone) inicia na porta 3000.

## Saúde

`GET /api/saude` responde `{"ok":true}` (200) quando o banco responde, ou `{"ok":false}` (503) quando não. A imagem já traz um `HEALTHCHECK` que usa `wget` (a imagem Alpine tem wget, não curl): `wget -qO- http://127.0.0.1:3000/api/saude`. Se configurar o health check no Coolify, use wget também. Em caso de falha, o motivo vai para o log (`saude: falha no banco`).

**Instância única:** mantenha as atualizações graduais (rolling updates) do Coolify desligadas; as migrações não são serializadas entre contêineres.

## Proxy confiável

O Traefik do Coolify é o **único proxy confiável**. Ele acrescenta o endereço real do visitante ao **final** de `X-Forwarded-For`; por isso o NexGrid usa o **último** salto dessa lista como IP do cliente (registro de acessos e bloqueio por tentativas). Não coloque outro proxy/CDN na frente sem revisar essa regra.

## Scripts de operação (terminal do Coolify)

Abra o terminal da aplicação no Coolify (aba Terminal). Os scripts já estão empacotados na imagem; o diretório de trabalho é `/app`.

Criar a agência e o dono (a senha é digitada oculta, duas vezes, no terminal; mínimo de 12 caracteres):

```
node dist-scripts/criar-agencia.mjs --nome "Minha Agência" --slug minha-agencia --email dono@exemplo.com
```

Criar um cliente e uma pessoa de acesso:

```
node dist-scripts/criar-pessoa-cliente.mjs --agencia minha-agencia --cliente-nome "Vila da Madeira" --cliente-slug vila --email pessoa@exemplo.com --nome "Maria"
```

Nunca passe a senha por argumento ou variável de ambiente. Ao entrar no painel, o código de 6 dígitos sai nos logs (veja acima).

## Adicionar o subdomínio de um cliente

1. No Coolify, abra a aplicação > Configuration > **Domains** e acrescente `https://<slug>.nexgrid.com.br` à lista (separada por vírgulas, junto de `https://app.nexgrid.com.br`). Salve e faça o redeploy/reinício para o Traefik emitir o certificado.
2. No DNS (Hostinger), crie um registro **A** `<slug>` apontando para o IP da VPS (`31.97.25.122`).
3. O cliente precisa existir no banco com o mesmo `<slug>` (script `criar-pessoa-cliente`); o NexGrid responde 404 para subdomínios que não conhecer.
