/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Camada de Persistência Durável Multi-Tenant em Cloud Firestore (/companies/{companyId}/...)
 * Garante hidratação real entre instâncias serverless (Vercel) e confirmação síncrona
 * antes de responder HTTP 200/201 ao cliente.
 */

import crypto from 'node:crypto';
import type { Request } from 'express';

export type TenantSubcollection =
  | 'employees'
  | 'contratos'
  | 'terceiros'
  | 'artigos'
  | 'vendas'
  | 'compras'
  | 'caixa'
  | 'payment_logs'
  | 'vales'
  | 'crm_records'
  | 'accounting_records'
  | 'treasury_records'
  | 'settings';

export type TenantRecordType =
  | 'employee'
  | 'contrato'
  | 'terceiro'
  | 'artigo'
  | 'venda'
  | 'compra'
  | 'caixa'
  | 'payment_log'
  | 'vale'
  | 'lead'
  | 'proposta'
  | 'contrato_comercial'
  | 'centro_custo'
  | 'lancamento'
  | 'ativo'
  | 'extrato'
  | 'obrigacao'
  | 'fecho'
  | 'orcamento'
  | 'wallet'
  | 'bank_accounts'
  | 'historico'
  | 'retainer'
  | 'alert'
  | 'audit_log'
  | 'client_doc'
  | 'fiscal_config'
  | 'company_ext';

export interface FirebaseRuntimeConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

export interface TenantWriteOp {
  subcollection: TenantSubcollection;
  id: string;
  recordType: TenantRecordType;
  data: unknown;
}

export interface TenantDeleteOp {
  subcollection: TenantSubcollection;
  id: string;
}

export interface PersistResult {
  ok: boolean;
  statusCode: number;
  error?: string;
  code?: string;
  persistedCount?: number;
}

