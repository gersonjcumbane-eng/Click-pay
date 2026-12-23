import { and, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { companies, tenantRecords, users } from './schema.ts';

export async function getOrCreateSqlUser(input: {
  uid: string;
  email: string;
  role?: 'SUPER_ADMIN_PAYROLL' | 'CLIENTE_EMPRESA';
  companyId?: string | null;
}) {
  try {
    const emailNorm = input.email.toLowerCase().trim();
    const result = await db
      .insert(users)
      .values({
        uid: input.uid,
        email: emailNorm,
        role: input.role ?? 'CLIENTE_EMPRESA',
        companyId: input.companyId ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: emailNorm,
          ...(input.role ? { role: input.role } : {}),
          ...(input.companyId !== undefined ? { companyId: input.companyId } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertSqlCompany(input: {
  id: string;
  nome: string;
  nuit?: string;
  email?: string;
  telefone?: string;
  endereco?: string;
  subscriptionPlan?: string;
  subscriptionStatus?: string;
  feeBase?: number;
  ownerUserId?: number | null;
}) {
  try {
    const result = await db
      .insert(companies)
      .values({
        id: input.id,
        nome: input.nome,
        nuit: input.nuit ?? '',
        email: (input.email ?? '').toLowerCase().trim(),
        telefone: input.telefone ?? '',
        endereco: input.endereco ?? '',
        subscriptionPlan: input.subscriptionPlan ?? 'Starter',
        subscriptionStatus: input.subscriptionStatus ?? 'ativo',
        feeBase: Math.max(0, Math.round(Number(input.feeBase ?? 0))),
        ownerUserId: input.ownerUserId ?? null,
      })
      .onConflictDoUpdate({
        target: companies.id,
        set: {
          nome: input.nome,
          nuit: input.nuit ?? '',
          email: (input.email ?? '').toLowerCase().trim(),
          telefone: input.telefone ?? '',
          endereco: input.endereco ?? '',
          subscriptionPlan: input.subscriptionPlan ?? 'Starter',
          subscriptionStatus: input.subscriptionStatus ?? 'ativo',
          feeBase: Math.max(0, Math.round(Number(input.feeBase ?? 0))),
          ...(input.ownerUserId !== undefined ? { ownerUserId: input.ownerUserId } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database company upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getSqlCompanyById(companyId: string) {
  try {
    const rows = await db
      .select()
      .from(companies)
      .where(eq(companies.id, companyId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database company lookup failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listSqlCompaniesForFounder() {
  try {
    return await db.select().from(companies);
  } catch (error) {
    console.error('Database company list failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listSqlCompaniesForEmailOrUid(uid: string, email: string) {
  try {
    const ownedByUser = await db
      .select({ company: companies })
      .from(companies)
      .innerJoin(users, eq(companies.ownerUserId, users.id))
      .where(eq(users.uid, uid));

    const emailNorm = email.toLowerCase().trim();
    const byEmail = emailNorm
      ? await db.select().from(companies).where(eq(companies.email, emailNorm))
      : [];

    const byId = new Map<string, (typeof companies)['$inferSelect']>();
    for (const row of ownedByUser) {
      byId.set(row.company.id, row.company);
    }
    for (const c of byEmail) {
      byId.set(c.id, c);
    }
    return Array.from(byId.values());
  } catch (error) {
    console.error('Database user companies query failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listSqlTenantRecords(companyId: string, subcollection?: string) {
  try {
    const conditions = subcollection
      ? and(eq(tenantRecords.companyId, companyId), eq(tenantRecords.subcollection, subcollection))
      : eq(tenantRecords.companyId, companyId);

    return await db.select().from(tenantRecords).where(conditions);
  } catch (error) {
    console.error('Database tenant records query failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertSqlTenantRecord(input: {
  companyId: string;
  subcollection: string;
  recordId: string;
  recordType: string;
  payloadJson: Record<string, unknown>;
  updatedBy: string;
}) {
  try {
    const result = await db
      .insert(tenantRecords)
      .values({
        companyId: input.companyId,
        subcollection: input.subcollection,
        recordId: input.recordId,
        recordType: input.recordType,
        payloadJson: input.payloadJson,
        updatedBy: input.updatedBy,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [tenantRecords.companyId, tenantRecords.subcollection, tenantRecords.recordId],
        set: {
          recordType: input.recordType,
          payloadJson: input.payloadJson,
          updatedBy: input.updatedBy,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database tenant record upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteSqlTenantRecord(
  companyId: string,
  subcollection: string,
  recordId: string,
) {
  try {
    const result = await db
      .delete(tenantRecords)
      .where(
        and(
          eq(tenantRecords.companyId, companyId),
          eq(tenantRecords.subcollection, subcollection),
          eq(tenantRecords.recordId, recordId),
        ),
      )
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Database tenant record delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteSqlCompany(companyId: string, email?: string) {
  try {
    const safeId = String(companyId || '').trim();
    if (!safeId || safeId === 'cli_founders') {
      return { deletedCompanies: 0 };
    }

    const emailNorm = String(email || '').toLowerCase().trim();
    const isFounder =
      emailNorm === 'gersonjcumbane@gmail.com' ||
      emailNorm === 'click@payrolltech.co.mz';

    // Clear dangling companyId references on users before removing company
    await db
      .update(users)
      .set({ companyId: null, updatedAt: new Date() })
      .where(eq(users.companyId, safeId));

    // Deleting from companies cascades to tenant_records via FK onDelete: 'cascade'
    const deletedById = await db
      .delete(companies)
      .where(eq(companies.id, safeId))
      .returning({ id: companies.id });

    let deletedCount = deletedById.length;

    if (emailNorm && !isFounder) {
      const deletedByEmail = await db
        .delete(companies)
        .where(eq(companies.email, emailNorm))
        .returning({ id: companies.id });
      for (const row of deletedByEmail) {
        if (row.id !== safeId) {
          await db
            .update(users)
            .set({ companyId: null, updatedAt: new Date() })
            .where(eq(users.companyId, row.id));
          deletedCount += 1;
        }
      }
    }

    return { deletedCompanies: deletedCount };
  } catch (error) {
    console.error('Database company delete failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

