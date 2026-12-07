import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['owner', 'staff', 'client']);
export const userStatus = pgEnum('user_status', ['active', 'removed']);
export const accessEvent = pgEnum('access_event', [
  'code_sent',
  'login_ok',
  'login_fail',
  'locked',
  'logout',
]);

export type AccessEvent = (typeof accessEvent.enumValues)[number];

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const tstz = (name: string) => timestamp(name, { withTimezone: true });

export const agencies = pgTable('agencies', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: createdAt(),
});

export const clients = pgTable('clients', {
  id: id(),
  agencyId: uuid('agency_id')
    .notNull()
    .references(() => agencies.id),
  name: text('name').notNull(),
  // Único globalmente: é o subdomínio da página do cliente.
  slug: text('slug').notNull().unique(),
  createdAt: createdAt(),
});

export const users = pgTable(
  'users',
  {
    id: id(),
    agencyId: uuid('agency_id')
      .notNull()
      .references(() => agencies.id),
    clientId: uuid('client_id').references(() => clients.id),
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: userRole('role').notNull(),
    passwordHash: text('password_hash'),
    status: userStatus('status').notNull().default('active'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('users_agency_client_email_unique')
      .on(t.agencyId, t.clientId, t.email)
      .nullsNotDistinct(),
    check(
      'users_role_client_check',
      sql`(${t.role} = 'client') = (${t.clientId} is not null)`,
    ),
  ],
);

export const loginCodes = pgTable(
  'login_codes',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    codeHash: text('code_hash').notNull(),
    expiresAt: tstz('expires_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: tstz('used_at'),
    createdAt: createdAt(),
  },
  (t) => [index('login_codes_user_id_idx').on(t.userId)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    expiresAt: tstz('expires_at').notNull(),
    lastSeenAt: tstz('last_seen_at').notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);

export const trustedDevices = pgTable(
  'trusted_devices',
  {
    id: id(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    expiresAt: tstz('expires_at').notNull(),
  },
  (t) => [index('trusted_devices_user_id_idx').on(t.userId)],
);

export const accessLog = pgTable(
  'access_log',
  {
    id: id(),
    agencyId: uuid('agency_id'),
    userId: uuid('user_id'),
    email: text('email').notNull(),
    event: accessEvent('event').notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (t) => [
    index('access_log_email_created_at_idx').on(t.email, t.createdAt),
    index('access_log_ip_created_at_idx').on(t.ip, t.createdAt),
  ],
);

export type AgencyRow = typeof agencies.$inferSelect;
export type ClientRow = typeof clients.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type LoginCodeRow = typeof loginCodes.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type TrustedDeviceRow = typeof trustedDevices.$inferSelect;
export type AccessLogRow = typeof accessLog.$inferSelect;
