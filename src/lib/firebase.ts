import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signInWithCredential,
  getRedirectResult,
  onIdTokenChanged,
  signOut
} from 'firebase/auth';
import { getFirestore, initializeFirestore, doc, getDocFromServer, setDoc, getDocs, collection, deleteDoc, writeBatch, onSnapshot, query, where, limit } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { hashPassword, isHashedPassword, verifyPassword } from './security';
import { getPlanFeeMzn } from './pricing';
import { getAuthUserEmail, setMemoryFirebaseToken, setMemoryGoogleAccessToken } from './authSession';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send'
] as const;

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const FIRESTORE_DATABASE_ID = String(
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
    'ai-studio-payrolltechmz-673532dd-d855-41df-b5e3-8559e94940a5'
);
export const db = (() => {
  if (typeof window !== 'undefined') {
    try {
      return initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 20 },
        },
        FIRESTORE_DATABASE_ID
      );
    } catch {
      return getFirestore(app, FIRESTORE_DATABASE_ID);
    }
  }
  return getFirestore(app, FIRESTORE_DATABASE_ID);
})(); /* CRITICAL: The app will break without this line */
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  onIdTokenChanged(auth, async (user) => {
    const activeEmail = getAuthUserEmail();
    if (!user) {
      if (!activeEmail) {
        setMemoryFirebaseToken('');
        setMemoryGoogleAccessToken('');
      }
      return;
    }
    const fbEmail = String(user.email || '').toLowerCase().trim();
    if (activeEmail && fbEmail !== activeEmail) {
      return;
    }
    try {
      const idTok = await user.getIdToken();
      setMemoryFirebaseToken(idTok);
    } catch {
      // ignore token refresh failure
    }
  });
}
export function isVerifiedFounderGoogleConnected(): boolean {
  if (typeof window === 'undefined' || !auth.currentUser) return false;
  const fbEmail = String(auth.currentUser.email || '').toLowerCase().trim();
  const isFounder =
    fbEmail === 'gersonjcumbane@gmail.com' ||
    fbEmail === 'click@payrolltech.co.mz';
  return Boolean(auth.currentUser.emailVerified && isFounder);
}

export async function waitForVerifiedFounderGoogle(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    if (typeof (auth as any).authStateReady === 'function') {
      await (auth as any).authStateReady();
    }
  } catch {
    // ignore authStateReady error
  }
  return isVerifiedFounderGoogleConnected();
}

export async function ensureFreshFirebaseToken(): Promise<string> {
  if (typeof window === 'undefined') return '';
  try {
    if (typeof (auth as any).authStateReady === 'function') {
      await (auth as any).authStateReady();
    }
  } catch {
    // ignore authStateReady error
  }
  if (!auth.currentUser) return '';
  const activeEmail = getAuthUserEmail();
  const fbEmail = String(auth.currentUser.email || '').toLowerCase().trim();
  if (activeEmail && fbEmail !== activeEmail) {
    return '';
  }
  try {
    const idTok = await auth.currentUser.getIdToken();
    setMemoryFirebaseToken(idTok);
    return idTok;
  } catch {
    return '';
  }
}

export { doc, getDocFromServer, setDoc, getDocs, collection, deleteDoc, onSnapshot, query, where, limit };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Sincronizar dados de clientes e senhas no Firebase Firestore
export async function syncClientToFirestore(clientData: any): Promise<{ ok: boolean; error?: string }> {
  try {
    const safeId = String(clientData.id || `cli_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 128);
    const hashedSecret = clientData.password ? await hashPassword(String(clientData.password)) : '';
    await setDoc(doc(db, 'erp_clients', safeId), {
      id: safeId,
      nome: String(clientData.nome || '').substring(0, 256),
      nuit: String(clientData.nuit || '').substring(0, 32),
      email: String(clientData.email || '').substring(0, 256),
      telefone: String(clientData.telefone || '+258 84 000 0000').substring(0, 64),
      passwordHash: (hashedSecret || '••••••••').substring(0, 256),
      subscription_plan: clientData.subscription_plan || 'Starter',
      subscription_status: clientData.subscription_status || 'ativo',
      fee_base: Number(clientData.fee_base) || getPlanFeeMzn(clientData.subscription_plan),
      ...(typeof clientData.logo === 'string' ? { logo: String(clientData.logo).substring(0, 145000) } : {}),
      updatedAt: new Date().toISOString()
    }, { merge: true });
    return { ok: true };
  } catch (error: any) {
    console.warn('Sync client to Firestore warning:', error);
    return { ok: false, error: error?.message || String(error) };
  }
}

// Sincronizar backup de arquivos no Firebase Firestore
export async function syncBackupToFirestore(backup: any) {
  try {
    const snapshotJson = JSON.stringify(backup.snapshot || {}).substring(0, 850000);
    await setDoc(doc(db, 'erp_backups', backup.id), {
      id: String(backup.id).substring(0, 128),
      empresaId: String(backup.empresaId || 'cli_bronze').substring(0, 128),
      empresaNome: String(backup.empresaNome || 'Empresa').substring(0, 256),
      timestamp: String(backup.timestamp || new Date().toISOString()).substring(0, 64),
      tipo: String(backup.tipo || 'Automático (Firebase Cloud)').substring(0, 128),
      quantidadeColaboradores: Number(backup.quantidadeColaboradores) || 0,
      quantidadeLancamentos: Number(backup.quantidadeLancamentos) || 0,
      tamanhoKb: Number(backup.tamanhoKb) || 0,
      snapshotJson
    });
  } catch (error) {
    console.warn('Sync backup to Firestore warning:', error);
  }
}

// Sincronizar pedido de credenciais e comprovativo de transferência no Firebase Firestore
export async function syncCredentialRequestToFirestore(reqData: any): Promise<{ ok: boolean; error?: string }> {
  try {
    const safeId = String(reqData.id || `REQ_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 128);
    const allowedStatuses = ['PENDENTE', 'PENDENTE_PAGAMENTO', 'APROVADO', 'CREDENCIAIS_ENVIADAS', 'REJEITADO'];
    const safeStatus = allowedStatuses.includes(reqData.status) ? reqData.status : 'PENDENTE_PAGAMENTO';
    const docPayload: Record<string, any> = {
      id: safeId,
      nomeEmpresa: String(reqData.nomeEmpresa || '').substring(0, 256),
      nomeResponsavel: String(reqData.nomeResponsavel || reqData.nomeEmpresa || '').substring(0, 256),
      email: String(reqData.email || '').substring(0, 256),
      telefone: String(reqData.telefone || '+258 84 000 0000').substring(0, 64),
      nuit: String(reqData.nuit || '').substring(0, 32),
      planoEscolhido: String(reqData.planoEscolhido || 'Starter').substring(0, 64),
      precoMensal: Number(reqData.precoMensal) || getPlanFeeMzn(reqData.planoEscolhido),
      status: safeStatus,
      dataSolicitacao: String(reqData.dataSolicitacao || new Date().toISOString()).substring(0, 64)
    };
    if (reqData.cicloFaturacao === 'mensal' || reqData.cicloFaturacao === 'anual') {
      docPayload.cicloFaturacao = reqData.cicloFaturacao;
    }
    if (reqData.metodoTransferencia) {
      docPayload.metodoTransferencia = String(reqData.metodoTransferencia).substring(0, 64);
    }
    if (reqData.referenciaTransferencia) {
      docPayload.referenciaTransferencia = String(reqData.referenciaTransferencia).substring(0, 128);
    }
    if (reqData.valorTransferido !== undefined && !Number.isNaN(Number(reqData.valorTransferido))) {
      docPayload.valorTransferido = Number(reqData.valorTransferido);
    }
    if (reqData.dataTransferencia) {
      docPayload.dataTransferencia = String(reqData.dataTransferencia).substring(0, 64);
    }
    if (reqData.comprovativoNome) {
      docPayload.comprovativoNome = String(reqData.comprovativoNome).substring(0, 256);
    }
    if (reqData.activationCodePrefix) {
      docPayload.activationCodePrefix = String(reqData.activationCodePrefix).substring(0, 32);
    }
    if (reqData.motivoRejeicao) {
      docPayload.motivoRejeicao = String(reqData.motivoRejeicao).substring(0, 512);
    }
    if (reqData.aprovadoEm) {
      docPayload.aprovadoEm = String(reqData.aprovadoEm).substring(0, 64);
    }
    await setDoc(doc(db, 'erp_credential_requests', safeId), docPayload, { merge: true });
    return { ok: true };
  } catch (error: any) {
    console.warn('Sync credential request to Firestore warning:', error);
    return { ok: false, error: error?.message || String(error) };
  }
}