export interface HydratedTenantPayload {
  ok: boolean;
  fromFirestore: boolean;
  statusCode?: number;
  error?: string;
  failedSubcollection?: TenantSubcollection;
  tokenEmail?: string;
  tokenEmailVerified?: boolean;
  tokenAud?: string;
  tokenIss?: string;
  tokenProvider?: string;
  companyProfile?: Record<string, any> | null;
  employees?: any[];
  contratos?: any[];
  paymentLogs?: any[];
  vales?: any[];
  terceiros?: any[];
  artigos?: any[];
  vendas?: any[];
  compras?: any[];
  caixa?: any[];
  leads?: any[];
  propostas?: any[];
  contratosComerciais?: any[];
  centrosCusto?: any[];
  lancamentos?: any[];
  ativos?: any[];
  extratosBancarios?: any[];
  obrigacoesFiscais?: any[];
  periodosFechados?: any[];
  orcamentos?: any[];
  walletSaldo?: number;
  bankAccounts?: any[];
  historico?: any[];
  retainerBilling?: Record<string, any>;
  alerts?: any[];
  auditLogs?: any[];
  clientDocuments?: any[];
  configFiscal?: Record<string, any>;
  companyExt?: Record<string, any>;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_PAYLOAD_BYTES = 780_000;

export const ALL_TENANT_SUBCOLLECTIONS: TenantSubcollection[] = [
  'employees',
  'contratos',
  'terceiros',
  'artigos',
  'vendas',
  'compras',
  'caixa',
  'payment_logs',
  'vales',
  'crm_records',
  'accounting_records',
  'treasury_records',
  'settings'
];

// Mutex global por processo para isolar mutações sobre stores partilhados em src/db_tax.ts
let globalStoreLockTail: Promise<void> = Promise.resolve();

export async function runWithGlobalStoreLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const prev = globalStoreLockTail;
  let release!: () => void;
  globalStoreLockTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export function sanitizeFirestoreDocId(rawId: unknown, fallbackPrefix = 'rec'): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) {
    return `${fallbackPrefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  }
  if (cleaned.length <= 128) return cleaned;
  const hash = crypto.createHash('sha256').update(cleaned).digest('hex').slice(0, 12);
  return `${cleaned.slice(0, 115)}_${hash}`;
}

export function extractFirebaseIdTokenFromRequest(req: Request): string {
  const headerToken = String(req.headers['x-firebase-id-token'] || '').trim();
  if (headerToken.length >= 20) return headerToken;
  const bodyToken = String((req.body as any)?.firebaseIdToken || '').trim();
  if (bodyToken.length >= 20) return bodyToken;
  return '';
}

export interface DecodedFirebaseTokenClaims {
  email?: string;
  emailVerified?: boolean;
  sub?: string;
  aud?: string;
  iss?: string;
  signInProvider?: string;
  exp?: number;
}

/**
 * Descortina claims de um JWT apenas para diagnóstico/prevenção de token trocado.
 * Nunca usar para conceder autorização (a verificação criptográfica é sempre feita pelo Firestore/Firebase).
 */
export function decodeFirebaseTokenClaimsUnsafe(token?: string | null): DecodedFirebaseTokenClaims {
  const clean = String(token || '').trim();
  const parts = clean.split('.');
  if (parts.length !== 3 || !parts[1]) return {};
  try {
    const json = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return {
      email: typeof json?.email === 'string' ? json.email.toLowerCase().trim() : undefined,
      emailVerified: json?.email_verified === true,
      sub: typeof json?.sub === 'string' ? json.sub : typeof json?.user_id === 'string' ? json.user_id : undefined,
      aud: typeof json?.aud === 'string' ? json.aud : undefined,
      iss: typeof json?.iss === 'string' ? json.iss : undefined,
      signInProvider: typeof json?.firebase?.sign_in_provider === 'string' ? json.firebase.sign_in_provider : undefined,
      exp: typeof json?.exp === 'number' ? json.exp : undefined
    };
  } catch {
    return {};
  }
}

function getBaseDocumentsUrl(cfg: FirebaseRuntimeConfig): string {
  const dbId = cfg.firestoreDatabaseId || 'ai-studio-payrolltechmz-673532dd-d855-41df-b5e3-8559e94940a5';
  return `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${dbId}/documents`;
}

async function fetchWithTimeoutLocal(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<globalThis.Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {})
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Cache de access token OAuth2 caso o ambiente possua Service Account (opcional)
let cachedServiceAccountToken: { token: string; expMs: number } | null = null;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getServiceAccountAccessToken(): Promise<string> {
  const nowMs = Date.now();
  if (cachedServiceAccountToken && cachedServiceAccountToken.expMs - 60_000 > nowMs) {
    return cachedServiceAccountToken.token;
  }

  let clientEmail = String(process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  let privateKey = String(process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  const saJson = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();

  if ((!clientEmail || !privateKey) && saJson) {
    try {
      const parsed = JSON.parse(saJson);
      clientEmail = String(parsed.client_email || clientEmail).trim();
      privateKey = String(parsed.private_key || privateKey).replace(/\\n/g, '\n').trim();
    } catch {
      return '';
    }
  }

  if (!clientEmail || !privateKey) return '';

  try {
    const iat = Math.floor(nowMs / 1000);
    const exp = iat + 3600;
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        iss: clientEmail,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: 'https://oauth2.googleapis.com/token',
        iat,
        exp
      })
    );
    const signingInput = `${header}.${payload}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    const sig = signer.sign(privateKey);
    const assertion = `${signingInput}.${base64UrlEncode(sig)}`;

    const res = await fetchWithTimeoutLocal('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion
      }).toString()
    });
    if (!res.ok) return '';
    const data: any = await res.json().catch(() => ({}));
    const token = typeof data?.access_token === 'string' ? data.access_token : '';
    const expiresInSec = Number(data?.expires_in || 3600);
    if (!token) return '';
    cachedServiceAccountToken = { token, expMs: nowMs + expiresInSec * 1000 };
    return token;
  } catch {
    return '';
  }
}

async function resolveFirestoreBearerToken(explicitToken?: string): Promise<string> {
  const cleanExplicit = String(explicitToken || '').trim();
  if (cleanExplicit.length >= 20) return cleanExplicit;
  return await getServiceAccountAccessToken();
}

function parseEnvelopeDocument(doc: any): { id: string; recordType: string; updatedAt: string; payload: any } | null {
  const fields = doc?.fields;
  if (!fields) return null;
  const id = typeof fields.id?.stringValue === 'string' ? fields.id.stringValue : '';
  const recordType = typeof fields.recordType?.stringValue === 'string' ? fields.recordType.stringValue : '';
  const updatedAt = typeof fields.updatedAt?.stringValue === 'string' ? fields.updatedAt.stringValue : '';
  const payloadJson = typeof fields.payloadJson?.stringValue === 'string' ? fields.payloadJson.stringValue : '';
  if (!id || !payloadJson) return null;
  try {
    const payload = JSON.parse(payloadJson);
    return { id, recordType, updatedAt, payload };
  } catch {
    return null;
  }
}

