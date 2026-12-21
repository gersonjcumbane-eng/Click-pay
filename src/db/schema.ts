import { relations } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('CLIENTE_EMPRESA'),
  companyId: text('company_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const companies = pgTable('companies', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(),
  nuit: text('nuit').notNull().default(''),
  email: text('email').notNull().default(''),
  telefone: text('telefone').notNull().default(''),
  endereco: text('endereco').notNull().default(''),
  subscriptionPlan: text('subscription_plan').notNull().default('Starter'),
  subscriptionStatus: text('subscription_status').notNull().default('ativo'),
  feeBase: integer('fee_base').notNull().default(0),
  ownerUserId: integer('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tenantRecords = pgTable(
  'tenant_records',
  {
    id: serial('id').primaryKey(),
    companyId: text('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    subcollection: text('subcollection').notNull(),
    recordId: text('record_id').notNull(),
    recordType: text('record_type').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
    updatedBy: text('updated_by').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('tenant_records_company_sub_rec_uidx').on(
      table.companyId,
      table.subcollection,
      table.recordId,
    ),
    index('tenant_records_company_sub_idx').on(table.companyId, table.subcollection),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  companies: many(companies),
}));

export const companiesRelations = relations(companies, ({ one, many }) => ({
  owner: one(users, {
    fields: [companies.ownerUserId],
    references: [users.id],
  }),
  records: many(tenantRecords),
}));

export const tenantRecordsRelations = relations(tenantRecords, ({ one }) => ({
  company: one(companies, {
    fields: [tenantRecords.companyId],
    references: [companies.id],
  }),
}));
