# NexGrid Etapa 1 — Plano 1: Fundação (projeto, banco, isolamento, login, publicação)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running NexGrid on `app.nexgrid.com.br` where agency staff log in with email + password + emailed code, client people log in on their client subdomain with email + emailed code, and every data read is scoped to agency and client, proven by tests.

**Architecture:** One Next.js (App Router, TypeScript) app. The middleware reads the host and tells pages whether this is the agency panel (`app.`) or a client page (`<slug>.`). All business logic lives in plain server modules under `src/server/` that take a `Db` and are tested with Vitest against an in-process PostgreSQL (PGlite). Pages and server actions stay thin. Production runs on PostgreSQL in Coolify, deployed from a private GitHub repo.

**Tech Stack:** Next.js 15 (App Router) · TypeScript strict · Tailwind CSS 4 · Drizzle ORM + drizzle-kit (postgres-js in prod, @electric-sql/pglite in tests) · zod · @node-rs/argon2 · nodemailer · Vitest · tsx.

**Spec:** `docs/design/2026-12-07-nexgrid-base-design.md`

**Etapa 1 is split into 4 plans, each shipping working software:**
1. **Fundação** (this plan): project, database, isolation, login, deploy.
2. Clientes e identidade: client CRUD, invitations, brand theming, MinIO and media upload.
3. Posts e aprovação: posts, versions, state machine, agency panel and client page.
4. API, migração e lançamento: script token API, prototype migration, SMTP and DNS, backups, cutover.

Plans 2–4 are written after this one ships, so they build on the real code.

## Global Constraints

- All user-facing text in Brazilian Portuguese.
- Every row belongs to an agency (`agency_id`). Every post-related row belongs to a client. No query in `src/server/` may read tenant data without an `Actor` (Task 4).
- Client people: email + 6-digit code. Code is valid for **10 minutes**, single use, **5 attempts** max.
- Agency owner and staff: email + password + 6-digit email code on each new login.
- "Lembrar este aparelho" lasts **30 days** and skips the code step only.
- Nobody self-registers. Users are created by the agency (seed script in this plan, invitations in Plan 2).
- Removing a user's access kills their sessions immediately.
- Access log records who, when, IP and user agent for every login attempt.
- Login responses never reveal whether an email exists.
- Cookies: `HttpOnly`, `Secure` in production, `SameSite=Lax`. Mutations only through Next.js server actions (built-in origin check = CSRF protection).
- Secrets (`AUTH_SECRET`, DB and SMTP passwords) never appear in chat, commits or logs.
- Hosts: `app.<BASE_DOMAIN>` = agency panel; `<slug>.<BASE_DOMAIN>` = client page. `BASE_DOMAIN` is `nexgrid.com.br` in production and `localhost` in development (Chrome resolves `*.localhost`).

## Review Focus

1. **Email in different case or with spaces** (`Ana@Cliente.com `): should log in as the same person. Test in Task 3 (`normalizeEmail`) and Task 9.
2. **A client person on another client's subdomain** (Vila's Ana opening `outro.nexgrid.com.br`): login must fail exactly like an unknown email. Test in Task 9.
3. **Old code after asking for a new one**: only the newest code works. Test in Task 6.
4. **Removed user with a live session**: the next request is logged out. Test in Task 7.
5. **Brute force across many emails from one IP**: blocked by the IP limit, not only per email. Test in Task 8.

---

### Task 1: Project skeleton

**Files:**
- Create: Next.js app at `D:\Projetos\NexGrid\` (keep existing `docs/`), `vitest.config.ts`, `.env.example`, `.gitignore`, `tests/smoke.test.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `start`, `test`, `lint`, `db:generate`, `db:migrate`.

- [ ] **Step 1:** `git init`, then `npx create-next-app@15 . --ts --app --tailwind --eslint --src-dir --import-alias "@/*" --use-npm` (answer to keep the existing `docs/` folder).
- [ ] **Step 2:** Install: `npm i drizzle-orm postgres zod @node-rs/argon2 nodemailer` and `npm i -D drizzle-kit @electric-sql/pglite vitest tsx @types/nodemailer`.
- [ ] **Step 3:** Write `tests/smoke.test.ts`: `expect(1 + 1).toBe(2)`. Write `vitest.config.ts` with `environment: 'node'`, alias `@` → `src`, `include: ['tests/**/*.test.ts']`.
- [ ] **Step 4:** Run `npm test` → 1 passed. Run `npm run build` → success.
- [ ] **Step 5:** `.env.example` with `DATABASE_URL`, `AUTH_SECRET` (32+ chars), `BASE_DOMAIN`, `MAIL_TRANSPORT` (`log` | `smtp`), `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`. `.gitignore` includes `.env*` except `.env.example`.
- [ ] **Step 6:** Commit `chore: projeto Next.js inicial`.