// Sincronizar pedido de suporte técnico (E-mail + WhatsApp) no Firebase Firestore
export async function syncSupportTicketToFirestore(ticketData: {
  id?: string;
  nome: string;
  empresa?: string;
  email: string;
  telefone: string;
  assunto: string;
  prioridade?: 'Normal' | 'Alta' | 'Urgente';
  mensagem: string;
  canalOrigem?: string;
  emailDestino?: string;
  whatsappDestino?: string;
}): Promise<{ ok: boolean; id: string; error?: string }> {
  const safeId = String(ticketData.id || `SUP_${Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .substring(0, 128);
  const prioridade =
    ticketData.prioridade === 'Alta' || ticketData.prioridade === 'Urgente'
      ? ticketData.prioridade
      : 'Normal';
  try {
    await setDoc(doc(db, 'support_tickets', safeId), {
      id: safeId,
      nome: String(ticketData.nome || 'Utilizador ClickPay').trim().substring(0, 256),
      empresa: String(ticketData.empresa || 'Empresa Cliente').trim().substring(0, 256),
      email: String(ticketData.email || '').trim().substring(0, 256),
      telefone: String(ticketData.telefone || '').trim().substring(0, 64),
      assunto: String(ticketData.assunto || 'Suporte Técnico').trim().substring(0, 256),
      prioridade,
      mensagem: String(ticketData.mensagem || '').trim().substring(0, 4000),
      canalOrigem: String(ticketData.canalOrigem || 'Web ERP').trim().substring(0, 64),
      emailDestino: String(ticketData.emailDestino || 'click@payrolltech.co.mz').substring(0, 256),
      whatsappDestino: String(ticketData.whatsappDestino || '+258 84 201 4173').substring(0, 64),
      status: 'ABERTO',
      createdAt: new Date().toISOString()
    });
    return { ok: true, id: safeId };
  } catch (error: any) {
    console.warn('Sync support ticket to Firestore warning:', error);
    return { ok: false, id: safeId, error: error?.message || String(error) };
  }
}

const LOCAL_ACCOUNTS_KEY = 'clickpay_local_accounts';

interface LocalVaultAccount {
  id: string;
  email: string;
  companyName: string;
  nuit: string;
  passwordHash: string;
  plan: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  status: 'ativo' | 'suspenso' | 'pendente';
  updatedAt: string;
}

function normalizeFirebasePlan(p?: string): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' {
  if (!p) return 'Bronze';
  if (p === 'Starter' || p === 'Bronze') return 'Bronze';
  if (p === 'Growth' || p === 'Silver' || p === 'Profissional') return 'Silver';
  if (p === 'Business' || p === 'Gold' || p === 'Empresarial' || p === 'Vitalicio') return 'Gold';
  if (p === 'Platinum') return 'Platinum';
  return 'Bronze';
}

async function saveAccountToLocalVault(params: {
  id: string;
  email: string;
  companyName: string;
  nuit: string;
  password: string;
  plan: string;
  status?: 'ativo' | 'suspenso' | 'pendente';
}): Promise<boolean> {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
  try {
    const emailNorm = String(params.email || '').toLowerCase().trim();
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    const list: LocalVaultAccount[] = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];
    const hashed = await hashPassword(String(params.password || ''));
    const entry: LocalVaultAccount = {
      id: params.id,
      email: emailNorm,
      companyName: params.companyName,
      nuit: params.nuit,
      passwordHash: hashed,
      plan: normalizeFirebasePlan(params.plan),
      status: params.status || 'pendente',
      updatedAt: new Date().toISOString()
    };
    const idx = safeList.findIndex((a) => a.email === emailNorm || a.id === params.id);
    if (idx >= 0) {
      safeList[idx] = { ...safeList[idx], ...entry };
    } else {
      safeList.push(entry);
    }
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(safeList));
    return true;
  } catch {
    return false;
  }
}

function getAccountFromLocalVault(email: string): LocalVaultAccount | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    const emailNorm = String(email || '').toLowerCase().trim();
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    const list: LocalVaultAccount[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return null;
    return list.find((a) => String(a.email || '').toLowerCase().trim() === emailNorm) || null;
  } catch {
    return null;
  }
}

export async function updateLocalVaultPassword(
  email: string,
  newPassword: string,
  companyName?: string,
  clientId?: string,
  status?: 'ativo' | 'suspenso' | 'pendente'
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
  const emailNorm = String(email || '').toLowerCase().trim();
  const cleanPwd = String(newPassword || '').trim();
  if (!emailNorm || !cleanPwd) return false;
  try {
    const existing = getAccountFromLocalVault(emailNorm);
    return await saveAccountToLocalVault({
      id: existing?.id || clientId || `cli_acc_${Date.now()}`,
      email: emailNorm,
      companyName: existing?.companyName || companyName || `Empresa ${emailNorm.split('@')[0].toUpperCase()}`,
      nuit: existing?.nuit || '',
      password: cleanPwd,
      plan: existing?.plan || 'Bronze',
      status: status || existing?.status || 'ativo'
    });
  } catch {
    return false;
  }
}

export function removeAccountFromLocalVault(email?: string, clientId?: string): boolean {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
  const emailNorm = String(email || '').toLowerCase().trim();
  const cidNorm = String(clientId || '').trim();
  if (!emailNorm && !cidNorm) return false;
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return false;
    const list: LocalVaultAccount[] = JSON.parse(raw);
    if (!Array.isArray(list)) return false;
    const next = list.filter((a) => {
      const aEmail = String(a?.email || '').toLowerCase().trim();
      const aId = String(a?.id || '').trim();
      if (emailNorm && aEmail === emailNorm) return false;
      if (cidNorm && aId === cidNorm) return false;
      return true;
    });
    if (next.length !== list.length) {
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(next));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function getKnownTargetDocId(emailNorm: string, explicitId?: string): string {
  if (explicitId && String(explicitId).trim()) {
    return String(explicitId).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 128);
  }
  if (emailNorm === 'construcao@payrolltech.co.mz') return 'cli_bronze';
  if (emailNorm === 'educacao@payrolltech.co.mz') return 'cli_silver';
  if (emailNorm === 'servicos@payrolltech.co.mz') return 'cli_gold';
  if (emailNorm === 'gersonjcumbane@gmail.com') return 'cli_founders';
  const slug = emailNorm.replace(/[^a-z0-9]/g, '_').slice(0, 24);
  let hash = 0;
  for (let i = 0; i < emailNorm.length; i++) {
    hash = (hash * 31 + emailNorm.charCodeAt(i)) >>> 0;
  }
  return `usr_${slug}_${hash.toString(16)}`;
}

export interface FirestoreSyncOutcome {
  ok: boolean;
  updatedDocs: number;
  reason?: 'NO_FIREBASE_SESSION' | 'NOT_VERIFIED_FOUNDER' | 'FIRESTORE_ERROR';
  error?: string;
}

export async function syncUpdatedCredentialsToFirestore(params: {
  email: string;
  newEmail?: string;
  newPassword?: string;
  status?: 'ativo' | 'inativo' | 'suspenso' | 'pendente';
  companyName?: string;
  plan?: string;
  clientId?: string;
  companyId?: string;
  isTeamUser?: boolean;
  name?: string;
  role?: string;
  phone?: string;
  nuit?: string;
  feeBase?: number;
  feePorSlip?: number;
  nextBillingDate?: string;
  logo?: string;
  endereco?: string;
  provincia?: string;
  distrito?: string;
}): Promise<FirestoreSyncOutcome> {
  const emailNorm = String(params.email || '').toLowerCase().trim();
  const nextEmail = params.newEmail ? String(params.newEmail).toLowerCase().trim() : emailNorm;
  if (!emailNorm) {
    return { ok: false, updatedDocs: 0, reason: 'FIRESTORE_ERROR', error: 'E-mail inválido.' };
  }
  try {
    if (typeof (auth as any).authStateReady === 'function') {
      await (auth as any).authStateReady();
    }
  } catch {
    // ignore authStateReady error
  }
  if (!auth.currentUser) {
    return {
      ok: false,
      updatedDocs: 0,
      reason: 'NO_FIREBASE_SESSION',
      error: 'Sessão Google Firebase não activa neste navegador.'
    };
  }
  const currentAuthEmail = String(auth.currentUser.email || '').toLowerCase().trim();
  const isOwnAccount = currentAuthEmail === emailNorm || currentAuthEmail === nextEmail;
  if (!isOwnAccount && !auth.currentUser.emailVerified) {
    return {
      ok: false,
      updatedDocs: 0,
      reason: 'NOT_VERIFIED_FOUNDER',
      error: 'Sessão de Fundador sem verificação Google (e-mail não verificado para gravação directa no Firestore).'
    };
  }

  let updatedDocs = 0;
  const now = new Date().toISOString();
  const hashedPass = params.newPassword ? await hashPassword(String(params.newPassword).trim()) : '';
  const isFounderEmailTarget =
    nextEmail === 'gersonjcumbane@gmail.com' ||
    nextEmail === 'click@payrolltech.co.mz';
  const parentCompanyId = String(params.companyId || params.clientId || '').replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 128);
  const isStaffRole = Boolean(params.role && params.role !== 'CLIENTE_EMPRESA' && params.role !== 'SUPER_ADMIN_PAYROLL');
  const isSecondaryOnParentCompany =
    Boolean(params.isTeamUser) ||
    isStaffRole ||
    (parentCompanyId === 'cli_founders' && !isFounderEmailTarget);
  const saasDocId = isSecondaryOnParentCompany
    ? getKnownTargetDocId(nextEmail)
    : getKnownTargetDocId(nextEmail, parentCompanyId || undefined);
  const targetCompanyDocId = parentCompanyId || saasDocId;
  const safePlan = String(params.plan || 'Bronze').substring(0, 64);
  const normErpPlan = normalizeFirebasePlan(params.plan);
  const saasStatus =
    params.status === 'pendente'
      ? 'Pendente'
      : params.status === 'inativo' || params.status === 'suspenso'
      ? 'Suspenso'
      : 'Ativo';
  const erpStatus =
    params.status === 'pendente'
      ? 'pendente'
      : params.status === 'inativo' || params.status === 'suspenso'
      ? 'suspenso'
      : 'ativo';

  try {
    const qSaas = query(collection(db, 'saas_clients'), where('email', '==', emailNorm), limit(10));
    const snapSaas = await getDocs(qSaas);
    if (!snapSaas.empty) {
      for (const d of snapSaas.docs) {
        const dData: any = d.data() || {};
        const dId = String(dData.id || d.id || '');
        if (dId.startsWith('cli_google_') || dId.startsWith('cli_fb_') || dId.startsWith('cli_pending_')) {
          continue;
        }
        const payload: Record<string, any> = {
          email: nextEmail,
          updatedAt: now
        };
        if (targetCompanyDocId) payload.companyId = targetCompanyDocId;
        if (hashedPass) payload.adminPassword = hashedPass.substring(0, 256);
        if (params.status) payload.status = saasStatus;
        if (params.companyName) payload.companyName = String(params.companyName).substring(0, 256);
        if (params.name) payload.adminName = String(params.name).substring(0, 256);
        if (params.plan) payload.plan = safePlan;
        if (params.role) payload.role = String(params.role).substring(0, 64);
        if (params.phone) payload.phone = String(params.phone).substring(0, 64);
        if (params.feeBase !== undefined) payload.monthlyFee = Number(params.feeBase);
        if (params.nextBillingDate) payload.nextBillingDate = String(params.nextBillingDate).substring(0, 32);
        if (typeof params.logo === 'string') payload.logo = params.logo.substring(0, 145000);

        await setDoc(doc(db, 'saas_clients', d.id), payload, { merge: true });
        updatedDocs += 1;
      }
    }
    if (updatedDocs === 0) {
      const upsertSaas: Record<string, any> = {
        id: saasDocId,
        ...(targetCompanyDocId ? { companyId: targetCompanyDocId } : {}),
        email: nextEmail,
        companyName: String(params.companyName || params.name || 'Empresa ClickPay').substring(0, 256),
        tradeName: String(params.companyName || params.name || 'Empresa ClickPay').substring(0, 256),
        nuit: String(params.nuit || '400000000').substring(0, 32),
        phone: String(params.phone || '+258 84 000 0000').substring(0, 64),
        ...(params.endereco || params.provincia
          ? { address: `${params.endereco || 'Maputo'}, ${params.distrito || 'KaMpfumo'}, ${params.provincia || 'Maputo Cidade'}` }
          : {}),
        plan: safePlan,
        monthlyFee: Number(params.feeBase ?? getPlanFeeMzn(safePlan)),
        status: saasStatus,
        adminName: String(params.name || params.companyName || nextEmail).substring(0, 256),
        ...(params.role ? { role: String(params.role).substring(0, 64) } : {}),
        ...(params.nextBillingDate ? { nextBillingDate: String(params.nextBillingDate).substring(0, 32) } : {}),
        ...(typeof params.logo === 'string' ? { logo: params.logo.substring(0, 145000) } : {}),
        ...(hashedPass ? { adminPassword: hashedPass.substring(0, 256) } : {}),
        createdAt: now,
        updatedAt: now
      };
      await setDoc(doc(db, 'saas_clients', saasDocId), upsertSaas, { merge: true });
      updatedDocs += 1;
    }

    if (!isSecondaryOnParentCompany) {
      const qErp = query(collection(db, 'erp_clients'), where('email', '==', emailNorm), limit(10));
      const snapErp = await getDocs(qErp);
      let updatedErp = false;
      if (!snapErp.empty) {
        for (const d of snapErp.docs) {
          const dData: any = d.data() || {};
          const dId = String(dData.id || d.id || '');
          if (dId.startsWith('cli_google_') || dId.startsWith('cli_fb_') || dId.startsWith('cli_pending_')) {
            continue;
          }
          const payload: Record<string, any> = {
            email: nextEmail,
            updatedAt: now
          };
          if (hashedPass) payload.passwordHash = hashedPass.substring(0, 256);
          if (params.status) payload.subscription_status = erpStatus;
          if (params.companyName) payload.nome = String(params.companyName).substring(0, 256);
          if (params.plan) payload.subscription_plan = normErpPlan;
          if (params.phone) payload.telefone = String(params.phone).substring(0, 64);
          if (params.feeBase !== undefined) payload.fee_base = Number(params.feeBase);
          if (typeof params.logo === 'string') payload.logo = params.logo.substring(0, 145000);

          await setDoc(doc(db, 'erp_clients', d.id), payload, { merge: true });
          updatedDocs += 1;
          updatedErp = true;
        }
      }
      if (!updatedErp && targetCompanyDocId) {
        const upsertErp: Record<string, any> = {
          id: targetCompanyDocId,
          nome: String(params.companyName || params.name || 'Empresa ClickPay').substring(0, 256),
          nuit: String(params.nuit || '400000000').substring(0, 32),
          email: nextEmail,
          telefone: String(params.phone || '+258 84 000 0000').substring(0, 64),
          ...(hashedPass ? { passwordHash: hashedPass.substring(0, 256) } : {}),
          subscription_plan: normErpPlan,
          subscription_status: erpStatus,
          fee_base: Number(params.feeBase ?? getPlanFeeMzn(normErpPlan)),
          ...(typeof params.logo === 'string' ? { logo: params.logo.substring(0, 145000) } : {}),
          updatedAt: now
        };
        await setDoc(doc(db, 'erp_clients', targetCompanyDocId), upsertErp, { merge: true });
        updatedDocs += 1;
      }

      if (targetCompanyDocId) {
        const companyPatch: Record<string, any> = {
          id: targetCompanyDocId,
          nome: String(params.companyName || params.name || 'Empresa ClickPay').substring(0, 256),
          nuit: String(params.nuit || '400000000').substring(0, 32),
          email: nextEmail,
          plano: safePlan,
          status: erpStatus,
          updatedAt: now
        };
        if (typeof params.logo === 'string') {
          companyPatch.logo = params.logo.substring(0, 145000);
        }
        await setDoc(doc(db, 'companies', targetCompanyDocId), companyPatch, { merge: true });
        updatedDocs += 1;
      }
    }

    return { ok: true, updatedDocs };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('Firestore credential sync warning:', msg);
    return {
      ok: false,
      updatedDocs,
      reason: msg.toLowerCase().includes('permission') ? 'NOT_VERIFIED_FOUNDER' : 'FIRESTORE_ERROR',
      error: msg
    };
  }
}

export async function syncManagedClientBundleToFirestore(params: {
  id: string;
  nome: string;
  nuit: string;
  email: string;
  telefone?: string;
  endereco?: string;
  provincia?: string;
  distrito?: string;
  plan: string;
  status: 'ativo' | 'suspenso' | 'pendente';
  feeBase: number;
  nextBillingDate?: string;
  password?: string;
  logo?: string;
}): Promise<FirestoreSyncOutcome> {
  const emailNorm = String(params.email || '').toLowerCase().trim();
  if (params.password && emailNorm) {
    await updateLocalVaultPassword(emailNorm, params.password, params.nome, params.id, params.status).catch(() => {});
  }
  return syncUpdatedCredentialsToFirestore({
    email: emailNorm || `${params.id}@clickpay.co.mz`,
    clientId: params.id,
    companyName: params.nome,
    name: params.nome,
    nuit: params.nuit,
    phone: params.telefone,
    endereco: params.endereco,
    provincia: params.provincia,
    distrito: params.distrito,
    plan: params.plan,
    status: params.status,
    feeBase: params.feeBase,
    nextBillingDate: params.nextBillingDate,
    newPassword: params.password,
    logo: params.logo,
    role: 'CLIENTE_EMPRESA'
  });
}

export async function sendFirebasePasswordResetEmail(email: string): Promise<{ ok: boolean; error?: string }> {
  const cleanEmail = String(email || '').toLowerCase().trim();
  if (!cleanEmail) return { ok: false, error: 'E-mail inválido.' };
  try {
    auth.languageCode = 'pt';
    await sendPasswordResetEmail(auth, cleanEmail);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Não foi possível enviar o link de redefinição Firebase.' };
  }
}

// Registar e sincronizar conta recém-criada em estado PENDENTE até confirmação do comprovativo pelo Fundador
export async function syncRegisteredAccountToFirestore(params: {
  clientId: string;
  requestId?: string;
  nomeEmpresa: string;
  email: string;
  nuit: string;
  password: string;
  plano?: string;
  billingCycle?: 'mensal' | 'anual';
  feeBase?: number;
  telefone?: string;
  endereco?: string;
  provincia?: string;
  logo?: string;
  transferMethod?: string;
  transferReference?: string;
  transferAmount?: number;
  transferDate?: string;
  comprovativoNome?: string;
  subscriptionStatus?: 'pendente' | 'ativo';
  isUpdate?: boolean;
}) {
  const now = new Date().toISOString();
  const safeId = String(params.clientId).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 128);
  const reqId = String(params.requestId || `ONB_${safeId}`).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 128);
  const plano = params.plano || 'Starter';
  const cycle = params.billingCycle === 'anual' ? 'anual' : 'mensal';
  const feeBase = Number(params.feeBase) || getPlanFeeMzn(plano, cycle);
  const subStatus: 'pendente' | 'ativo' = params.subscriptionStatus === 'ativo' ? 'ativo' : 'pendente';
  const saasStatus = subStatus === 'ativo' ? 'Ativo' : 'Pendente';
  const syncedCollections: string[] = [];
  const errors: string[] = [];

  // 0. Persistir no cofre local respeitando o estado pendente até confirmação
  const savedVault = await saveAccountToLocalVault({
    id: safeId,
    email: params.email,
    companyName: params.nomeEmpresa,
    nuit: params.nuit,
    password: params.password,
    plan: plano,
    status: subStatus
  });
  if (savedVault) {
    syncedCollections.push('local_vault');
  }

  if (params.isUpdate && !auth.currentUser) {
    return { syncedCollections, errors };
  }

  // 1. Tentar criar utilizador no Firebase Auth (permanece pendente até aprovação)
  if (!params.isUpdate) {
    try {
      const cred = await createUserWithEmailAndPassword(auth, params.email, params.password);
      if (cred?.user?.uid) {
        syncedCollections.push('firebase_auth');
        await setDoc(doc(db, 'users', cred.user.uid), {
          uid: cred.user.uid,
          email: String(params.email).substring(0, 256),
          role: 'CLIENTE_EMPRESA',
          companyId: safeId,
          createdAt: now,
          status: subStatus
        }, { merge: true });
        syncedCollections.push('users');
      }
    } catch (authErr: any) {
      if (authErr?.code !== 'auth/operation-not-allowed' && authErr?.code !== 'auth/email-already-in-use') {
        console.warn('Firebase Auth signup info:', authErr?.code || authErr?.message);
      }
    }
  }

  // 2. Gravar na coleção oficial erp_clients (sempre 'pendente' na criação inicial)
  const safeLogo = typeof params.logo === 'string' ? params.logo.substring(0, 145000) : '';
  const erpRes = await syncClientToFirestore({
    id: safeId,
    nome: params.nomeEmpresa,
    nuit: params.nuit,
    email: params.email,
    telefone: params.telefone || '+258 84 000 0000',
    password: params.password,
    subscription_plan: plano,
    subscription_status: subStatus,
    fee_base: feeBase,
    logo: safeLogo
  });
  if (erpRes.ok) syncedCollections.push('erp_clients');
  else if (erpRes.error) errors.push(`erp_clients: ${erpRes.error}`);

  // 3. Gravar na coleção saas_clients
  try {
    const hashedAdminPass = await hashPassword(String(params.password));
    await setDoc(doc(db, 'saas_clients', safeId), {
      id: safeId,
      companyName: String(params.nomeEmpresa).substring(0, 256),
      tradeName: String(params.nomeEmpresa).substring(0, 256),
      nuit: String(params.nuit).substring(0, 32),
      email: String(params.email).substring(0, 256),
      phone: String(params.telefone || '+258 84 000 0000').substring(0, 64),
      address: `${params.endereco || 'Maputo'}, ${params.provincia || 'Maputo Cidade'}`,
      plan: plano,
      monthlyFee: feeBase,
      status: saasStatus,
      adminName: String(params.nomeEmpresa).substring(0, 256),
      adminPassword: hashedAdminPass.substring(0, 256),
      logo: safeLogo,
      createdAt: now,
      updatedAt: now
    }, { merge: true });
    syncedCollections.push('saas_clients');
  } catch (err: any) {
    errors.push(`saas_clients: ${err?.message || String(err)}`);
  }

  // 4. Gravar na coleção companies
  try {
    await setDoc(doc(db, 'companies', safeId), {
      id: safeId,
      nome: String(params.nomeEmpresa).substring(0, 256),
      nuit: String(params.nuit).substring(0, 32),
      email: String(params.email).substring(0, 256),
      plano,
      status: subStatus,
      origem: 'Criar Conta ClickPay',
      logo: safeLogo,
      createdAt: now,
      updatedAt: now
    }, { merge: true });
    syncedCollections.push('companies');
  } catch (err: any) {
    errors.push(`companies: ${err?.message || String(err)}`);
  }

  // 5. Registar solicitação com dados do comprovativo de transferência para aprovação do Fundador
  if (!params.isUpdate) {
    const reqRes = await syncCredentialRequestToFirestore({
      id: reqId,
      nomeEmpresa: params.nomeEmpresa,
      nomeResponsavel: params.nomeEmpresa,
      email: params.email,
      telefone: params.telefone || '+258 84 000 0000',
      nuit: params.nuit,
      planoEscolhido: plano,
      cicloFaturacao: cycle,
      precoMensal: feeBase,
      metodoTransferencia: params.transferMethod,
      referenciaTransferencia: params.transferReference,
      valorTransferido: params.transferAmount,
      dataTransferencia: params.transferDate,
      comprovativoNome: params.comprovativoNome,
      status: subStatus === 'ativo' ? 'APROVADO' : 'PENDENTE_PAGAMENTO',
      dataSolicitacao: now
    });
    if (reqRes.ok) syncedCollections.push('erp_credential_requests');
    else if (reqRes.error) errors.push(`erp_credential_requests: ${reqRes.error}`);

    try {
      const landingDoc: Record<string, any> = {
        id: reqId,
        empresa: String(params.nomeEmpresa).substring(0, 256),
        responsavel: String(params.nomeEmpresa).substring(0, 256),
        nuit: String(params.nuit).substring(0, 32),
        email: String(params.email).substring(0, 256),
        telefone: String(params.telefone || '+258 84 000 0000').substring(0, 64),
        plano,
        cicloFaturacao: cycle,
        status: subStatus === 'ativo' ? 'REGISTADO_ONLINE' : 'PENDENTE_PAGAMENTO',
        createdAt: now
      };
      if (params.transferMethod) landingDoc.metodoTransferencia = String(params.transferMethod).substring(0, 64);
      if (params.transferReference) landingDoc.referenciaTransferencia = String(params.transferReference).substring(0, 128);
      if (params.transferAmount !== undefined) landingDoc.valorTransferido = Number(params.transferAmount);
      if (params.transferDate) landingDoc.dataTransferencia = String(params.transferDate).substring(0, 64);
      if (params.comprovativoNome) landingDoc.comprovativoNome = String(params.comprovativoNome).substring(0, 256);

      await setDoc(doc(db, 'credential_requests', reqId), landingDoc, { merge: true });
      syncedCollections.push('credential_requests');
    } catch (err: any) {
      errors.push(`credential_requests: ${err?.message || String(err)}`);
    }
  }

  return { syncedCollections, errors };
}

// Sincronizar aprovação/rejeição do pagamento pelo Fundador no Firestore
export async function syncPaymentApprovalToFirestore(params: {
  requestId: string;
  companyId?: string;
  email: string;
  nomeEmpresa?: string;
  plan?: string;
  feeBase?: number;
  nextBillingDate?: string;
  newPassword?: string;
  activationCodePrefix?: string;
  approved: boolean;
  motivoRejeicao?: string;
}): Promise<{ ok: boolean }> {
  const now = new Date().toISOString();
  const safeReqId = String(params.requestId).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 128);
  const emailNorm = String(params.email || '').toLowerCase().trim();

  if (params.approved && params.newPassword && emailNorm) {
    await updateLocalVaultPassword(emailNorm, params.newPassword, params.nomeEmpresa, params.companyId, 'ativo').catch(() => {});
  }

  if (!auth.currentUser) {
    return { ok: false };
  }

  try {
    const reqStatus = params.approved ? 'CREDENCIAIS_ENVIADAS' : 'REJEITADO';
    const nextDocUpdate: Record<string, any> = { status: reqStatus };
    if (params.activationCodePrefix) nextDocUpdate.activationCodePrefix = params.activationCodePrefix.substring(0, 32);
    if (params.motivoRejeicao) nextDocUpdate.motivoRejeicao = params.motivoRejeicao.substring(0, 512);
    if (params.approved) nextDocUpdate.aprovadoEm = now;

    await setDoc(doc(db, 'credential_requests', safeReqId), nextDocUpdate, { merge: true }).catch(() => {});
    await setDoc(doc(db, 'erp_credential_requests', safeReqId), nextDocUpdate, { merge: true }).catch(() => {});

    if (params.companyId) {
      const safeCompId = String(params.companyId).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 128);
      const hashedPass = params.newPassword ? await hashPassword(params.newPassword) : '';
      const saasPatch: Record<string, any> = {
        status: params.approved ? 'Ativo' : 'Pendente',
        updatedAt: now
      };
      if (params.plan) saasPatch.plan = params.plan;
      if (params.feeBase !== undefined) saasPatch.monthlyFee = Number(params.feeBase);
      if (params.nextBillingDate) saasPatch.nextBillingDate = params.nextBillingDate;
      if (hashedPass) saasPatch.adminPassword = hashedPass.substring(0, 256);

      await setDoc(doc(db, 'saas_clients', safeCompId), saasPatch, { merge: true }).catch(() => {});

      const erpPatch: Record<string, any> = {
        subscription_status: params.approved ? 'ativo' : 'pendente',
        updatedAt: now
      };
      if (params.plan) erpPatch.subscription_plan = params.plan;
      if (params.feeBase !== undefined) erpPatch.fee_base = Number(params.feeBase);
      if (hashedPass) erpPatch.passwordHash = hashedPass.substring(0, 256);
      await setDoc(doc(db, 'erp_clients', safeCompId), erpPatch, { merge: true }).catch(() => {});

      const companyPatch: Record<string, any> = {
        id: safeCompId,
        nome: String(params.nomeEmpresa || emailNorm || 'Empresa ClickPay').substring(0, 256),
        nuit: '000000000',
        email: emailNorm.substring(0, 256),
        status: params.approved ? 'ativo' : 'pendente',
        updatedAt: now
      };
      if (params.plan) companyPatch.plano = String(params.plan).substring(0, 64);
      await setDoc(doc(db, 'companies', safeCompId), companyPatch, { merge: true }).catch(() => {});
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

// Autenticar conta registada no Firebase (Firestore saas_clients + Firebase Auth) para ambientes estáticos/cloud
export async function authenticateClientInFirebase(
  email: string,
  password: string
): Promise<{
  ok: boolean;
  pendingApproval?: boolean;
  client?: {
    id: string;
    email: string;
    companyName: string;
    plan: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
    status: 'ativo' | 'suspenso' | 'pendente';
    nuit?: string;
    role?: string;
  };
}> {
  const emailNorm = String(email || '').toLowerCase().trim();
  const passRaw = String(password || '');
  const passTrim = passRaw.trim();
  if (!emailNorm || !passTrim) return { ok: false };

  const mapPlan = (p?: string): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' => {
    if (!p) return 'Bronze';
    if (p === 'Starter' || p === 'Bronze') return 'Bronze';
    if (p === 'Growth' || p === 'Silver' || p === 'Profissional') return 'Silver';
    if (p === 'Business' || p === 'Gold' || p === 'Empresarial') return 'Gold';
    if (p === 'Platinum') return 'Platinum';
    return 'Bronze';
  };

  let firebaseAuthOk = false;
  try {
    const cred = await signInWithEmailAndPassword(auth, emailNorm, passTrim);
    if (cred?.user) {
      firebaseAuthOk = true;
    }
  } catch {
    // Continua para verificação na coleção saas_clients do Firestore
  }

  let foundPendingCandidate = false;
  try {
    const q = query(collection(db, 'saas_clients'), where('email', '==', emailNorm), limit(10));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data: any = d.data();
      const docIdStr = String(data.id || d.id || '');
      const isAutoProvisionedDoc =
        docIdStr.startsWith('cli_google_') ||
        docIdStr.startsWith('cli_fb_') ||
        docIdStr.startsWith('cli_pending_');
      const storedPass = String(data.adminPassword || '');
      const passMatches =
        firebaseAuthOk ||
        (await verifyPassword(passTrim, storedPass)) ||
        (await verifyPassword(passRaw, storedPass));
      if (passMatches) {
        if (storedPass && !isHashedPassword(storedPass)) {
          hashPassword(passTrim)
            .then((upgraded) =>
              setDoc(doc(db, 'saas_clients', d.id), { adminPassword: upgraded, updatedAt: new Date().toISOString() }, { merge: true })
            )
            .catch(() => {});
        }
        const rawSt = String(data.status || 'pendente').toLowerCase();
        const normSt: 'ativo' | 'suspenso' | 'pendente' =
          rawSt === 'ativo' ? 'ativo' : rawSt === 'suspenso' ? 'suspenso' : 'pendente';
        if (normSt !== 'ativo' || isAutoProvisionedDoc) {
          foundPendingCandidate = true;
          continue;
        }
        return {
          ok: true,
          client: {
            id: String(data.companyId || data.id || d.id),
            email: emailNorm,
            companyName: data.companyName || data.tradeName || 'Empresa ClickPay',
            plan: mapPlan(data.plan),
            status: normSt,
            nuit: data.nuit || '',
            role: data.role || undefined
          }
        };
      }
    }
  } catch (err) {
    console.warn('Firestore saas_clients auth lookup warning:', err);
  }

  try {
    const qErp = query(collection(db, 'erp_clients'), where('email', '==', emailNorm), limit(10));
    const snapErp = await getDocs(qErp);
    for (const d of snapErp.docs) {
      const data: any = d.data();
      const docIdStr = String(data.id || d.id || '');
      const isAutoProvisionedDoc =
        docIdStr.startsWith('cli_google_') ||
        docIdStr.startsWith('cli_fb_') ||
        docIdStr.startsWith('cli_pending_');
      const storedPass = String(data.passwordHash || '');
      const passMatches =
        firebaseAuthOk ||
        (await verifyPassword(passTrim, storedPass)) ||
        (await verifyPassword(passRaw, storedPass));
      if (passMatches) {
        const rawSt = String(data.subscription_status || 'pendente').toLowerCase();
        const normSt: 'ativo' | 'suspenso' | 'pendente' =
          rawSt === 'ativo' ? 'ativo' : rawSt === 'suspenso' ? 'suspenso' : 'pendente';
        if (normSt !== 'ativo' || isAutoProvisionedDoc) {
          foundPendingCandidate = true;
          continue;
        }
        return {
          ok: true,
          client: {
            id: data.id || d.id,
            email: emailNorm,
            companyName: data.nome || 'Empresa ClickPay',
            plan: mapPlan(data.subscription_plan),
            status: normSt,
            nuit: data.nuit || ''
          }
        };
      }
    }
  } catch (err) {
    console.warn('Firestore erp_clients auth lookup warning:', err);
  }

  if (foundPendingCandidate || firebaseAuthOk) {
    // Nunca conceder acesso ativo apenas por existência no Firebase Auth sem conta aprovada
    return { ok: false, pendingApproval: true };
  }

  // Verificar no cofre local apenas se a conta estiver explicitamente ativa e não auto-provisionada
  const localVaultAcc = getAccountFromLocalVault(emailNorm);
  if (localVaultAcc) {
    const isAutoLocal =
      localVaultAcc.id.startsWith('cli_google_') ||
      localVaultAcc.id.startsWith('cli_fb_') ||
      localVaultAcc.id.startsWith('cli_pending_');
    const matchesLocal =
      (await verifyPassword(passTrim, localVaultAcc.passwordHash)) ||
      (await verifyPassword(passRaw, localVaultAcc.passwordHash));
    if (matchesLocal) {
      if (localVaultAcc.status !== 'ativo' || isAutoLocal) {
        return { ok: false, pendingApproval: true };
      }
      return {
        ok: true,
        client: {
          id: localVaultAcc.id,
          email: localVaultAcc.email,
          companyName: localVaultAcc.companyName,
          plan: localVaultAcc.plan,
          status: localVaultAcc.status,
          nuit: localVaultAcc.nuit
        }
      };
    }
  }

  return { ok: false };
}

export interface GoogleAuthResult {
  ok: boolean;
  cancelled?: boolean;
  redirected?: boolean;
  googleAccessToken?: string;
  idToken?: string;
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  error?: string;
  code?: string;
  isInIframe?: boolean;
  canUseRedirect?: boolean;
  needsNewTab?: boolean;
}

function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

let gsiScriptPromise: Promise<boolean> | null = null;

function loadGoogleIdentityServicesScript(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if ((window as any).google?.accounts?.oauth2) {
    return Promise.resolve(true);
  }
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]') as HTMLScriptElement | null;
    if (existing) {
      const timeout = setTimeout(() => resolve(Boolean((window as any).google?.accounts?.oauth2)), 4000);
      existing.addEventListener('load', () => {
        clearTimeout(timeout);
        resolve(Boolean((window as any).google?.accounts?.oauth2));
      });
      existing.addEventListener('error', () => {
        clearTimeout(timeout);
        resolve(false);
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    const timer = setTimeout(() => {
      resolve(Boolean((window as any).google?.accounts?.oauth2));
    }, 6000);
    script.onload = () => {
      clearTimeout(timer);
      resolve(Boolean((window as any).google?.accounts?.oauth2));
    };
    script.onerror = () => {
      clearTimeout(timer);
      gsiScriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return gsiScriptPromise;
}

async function tryGoogleIdentityServicesSignIn(): Promise<GoogleAuthResult | null> {
  const clientId = String((firebaseConfig as any)?.oAuthClientId || '').trim();
  if (!clientId || typeof window === 'undefined') return null;

  const loaded = await loadGoogleIdentityServicesScript();
  const oauth2 = (window as any).google?.accounts?.oauth2;
  if (!loaded || !oauth2?.initTokenClient) return null;

  return new Promise<GoogleAuthResult | null>((resolve) => {
    let settled = false;
    const finish = (val: GoogleAuthResult | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), 45000);

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: ['openid', 'email', 'profile', ...WORKSPACE_SCOPES].join(' '),
        prompt: 'select_account',
        callback: async (resp: any) => {
          clearTimeout(timer);
          if (!resp || resp.error || !resp.access_token) {
            if (resp?.error === 'popup_closed_by_user' || resp?.error === 'access_denied') {
              finish({
                ok: false,
                cancelled: true,
                code: String(resp.error),
                error: 'Janela de autenticação Google fechada antes de concluir.'
              });
              return;
            }
            finish(null);
            return;
          }

          try {
            const accessToken = String(resp.access_token);
            const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${accessToken}` }
            });
            const info: any = await userRes.json().catch(() => ({}));
            if (!userRes.ok || !info?.email) {
              finish(null);
              return;
            }

            let fbIdToken: string | undefined;
            try {
              const fbCred = GoogleAuthProvider.credential(null, accessToken);
              const fbUserCred = await signInWithCredential(auth, fbCred);
              if (fbUserCred?.user) {
                fbIdToken = await fbUserCred.user.getIdToken();
                setMemoryFirebaseToken(fbIdToken);
              }
            } catch {
              // Domínio pode não estar autorizado no Firebase; token Google OAuth2 continua válido no servidor ClickPay
            }

            setMemoryGoogleAccessToken(accessToken);
            finish({
              ok: true,
              googleAccessToken: accessToken,
              idToken: fbIdToken,
              email: String(info.email).toLowerCase().trim(),
              emailVerified: Boolean(info.email_verified),
              displayName: String(info.name || '')
            });
          } catch {
            finish(null);
          }
        },
        error_callback: (err: any) => {
          clearTimeout(timer);
          if (err?.type === 'popup_closed') {
            finish({
              ok: false,
              cancelled: true,
              code: 'popup_closed',
              error: 'Janela de autenticação Google fechada antes de concluir.'
            });
            return;
          }
          finish(null);
        }
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

function buildGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export async function signInWithGoogleAccount(): Promise<GoogleAuthResult> {
  auth.languageCode = 'pt';
  const provider = buildGoogleProvider();
  const inIframe = isRunningInIframe();

  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;
    const idToken = await user.getIdToken();
    setMemoryFirebaseToken(idToken);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setMemoryGoogleAccessToken(credential.accessToken);
    }
    return {
      ok: true,
      idToken,
      googleAccessToken: credential?.accessToken,
      email: (user.email || '').toLowerCase().trim(),
      emailVerified: Boolean(user.emailVerified),
      displayName: user.displayName || ''
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    console.warn('Google Auth popup notice:', code || err?.message || err);

    const shouldTryGisFallback =
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported' ||
      code === 'auth/unauthorized-domain' ||
      code === 'auth/internal-error' ||
      (inIframe && code === 'auth/popup-closed-by-user');

    if (shouldTryGisFallback) {
      const gisRes = await tryGoogleIdentityServicesSignIn().catch(() => null);
      if (gisRes && (gisRes.ok || gisRes.cancelled)) {
        return gisRes;
      }
    }

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return {
        ok: false,
        cancelled: true,
        code,
        isInIframe: inIframe,
        canUseRedirect: !inIframe,
        needsNewTab: inIframe,
        error: inIframe
          ? 'A janela Google fechou antes de concluir (comum dentro de pré-visualizações incorporadas). Abra o portal num novo separador ou tente novamente.'
          : 'Janela de autenticação Google fechada antes de concluir.'
      };
    }
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      return {
        ok: false,
        code,
        isInIframe: inIframe,
        canUseRedirect: !inIframe,
        needsNewTab: inIframe,
        error: inIframe
          ? 'O navegador bloqueou a janela Google dentro deste separador incorporado. Clique em "Abrir Portal num Novo Separador" abaixo para entrar com Google.'
          : 'O navegador bloqueou o popup Google. Clique em "Entrar via Redireccionamento Google" abaixo ou permita popups para este site.'
      };
    }
    if (code === 'auth/web-storage-unsupported') {
      return {
        ok: false,
        code,
        isInIframe: inIframe,
        canUseRedirect: !inIframe,
        needsNewTab: inIframe,
        error: inIframe
          ? 'O navegador bloqueou cookies/armazenamento de terceiros para a janela Google. Clique em "Abrir Portal num Novo Separador" abaixo.'
          : 'O navegador bloqueou cookies de terceiros para o popup Google. Tente via Redireccionamento Google abaixo.'
      };
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return {
        ok: false,
        code,
        isInIframe: inIframe,
        canUseRedirect: false,
        needsNewTab: inIframe,
        error: `O domínio "${host}" precisa de estar autorizado em Firebase Console → Authentication → Settings → Authorized domains (ou utilize o acesso com E-mail e Palavra-passe).`
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        ok: false,
        code,
        error: 'O provedor Google não está activo no projecto Firebase. Active-o em Authentication → Sign-in method → Google.'
      };
    }
    if (code === 'auth/network-request-failed') {
      return {
        ok: false,
        code,
        error: 'Falha de ligação ao contactar os serviços Google. Verifique a internet ou utilize e-mail e palavra-passe.'
      };
    }
    return {
      ok: false,
      code,
      isInIframe: inIframe,
      canUseRedirect: !inIframe,
      needsNewTab: inIframe,
      error: `Não foi possível concluir a autenticação com a conta Google${code ? ` (${code})` : ''}.`
    };
  }
}