async function listSubcollectionEnvelopes(
  cfg: FirebaseRuntimeConfig,
  bearerToken: string,
  companyId: string,
  subcollection: TenantSubcollection
): Promise<{ ok: boolean; statusCode: number; error?: string; items: Array<{ id: string; recordType: string; updatedAt: string; payload: any }> }> {
  const safeCompId = sanitizeFirestoreDocId(companyId, 'cli');
  const queryUrl = `${getBaseDocumentsUrl(cfg)}/companies/${encodeURIComponent(safeCompId)}:runQuery`;
  const items: Array<{ id: string; recordType: string; updatedAt: string; payload: any }> = [];
  const PAGE_SIZE = 300;
  let lastDocName = '';

  for (let page = 0; page < 20; page += 1) {
    const structuredQuery: Record<string, any> = {
      from: [{ collectionId: subcollection }],
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      limit: PAGE_SIZE
    };
    if (lastDocName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: lastDocName }],
        before: false
      };
    }

    const res = await fetchWithTimeoutLocal(queryUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`
      },
      body: JSON.stringify({ structuredQuery })
    });

    if (res.status === 404) {
      return { ok: true, statusCode: 200, items };
    }
    if (!res.ok) {
      const errBody: any = await res.json().catch(() => ({}));
      const firstArrErr = Array.isArray(errBody) ? errBody.find((r: any) => r?.error)?.error : undefined;
      const errObj = errBody?.error || firstArrErr;
      const msg = errObj?.message || `Firestore HTTP ${res.status}`;
      return { ok: false, statusCode: res.status, error: msg, items: [] };
    }

    const data: any = await res.json().catch(() => []);
    const rows = Array.isArray(data) ? data : [];
    const inlineErr = rows.find((r: any) => r?.error)?.error;
    if (inlineErr) {
      const sc = typeof inlineErr.code === 'number' ? inlineErr.code : 503;
      return {
        ok: false,
        statusCode: sc,
        error: inlineErr.message || `Firestore HTTP ${sc}`,
        items: []
      };
    }

    let pageDocCount = 0;
    let pageLastDocName = '';
    for (const row of rows) {
      const doc = row?.document;
      if (!doc) continue;
      pageDocCount += 1;
      if (typeof doc.name === 'string' && doc.name) {
        pageLastDocName = doc.name;
      }
      const parsed = parseEnvelopeDocument(doc);
      if (parsed) items.push(parsed);
    }

    if (pageDocCount >= PAGE_SIZE && pageLastDocName && pageLastDocName !== lastDocName) {
      lastDocName = pageLastDocName;
    } else {
      break;
    }
  }

  return { ok: true, statusCode: 200, items };
}

async function fetchCompanyProfileDoc(
  cfg: FirebaseRuntimeConfig,
  bearerToken: string,
  companyId: string
): Promise<Record<string, any> | null> {
  const safeCompId = sanitizeFirestoreDocId(companyId, 'cli');
  const url = `${getBaseDocumentsUrl(cfg)}/companies/${encodeURIComponent(safeCompId)}`;
  try {
    const res = await fetchWithTimeoutLocal(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${bearerToken}` }
    });
    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    const f = data?.fields;
    if (!f) return null;
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries<any>(f)) {
      if (v && typeof v.stringValue === 'string') out[k] = v.stringValue;
    }
    return out;
  } catch {
    return null;
  }
}

// Cache leve por instância (invalidado imediatamente a cada escrita ou após 800ms), indexado por subcoleção e sessão
const lastHydratedAtByKey = new Map<string, number>();
const inFlightHydrationByKey = new Map<string, Promise<HydratedTenantPayload>>();

function tokenFingerprint(token: string): string {
  if (!token) return 'none';
  return crypto.createHash('sha256').update(token).digest('hex').slice(0, 12);
}

export function invalidateCompanyHydrationCache(companyId: string): void {
  const safeId = sanitizeFirestoreDocId(companyId, 'cli');
  const prefixes = [`${safeId}::`, `${companyId}::`];
  for (const key of Array.from(lastHydratedAtByKey.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      lastHydratedAtByKey.delete(key);
    }
  }
}