### Task 2: Environment config

**Files:**
- Create: `src/server/env.ts`, `tests/env.test.ts`

**Interfaces:**
- Produces: `loadEnv(source: Record<string, string | undefined>): Env` and `env(): Env` (cached, reads `process.env`). `Env = { DATABASE_URL: string; AUTH_SECRET: string; BASE_DOMAIN: string; MAIL_TRANSPORT: 'log' | 'smtp'; SMTP_HOST?: string; SMTP_PORT?: number; SMTP_USER?: string; SMTP_PASS?: string; MAIL_FROM: string; NODE_ENV: string }`.

- [ ] **Step 1: Tests** `loadEnv` throws when `AUTH_SECRET` is shorter than 32 chars; throws when `MAIL_TRANSPORT='smtp'` and `SMTP_HOST` is missing; defaults `MAIL_TRANSPORT` to `'log'` and `MAIL_FROM` to `'NexGrid <nao-responda@nexgrid.com.br>'`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement with zod. **Step 4:** Run → PASS. **Step 5:** Commit `feat: configuração de ambiente`.

### Task 3: Database schema and test database

**Files:**
- Create: `src/server/db/schema.ts`, `src/server/db/index.ts`, `drizzle.config.ts`, `drizzle/` (generated), `tests/helpers/db.ts`, `tests/schema.test.ts`, `src/server/email-util.ts`

**Interfaces:**
- Produces:
  - `type Db` (Drizzle database type usable with both drivers).
  - `getDb(): Db` (postgres-js, singleton) in `src/server/db/index.ts`.
  - `createTestDb(): Promise<Db>` in `tests/helpers/db.ts`: new PGlite, runs the `drizzle/` migrations.
  - `normalizeEmail(raw: string): string` → trim + lowercase.
  - `type AccessEvent = 'code_sent' | 'login_ok' | 'login_fail' | 'locked' | 'logout'` (exported from the schema enum).
  - Tables (all ids `uuid` default random, all times `timestamptz`):
    - `agencies(id, name, slug unique, created_at)`
    - `clients(id, agency_id → agencies, name, slug unique, created_at)`. Slug is unique globally because it is the subdomain.
    - `users(id, agency_id → agencies, client_id → clients null, email, name, role enum('owner','staff','client'), password_hash null, status enum('active','removed') default 'active', created_at)`. Unique `(agency_id, client_id, email)` with `NULLS NOT DISTINCT`. Check: `role='client'` ⇔ `client_id is not null`.
    - `login_codes(id, user_id → users, code_hash, expires_at, attempts int default 0, used_at null, created_at)`
    - `sessions(id, token_hash unique, user_id → users, created_at, expires_at, last_seen_at, ip, user_agent)`
    - `trusted_devices(id, token_hash unique, user_id → users, created_at, expires_at)`
    - `access_log(id, agency_id null, user_id null, email, event enum('code_sent','login_ok','login_fail','locked','logout'), ip, user_agent, created_at)`