export async function signInWithGoogleRedirect(): Promise<GoogleAuthResult> {
  auth.languageCode = 'pt';
  if (isRunningInIframe()) {
    return {
      ok: false,
      isInIframe: true,
      needsNewTab: true,
      error: 'O redireccionamento Google requer que o portal esteja aberto num separador independente.'
    };
  }
  try {
    await signInWithRedirect(auth, buildGoogleProvider());
    return { ok: true, redirected: true };
  } catch (err: any) {
    return {
      ok: false,
      code: String(err?.code || ''),
      error: `Não foi possível iniciar o redireccionamento Google (${err?.code || 'erro'}).`
    };
  }
}

let cachedRedirectResultPromise: Promise<GoogleAuthResult | null> | null = null;

export async function consumeGoogleRedirectResult(): Promise<GoogleAuthResult | null> {
  if (!cachedRedirectResultPromise) {
    cachedRedirectResultPromise = (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!result?.user) return null;
        const idToken = await result.user.getIdToken();
        setMemoryFirebaseToken(idToken);
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          setMemoryGoogleAccessToken(credential.accessToken);
        }
        return {
          ok: true,
          idToken,
          googleAccessToken: credential?.accessToken,
          email: (result.user.email || '').toLowerCase().trim(),
          emailVerified: Boolean(result.user.emailVerified),
          displayName: result.user.displayName || ''
        };
      } catch {
        return null;
      }
    })();
  }
  return cachedRedirectResultPromise;
}