export function shouldHydrateCompanyNow(
  companyId: string,
  ttlMs = 800,
  subcollections: TenantSubcollection[] = ALL_TENANT_SUBCOLLECTIONS
): boolean {
  const safeId = sanitizeFirestoreDocId(companyId, 'cli');
  const now = Date.now();
  return subcollections.some((sub) => {
    const last = lastHydratedAtByKey.get(`${safeId}::${sub}`) || 0;
    return now - last > ttlMs;
  });
}

export async function fetchCompanyDataFromFirestore(
  cfg: FirebaseRuntimeConfig,
  companyId: string,
  explicitToken?: string,
  subcollections: TenantSubcollection[] = ALL_TENANT_SUBCOLLECTIONS,
  forceRefresh = false
): Promise<HydratedTenantPayload> {
  if (!cfg?.projectId || !companyId || companyId === 'cli_unauthenticated_isolated') {
    return { ok: true, fromFirestore: false };
  }

  const bearer = await resolveFirestoreBearerToken(explicitToken);
  if (!bearer) {
    return {
      ok: false,
      fromFirestore: false,
      statusCode: 401,
      error: 'Token Firebase ausente para hidratar dados da empresa.'
    };
  }

  const claims = decodeFirebaseTokenClaimsUnsafe(bearer);
  const safeCompId = sanitizeFirestoreDocId(companyId, 'cli');
  const subKey = [...subcollections].sort().join(',');
  const flightKey = `${safeCompId}::${tokenFingerprint(bearer)}::${subKey}`;
  const existingFlight = !forceRefresh ? inFlightHydrationByKey.get(flightKey) : undefined;
  if (existingFlight) {
    return existingFlight;
  }

  const task = (async (): Promise<HydratedTenantPayload> => {
    try {
      const [profileDoc, ...subResults] = await Promise.all([
        fetchCompanyProfileDoc(cfg, bearer, safeCompId),
        ...subcollections.map((sub) => listSubcollectionEnvelopes(cfg, bearer, safeCompId, sub))
      ]);

      const firstErrorIdx = subResults.findIndex((r) => !r.ok);
      if (firstErrorIdx !== -1) {
        const firstError = subResults[firstErrorIdx];
        const sc = firstError.statusCode === 401 || firstError.statusCode === 403 ? firstError.statusCode : 503;
        return {
          ok: false,
          fromFirestore: false,
          statusCode: sc,
          failedSubcollection: subcollections[firstErrorIdx],
          tokenEmail: claims.email,
          tokenEmailVerified: claims.emailVerified,
          tokenAud: claims.aud,
          tokenIss: claims.iss,
          tokenProvider: claims.signInProvider,
          error: firstError.error || 'Erro ao ler dados do Firestore.'
        };
      }

      const bySub = new Map<TenantSubcollection, Array<{ id: string; recordType: string; updatedAt: string; payload: any }>>();
      subcollections.forEach((sub, idx) => {
        bySub.set(sub, subResults[idx].items);
      });

      const payload: HydratedTenantPayload = {
        ok: true,
        fromFirestore: true,
        companyProfile: profileDoc
      };

      if (bySub.has('employees')) {
        payload.employees = bySub.get('employees')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('contratos')) {
        payload.contratos = bySub.get('contratos')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('terceiros')) {
        payload.terceiros = bySub.get('terceiros')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('artigos')) {
        payload.artigos = bySub.get('artigos')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('vendas')) {
        payload.vendas = bySub.get('vendas')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('compras')) {
        payload.compras = bySub.get('compras')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('caixa')) {
        payload.caixa = bySub.get('caixa')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('payment_logs')) {
        payload.paymentLogs = bySub.get('payment_logs')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('vales')) {
        payload.vales = bySub.get('vales')!.map((x) => x.payload).filter(Boolean);
      }
      if (bySub.has('crm_records')) {
        const crm = bySub.get('crm_records')!;
        payload.leads = crm.filter((x) => x.recordType === 'lead').map((x) => x.payload);
        payload.propostas = crm.filter((x) => x.recordType === 'proposta').map((x) => x.payload);
        payload.contratosComerciais = crm.filter((x) => x.recordType === 'contrato_comercial').map((x) => x.payload);
      }
      if (bySub.has('accounting_records')) {
        const acc = bySub.get('accounting_records')!;
        payload.centrosCusto = acc.filter((x) => x.recordType === 'centro_custo').map((x) => x.payload);
        payload.lancamentos = acc.filter((x) => x.recordType === 'lancamento').map((x) => x.payload);
        payload.ativos = acc.filter((x) => x.recordType === 'ativo').map((x) => x.payload);
        payload.extratosBancarios = acc.filter((x) => x.recordType === 'extrato').map((x) => x.payload);
        payload.obrigacoesFiscais = acc.filter((x) => x.recordType === 'obrigacao').map((x) => x.payload);
        payload.periodosFechados = acc.filter((x) => x.recordType === 'fecho').map((x) => x.payload);
        payload.orcamentos = acc.filter((x) => x.recordType === 'orcamento').map((x) => x.payload);
      }
      if (bySub.has('treasury_records')) {
        const tr = bySub.get('treasury_records')!;
        const walletRec = tr.find((x) => x.recordType === 'wallet');
        if (walletRec && typeof walletRec.payload?.saldo === 'number') {
          payload.walletSaldo = walletRec.payload.saldo;
        }
        const banksRec = tr.find((x) => x.recordType === 'bank_accounts');
        if (banksRec && Array.isArray(banksRec.payload)) {
          payload.bankAccounts = banksRec.payload;
        }
        const histRec = tr.find((x) => x.recordType === 'historico');
        if (histRec && Array.isArray(histRec.payload)) {
          payload.historico = histRec.payload;
        }
        const retRec = tr.find((x) => x.recordType === 'retainer');
        if (retRec && retRec.payload) {
          payload.retainerBilling = retRec.payload;
        }
        payload.alerts = tr.filter((x) => x.recordType === 'alert').map((x) => x.payload);
        payload.auditLogs = tr.filter((x) => x.recordType === 'audit_log').map((x) => x.payload);
        payload.clientDocuments = tr.filter((x) => x.recordType === 'client_doc').map((x) => x.payload);
      }
      if (bySub.has('settings')) {
        const st = bySub.get('settings')!;
        const fiscalRec = st.find((x) => x.recordType === 'fiscal_config');
        if (fiscalRec?.payload) payload.configFiscal = fiscalRec.payload;
        const extRec = st.find((x) => x.recordType === 'company_ext');
        if (extRec?.payload) payload.companyExt = extRec.payload;
      }

      const now = Date.now();
      for (const sub of subcollections) {
        lastHydratedAtByKey.set(`${safeCompId}::${sub}`, now);
      }
      return payload;
    } catch (err: any) {
      return {
        ok: false,
        fromFirestore: false,
        error: err?.message || 'Falha ao comunicar com Firestore.'
      };
    } finally {
      inFlightHydrationByKey.delete(flightKey);
    }
  })();

  inFlightHydrationByKey.set(flightKey, task);
  return task;
}