- [ ] **Step 1: Tests** in `tests/schema.test.ts`: inserting two users with the same `(agency_id, client_id=null, email)` fails; inserting `role='client'` with `client_id=null` fails; `normalizeEmail(' Ana@Cliente.COM ')` is `'ana@cliente.com'`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Write the schema, `npm run db:generate`, write the helpers. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: esquema do banco`.

### Task 4: Actor and scoped data access

**Files:**
- Create: `src/server/tenancy.ts`, `src/server/repo/clients.ts`, `tests/tenancy.test.ts`, `tests/helpers/factories.ts`

**Interfaces:**
- Produces:
  - `type Actor = { userId: string; agencyId: string; role: 'owner' | 'staff' | 'client'; clientId: string | null }`
  - `class AccessDenied extends Error`
  - `assertClientAccess(actor: Actor, client: { id: string; agencyId: string }): void`. Agency roles need the same agency. A client person needs `client.id === actor.clientId`.
  - `listClients(db: Db, actor: Actor): Promise<ClientRow[]>`. Agency roles get all clients of their agency. A client person gets only their own.
  - `getClientBySlug(db: Db, slug: string): Promise<ClientRow | null>`, unscoped, used only for host resolution.
  - Factories: `makeAgency(db, over?)`, `makeClient(db, agencyId, over?)`, `makeUser(db, over)` → rows.

- [ ] **Step 1: Tests:**
  - Two agencies, two clients each. Owner of A lists exactly A's 2 clients.
  - A client person of A1 lists only `[A1]`.
  - `assertClientAccess(ownerA, clientB1)` throws `AccessDenied`.
  - `assertClientAccess(personA1, clientA2)` throws `AccessDenied`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `feat: isolamento por agência e cliente`.

### Task 5: Host resolution and mailer

**Files:**
- Create: `src/server/host.ts`, `src/server/email/mailer.ts`, `src/server/email/templates.ts`, `tests/host.test.ts`, `tests/email.test.ts`

**Interfaces:**
- Produces:
  - `type HostKind = { kind: 'app' } | { kind: 'client'; slug: string } | { kind: 'unknown' }`
  - `parseHost(host: string, baseDomain: string): HostKind`. Strips the port and lowercases. `app.<base>` → app. A single label `x.<base>` → client `x`. Anything else, including the bare base and deeper subdomains, → unknown.
  - `interface Mailer { send(m: { to: string; subject: string; text: string; html: string }): Promise<void> }`
  - `class MemoryMailer implements Mailer { sent: Array<...> }`
  - `createMailer(env: Env): Mailer`. `log` → writes the message to the console; `smtp` → nodemailer.
  - `loginCodeEmail(p: { code: string; brandName: string }): { subject; text; html }`. Subject: `` `Seu código de acesso: ${code}` ``. The body says the code expires in 10 minutes.

- [ ] **Step 1: Tests:**
  - `parseHost('app.nexgrid.com.br', 'nexgrid.com.br')` → app.
  - `'VilaDaMadeira.nexgrid.com.br:443'` → client `viladamadeira`.
  - `'a.b.nexgrid.com.br'` → unknown. `'nexgrid.com.br'` → unknown.
  - `'vila.localhost:3000'` with base `localhost` → client `vila`.
  - `loginCodeEmail({code:'123456', brandName:'Vila da Madeira'})`: subject contains `123456`; text contains `10 minutos` and `Vila da Madeira`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `feat: endereço por host e envio de e-mail`.

### Task 6: Login codes

**Files:**
- Create: `src/server/auth/tokens.ts`, `src/server/auth/codes.ts`, `tests/codes.test.ts`

**Interfaces:**
- Produces:
  - `hashToken(value: string, secret: string): string` → HMAC-SHA256 hex.
  - `randomToken(): string` → 32 random bytes, base64url.
  - `issueLoginCode(db: Db, userId: string, secret: string, now?: Date): Promise<string>`. Returns a 6-digit code (`crypto.randomInt`, zero-padded). Stores only the hash, expiring in 10 min. Marks earlier unused codes of the user as used.
  - `verifyLoginCode(db: Db, userId: string, code: string, secret: string, now?: Date): Promise<'ok' | 'invalid' | 'expired' | 'too_many'>`. Increments `attempts` on a wrong code. Returns `too_many` once 5 attempts are reached, even for the right code. On `ok`, marks the code used.

- [ ] **Step 1: Tests:**
  - A fresh code verifies `ok` once, then `invalid`.
  - At +11 min → `expired`.
  - 5 wrong codes, then the right one → `too_many`.
  - Issue A, then issue B: A → `invalid`, B → `ok`.
  - The stored `code_hash` is not equal to the code.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `feat: códigos de acesso`.

### Task 7: Passwords, sessions and trusted devices

**Files:**
- Create: `src/server/auth/password.ts`, `src/server/auth/sessions.ts`, `tests/sessions.test.ts`

**Interfaces:**
- Produces:
  - `hashPassword(p: string): Promise<string>`, `verifyPassword(hash: string, p: string): Promise<boolean>` (argon2id).
  - `SESSION_RULES = { client: { idleDays: 30, maxDays: 90 }, agency: { idleHours: 12, maxDays: 7 } }`
  - `createSession(db, userId, meta: { ip: string; userAgent: string }, secret, now?): Promise<string>` → raw token for the cookie `ng_sessao`.
  - `getActorFromSession(db, token, secret, now?): Promise<Actor | null>`. Returns null if the session is expired, idle too long, or the user is not `active`. Otherwise refreshes `last_seen_at`.
  - `revokeSession(db, token, secret)`, `revokeUserSessions(db, userId)`.
  - `createTrustedDevice(db, userId, secret, now?): Promise<string>` → token for the cookie `ng_aparelho`, 30 days.
  - `isTrustedDevice(db, userId, token, secret, now?): Promise<boolean>`.

- [ ] **Step 1: Tests:**
  - `verifyPassword` is true for the right password and false for a wrong one.
  - A session gives an Actor with the right role and clientId.
  - An agency session idle for 13 h → null. A client session idle for 29 days → Actor.
  - Set the user status to `removed` → null.
  - After `revokeUserSessions` → null.
  - A trusted device is true at day 29 and false at day 31, and false for another user.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `feat: sessões e aparelhos confiáveis`.

### Task 8: Lockout and access log

**Files:**
- Create: `src/server/auth/limits.ts`, `tests/limits.test.ts`

**Interfaces:**
- Produces:
  - `logAccess(db, e: { agencyId?: string; userId?: string; email: string; event: AccessEvent; ip: string; userAgent: string }, now?): Promise<void>`
  - `LIMITS = { perEmail: { failures: 8, minutes: 15 }, perIp: { failures: 30, minutes: 15 } }`
  - `isBlocked(db, p: { email: string; ip: string }, now?): Promise<boolean>`. Counts `login_fail` events in the window.

- [ ] **Step 1: Tests:**
  - 8 failures for one email → blocked; after 16 min → not blocked.
  - 30 failures from one IP across 30 different emails → blocked for a 31st email from that IP; a different IP is not blocked.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `feat: bloqueio por tentativas e registro de acessos`.

### Task 9: Login flows

**Files:**
- Create: `src/server/auth/login.ts`, `tests/login.test.ts`

**Interfaces:**
- Consumes: Tasks 3–8.
- Produces (every function takes `ctx: { db: Db; mailer: Mailer; secret: string; ip: string; userAgent: string; now?: Date }`):
  - `startClientLogin(ctx, slug: string, email: string): Promise<{ status: 'code_sent' | 'blocked'; pendingUserId?: string }>`. Finds an active `client` user of that client by normalized email. If found: issues a code, emails it with the client name as `brandName`, and logs `code_sent`. If not found: logs `login_fail` and returns `code_sent` with no id. If blocked: logs `locked` and returns `blocked`.
  - `startAgencyLogin(ctx, email: string, password: string, deviceToken?: string): Promise<{ status: 'code_sent' | 'logged_in' | 'invalid' | 'blocked'; pendingUserId?: string; sessionToken?: string }>`. Checks the password of an active owner/staff user. On a trusted device it goes straight to `logged_in`. Otherwise it issues and emails a code with `brandName: 'NexGrid'`. A wrong email or password → `invalid`, with the same response either way.
  - `finishLogin(ctx, pendingUserId: string, code: string, remember: boolean): Promise<{ status: 'ok' | 'invalid' | 'expired' | 'too_many' | 'blocked'; sessionToken?: string; deviceToken?: string }>`. Logs `login_ok` or `login_fail`.
  - `logout(ctx, sessionToken: string)`. Logs `logout`.

- [ ] **Step 1: Tests** (MemoryMailer):
  - Client happy path: `startClientLogin('vila', ' Ana@X.com')` → `code_sent`, 1 email to `ana@x.com`. `finishLogin` with the code from the email body → `ok` with a session.
  - Ana from client `vila` trying slug `outro` → `code_sent`, no email sent, no `pendingUserId`.
  - Unknown email → same response shape, no email.
  - Agency: right password, no device → `code_sent`. Wrong password → `invalid`. Unknown email → `invalid`.
  - `remember: true` returns a deviceToken. The next `startAgencyLogin` with it → `logged_in` and no email.
  - A removed user → behaves like an unknown email.
  - After 8 failures → `blocked`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `feat: fluxos de login`.

### Task 10: Pages, middleware and seed script

**Files:**
- Create:
  - `src/middleware.ts`
  - `src/server/request.ts`
  - `src/app/(painel)/...`
  - `src/app/(cliente)/...`
  - `src/app/entrar/page.tsx`
  - `src/app/entrar/codigo/page.tsx`
  - `src/app/entrar/actions.ts`
  - `src/app/api/saude/route.ts`
  - `scripts/criar-agencia.ts`
  - `scripts/criar-pessoa-cliente.ts`

**Interfaces:**
- Consumes: Tasks 4, 5, 7, 9.
- Produces:
  - Middleware: sets request header `x-ng-host` = JSON of `parseHost`. An unknown host → 404. Paths other than `/entrar*` and `/api/saude` with no `ng_sessao` cookie → redirect to `/entrar`.
  - `getRequestContext(): Promise<{ host: HostKind; actor: Actor | null; ip: string; userAgent: string }>`. Reads headers and cookies, and calls `getActorFromSession`. An actor whose host does not match (a client person on `app.`, staff on a client host, a client person on another slug) → null.
  - `/entrar` renders by host:
    - app → "Entrar no NexGrid": email + senha.
    - client → the client name, then email only.
  - `/entrar/codigo`: 6-digit field and a "Lembrar este aparelho por 30 dias" checkbox. The pending user id goes in a signed, short-lived cookie `ng_pendente` (10 min), never in the URL.
  - Painel home (`app.`): agency name, `listClients` names, "Sair".
  - Client home: client name, "Sair". Posts come in Plan 3.
  - `GET /api/saude` → `{ ok: true }` after `select 1`.
  - Scripts:
    - `npm run criar-agencia -- --nome "..." --slug ... --email ...` asks for the owner password in the terminal (hidden input) and creates the agency and the owner.
    - `npm run criar-pessoa-cliente -- --agencia ... --cliente-nome ... --cliente-slug ... --email ... --nome ...` creates the client if missing, then the person.
- [ ] **Step 1:** Implement. Pages use plain Tailwind and a neutral layout; real design comes in Plan 2.
- [ ] **Step 2: Manual check** with `npm run dev`, `MAIL_TRANSPORT=log`, and a local Postgres or PGlite file DB:
  - Create an agency and a client `vila`.
  - At `http://app.localhost:3000` log in with password + code (from the console). The home lists `vila`.
  - At `http://vila.localhost:3000` log in as the client person. The home shows the client name.
  - At `http://outro.localhost:3000` with the Vila person's cookie → redirected to `/entrar`.