export async function authorizeGmailSender(): Promise<{ ok: boolean; email?: string; error?: string }> {
  const res = await signInWithGoogleAccount();
  if (res.ok && res.googleAccessToken) {
    setMemoryGoogleAccessToken(res.googleAccessToken);
    return { ok: true, email: res.email };
  }
  return {
    ok: false,
    error: res.error || 'Não foi possível autorizar o envio via Gmail nesta janela.'
  };
}

export async function signOutGoogleSession(): Promise<void> {
  setMemoryFirebaseToken('');
  setMemoryGoogleAccessToken('');
  try {
    await signOut(auth);
  } catch {
    // ignore
  }
}

export async function lookupClientByEmailInCloud(email: string): Promise<{
  found: boolean;
  client?: {
    id: string;
    email: string;
    companyName: string;
    plan: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
    status: 'ativo' | 'suspenso' | 'pendente';
  };
}> {
  const emailNorm = String(email || '').toLowerCase().trim();
  if (!emailNorm) return { found: false };
  const mapPlan = (p?: string): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' => {
    if (!p) return 'Bronze';
    if (p === 'Starter' || p === 'Bronze') return 'Bronze';
    if (p === 'Growth' || p === 'Silver' || p === 'Profissional') return 'Silver';
    if (p === 'Business' || p === 'Gold' || p === 'Empresarial') return 'Gold';
    if (p === 'Platinum') return 'Platinum';
    return 'Bronze';
  };
  const mapStatus = (s?: string): 'ativo' | 'suspenso' | 'pendente' => {
    const raw = String(s || 'pendente').toLowerCase().trim();
    if (raw === 'ativo') return 'ativo';
    if (raw.includes('suspens')) return 'suspenso';
    return 'pendente';
  };

  try {
    const qSaas = query(collection(db, 'saas_clients'), where('email', '==', emailNorm), limit(10));
    const snapSaas = await getDocs(qSaas);
    let fallbackPending: any = null;
    for (const d of snapSaas.docs) {
      const data: any = d.data();
      const docIdStr = String(data.id || d.id || '');
      const isAuto =
        docIdStr.startsWith('cli_google_') ||
        docIdStr.startsWith('cli_fb_') ||
        docIdStr.startsWith('cli_pending_');
      const st = mapStatus(data.status);
      const item = {
        found: true,
        client: {
          id: String(data.companyId || data.id || d.id),
          email: emailNorm,
          companyName: data.companyName || data.tradeName || 'Empresa ClickPay',
          plan: mapPlan(data.plan),
          status: st
        }
      };
      if (st === 'ativo' && !isAuto) return item;
      if (!fallbackPending) fallbackPending = item;
    }

    const qErp = query(collection(db, 'erp_clients'), where('email', '==', emailNorm), limit(10));
    const snapErp = await getDocs(qErp);
    for (const d of snapErp.docs) {
      const data: any = d.data();
      const docIdStr = String(data.id || d.id || '');
      const isAuto =
        docIdStr.startsWith('cli_google_') ||
        docIdStr.startsWith('cli_fb_') ||
        docIdStr.startsWith('cli_pending_');
      const st = mapStatus(data.subscription_status);
      const item = {
        found: true,
        client: {
          id: data.id || d.id,
          email: emailNorm,
          companyName: data.nome || 'Empresa ClickPay',
          plan: mapPlan(data.subscription_plan),
          status: st
        }
      };
      if (st === 'ativo' && !isAuto) return item;
      if (!fallbackPending) fallbackPending = item;
    }
    if (fallbackPending) return fallbackPending;
    const localVaultAcc = getAccountFromLocalVault(emailNorm);
    if (localVaultAcc) {
      return {
        found: true,
        client: {
          id: localVaultAcc.id,
          email: localVaultAcc.email,
          companyName: localVaultAcc.companyName,
          plan: localVaultAcc.plan,
          status: localVaultAcc.status
        }
      };
    }

    return { found: false };
  } catch (error) {
    const localVaultAcc = getAccountFromLocalVault(emailNorm);
    if (localVaultAcc) {
      return {
        found: true,
        client: {
          id: localVaultAcc.id,
          email: localVaultAcc.email,
          companyName: localVaultAcc.companyName,
          plan: localVaultAcc.plan,
          status: localVaultAcc.status
        }
      };
    }
    console.warn('Cloud client lookup skipped:', error instanceof Error ? error.message : String(error));
    return { found: false };
  }
}