export async function commitTenantFirestoreChanges(params: {
  cfg: FirebaseRuntimeConfig;
  companyId: string;
  actorEmail: string;
  explicitToken?: string;
  upserts?: TenantWriteOp[];
  deletes?: TenantDeleteOp[];
  companyProfilePatch?: {
    nome: string;
    nuit: string;
    email?: string;
    plano?: string;
    status?: string;
    endereco?: string;
    pais?: string;
    provincia?: string;
    distrito?: string;
    regime_iva?: string;
    sector_negocio?: string;
    tamanho_empresa?: string;
    regime_fiscal_pme?: string;
    nuel?: string;
    telefone?: string;
    logo?: string;
  } | null;
}): Promise<PersistResult> {
  const { cfg, companyId, actorEmail, explicitToken, upserts = [], deletes = [], companyProfilePatch } = params;

  if (!cfg?.projectId || !companyId || companyId === 'cli_unauthenticated_isolated') {
    return {
      ok: false,
      statusCode: 401,
      code: 'UNAUTHENTICATED_TENANT',
      error: 'Sessão de empresa inválida para gravação na base de dados.'
    };
  }

  const bearer = await resolveFirestoreBearerToken(explicitToken);
  if (!bearer) {
    return {
      ok: false,
      statusCode: 401,
      code: 'FIREBASE_TOKEN_MISSING',
      error: 'Sessão Firebase expirada ou ausente. Inicie sessão novamente para gravar na base de dados.'
    };
  }

  const safeCompId = sanitizeFirestoreDocId(companyId, 'cli');
  const nowIso = new Date().toISOString();
  const safeActor = String(actorEmail || 'system@clickpay.co.mz').slice(0, 256);
  const dbId = cfg.firestoreDatabaseId || 'ai-studio-payrolltechmz-673532dd-d855-41df-b5e3-8559e94940a5';
  const docPrefix = `projects/${cfg.projectId}/databases/${dbId}/documents/companies/${safeCompId}`;

  const writes: any[] = [];

  if (companyProfilePatch && companyProfilePatch.nome) {
    const fields: Record<string, any> = {
      id: { stringValue: safeCompId },
      nome: { stringValue: String(companyProfilePatch.nome).slice(0, 256) },
      nuit: { stringValue: String(companyProfilePatch.nuit || '400000000').slice(0, 32) },
      updatedAt: { stringValue: nowIso }
    };
    const optionalKeys: Array<keyof typeof companyProfilePatch> = [
      'email',
      'plano',
      'status',
      'endereco',
      'pais',
      'provincia',
      'distrito',
      'regime_iva',
      'sector_negocio',
      'tamanho_empresa',
      'regime_fiscal_pme',
      'nuel',
      'telefone',
      'logo'
    ];
    for (const k of optionalKeys) {
      const val = companyProfilePatch[k];
      if (typeof val === 'string' && val.length > 0) {
        const limit = k === 'logo' ? 149_000 : k === 'endereco' ? 512 : 256;
        fields[k] = { stringValue: val.slice(0, limit) };
      }
    }
    writes.push({
      update: {
        name: docPrefix,
        fields
      },
      updateMask: {
        fieldPaths: Object.keys(fields)
      }
    });
  }

  for (const op of upserts) {
    const safeId = sanitizeFirestoreDocId(op.id, op.recordType);
    let payloadJson = '';
    try {
      payloadJson = JSON.stringify(op.data);
    } catch {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_PAYLOAD',
        error: `Dados inválidos ao serializar ${op.recordType}.`
      };
    }
    if (Buffer.byteLength(payloadJson, 'utf8') > MAX_PAYLOAD_BYTES) {
      return {
        ok: false,
        statusCode: 413,
        code: 'PAYLOAD_TOO_LARGE',
        error: `O registo ${op.recordType} excede o limite de tamanho da base de dados (780 KB).`
      };
    }
    writes.push({
      update: {
        name: `${docPrefix}/${op.subcollection}/${safeId}`,
        fields: {
          id: { stringValue: safeId },
          companyId: { stringValue: safeCompId },
          recordType: { stringValue: op.recordType },
          payloadJson: { stringValue: payloadJson },
          updatedAt: { stringValue: nowIso },
          updatedBy: { stringValue: safeActor }
        }
      }
    });
  }

  for (const op of deletes) {
    const safeId = sanitizeFirestoreDocId(op.id, 'rec');
    writes.push({
      delete: `${docPrefix}/${op.subcollection}/${safeId}`
    });
  }

  if (writes.length === 0) {
    return { ok: true, statusCode: 200, persistedCount: 0 };
  }

  // Enviar em lotes de até 400 operações atómicas (limite do Firestore commit é 500)
  const commitUrl = `${getBaseDocumentsUrl(cfg)}:commit`;
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
      const chunk = writes.slice(i, i + CHUNK_SIZE);
      const res = await fetchWithTimeoutLocal(commitUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bearer}`
        },
        body: JSON.stringify({ writes: chunk })
      });

      if (!res.ok) {
        const errBody: any = await res.json().catch(() => ({}));
        const rawMsg = errBody?.error?.message || `Firestore HTTP ${res.status}`;
        const statusCode = res.status === 401 || res.status === 403 ? res.status : res.status >= 500 ? 503 : res.status;
        return {
          ok: false,
          statusCode,
          code: errBody?.error?.status || 'FIRESTORE_COMMIT_FAILED',
          error:
            res.status === 401 || res.status === 403
              ? 'Sem permissão ou sessão Firebase expirada para gravar na base de dados.'
              : `Falha ao confirmar gravação no Firestore: ${rawMsg}`
        };
      }
    }

    invalidateCompanyHydrationCache(safeCompId);
    return { ok: true, statusCode: 200, persistedCount: writes.length };
  } catch (err: any) {
    return {
      ok: false,
      statusCode: 503,
      code: 'FIRESTORE_UNAVAILABLE',
      error: `Base de dados Firestore indisponível: ${err?.message || 'timeout de rede'}.`
    };
  }
}