- [ ] **Step 3:** `npm test` and `npm run build` pass. Commit `feat: telas de login e painel inicial`.

### Task 11: Deploy to Coolify

**Files:**
- Create: `Dockerfile` (Next standalone output, `node:24-alpine`; runs `drizzle-kit migrate` before `node server.js`), `next.config.ts` (`output: 'standalone'`), `docs/operacao.md`

**Steps:**
- [ ] **Step 1:** Build the image logic. `docs/operacao.md` documents:
  - every env var;
  - how to run the seed scripts in the Coolify terminal;
  - how to add a client subdomain in Coolify.
- [ ] **Step 2 (Gledson):** creates the private GitHub repo `nexgrid` and pushes, with Claude giving the commands. Gledson connects GitHub to Coolify (GitHub App) in his own browser session.
- [ ] **Step 3:** In Coolify, project "NexGrid":
  - PostgreSQL 17 resource, internal only.
  - Application from the repo, Dockerfile build, port 3000.
  - Env vars set in Coolify, with `AUTH_SECRET` generated there and never pasted in chat.
  - `MAIL_TRANSPORT=log` until Plan 4.
  - Health check `/api/saude`.
- [ ] **Step 4 (with Gledson's OK):** DNS on Hostinger: `A app.nexgrid.com.br → 31.97.25.122`. Coolify domain `https://app.nexgrid.com.br`.
- [ ] **Step 5: Verify:**
  - `curl https://app.nexgrid.com.br/api/saude` → `{"ok":true}` with a valid certificate.
  - Gledson runs `criar-agencia` in the Coolify terminal and logs in. The code is read from the app logs, because email arrives in Plan 4.
- [ ] **Step 6:** Commit `chore: publicação no Coolify`.