export const lookupClientByEmailInFirebase = lookupClientByEmailInCloud;

function deterministicGoogleTenantId(email: string): string {
  const clean = String(email || '').toLowerCase().trim();
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const slug = clean.replace(/[^a-z0-9]/g, '_').slice(0, 14);
  return `cli_google_${slug}_${hash.toString(16)}`;
}

export async function provisionOrLookupGoogleClientInCloud(params: {
  email: string;
  displayName?: string;
}): Promise<{
  id: string;
  email: string;
  companyName: string;
  plan: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  status: 'ativo' | 'suspenso' | 'pendente';
  unauthorized?: boolean;
}> {
  const emailNorm = String(params.email || '').toLowerCase().trim();
  const existing = await lookupClientByEmailInCloud(emailNorm);
  if (existing.found && existing.client) {
    const isAutoProvisioned =
      existing.client.id.startsWith('cli_google_') ||
      existing.client.id.startsWith('cli_fb_') ||
      existing.client.id.startsWith('cli_pending_');
    if (isAutoProvisioned || existing.client.status !== 'ativo') {
      return {
        ...existing.client,
        status: existing.client.status === 'suspenso' ? 'suspenso' : 'pendente',
        unauthorized: true
      };
    }
    return existing.client;
  }

  // Nunca auto-provisionar contas Gmail desconhecidas ou não autorizadas pelo Fundador
  const companyName = params.displayName
    ? `${params.displayName} (ClickPay ERP)`
    : `Empresa ${emailNorm.split('@')[0].toUpperCase()}`;
  return {
    id: deterministicGoogleTenantId(emailNorm),
    email: emailNorm,
    companyName,
    plan: 'Bronze',
    status: 'pendente',
    unauthorized: true
  };
}

const CLIENT_FOUNDER_EMAILS = new Set([
  'gersonjcumbane@gmail.com',
  'click@payrolltech.co.mz'
]);

const COMPANY_SUBCOLLECTIONS_FOR_PURGE = [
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
] as const;

export async function purgeEntityFromFirestore(params: {
  email?: string;
  clientId?: string;
  requestId?: string;
  name?: string;
}): Promise<{ deletedDocs: number; errors: string[] }> {
  const emailNorm = String(params.email || '').toLowerCase().trim();
  const clientId = String(params.clientId || '').trim();
  const requestId = String(params.requestId || '').trim();
  const nameNorm = String(params.name || '').toLowerCase().trim();
  const errors: string[] = [];

  if (clientId === 'cli_founders' || (emailNorm && CLIENT_FOUNDER_EMAILS.has(emailNorm))) {
    return { deletedDocs: 0, errors: ['A empresa fundadora principal não pode ser eliminada.'] };
  }

  removeAccountFromLocalVault(emailNorm || undefined, clientId || undefined);

  const fbEmail1 = String(auth.currentUser?.email || '').toLowerCase().trim();
  if (!auth.currentUser || !auth.currentUser.emailVerified || !CLIENT_FOUNDER_EMAILS.has(fbEmail1)) {
    return {
      deletedDocs: 0,
      errors: ['Sessão Google verificada do Fundador não está ativa no cliente.']
    };
  }

  const refsToDelete = new Map<string, ReturnType<typeof doc>>();
  const matchedCompanyIds = new Set<string>();
  if (clientId && /^[a-zA-Z0-9_-]{1,128}$/.test(clientId)) {
    matchedCompanyIds.add(clientId);
  }

  const addRef = (colPath: string, docId: string) => {
    const cleanId = String(docId || '').trim();
    if (!cleanId || cleanId === 'cli_founders') return;
    const key = `${colPath}/${cleanId}`;
    if (!refsToDelete.has(key)) {
      refsToDelete.set(key, doc(db, colPath, cleanId));
    }
  };

  const collectionsToScan = [
    'saas_clients',
    'erp_clients',
    'companies',
    'users',
    'credential_requests',
    'erp_credential_requests',
    'erp_backups',
    'backups'
  ];

  for (const colName of collectionsToScan) {
    try {
      const snap = await getDocs(collection(db, colName));
      for (const d of snap.docs) {
        const data: any = d.data() || {};
        const dEmail = String(data.email || '').toLowerCase().trim();
        const dId = String(data.id || d.id || '').trim();
        const dCompanyId = String(data.companyId || '').trim();
        const dEmpresaId = String(data.empresaId || '').trim();
        if (d.id === 'cli_founders' || (dEmail && CLIENT_FOUNDER_EMAILS.has(dEmail))) continue;

        const dNames = [
          data.nome,
          data.companyName,
          data.tradeName,
          data.empresa,
          data.nomeEmpresa,
          data.responsavel,
          data.adminName
        ]
          .filter(Boolean)
          .map((v) => String(v).toLowerCase().trim());

        const matchId =
          (clientId && (d.id === clientId || dId === clientId || dCompanyId === clientId || dEmpresaId === clientId)) ||
          (requestId && (d.id === requestId || dId === requestId));
        const matchEmail = Boolean(emailNorm && dEmail === emailNorm);
        const matchName = Boolean(nameNorm && dNames.some((n) => n === nameNorm));

        if (matchId || matchEmail || matchName) {
          addRef(colName, d.id);
          if (
            (colName === 'companies' || colName === 'erp_clients' || colName === 'saas_clients') &&
            /^[a-zA-Z0-9_-]{1,128}$/.test(d.id)
          ) {
            matchedCompanyIds.add(d.id);
          }
          if (dCompanyId && dCompanyId !== 'cli_founders' && /^[a-zA-Z0-9_-]{1,128}$/.test(dCompanyId)) {
            matchedCompanyIds.add(dCompanyId);
          }
        }
      }
    } catch (err: any) {
      errors.push(`${colName}: ${err?.message || 'erro ao pesquisar'}`);
    }
  }

  for (const cid of matchedCompanyIds) {
    if (cid === 'cli_founders') continue;
    addRef('companies', cid);
    addRef('erp_clients', cid);
    addRef('saas_clients', cid);
    for (const sub of COMPANY_SUBCOLLECTIONS_FOR_PURGE) {
      try {
        const subSnap = await getDocs(collection(db, 'companies', cid, sub));
        subSnap.forEach((d) => {
          addRef(`companies/${cid}/${sub}`, d.id);
        });
      } catch (err: any) {
        errors.push(`companies/${cid}/${sub}: ${err?.message || 'erro ao listar'}`);
      }
    }
  }

  const allRefs = Array.from(refsToDelete.values());
  let deletedDocs = 0;
  for (let i = 0; i < allRefs.length; i += 400) {
    const chunk = allRefs.slice(i, i + 400);
    try {
      const batch = writeBatch(db);
      chunk.forEach((r) => batch.delete(r));
      await batch.commit();
      deletedDocs += chunk.length;
    } catch (err: any) {
      errors.push(`batch: ${err?.message || 'erro ao eliminar lote'}`);
    }
  }

  return { deletedDocs, errors };
}

export async function purgeMatchingEntitiesFromFirestore(terms: string[]): Promise<{ deletedDocs: number }> {
  const normalizedTerms = terms
    .map((t) => String(t || '').toLowerCase().trim())
    .filter(Boolean);
  if (normalizedTerms.length === 0) return { deletedDocs: 0 };

  const matchesTerm = (val: unknown): boolean => {
    const raw = String(val || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!raw) return false;
    const compact = raw.replace(/\s+/g, '');
    return normalizedTerms.some((term) => {
      const termCompact = term.replace(/\s+/g, '');
      return raw.includes(term) || (termCompact.length > 0 && compact.includes(termCompact));
    });
  };

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const filtered = list.filter(
            (a: any) => !matchesTerm(a?.email) && !matchesTerm(a?.companyName) && !matchesTerm(a?.id)
          );
          if (filtered.length !== list.length) {
            localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(filtered));
          }
        }
      }
    } catch {
      // ignore local vault cleanup error
    }
  }

  const fbEmail2 = String(auth.currentUser?.email || '').toLowerCase().trim();
  if (!auth.currentUser || !auth.currentUser.emailVerified || fbEmail2 !== 'gersonjcumbane@gmail.com') {
    return { deletedDocs: 0 };
  }

  let deletedDocs = 0;
  const collectionsToScan = [
    'saas_clients',
    'erp_clients',
    'companies',
    'users',
    'credential_requests',
    'erp_credential_requests'
  ];

  for (const colName of collectionsToScan) {
    try {
      const snap = await getDocs(collection(db, colName));
      for (const d of snap.docs) {
        const data: any = d.data() || {};
        const candidateFields = [
          d.id,
          data.id,
          data.email,
          data.nome,
          data.companyName,
          data.tradeName,
          data.empresa,
          data.nomeEmpresa,
          data.responsavel,
          data.adminName
        ];
        if (candidateFields.some(matchesTerm)) {
          if (data.email) removeAccountFromLocalVault(String(data.email), String(data.id || d.id));
          await deleteDoc(doc(db, colName, d.id)).catch(() => {});
          deletedDocs += 1;
        }
      }
    } catch {
      // ignore collection scan error
    }
  }

  return { deletedDocs };
}

const PROTECTED_CORE_EMAILS = new Set([
  'gersonjcumbane@gmail.com',
  'click@payrolltech.co.mz',
  'construcao@payrolltech.co.mz',
  'educacao@payrolltech.co.mz',
  'servicos@payrolltech.co.mz',
  'rh@clickpay.co.mz',
  'contabilidade@clickpay.co.mz',
  'prototipo@gmail.com',
  'mariah@clickpay.co.mz'
]);

const PROTECTED_CORE_IDS = new Set([
  'cli_founders',
  'cli_bronze',
  'cli_silver',
  'cli_gold',
  'cli_prototipo',
  'cli_mariah',
  'usr_mestre_01',
  'usr_rh_02',
  'usr_contab_03',
  'usr_cli_bronze_04',
  'usr_cli_silver_05',
  'usr_cli_gold_06',
  'usr_cli_prototipo_07',
  'usr_cli_mariah_08'
]);

export async function purgeUnauthorizedAndNamedEntitiesFromFirestore(extraTerms: string[] = []): Promise<{
  deletedDocs: number;
  purgedEmails: string[];
}> {
  const blockedTerms = [
    'postcode',
    'postcode & addresses',
    'dress code',
    'dresscode',
    'verify.gen',
    'verify.onb',
    'novo_fact_',
    'empresa verify',
    ...extraTerms.map((t) => String(t || '').toLowerCase().trim()).filter(Boolean)
  ];

  const matchesBlockedTerm = (val: unknown): boolean => {
    const raw = String(val || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!raw) return false;
    const compact = raw.replace(/\s+/g, '');
    return blockedTerms.some((term) => {
      const termCompact = term.replace(/\s+/g, '');
      return raw.includes(term) || (termCompact.length > 0 && compact.includes(termCompact));
    });
  };

  const isAutoOrSelfProvisionedId = (idVal: string): boolean => {
    const s = String(idVal || '').trim();
    return (
      s.startsWith('cli_google_') ||
      s.startsWith('cli_fb_') ||
      s.startsWith('cli_pending_') ||
      s.startsWith('cli_fs_') ||
      s.startsWith('cli_reg_') ||
      s.startsWith('ONB_')
    );
  };

  // Limpar entradas não autorizadas ou bloqueadas no LocalVault
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const filtered = list.filter((a: any) => {
            const em = String(a?.email || '').toLowerCase().trim();
            const id = String(a?.id || '').trim();
            if (PROTECTED_CORE_EMAILS.has(em) || PROTECTED_CORE_IDS.has(id)) return true;
            if (isAutoOrSelfProvisionedId(id)) return false;
            if (matchesBlockedTerm(em) || matchesBlockedTerm(a?.companyName) || matchesBlockedTerm(id)) return false;
            return true;
          });
          if (filtered.length !== list.length) {
            localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(filtered));
          }
        }
      }
    } catch {
      // ignore local vault cleanup error
    }
  }

  const currentFbEmail = String(auth.currentUser?.email || '').toLowerCase().trim();
  if (!auth.currentUser || !auth.currentUser.emailVerified || currentFbEmail !== 'gersonjcumbane@gmail.com') {
    return { deletedDocs: 0, purgedEmails: [] };
  }

  const unauthorizedEmails = new Set<string>();
  const unauthorizedIds = new Set<string>();
  const approvedEmails = new Set<string>();

  // 1. Inspecionar solicitações de credenciais para identificar pedidos sem permissão do Fundador
  for (const reqCol of ['credential_requests', 'erp_credential_requests']) {
    try {
      const snap = await getDocs(collection(db, reqCol));
      for (const d of snap.docs) {
        const data: any = d.data() || {};
        const em = String(data.email || '').toLowerCase().trim();
        const st = String(data.status || '').toUpperCase().trim();
        const isApproved = st === 'CREDENCIAIS_ENVIADAS' || st === 'APROVADO';
        if (isApproved && em && !matchesBlockedTerm(em) && !matchesBlockedTerm(data.empresa) && !matchesBlockedTerm(data.nomeEmpresa)) {
          approvedEmails.add(em);
          continue;
        }
        // Pedido não aprovado pelo Fundador ou nome bloqueado: marcar para eliminação completa
        if (em && !PROTECTED_CORE_EMAILS.has(em)) unauthorizedEmails.add(em);
        if (d.id && !PROTECTED_CORE_IDS.has(d.id)) unauthorizedIds.add(d.id);
        if (data.id && !PROTECTED_CORE_IDS.has(String(data.id))) unauthorizedIds.add(String(data.id));
      }
    } catch {
      // ignore scan errors
    }
  }

  let deletedDocs = 0;
  const collectionsToScan = [
    'saas_clients',
    'erp_clients',
    'companies',
    'users',
    'credential_requests',
    'erp_credential_requests'
  ];

  for (const colName of collectionsToScan) {
    try {
      const snap = await getDocs(collection(db, colName));
      for (const d of snap.docs) {
        const data: any = d.data() || {};
        const docId = String(d.id || '').trim();
        const dataId = String(data.id || '').trim();
        const compId = String(data.companyId || '').trim();
        const emailNorm = String(data.email || '').toLowerCase().trim();

        if (
          PROTECTED_CORE_IDS.has(docId) ||
          PROTECTED_CORE_IDS.has(dataId) ||
          PROTECTED_CORE_EMAILS.has(emailNorm)
        ) {
          continue;
        }

        const candidateText = [
          docId,
          dataId,
          emailNorm,
          data.nome,
          data.companyName,
          data.tradeName,
          data.empresa,
          data.nomeEmpresa,
          data.responsavel,
          data.adminName
        ];

        const isBlockedName = candidateText.some(matchesBlockedTerm);
        const isAutoDoc =
          isAutoOrSelfProvisionedId(docId) ||
          isAutoOrSelfProvisionedId(dataId) ||
          isAutoOrSelfProvisionedId(compId);
        const isRequestedWithoutApproval =
          (colName === 'credential_requests' || colName === 'erp_credential_requests')
            ? String(data.status || '').toUpperCase().trim() !== 'CREDENCIAIS_ENVIADAS' &&
              String(data.status || '').toUpperCase().trim() !== 'APROVADO'
            : Boolean(emailNorm && unauthorizedEmails.has(emailNorm) && !approvedEmails.has(emailNorm));
        const isUnapprovedClientEntry =
          (colName === 'saas_clients' || colName === 'erp_clients' || colName === 'companies' || colName === 'users') &&
          !approvedEmails.has(emailNorm) &&
          (isAutoDoc || unauthorizedIds.has(docId) || unauthorizedIds.has(dataId) || unauthorizedIds.has(compId));

        if (isBlockedName || isRequestedWithoutApproval || isUnapprovedClientEntry) {
          if (emailNorm) {
            unauthorizedEmails.add(emailNorm);
            removeAccountFromLocalVault(emailNorm, dataId || docId);
          }
          await deleteDoc(doc(db, colName, d.id)).catch(() => {});
          deletedDocs += 1;
        }
      }
    } catch {
      // ignore collection scan error
    }
  }

  return {
    deletedDocs,
    purgedEmails: Array.from(unauthorizedEmails)
  };
}

// Test Connection to Firestore as per requirements
async function testConnection(retryCount = 0) {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log("Conectado com sucesso ao Firestore!");
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (retryCount < 1) {
        setTimeout(() => {
          void testConnection(retryCount + 1);
        }, 2000);
        return;
      }
      console.error("Por favor verifique a sua configuração do Firebase.");
    }
  }
}
void testConnection();
