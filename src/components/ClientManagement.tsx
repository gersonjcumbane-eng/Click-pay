import React, { useState, useEffect, useRef } from 'react';
import { 
  Building2, 
  Users, 
  Plus, 
  CheckCircle, 
  Printer, 
  MapPin, 
  Mail, 
  Phone, 
  FileText, 
  Briefcase, 
  Sparkles, 
  Coins, 
  ArrowRight,
  ShieldCheck,
  Percent,
  Trash2,
  Key,
  Lock,
  UserPlus,
  RefreshCw,
  ArrowUpRight,
  Bell,
  Cloud,
  Download,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  Copy,
  ExternalLink,
  MessageCircle,
  CreditCard,
  Send,
  X,
  AlertTriangle,
  LogIn
} from 'lucide-react';
import { useToast, useConfirm } from '../context/ToastContext';
import {
  auth,
  db,
  collection,
  onSnapshot,
  query,
  limit,
  syncManagedClientBundleToFirestore,
  syncPaymentApprovalToFirestore,
  syncUpdatedCredentialsToFirestore,
  purgeEntityFromFirestore,
  purgeUnauthorizedAndNamedEntitiesFromFirestore,
  authorizeGmailSender,
  signInWithGoogleAccount,
  sendFirebasePasswordResetEmail,
  ensureFreshFirebaseToken,
  isVerifiedFounderGoogleConnected,
  waitForVerifiedFounderGoogle
} from '../lib/firebase';
import { getDefaultNextBillingDate, baseDadosClientes } from '../db_tax';
import { scanFileForMalware } from '../lib/security';
import {
  getAuthHeaders,
  isFounderUser,
  hasGmailAuthorization,
  setMemoryFirebaseToken,
  setMemoryGoogleAccessToken
} from '../lib/authSession';
import { GATEWAY_TRANSFER_FEE_MZN, formatMzn, getPlanExtraSlipFeeMzn, getPlanFeeMzn } from '../lib/pricing';
import {
  computeDocumentHashCode,
  CLICKPAY_COMPUTER_NOTE,
  CLICKPAY_OFFICIAL_CONTACT
} from '../utils/documentUtils';
import { downloadBlobAsFile, generateA4CommercialDocPdfBlob } from '../lib/clientPdf';
import {
  getCompanyInitials,
  isRenderableLogoUrl,
  normalizeLogoToPngDataUrl
} from '../lib/logoUtils';

interface PaymentProofItem {
  id: string;
  empresaId: string;
  empresa: string;
  responsavel: string;
  nuit: string;
  email: string;
  telefone: string;
  planoEscolhido: string;
  planInternalCode: string;
  billingCycle: 'mensal' | 'anual';
  valorEsperado: number;
  feePorSlip: number;
  metodoTransferencia: string;
  referenciaTransferencia: string;
  valorTransferido: number;
  dataTransferencia: string;
  comprovativoNome: string;
  comprovativoMimeType: string;
  comprovativoTamanhoBytes: number;
  hasProofFile?: boolean;
  status: 'PENDENTE_PAGAMENTO' | 'CREDENCIAIS_ENVIADAS' | 'REJEITADO';
  motivoRejeicao?: string;
  activationCodePrefix?: string;
  criadoEm: string;
  aprovadoEm?: string;
  ativadoEm?: string;
}

interface IssuedCredModalState {
  empresa: string;
  email: string;
  password: string;
  activationCode: string;
  plano: string;
  billingCycle: 'mensal' | 'anual';
  feeBase: number;
  nextBillingDate: string;
  mailtoUrl: string;
  whatsappUrl: string;
  emailDelivery?: { sucesso?: boolean; gateway?: string; erro?: string; error?: string; to?: string[]; cc?: string[] };
  founderEmails?: string[];
  cloudSync?: {
    firebaseAuthSynced?: boolean;
    firebaseAuthStatus?: string;
    firebaseAuthMessage?: string;
    firestoreSynced?: boolean;
    firestoreSyncedDocs?: number;
    firestoreReason?: string;
    firestoreError?: string;
  };
}

interface PreviewProofModalState {
  id: string;
  fileName: string;
  mimeType: string;
  base64: string;
  sizeBytes: number;
}

interface ClientCompany {
  id: string;
  nome: string;
  nuit: string;
  endereco: string;
  provincia: string;
  distrito: string;
  regime_iva: string;
  nuel: string;
  email: string;
  telefone: string;
  logo: string;
  fee_base: number;
  fee_por_slip: number;
  countEmployees: number;
  payrollGrossTotal: number;
  billingFeeMzn: number;
  isActive: boolean;
  password?: string;
  subscription_status?: 'ativo' | 'suspenso' | 'pendente';
  subscription_plan?: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  next_billing_date?: string;
}

function numeroParaExtenso(num: number): string {
  if (num === 0) return "Zero Meticais";
  
  const unidades = ["", "Um", "Dois", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove"];
  const dezenas_10_19 = ["Dez", "Onze", "Doze", "Treze", "Catorze", "Quinze", "Dezasseis", "Dezassete", "Dezoito", "Dezanove"];
  const dezenas = ["", "", "Vinte", "Trinta", "Quarenta", "Cinquenta", "Sessenta", "Setenta", "Oitenta", "Noventa"];
  const centenas = ["", "Cento", "Duzentos", "Trezentos", "Quatrocentos", "Quinhentos", "Seiscentos", "Setecentos", "Oitocentos", "Novecentos"];

  function converterGrupo(n: number): string {
    if (n === 0) return "";
    let extenso = "";
    const c = Math.floor(n / 100);
    const d = Math.floor((n % 100) / 10);
    const u = n % 10;

    if (c > 0) {
      if (c === 1 && d === 0 && u === 0) {
        extenso += "Cem";
      } else {
        extenso += centenas[c];
      }
    }

    if (d > 0) {
      if (extenso !== "") extenso += " e ";
      if (d === 1) {
        extenso += dezenas_10_19[u];
        return extenso;
      } else {
        extenso += dezenas[d];
      }
    }

    if (u > 0) {
      if (extenso !== "") extenso += " e ";
      extenso += unidades[u];
    }

    return extenso;
  }

  const inteira = Math.floor(num);
  const centavos = Math.round((num - inteira) * 100);

  let resultado = "";

  if (inteira > 0) {
    const milhoes = Math.floor(inteira / 1000000);
    const milhares = Math.floor((inteira % 1000000) / 1000);
    const unidades_fim = inteira % 1000;

    let partes: string[] = [];

    if (milhoes > 0) {
      partes.push(converterGrupo(milhoes) + (milhoes === 1 ? " Milhão" : " Milhões"));
    }
    if (milhares > 0) {
      partes.push(converterGrupo(milhares) + " Mil");
    }
    if (unidades_fim > 0) {
      partes.push(converterGrupo(unidades_fim));
    }

    resultado = partes.join(" e ") + (inteira === 1 ? " Metical" : " Meticais");
  }

  if (centavos > 0) {
    if (resultado !== "") resultado += " e ";
    resultado += converterGrupo(centavos) + (centavos === 1 ? " Centavo" : " Centavos");
  }

  return resultado;
}

interface ClientManagementProps {
  onCompanySwitched: () => void;
  userRole?: string | null;
}

export default function ClientManagement({ onCompanySwitched, userRole }: ClientManagementProps) {
  const { showSuccess, showError, showInfo } = useToast();
  const confirmAction = useConfirm();
  const isSuperAdmin = isFounderUser(userRole);
  const [clients, setClients] = useState<ClientCompany[]>([]);
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const deletedEmailsRef = useRef<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form states for creating a new client
  const [showAddForm, setShowAddForm] = useState(false);
  const [nome, setNome] = useState('');
  const [nuit, setNuit] = useState('');
  const [endereco, setEndereco] = useState('');
  const [provincia, setProvincia] = useState('Maputo Cidade');
  const [distrito, setDistrito] = useState('KaMpfumo');
  const [regimeIva, setRegimeIva] = useState('Geral (16%)');
  const [nuel, setNuel] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [logo, setLogo] = useState('');
  const [feeBase, setFeeBase] = useState(() => String(getPlanFeeMzn('Bronze')));
  const [feePorSlip, setFeePorSlip] = useState(() => String(getPlanExtraSlipFeeMzn('Bronze')));
  const [newPassword, setNewPassword] = useState('');
  const [subStatus, setSubStatus] = useState<'ativo' | 'suspenso' | 'pendente'>('ativo');
  const [subPlan, setSubPlan] = useState<'Bronze' | 'Silver' | 'Gold' | 'Platinum'>('Bronze');
  const [nextBillingDate, setNextBillingDate] = useState(() => getDefaultNextBillingDate());

  // Selected client for generating a services invoice & subscription dashboard
  const [selectedInvoiceClient, setSelectedInvoiceClient] = useState<ClientCompany | null>(null);
  const [documentType, setDocumentType] = useState<'fatura' | 'recibo'>('fatura');

  // Edit fields state for managing the subscription of selected client
  const [editStatus, setEditStatus] = useState<'ativo' | 'suspenso' | 'pendente'>('ativo');
  const [editPlan, setEditPlan] = useState<'Bronze' | 'Silver' | 'Gold' | 'Platinum'>('Bronze');
  const [editFeeBase, setEditFeeBase] = useState(() => String(getPlanFeeMzn('Bronze')));
  const [editFeePorSlip, setEditFeePorSlip] = useState(() => String(getPlanExtraSlipFeeMzn('Bronze')));
  const [editNextBillingDate, setEditNextBillingDate] = useState(() => getDefaultNextBillingDate());
  const [editPassword, setEditPassword] = useState('');
  const [editPreviousPassword, setEditPreviousPassword] = useState('');
  const [editLogo, setEditLogo] = useState('');
  const [updatingSubscription, setUpdatingSubscription] = useState(false);
  const [impersonatingClientId, setImpersonatingClientId] = useState<string | null>(null);

  // Solicitações de Credenciais em tempo real (Firebase + API)
  const [credentialRequests, setCredentialRequests] = useState<any[]>([]);
  const [firebaseSynced, setFirebaseSynced] = useState<boolean>(true);

  // Validação de Comprovativos de Transferência (Pré-Ativação)
  const [paymentProofs, setPaymentProofs] = useState<PaymentProofItem[]>([]);
  const [loadingProofs, setLoadingProofs] = useState(false);
  const [confirmingProofId, setConfirmingProofId] = useState<string | null>(null);
  const [rejectingProofId, setRejectingProofId] = useState<string | null>(null);
  const [activeRejectId, setActiveRejectId] = useState<string | null>(null);
  const [rejectReasonText, setRejectReasonText] = useState('');
  const [issuedCredModal, setIssuedCredModal] = useState<IssuedCredModalState | null>(null);
  const [previewProofModal, setPreviewProofModal] = useState<PreviewProofModalState | null>(null);
  const [loadingProofFileId, setLoadingProofFileId] = useState<string | null>(null);
  const [purgingUnauthorized, setPurgingUnauthorized] = useState(false);
  const [deletingRequestId, setDeletingRequestId] = useState<string | null>(null);
  const [addingClient, setAddingClient] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [isGoogleCloudConnected, setIsGoogleCloudConnected] = useState<boolean>(() => isVerifiedFounderGoogleConnected());
  const autoCloudSyncDoneRef = React.useRef<boolean>(false);
  const [sendingResetEmail, setSendingResetEmail] = useState<string | null>(null);
  const [cloudSyncWarning, setCloudSyncWarning] = useState<{
    message: string;
    reason?: string;
    email?: string;
    firebaseAuthStatus?: string;
    companyId?: string;
  } | null>(null);

  // Estados para Gestão Dinâmica de Logins Firebase
  const [fbUsers, setFbUsers] = useState<any[]>([]);
  const [loadingFbUsers, setLoadingFbUsers] = useState(false);
  const [newFbEmail, setNewFbEmail] = useState('');
  const [newFbPassword, setNewFbPassword] = useState('');
  const [newFbRole, setNewFbRole] = useState('CLIENTE_EMPRESA');
  const [newFbCompanyId, setNewFbCompanyId] = useState('');
  const [editingUserEmail, setEditingUserEmail] = useState<string | null>(null);
  const [editingUserPassword, setEditingUserPassword] = useState('');
  const [isEmailPasswordDisabled, setIsEmailPasswordDisabled] = useState(false);
  const [fbProjectId, setFbProjectId] = useState('future-charter-96ppv');

  // Sync selected client and its subscription form
  const selectInvoiceClientAndSync = (client: ClientCompany) => {
    setSelectedInvoiceClient(client);
    setEditStatus(client.subscription_status || 'ativo');
    setEditPlan(client.subscription_plan || 'Bronze');
    setEditFeeBase(client.fee_base.toString());
    setEditFeePorSlip(client.fee_por_slip.toString());
    setEditNextBillingDate(client.next_billing_date || getDefaultNextBillingDate());
    setEditPassword('');
    setEditPreviousPassword('');
    setEditLogo(client.logo || '');
  };

  const handleImpersonateClient = async (client: ClientCompany) => {
    const emailNorm = String(client.email || '').toLowerCase().trim();
    if (!emailNorm) {
      showError('Esta empresa ainda não tem um e-mail de acesso configurado.');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Entrar na Conta da Empresa',
      message: `Deseja abrir sessão direta como "${client.nome}" (${emailNorm})? Poderá terminar sessão para voltar à sua conta de Fundador.`,
      confirmText: 'Entrar na Conta',
      variant: 'info'
    });
    if (!confirmed) return;

    try {
      setImpersonatingClientId(client.id);
      const res = await fetch('/api/clients/impersonate', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ companyId: client.id, email: emailNorm })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.sucesso || !data?.token || !data?.usuario) {
        throw new Error(data?.erro || data?.error || 'Não foi possível entrar nesta conta.');
      }
      setMemoryFirebaseToken('');
      setMemoryGoogleAccessToken('');
      localStorage.setItem('paytek_auth', 'true');
      localStorage.setItem('paytek_token', data.token);
      localStorage.setItem('paytek_role', data.usuario.funcao);
      localStorage.setItem('paytek_user', data.usuario.email || emailNorm);
      localStorage.setItem('paytek_company_id', data.usuario.empresa_id || client.id);
      localStorage.setItem('paytek_company_name', data.usuario.nome_empresa || client.nome);
      if (data.usuario.subscription_plan) localStorage.setItem('paytek_sub_plan', data.usuario.subscription_plan);
      if (data.usuario.subscription_status) localStorage.setItem('paytek_sub_status', data.usuario.subscription_status);
      if (data.usuario.next_billing_date) localStorage.setItem('paytek_sub_expire', data.usuario.next_billing_date);
      showSuccess(data.mensagem || `Sessão aberta como ${client.nome}.`);
      setTimeout(() => window.location.reload(), 250);
    } catch (err: any) {
      showError(err?.message || 'Erro ao aceder à conta cliente.');
    } finally {
      setImpersonatingClientId(null);
    }
  };

  const fetchFbUsers = async () => {
    if (!isSuperAdmin) return;
    try {
      setLoadingFbUsers(true);
      const res = await fetch('/api/firebase-auth/users', { headers: getAuthHeaders() });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        if (data && typeof data === 'object' && 'users' in data) {
          setFbUsers(data.users || []);
          setIsEmailPasswordDisabled(!!data.isEmailPasswordProviderDisabled);
          if (data.projectId) {
            setFbProjectId(data.projectId);
          }
        } else if (Array.isArray(data)) {
          setFbUsers(data);
        }
      }
    } catch (err) {
      console.error('Erro ao ler utilizadores Firebase:', err);
    } finally {
      setLoadingFbUsers(false);
    }
  };

  const fetchClients = async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      await ensureFreshFirebaseToken();
      const res = await fetch('/api/clients', { headers: getAuthHeaders() });
      const isJson = res.ok && (res.headers.get('content-type') || '').includes('application/json');
      const data = isJson ? await res.json() : [];
      const cleanClients = (Array.isArray(data) ? data : []).filter(
        (c: ClientCompany) => !isExcludedUnauthorizedOrNamed(c.id, c.nome, c.email)
      );
      setClients(cleanClients);
      setError(null);
      
      const active = cleanClients.find((c: ClientCompany) => c.isActive);
      if (active && !selectedInvoiceClient) {
        selectInvoiceClientAndSync(active);
      } else if (selectedInvoiceClient) {
        const updatedSelected = cleanClients.find((c: ClientCompany) => c.id === selectedInvoiceClient.id);
        if (updatedSelected) {
          selectInvoiceClientAndSync(updatedSelected);
        }
      }
    } catch (err: any) {
      setClients([]);
      setError(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchCredentialRequests = async () => {
    if (!isSuperAdmin) return;
    try {
      const res = await fetch('/api/admin/credential-requests', { headers: getAuthHeaders() });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setCredentialRequests(prev => {
            const combined = [...prev].filter(
              (c) => !isExcludedUnauthorizedOrNamed(c.id, c.empresa, c.responsavel, c.email)
            );
            data.forEach(item => {
              if (
                !isExcludedUnauthorizedOrNamed(item.id, item.empresa, item.responsavel, item.email) &&
                !combined.some(c => c.id === item.id)
              ) {
                combined.unshift(item);
              }
            });
            return combined;
          });
        }
      }
    } catch (e) {
      console.warn('Erro ao buscar solicitações de credenciais:', e);
    }
  };

  const fetchPaymentProofs = async () => {
    if (!isSuperAdmin) return;
    try {
      setLoadingProofs(true);
      const res = await fetch('/api/admin/payment-proofs', { headers: getAuthHeaders() });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setPaymentProofs(
            data.filter((p: PaymentProofItem) => !isExcludedUnauthorizedOrNamed(p.id, p.empresa, p.responsavel, p.email))
          );
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar comprovativos de transferência:', e);
    } finally {
      setLoadingProofs(false);
    }
  };

  const isExcludedUnauthorizedOrNamed = (...fields: any[]) =>
    fields.some((f) => {
      const s = String(f || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const compact = s.replace(/\s+/g, '');
      return (
        s.includes('postcode') ||
        compact.includes('postcode&addresses') ||
        s.includes('dress code') ||
        compact.includes('dresscode') ||
        s.startsWith('cli_google_') ||
        s.startsWith('cli_fb_')
      );
    });

  useEffect(() => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    fetch('/api/admin/purge-unauthorized', {
      method: 'POST',
      headers: getAuthHeaders()
    }).catch(() => {});
    fetchClients();
    fetchFbUsers();
    fetchCredentialRequests();
    fetchPaymentProofs();

    let unsubReq: (() => void) | undefined;
    let unsubProofs: (() => void) | undefined;
    let unsubClients: (() => void) | undefined;

    const detachListeners = () => {
      if (unsubReq) {
        unsubReq();
        unsubReq = undefined;
      }
      if (unsubProofs) {
        unsubProofs();
        unsubProofs = undefined;
      }
      if (unsubClients) {
        unsubClients();
        unsubClients = undefined;
      }
    };

    const attachVerifiedFounderListeners = () => {
      if (unsubReq || unsubProofs || unsubClients) return;
      try {
        unsubReq = onSnapshot(query(collection(db, 'credential_requests'), limit(100)), (snap) => {
          const list: any[] = [];
          snap.forEach((d) => {
            const data: any = d.data() || {};
            const st = String(data.status || '').toUpperCase();
            if (
              st !== 'REJEITADO' &&
              !isExcludedUnauthorizedOrNamed(d.id, data.empresa, data.responsavel, data.email)
            ) {
              list.push({ id: d.id, ...data });
            }
          });
          if (list.length > 0) {
            setCredentialRequests(prev => {
              const combined = [...prev];
              list.forEach(item => {
                if (!combined.some(c => c.id === item.id)) {
                  combined.unshift(item);
                  showSuccess(`Nova solicitação de credenciais recebida: ${item.empresa || item.email}`);
                }
              });
              return combined;
            });
          }
        }, () => {
          // ignore permission teardown warnings
        });
      } catch {
        // ignore listener setup error
      }

      try {
        unsubProofs = onSnapshot(query(collection(db, 'erp_credential_requests'), limit(100)), (snap) => {
          const fsProofs: PaymentProofItem[] = [];
          snap.forEach((d) => {
            const item: any = d.data() || {};
            if (isExcludedUnauthorizedOrNamed(d.id, item.id, item.nomeEmpresa, item.nomeResponsavel, item.email)) {
              return;
            }
            if (item.metodoTransferencia || item.referenciaTransferencia || item.status === 'PENDENTE_PAGAMENTO') {
              fsProofs.push({
                id: String(item.id || d.id),
                empresaId: `cli_pending_${item.id || d.id}`,
                empresa: String(item.nomeEmpresa || 'Empresa ClickPay'),
                responsavel: String(item.nomeResponsavel || item.nomeEmpresa || 'Responsável'),
                email: String(item.email || ''),
                telefone: String(item.telefone || ''),
                nuit: String(item.nuit || ''),
                planoEscolhido: String(item.planoEscolhido || 'Starter'),
                planInternalCode: String(item.planoEscolhido || 'Bronze'),
                billingCycle: item.cicloFaturacao === 'anual' ? 'anual' : 'mensal',
                valorEsperado: Number(item.precoMensal) || 0,
                feePorSlip: getPlanExtraSlipFeeMzn(item.planoEscolhido || 'Starter'),
                metodoTransferencia: String(item.metodoTransferencia || 'Transferência'),
                referenciaTransferencia: String(item.referenciaTransferencia || '—'),
                valorTransferido: Number(item.valorTransferido) || Number(item.precoMensal) || 0,
                dataTransferencia: String(item.dataTransferencia || item.dataSolicitacao || ''),
                comprovativoNome: String(item.comprovativoNome || 'comprovativo'),
                comprovativoMimeType: 'application/octet-stream',
                comprovativoTamanhoBytes: 0,
                hasProofFile: false,
                status: (item.status as any) || 'PENDENTE_PAGAMENTO',
                activationCodePrefix: item.activationCodePrefix || '',
                motivoRejeicao: item.motivoRejeicao || '',
                criadoEm: String(item.dataSolicitacao || ''),
                aprovadoEm: item.aprovadoEm || ''
              });
            }
          });
          if (fsProofs.length > 0) {
            setPaymentProofs((prev) => {
              const combined = [...prev];
              fsProofs.forEach((fp) => {
                const idx = combined.findIndex((p) => p.id === fp.id);
                if (idx === -1) combined.unshift(fp);
              });
              return combined;
            });
          }
        }, () => {
          // ignore permission teardown warnings
        });
      } catch {
        // ignore listener setup error
      }

      try {
        unsubClients = onSnapshot(query(collection(db, 'saas_clients'), limit(100)), (snap) => {
          const fbClients: ClientCompany[] = [];
          snap.forEach((d) => {
            const data = d.data() || {};
            const dEmailNorm = String(data.email || '').toLowerCase().trim();
            const dCompId = String(data.companyId || d.id || '').trim();
            if (deletedIdsRef.current.has(d.id) || deletedIdsRef.current.has(dCompId) || (dEmailNorm && deletedEmailsRef.current.has(dEmailNorm))) {
              return;
            }
            if (isExcludedUnauthorizedOrNamed(d.id, data.id, data.companyName, data.tradeName, data.nome, data.email)) {
              return;
            }
            const rawSt = String(data.status || 'pendente').toLowerCase();
            if (rawSt !== 'ativo') {
              return;
            }
            const rawPlan = String(data.plan || 'Starter').toLowerCase();
            const normalizedPlan: 'Bronze' | 'Silver' | 'Gold' | 'Platinum' =
              rawPlan.includes('platinum') ? 'Platinum' :
              rawPlan.includes('gold') || rawPlan.includes('business') || rawPlan.includes('empresarial') ? 'Gold' :
              rawPlan.includes('silver') || rawPlan.includes('growth') || rawPlan.includes('profissional') ? 'Silver' :
              'Bronze';
            const fallbackFee = getPlanFeeMzn(normalizedPlan);
            fbClients.push({
              id: d.id,
              nome: String(data.companyName || data.tradeName || data.nome || 'Empresa ClickPay'),
              nuit: String(data.nuit || ''),
              endereco: String(data.address || data.endereco || 'Maputo'),
              provincia: String(data.provincia || 'Maputo Cidade'),
              distrito: String(data.distrito || 'KaMpfumo'),
              regime_iva: 'IVA Normal (16%)',
              nuel: String(data.nuel || ''),
              email: String(data.email || ''),
              telefone: String(data.phone || data.telefone || '+258 84 000 0000'),
              logo: String(data.logo || ''),
              subscription_status: 'ativo',
              subscription_plan: normalizedPlan,
              fee_base: Number(data.monthlyFee) || fallbackFee,
              fee_por_slip: getPlanExtraSlipFeeMzn(normalizedPlan),
              billingFeeMzn: Number(data.monthlyFee) || fallbackFee,
              next_billing_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
              countEmployees: 0,
              payrollGrossTotal: 0,
              isActive: false
            });
          });
          if (fbClients.length > 0) {
            setClients(prev => {
              const combined = [...prev];
              fbClients.forEach(fc => {
                const existingIdx = combined.findIndex(c => c.id === fc.id || (fc.email && c.email?.toLowerCase() === fc.email.toLowerCase()));
                if (existingIdx === -1) {
                  combined.unshift(fc);
                }
              });
              return combined;
            });
          }
        }, () => {
          // ignore permission teardown warnings
        });
      } catch {
        // ignore listener setup error
      }
    };

    waitForVerifiedFounderGoogle().then((connected) => {
      setIsGoogleCloudConnected(connected);
    });

    fetch('/api/clients/deleted-tombstones', { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (Array.isArray(data.ids)) {
          data.ids.forEach((cid: string) => cid && deletedIdsRef.current.add(String(cid)));
        }
        if (Array.isArray(data.emails)) {
          data.emails.forEach((em: string) => em && deletedEmailsRef.current.add(String(em).toLowerCase().trim()));
        }
      })
      .catch(() => {});

    const unsubAuth = auth.onIdTokenChanged(async (user) => {
      const fbEmail = String(user?.email || '').toLowerCase().trim();
      const verified = Boolean(
        user &&
          user.emailVerified &&
          (fbEmail === 'gersonjcumbane@gmail.com' ||
            fbEmail === 'click@payrolltech.co.mz')
      );
      setIsGoogleCloudConnected(verified);
      if (verified) {
        purgeUnauthorizedAndNamedEntitiesFromFirestore().catch(() => {});
        attachVerifiedFounderListeners();
        if (!autoCloudSyncDoneRef.current) {
          autoCloudSyncDoneRef.current = true;
          try {
            const tok = await user!.getIdToken();
            setMemoryFirebaseToken(tok);
            const syncRes = await fetch('/api/clients/sync-cloud', {
              method: 'POST',
              headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({})
            }).catch(() => null);
            if (syncRes && syncRes.ok) {
              setCloudSyncWarning(null);
              setFirebaseSynced(true);
            }
          } catch {
            // silent background flush
          }
        }
      } else {
        autoCloudSyncDoneRef.current = false;
        detachListeners();
      }
    });

    return () => {
      unsubAuth();
      detachListeners();
    };
  }, [isSuperAdmin]);

  const evaluateCloudSyncFeedback = (
    cloudSync: any,
    fsOutcome: any,
    targetEmail?: string,
    companyId?: string
  ) => {
    const isCloudOk = Boolean(cloudSync?.firestoreSynced || fsOutcome?.ok);
    const fbDrift = cloudSync?.firebaseAuthStatus === 'email_exists_unchanged';
    if (fbDrift) {
      setCloudSyncWarning({
        message:
          `A conta Firebase Auth de ${targetEmail || 'este cliente'} já existia com uma palavra-passe anterior. ` +
          `Envie o link oficial de redefinição Firebase ou peça ao cliente para usar "Actualizar Palavra-Passe com Google" no ecrã de login.`,
        reason: 'EMAIL_EXISTS_DRIFT',
        email: targetEmail,
        firebaseAuthStatus: cloudSync?.firebaseAuthStatus,
        companyId
      });
    } else if (!isCloudOk) {
      const detail =
        cloudSync?.firestoreError ||
        fsOutcome?.error ||
        'A sessão Google verificada do Fundador é obrigatória para gravar no Cloud Firestore.';
      setCloudSyncWarning({
        message:
          `Registo guardado apenas neste servidor local — não chegou ainda ao Cloud Firestore (${detail}). ` +
          `Clique em "Autorizar Google & Sincronizar Agora" para disponibilizar imediatamente no sistema no ar.`,
        reason: cloudSync?.firestoreReason || fsOutcome?.reason || 'NO_FIREBASE_SESSION',
        email: targetEmail,
        firebaseAuthStatus: cloudSync?.firebaseAuthStatus,
        companyId
      });
    } else {
      setCloudSyncWarning(null);
      setFirebaseSynced(true);
    }
    return { isCloudOk, fbDrift };
  };

  const handleSyncPortfolioToCloud = async (specificClientId?: string) => {
    if (syncingCloud) return false;
    try {
      setSyncingCloud(true);
      const currentFbEmail = String(auth.currentUser?.email || '').toLowerCase().trim();
      const hasVerifiedFounderGoogle = Boolean(
        auth.currentUser && auth.currentUser.emailVerified && currentFbEmail === 'gersonjcumbane@gmail.com'
      );
      if (!hasVerifiedFounderGoogle) {
        const gRes = await signInWithGoogleAccount();
        if (!gRes.ok) {
          showError(
            gRes.error ||
              'Entre com a conta Google verificada do Fundador (gersonjcumbane@gmail.com) para sincronizar o Cloud Firestore.'
          );
          return false;
        }
      }

      const res = await fetch('/api/clients/sync-cloud', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(specificClientId ? { clientId: specificClientId } : {})
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.sucesso) {
        const msg =
          data?.erro ||
          data?.error ||
          data?.mensagem ||
          'Não foi possível sincronizar o portfólio para o Cloud Firestore.';
        setCloudSyncWarning({
          message: msg,
          reason: data?.firestoreReason || 'FIRESTORE_ERROR',
          companyId: specificClientId
        });
        showError(msg);
        return false;
      }

      setCloudSyncWarning(null);
      setFirebaseSynced(true);
      showSuccess(data.mensagem || 'Portfólio de clientes sincronizado com sucesso no Cloud Firestore!');
      await Promise.all([fetchClients(), fetchFbUsers()]);
      return true;
    } catch (err: any) {
      showError(err?.message || 'Erro de rede ao sincronizar com o Cloud Firestore.');
      return false;
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleSendFirebaseReset = async (targetEmail: string) => {
    const emailNorm = String(targetEmail || '').toLowerCase().trim();
    if (!emailNorm || !emailNorm.includes('@')) {
      showError('Informe um e-mail válido para enviar a redefinição Firebase.');
      return;
    }
    try {
      setSendingResetEmail(emailNorm);
      const res = await fetch('/api/firebase-auth/send-password-reset', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email: emailNorm })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.sucesso) {
        showSuccess(data.mensagem || `Link oficial de redefinição Firebase enviado para ${emailNorm}!`);
        return;
      }
      const clientFallback = await sendFirebasePasswordResetEmail(emailNorm);
      if (clientFallback.ok) {
        showSuccess(`Link oficial de redefinição Firebase enviado para ${emailNorm}!`);
      } else {
        throw new Error(data?.erro || clientFallback.error || 'Não foi possível enviar o link de redefinição.');
      }
    } catch (err: any) {
      showError(err?.message || 'Erro ao enviar redefinição de palavra-passe Firebase.');
    } finally {
      setSendingResetEmail(null);
    }
  };

  const handleCreateFbUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFbEmail || !newFbPassword) {
      showError('Por favor, defina o e-mail e a palavra-passe do utilizador.');
      return;
    }
    if (newFbPassword.trim().length < 6) {
      showError('A palavra-passe deve ter no mínimo 6 caracteres.');
      return;
    }
    const emailNorm = newFbEmail.toLowerCase().trim();
    const targetCompanyId = newFbCompanyId || (clients[0]?.id || 'cli_bronze');
    try {
      await ensureFreshFirebaseToken();
      const res = await fetch('/api/firebase-auth/users', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          email: emailNorm,
          password: newFbPassword,
          role: newFbRole,
          companyId: targetCompanyId
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao sincronizar com o Firebase Auth.');

      const targetComp = clients.find(c => c.id === targetCompanyId);
      const isSecondaryTeamUser =
        newFbRole !== 'CLIENTE_EMPRESA' ||
        targetCompanyId === 'cli_founders' ||
        Boolean(targetComp?.email && targetComp.email.toLowerCase().trim() !== emailNorm);
      const fsOutcome = await syncUpdatedCredentialsToFirestore({
        email: emailNorm,
        newPassword: newFbPassword,
        clientId: targetCompanyId,
        companyId: targetCompanyId,
        isTeamUser: isSecondaryTeamUser,
        companyName: targetComp?.nome,
        nuit: targetComp?.nuit,
        plan: targetComp?.subscription_plan,
        feeBase: targetComp?.fee_base,
        role: newFbRole,
        status: targetComp?.subscription_status || 'ativo'
      });

      const { isCloudOk, fbDrift } = evaluateCloudSyncFeedback(
        data?.cloudSync,
        fsOutcome,
        emailNorm,
        targetCompanyId
      );

      if (fbDrift) {
        showInfo(
          `Utilizador guardado localmente, mas a conta Firebase Auth de ${emailNorm} já existia com outra senha. Envie o link de redefinição acima.`
        );
      } else if (!isCloudOk) {
        showInfo(
          `Utilizador registado localmente, mas não sincronizado no Cloud Firestore (${fsOutcome.error || 'autorize Google Verificado do Fundador'}).`
        );
      } else {
        showSuccess(
          data?.mensagem || 'Novo utilizador registado, sincronizado na nuvem Firebase e enviado ao Fundador!'
        );
      }
      setNewFbEmail('');
      setNewFbPassword('');
      fetchFbUsers();
      fetchClients();
    } catch (err: any) {
      showError(err.message || 'Erro ao criar conta de acesso.');
    }
  };

  const handleUpdateFbUser = async (email: string) => {
    if (!editingUserPassword || editingUserPassword.trim().length < 6) {
      showError('Defina uma nova palavra-passe com pelo menos 6 caracteres.');
      return;
    }
    const emailNorm = String(email || '').toLowerCase().trim();
    try {
      await ensureFreshFirebaseToken();
      const res = await fetch('/api/firebase-auth/users', {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          email: emailNorm,
          password: editingUserPassword
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Erro ao atualizar palavra-passe.');

      const comp = clients.find(c => String(c.email || '').toLowerCase().trim() === emailNorm);
      const fbUserEntry = fbUsers.find(u => String(u.email || '').toLowerCase().trim() === emailNorm);
      const isSecondaryTeamUser =
        Boolean(fbUserEntry?.role && fbUserEntry.role !== 'CLIENTE_EMPRESA' && fbUserEntry.role !== 'SUPER_ADMIN_PAYROLL') ||
        !comp;
      const fsOutcome = await syncUpdatedCredentialsToFirestore({
        email: emailNorm,
        newPassword: editingUserPassword,
        clientId: comp?.id || fbUserEntry?.companyId,
        companyId: comp?.id || fbUserEntry?.companyId,
        isTeamUser: isSecondaryTeamUser,
        companyName: comp?.nome || fbUserEntry?.companyName,
        nuit: comp?.nuit,
        plan: comp?.subscription_plan,
        feeBase: comp?.fee_base,
        role: fbUserEntry?.role,
        status: comp?.subscription_status || 'ativo'
      });

      const { isCloudOk, fbDrift } = evaluateCloudSyncFeedback(
        data?.cloudSync,
        fsOutcome,
        emailNorm,
        comp?.id
      );

      if (fbDrift) {
        showInfo(
          `Palavra-passe actualizada neste servidor, mas o Firebase Auth de ${emailNorm} manteve a senha antiga. Use "Enviar Link de Redefinição Firebase" no banner acima.`
        );
      } else if (!isCloudOk) {
        showInfo(
          `Palavra-passe actualizada localmente. Autorize a sua sessão Google Verificada para propagar para o Cloud Firestore.`
        );
      } else {
        showSuccess(
          data?.mensagem || `Palavra-passe de ${emailNorm} atualizada no Firebase e enviada ao Fundador!`
        );
      }
      setEditingUserEmail(null);
      setEditingUserPassword('');
      fetchFbUsers();
      fetchClients();
    } catch (err: any) {
      showError(err.message || 'Erro ao guardar nova senha.');
    }
  };

  const handleDeleteFbUser = async (email: string) => {
    const emailNorm = String(email || '').toLowerCase().trim();
    if (emailNorm === 'gersonjcumbane@gmail.com' || emailNorm === 'click@payrolltech.co.mz') {
      showError('Não é permitido desativar a conta mestre do Fundador.');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Eliminar Utilizador do Sistema & Firebase',
      message: `Tem a certeza que deseja eliminar permanentemente a conta ${emailNorm} do sistema e do Firebase?`,
      confirmText: 'Eliminar Conta',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }
    try {
      const res = await fetch(`/api/firebase-auth/users/${encodeURIComponent(emailNorm)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Erro ao apagar registo.');
      await purgeEntityFromFirestore({ email: emailNorm }).catch(() => {});
      setFbUsers((prev) => prev.filter((u) => String(u.email || '').toLowerCase().trim() !== emailNorm));
      showSuccess(`Utilizador ${emailNorm} eliminado do sistema e do Firebase com sucesso!`);
      fetchFbUsers();
      fetchClients();
    } catch (err: any) {
      showError(err.message || 'Erro ao eliminar conta.');
    }
  };

  const handleSelectClient = async (id: string) => {
    try {
      if (typeof window !== 'undefined' && id) {
        localStorage.setItem('paytek_company_id', id);
      }
      const res = await fetch('/api/clients/select', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id })
      });
      if (!res.ok) throw new Error('Erro ao alternar para esta empresa cliente.');
      await res.json();
      
      // Notify parent to reload main metrics (employees, contracts, settings)
      onCompanySwitched();
      
      // Re-fetch clients to update active badge
      await fetchClients();
    } catch (err: any) {
      showError(err.message || 'Erro ao alternar de contexto.');
    }
  };

  const handleDeleteClient = async (id: string, name: string) => {
    const confirmed = await confirmAction({
      title: 'Eliminar Cliente do ERP',
      message: `Tem a certeza que deseja eliminar o cliente "${name}" permanentemente do ERP? Esta ação é irreversível e apagará todos os colaboradores e processamentos associados.`,
      confirmText: 'Eliminar Cliente',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }
    const targetClient = clients.find(c => c.id === id);
    const targetEmail = targetClient?.email ? String(targetClient.email).toLowerCase().trim() : undefined;
    try {
      await ensureFreshFirebaseToken().catch(() => null);
      const res = await fetch(`/api/clients/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Não foi possível eliminar o cliente.');

      deletedIdsRef.current.add(id);
      if (Array.isArray(data?.deletedClientIds)) {
        data.deletedClientIds.forEach((cid: string) => cid && deletedIdsRef.current.add(String(cid)));
      }
      if (targetEmail && targetEmail !== 'gersonjcumbane@gmail.com' && targetEmail !== 'click@payrolltech.co.mz') {
        deletedEmailsRef.current.add(targetEmail);
      }

      const clientPurge = await purgeEntityFromFirestore({
        clientId: id,
        email: targetEmail,
        name
      });

      if (typeof window !== 'undefined' && localStorage.getItem('paytek_company_id') === id) {
        localStorage.setItem('paytek_company_id', 'cli_founders');
      }

      setClients((prev) => prev.filter((c) => c.id !== id && !deletedIdsRef.current.has(c.id)));
      if (selectedInvoiceClient?.id === id) {
        setSelectedInvoiceClient(null);
      }

      const cloudWarning =
        data?.firestoreWarning && clientPurge.errors.length > 0
          ? data.firestoreWarning
          : data?.cloudSqlWarning || null;
      if (cloudWarning) {
        showInfo(`Cliente "${name}" removido e bloqueado contra restauro. Aviso na nuvem: ${cloudWarning}`);
      } else {
        showSuccess(`Cliente "${name}" eliminado permanentemente de todo o sistema.`);
      }
      onCompanySwitched();
      await fetchClients();
      await fetchFbUsers();
    } catch (err: any) {
      showError(err.message || 'Erro ao eliminar o cliente.');
    }
  };

  const handleDeleteCredentialRequest = async (reqItem: any) => {
    const label = reqItem.empresa || reqItem.email || reqItem.id;
    const confirmed = await confirmAction({
      title: 'Eliminar Solicitação de Acesso',
      message: `Remover o pedido de "${label}" e eliminar qualquer registo pendente associado no Firestore?`,
      confirmText: 'Eliminar Pedido',
      variant: 'danger'
    });
    if (!confirmed) return;

    try {
      setDeletingRequestId(reqItem.id);
      await fetch(`/api/admin/credential-requests/${encodeURIComponent(reqItem.id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      }).catch(() => null);
      await purgeEntityFromFirestore({
        requestId: reqItem.id,
        email: reqItem.email ? String(reqItem.email).toLowerCase().trim() : undefined,
        name: reqItem.empresa || undefined
      }).catch(() => {});
      setCredentialRequests((prev) => prev.filter((item) => item.id !== reqItem.id));
      showSuccess(`Pedido de "${label}" eliminado com sucesso.`);
    } catch {
      showError('Não foi possível eliminar a solicitação.');
    } finally {
      setDeletingRequestId(null);
    }
  };

  const handlePurgeUnauthorized = async () => {
    const confirmed = await confirmAction({
      title: 'Limpar Contas Não Autorizadas',
      message:
        'Remover utilizadores não autorizados (incluindo pedidos de credenciais sem aprovação do Fundador e contas auto-registadas) do servidor e do Firestore?',
      confirmText: 'Limpar Agora',
      variant: 'danger'
    });
    if (!confirmed) return;

    try {
      setPurgingUnauthorized(true);
      const [apiRes, fsRes] = await Promise.all([
        fetch('/api/admin/purge-unauthorized', {
          method: 'POST',
          headers: getAuthHeaders()
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        purgeUnauthorizedAndNamedEntitiesFromFirestore().catch(() => ({ deletedDocs: 0, purgedEmails: [] }))
      ]);
      const removedTotal =
        Number(apiRes?.removedUsers || 0) +
        Number(apiRes?.removedClients || 0) +
        Number(apiRes?.removedRequests || 0) +
        Number(fsRes?.deletedDocs || 0);
      showSuccess(
        removedTotal > 0
          ? `Limpeza concluída: ${removedTotal} registos não autorizados removidos.`
          : 'Base de dados limpa — nenhum utilizador não autorizado encontrado.'
      );
      await Promise.all([fetchClients(), fetchFbUsers(), fetchCredentialRequests(), fetchPaymentProofs()]);
    } catch {
      showError('Erro ao limpar utilizadores não autorizados.');
    } finally {
      setPurgingUnauthorized(false);
    }
  };

  const [sendingGmailCreds, setSendingGmailCreds] = useState(false);

  const handleSendIssuedCredsViaGmail = async () => {
    if (!issuedCredModal) return;
    try {
      setSendingGmailCreds(true);
      if (!hasGmailAuthorization()) {
        const authRes = await authorizeGmailSender();
        if (!authRes.ok) {
          showError(authRes.error || 'Não foi possível ligar a conta Gmail.');
          return;
        }
      }
      const founderList = issuedCredModal.founderEmails?.length
        ? issuedCredModal.founderEmails.join(', ')
        : 'e-mails do Fundador';
      const confirmed = await confirmAction({
        title: 'Confirmar Envio de E-mail via Gmail',
        message: `Confirma o envio real das credenciais de "${issuedCredModal.empresa}" para ${issuedCredModal.email} com cópia para ${founderList}?`,
        confirmText: 'Enviar via Gmail Agora',
        variant: 'info'
      });
      if (!confirmed) return;

      const res = await fetch('/api/mail/send-credentials', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          actionTitle: `Credenciais ClickPay ERP (${issuedCredModal.empresa})`,
          clientEmail: issuedCredModal.email,
          companyName: issuedCredModal.empresa,
          name: issuedCredModal.empresa,
          password: issuedCredModal.password,
          role: 'CLIENTE_EMPRESA',
          plan: issuedCredModal.plano,
          feeBase: issuedCredModal.feeBase,
          activationCode: issuedCredModal.activationCode,
          nextBillingDate: issuedCredModal.nextBillingDate
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.sucesso) {
        if (data?.emailDelivery) {
          setIssuedCredModal((prev) => (prev ? { ...prev, emailDelivery: data.emailDelivery } : prev));
        }
        throw new Error(data?.erro || 'Falha ao enviar e-mail via Gmail.');
      }
      setIssuedCredModal((prev) =>
        prev
          ? {
              ...prev,
              emailDelivery: data.emailDelivery,
              founderEmails: data.founderEmails || prev.founderEmails
            }
          : prev
      );
      showSuccess(`E-mail enviado via ${data.emailDelivery?.gateway || 'Gmail'} para ${issuedCredModal.email} e Fundador!`);
    } catch (err: any) {
      showError(err?.message || 'Erro ao enviar e-mail via Gmail.');
    } finally {
      setSendingGmailCreds(false);
    }
  };

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingClient) return;
    if (!nome || !nuit) {
      showError('Nome da Empresa e NUIT são obrigatórios.');
      return;
    }

    const cleanEmailInput = email.toLowerCase().trim();
    if (cleanEmailInput && hasGmailAuthorization()) {
      const confirmed = await confirmAction({
        title: 'Confirmar Criação e Envio de E-mail',
        message: `Confirma o registo de "${nome}" e o envio das credenciais via Gmail para ${cleanEmailInput} e equipa do Fundador?`,
        confirmText: 'Registar e Enviar E-mail',
        variant: 'info'
      });
      if (!confirmed) return;
    }

    try {
      setAddingClient(true);
      await ensureFreshFirebaseToken();
      const res = await fetch('/api/clients', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          nome,
          nuit,
          endereco,
          provincia,
          distrito,
          regime_iva: regimeIva,
          nuel,
          email,
          telefone,
          logo: logo || undefined,
          fee_base: Number(feeBase),
          fee_por_slip: Number(feePorSlip),
          password: newPassword,
          subscription_status: subStatus,
          subscription_plan: subPlan,
          next_billing_date: nextBillingDate
        })
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resData?.error || resData?.erro || 'Erro ao registar nova empresa cliente.');
      }

      const createdId = resData.cliente?.id || `cli_${Date.now()}`;
      const effectivePwd = resData.issuedPassword || newPassword;
      const cleanEmail = email.toLowerCase().trim();

      const fsOutcome = await syncManagedClientBundleToFirestore({
        id: createdId,
        nome,
        nuit,
        email: cleanEmail || `${createdId}@clickpay.co.mz`,
        telefone,
        endereco,
        provincia,
        distrito,
        plan: subPlan,
        status: subStatus,
        feeBase: Number(feeBase),
        nextBillingDate,
        password: effectivePwd || undefined,
        logo: logo || ''
      });

      const { isCloudOk, fbDrift } = evaluateCloudSyncFeedback(
        resData?.cloudSync,
        fsOutcome,
        cleanEmail,
        createdId
      );

      if (effectivePwd && cleanEmail) {
        setIssuedCredModal({
          empresa: nome,
          email: cleanEmail,
          password: effectivePwd,
          activationCode: 'ACESSO-DIRETO-ATIVADO',
          plano: subPlan,
          billingCycle: 'mensal',
          feeBase: Number(feeBase),
          nextBillingDate,
          mailtoUrl: resData.mailtoFounderUrl || '',
          whatsappUrl: telefone
            ? `https://wa.me/${telefone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`ClickPay ERP\nEmpresa: ${nome}\nE-mail: ${cleanEmail}\nPalavra-passe: ${effectivePwd}`)}`
            : '',
          emailDelivery: resData.emailDelivery,
          founderEmails: resData.founderEmails,
          cloudSync: {
            ...(resData.cloudSync || {}),
            firestoreSynced: isCloudOk,
            firestoreError: resData.cloudSync?.firestoreError || fsOutcome.error
          }
        });
      }

      if (fbDrift || !isCloudOk) {
        showInfo(
          fbDrift
            ? `Empresa registada, mas o Firebase Auth de ${cleanEmail} já existia com outra senha. Utilize o botão de redefinição Firebase.`
            : 'Empresa registada localmente, mas pendente de sincronização Cloud Firestore. Clique em "Autorizar Google & Sincronizar Agora".'
        );
      } else {
        showSuccess(
          resData.emailDelivery?.sucesso
            ? `Empresa registada, sincronizada no Firebase e e-mail enviado para ${cleanEmail || 'utilizador'} e Fundador!`
            : cleanEmail
            ? 'Empresa sincronizada na nuvem Firebase. Autorize o Gmail na janela seguinte para enviar o e-mail automático.'
            : 'Nova empresa cliente registada e sincronizada no Firebase com sucesso!'
        );
      }
      setShowAddForm(false);

      // Reset fields
      setNome('');
      setNuit('');
      setEndereco('');
      setNuel('');
      setEmail('');
      setTelefone('');
      setLogo('');
      setFeeBase(String(getPlanFeeMzn('Bronze')));
      setFeePorSlip(String(getPlanExtraSlipFeeMzn('Bronze')));
      setNewPassword('');
      setSubStatus('ativo');
      setSubPlan('Bronze');
      setNextBillingDate(getDefaultNextBillingDate());

      fetchClients();
      fetchFbUsers();
    } catch (err: any) {
      showError(err.message || 'Erro ao submeter.');
    } finally {
      setAddingClient(false);
    }
  };

  const handleUpdateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoiceClient) return;
    if (editPassword.trim() && selectedInvoiceClient.email && hasGmailAuthorization()) {
      const confirmed = await confirmAction({
        title: 'Confirmar Actualização e Envio de Credenciais',
        message: `Confirma a actualização da palavra-passe de "${selectedInvoiceClient.nome}" e o envio via Gmail para ${selectedInvoiceClient.email} e equipa do Fundador?`,
        confirmText: 'Actualizar e Enviar E-mail',
        variant: 'info'
      });
      if (!confirmed) return;
    }
    try {
      setUpdatingSubscription(true);
      await ensureFreshFirebaseToken();
      const res = await fetch('/api/clients/update-subscription', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          id: selectedInvoiceClient.id,
          status: editStatus,
          plan: editPlan,
          fee_base: Number(editFeeBase),
          fee_por_slip: Number(editFeePorSlip),
          next_billing_date: editNextBillingDate,
          password: editPassword,
          ...(editPreviousPassword.trim() ? { previousPassword: editPreviousPassword.trim() } : {}),
          logo: editLogo
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || data?.erro || 'Erro ao atualizar dados da assinatura SaaS.');
      }

      const fsOutcome = await syncManagedClientBundleToFirestore({
        id: selectedInvoiceClient.id,
        nome: selectedInvoiceClient.nome,
        nuit: selectedInvoiceClient.nuit,
        email: selectedInvoiceClient.email,
        telefone: selectedInvoiceClient.telefone,
        endereco: selectedInvoiceClient.endereco,
        provincia: selectedInvoiceClient.provincia,
        distrito: selectedInvoiceClient.distrito,
        plan: editPlan,
        status: editStatus,
        feeBase: Number(editFeeBase),
        nextBillingDate: editNextBillingDate,
        password: editPassword || undefined,
        logo: editLogo
      });

      const { isCloudOk, fbDrift } = evaluateCloudSyncFeedback(
        data?.cloudSync,
        fsOutcome,
        selectedInvoiceClient.email,
        selectedInvoiceClient.id
      );

      if (data?.cliente) {
        setSelectedInvoiceClient((prev) =>
          prev && prev.id === selectedInvoiceClient.id ? { ...prev, ...data.cliente } : prev
        );
      }

      if (data?.issuedPassword && selectedInvoiceClient.email) {
        setIssuedCredModal({
          empresa: selectedInvoiceClient.nome,
          email: selectedInvoiceClient.email,
          password: data.issuedPassword,
          activationCode: 'SENHA-ACTUALIZADA',
          plano: editPlan,
          billingCycle: 'mensal',
          feeBase: Number(editFeeBase),
          nextBillingDate: editNextBillingDate,
          mailtoUrl: data.mailtoFounderUrl || '',
          whatsappUrl: selectedInvoiceClient.telefone
            ? `https://wa.me/${selectedInvoiceClient.telefone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`ClickPay ERP\nEmpresa: ${selectedInvoiceClient.nome}\nE-mail: ${selectedInvoiceClient.email}\nNova Palavra-passe: ${data.issuedPassword}`)}`
            : '',
          emailDelivery: data.emailDelivery,
          founderEmails: data.founderEmails,
          cloudSync: {
            ...(data.cloudSync || {}),
            firestoreSynced: isCloudOk,
            firestoreError: data.cloudSync?.firestoreError || fsOutcome.error
          }
        });
      }

      if (fbDrift || !isCloudOk) {
        showInfo(
          fbDrift
            ? `Assinatura actualizada, mas o Firebase Auth de ${selectedInvoiceClient.email} já tinha outra senha. Envie o link de redefinição no aviso acima.`
            : 'Assinatura guardada localmente, mas pendente de sincronização Cloud Firestore. Clique em "Autorizar Google & Sincronizar Agora".'
        );
      } else {
        showSuccess(data.mensagem || 'Assinatura e credenciais sincronizadas na nuvem Firebase!');
      }
      setEditPassword('');
      setEditPreviousPassword('');
      await Promise.all([fetchClients(), fetchFbUsers()]);
    } catch (err: any) {
      showError(err.message || 'Erro ao guardar alterações.');
    } finally {
      setUpdatingSubscription(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handlePreviewProofFile = async (proofId: string) => {
    try {
      setLoadingProofFileId(proofId);
      const res = await fetch(`/api/admin/payment-proofs/${encodeURIComponent(proofId)}/file`, {
        headers: getAuthHeaders()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.base64) {
        throw new Error(data?.erro || 'Não foi possível carregar o ficheiro do comprovativo.');
      }
      setPreviewProofModal({
        id: proofId,
        fileName: data.fileName || 'comprovativo',
        mimeType: data.mimeType || 'application/octet-stream',
        base64: data.base64,
        sizeBytes: Number(data.sizeBytes) || 0
      });
    } catch (err: any) {
      showError(err?.message || 'Erro ao abrir comprovativo.');
    } finally {
      setLoadingProofFileId(null);
    }
  };

  const handleDownloadPreviewedFile = (file: PreviewProofModalState) => {
    try {
      const bin = atob(file.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: file.mimeType || 'application/octet-stream' });
      downloadBlobAsFile(blob, file.fileName || `comprovativo_${file.id}`);
    } catch {
      showError('Não foi possível descarregar o comprovativo.');
    }
  };

  const handleConfirmPaymentProof = async (proof: PaymentProofItem) => {
    const confirmed = await confirmAction({
      title: 'Confirmar Recepção do Pagamento',
      message: `Confirma que recebeu ${formatMzn(proof.valorTransferido)} (ref. ${proof.referenciaTransferencia}) de "${proof.empresa}"? O pacote ${proof.planoEscolhido} será activado e será emitido o código + credenciais de acesso.`,
      confirmText: 'Confirmar & Emitir Credenciais',
      variant: 'info'
    });
    if (!confirmed) return;

    try {
      setConfirmingProofId(proof.id);
      await ensureFreshFirebaseToken();
      const res = await fetch(`/api/admin/payment-proofs/${encodeURIComponent(proof.id)}/confirm`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({})
      }).catch(() => null);

      const isJson = !!res && (res.headers.get('content-type') || '').includes('application/json');
      const isStaticHost = !res || !isJson || res.status === 404 || res.status === 405;

      let data: any = null;
      if (!isStaticHost && res) {
        data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.credentials) {
          throw new Error(data?.erro || 'Erro ao confirmar pagamento.');
        }
      } else {
        const randBytes = new Uint8Array(6);
        window.crypto.getRandomValues(randBytes);
        const suffix = Array.from(randBytes).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase().slice(0, 8);
        const planSlug = String(proof.planoEscolhido || 'STD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3) || 'STD';
        const activationCode = `CP-${planSlug}-${suffix}`;
        const issuedPassword = `Cp@${suffix.slice(0, 6)}!26`;
        const billingDays = proof.billingCycle === 'anual' ? 365 : 30;
        const nextBillingDate = new Date(Date.now() + billingDays * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const plainBody = [
          `Olá ${proof.responsavel} (${proof.empresa}),`,
          ``,
          `Confirmamos a receção da sua transferência no ClickPay ERP!`,
          `Pacote Ativado: ${proof.planoEscolhido} (${proof.billingCycle === 'anual' ? 'Anual' : 'Mensal'})`,
          `Código de Ativação: ${activationCode}`,
          `E-mail de Acesso: ${proof.email}`,
          `Palavra-passe: ${issuedPassword}`,
          `Próxima Renovação: ${nextBillingDate}`
        ].join('\n');
        const phoneDigits = String(proof.telefone || '').replace(/[^0-9]/g, '');
        data = {
          request: { activationCodePrefix: `${activationCode.slice(0, 9)}••••` },
          credentials: {
            email: proof.email,
            password: issuedPassword,
            activationCode,
            plano: proof.planoEscolhido,
            billingCycle: proof.billingCycle,
            feeBase: proof.valorEsperado,
            nextBillingDate
          },
          mailtoUrl: `mailto:${proof.email}?subject=${encodeURIComponent(`Pagamento Confirmado ClickPay (${proof.planoEscolhido})`)}&body=${encodeURIComponent(plainBody)}`,
          whatsappUrl: phoneDigits ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(plainBody)}` : ''
        };
      }

      const fsApproved = await syncPaymentApprovalToFirestore({
        requestId: proof.id,
        companyId: proof.empresaId,
        email: proof.email,
        nomeEmpresa: proof.empresa,
        plan: proof.planoEscolhido,
        feeBase: proof.valorEsperado,
        nextBillingDate: data.credentials.nextBillingDate,
        newPassword: data.credentials.password,
        activationCodePrefix: data.request?.activationCodePrefix,
        approved: true
      }).catch(() => false);

      const effectiveCloudSync = {
        ...(data?.cloudSync || {}),
        firestoreSynced: Boolean(data?.cloudSync?.firestoreSynced || fsApproved)
      };
      evaluateCloudSyncFeedback(
        effectiveCloudSync,
        { ok: effectiveCloudSync.firestoreSynced },
        data.credentials.email,
        proof.empresaId
      );

      setPaymentProofs((prev) =>
        prev.map((p) =>
          p.id === proof.id
            ? { ...p, status: 'CREDENCIAIS_ENVIADAS', activationCodePrefix: data.request?.activationCodePrefix || p.activationCodePrefix }
            : p
        )
      );

      setIssuedCredModal({
        empresa: proof.empresa,
        email: data.credentials.email,
        password: data.credentials.password,
        activationCode: data.credentials.activationCode,
        plano: data.credentials.plano,
        billingCycle: data.credentials.billingCycle || proof.billingCycle,
        feeBase: Number(data.credentials.feeBase) || proof.valorEsperado,
        nextBillingDate: data.credentials.nextBillingDate,
        mailtoUrl: data.mailtoUrl || '',
        whatsappUrl: data.whatsappUrl || '',
        emailDelivery: data.emailDelivery,
        founderEmails: data.founderEmails,
        cloudSync: effectiveCloudSync
      });

      showSuccess(`Pagamento confirmado! Código e credenciais emitidos para ${proof.empresa}.`);
      if (!isStaticHost) {
        await Promise.all([fetchPaymentProofs(), fetchClients(), fetchFbUsers()]);
      }
    } catch (err: any) {
      showError(err?.message || 'Erro ao confirmar recepção do pagamento.');
    } finally {
      setConfirmingProofId(null);
    }
  };

  const handleRejectPaymentProof = async (proof: PaymentProofItem) => {
    const motivo = rejectReasonText.trim() || 'Comprovativo não validado na conta bancária/móvel. Por favor envie um novo comprovativo legível.';
    try {
      setRejectingProofId(proof.id);
      const res = await fetch(`/api/admin/payment-proofs/${encodeURIComponent(proof.id)}/reject`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ motivo })
      }).catch(() => null);

      const isJson = !!res && (res.headers.get('content-type') || '').includes('application/json');
      const isStaticHost = !res || !isJson || res.status === 404 || res.status === 405;

      if (!isStaticHost && res) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.erro || 'Erro ao recusar comprovativo.');
        }
      }

      await syncPaymentApprovalToFirestore({
        requestId: proof.id,
        companyId: proof.empresaId,
        email: proof.email,
        approved: false,
        motivoRejeicao: motivo
      }).catch(() => {});

      setPaymentProofs((prev) =>
        prev.map((p) => (p.id === proof.id ? { ...p, status: 'REJEITADO', motivoRejeicao: motivo } : p))
      );

      setActiveRejectId(null);
      setRejectReasonText('');
      showSuccess(`Comprovativo de ${proof.empresa} marcado como recusado.`);
      if (!isStaticHost) {
        await Promise.all([fetchPaymentProofs(), fetchClients()]);
      }
    } catch (err: any) {
      showError(err?.message || 'Erro ao recusar comprovativo.');
    } finally {
      setRejectingProofId(null);
    }
  };

  const handleCopyIssuedCredentials = async (modal: IssuedCredModalState) => {
    const text = [
      `ClickPay ERP — Credenciais & Código de Ativação`,
      `Empresa: ${modal.empresa}`,
      `Pacote: ${modal.plano} (${modal.billingCycle === 'anual' ? 'Anual' : 'Mensal'})`,
      `Código de Ativação: ${modal.activationCode}`,
      `E-mail de Acesso: ${modal.email}`,
      `Palavra-passe: ${modal.password}`,
      `Próxima Renovação: ${modal.nextBillingDate}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showSuccess('Código e credenciais copiados para a área de transferência!');
    } catch {
      showError('Não foi possível copiar automaticamente.');
    }
  };

  const handleDownloadIssuedTxt = (modal: IssuedCredModalState) => {
    const text = [
      `CLICKPAY ERP MOÇAMBIQUE — FICHA DE ATIVAÇÃO`,
      `==========================================`,
      `Empresa: ${modal.empresa}`,
      `Pacote Contratado: ${modal.plano} (${modal.billingCycle === 'anual' ? 'Anual' : 'Mensal'})`,
      `Mensalidade/Anuidade Base: ${formatMzn(modal.feeBase)}`,
      `Próxima Renovação: ${modal.nextBillingDate}`,
      ``,
      `Código de Ativação: ${modal.activationCode}`,
      `E-mail de Acesso: ${modal.email}`,
      `Palavra-passe Emitida: ${modal.password}`,
      `==========================================`
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    downloadBlobAsFile(blob, `Credenciais_${modal.empresa.replace(/[^a-zA-Z0-9_-]/g, '_')}.txt`);
  };

  if (!isSuperAdmin) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 mx-auto rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
          <Lock size={22} />
        </div>
        <h2 className="text-lg font-bold text-slate-950">Acesso Restrito ao Fundador</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          O Gestor de Clientes e o painel multi-empresa são exclusivos do Fundador da plataforma.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8 print:p-0" id="client-management-portal">
      
      {/* Page Title Header (Hidden during print) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-blue-900 uppercase tracking-wider block">
            Módulo Multi-Cliente &amp; Outsourcing
          </span>
          <h2 className="text-xl font-bold text-slate-950 tracking-tight">
            Painel do Gestor de Contas de Salários
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
            Gerencie múltiplos clientes de processamento de salários de forma centralizada. Apenas contas com aprovação explícita do Fundador acedem ao ERP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSyncPortfolioToCloud()}
            disabled={syncingCloud}
            className={`inline-flex items-center gap-1.5 px-3 py-2 border rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
              isGoogleCloudConnected
                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300'
            }`}
            title="Publicar empresas e credenciais para o Cloud Firestore (garante acesso no sistema no ar)"
          >
            <Cloud size={14} className={syncingCloud ? 'animate-pulse' : ''} />
            {syncingCloud
              ? 'A sincronizar nuvem...'
              : isGoogleCloudConnected
              ? 'Base de Dados Cloud Ligada · Sincronizar'
              : 'Ligar Google & Gravar na Base de Dados'}
          </button>
          <button
            type="button"
            onClick={handlePurgeUnauthorized}
            disabled={purgingUnauthorized}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            title="Remover contas que solicitaram credenciais ou entraram sem aprovação"
          >
            <Trash2 size={14} />
            {purgingUnauthorized ? 'A limpar...' : 'Limpar Não Autorizados'}
          </button>
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus size={15} />
            {showAddForm ? 'Fechar Formulário' : 'Novo Cliente Outsourcing'}
          </button>
        </div>
      </div>

      {!isGoogleCloudConnected && !cloudSyncWarning && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-amber-600 text-white rounded-xl shrink-0">
              <Cloud size={16} />
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs font-black text-amber-950 uppercase tracking-wider">
                Ligar Conta Google do Fundador para Gravação Directa na Base de Dados
              </h4>
              <p className="text-xs text-amber-900 leading-relaxed">
                Ligue uma vez a sua conta Google verificada (<strong>gersonjcumbane@gmail.com</strong>) para que todas as contas criadas vão directamente para o Cloud Firestore e funcionem em qualquer sessão ou endereço publicado.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={syncingCloud}
            onClick={() => handleSyncPortfolioToCloud()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
          >
            <Cloud size={14} />
            {syncingCloud ? 'A ligar...' : 'Ligar Google & Sincronizar Agora'}
          </button>
        </div>
      )}

      {cloudSyncWarning && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-amber-500 text-white rounded-xl shrink-0">
              <AlertTriangle size={16} />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-black text-amber-950 uppercase tracking-wider">
                Atenção à Sincronização na Nuvem (Sistema no Ar)
              </h4>
              <p className="text-xs text-amber-900 leading-relaxed">
                {cloudSyncWarning.message}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={syncingCloud}
              onClick={() => handleSyncPortfolioToCloud(cloudSyncWarning.companyId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold cursor-pointer"
            >
              <Cloud size={13} />
              {syncingCloud ? 'A sincronizar...' : 'Autorizar Google & Sincronizar Agora'}
            </button>
            {cloudSyncWarning.firebaseAuthStatus === 'email_exists_unchanged' && cloudSyncWarning.email && (
              <button
                type="button"
                disabled={sendingResetEmail === cloudSyncWarning.email}
                onClick={() => handleSendFirebaseReset(cloudSyncWarning.email!)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold cursor-pointer"
              >
                <Key size={13} />
                {sendingResetEmail === cloudSyncWarning.email
                  ? 'A enviar link...'
                  : 'Enviar Link de Redefinição Firebase'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCloudSyncWarning(null)}
              className="p-1.5 text-amber-700 hover:text-amber-950 rounded-lg cursor-pointer"
              aria-label="Dispensar aviso"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Painel de Validação de Transferências & Ativação de Contas */}
      <div className="bg-white border border-blue-200 rounded-2xl p-6 shadow-sm space-y-4 print:hidden" id="payment-proofs-validation-panel">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-blue-900 text-white rounded-xl shrink-0">
              <CreditCard size={18} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-black text-slate-950 uppercase tracking-wider">
                  Validação de Transferências &amp; Ativação de Contas
                </h3>
                {(() => {
                  const pendentes = paymentProofs.filter((p) => p.status === 'PENDENTE_PAGAMENTO').length;
                  return (
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      pendentes > 0
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                    }`}>
                      {pendentes} {pendentes === 1 ? 'Pendente de Confirmação' : 'Pendentes de Confirmação'}
                    </span>
                  );
                })()}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Nenhuma conta recém-criada avança para o ERP antes de validar o comprovativo e confirmar a recepção do valor. Ao confirmar, o cliente recebe o código de ativação e as credenciais do pacote escolhido.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchPaymentProofs}
            disabled={loadingProofs}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[11px] font-bold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw size={13} className={loadingProofs ? 'animate-spin' : ''} />
            Actualizar Comprovativos
          </button>
        </div>

        {loadingProofs && paymentProofs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            A carregar pedidos e comprovativos de transferência...
          </div>
        ) : paymentProofs.length === 0 ? (
          <div className="py-6 px-4 bg-slate-50 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-500">
            Ainda não existem pedidos pendentes de validação de transferência. Quando um cliente submeter um comprovativo no registo, aparecerá aqui e será enviado para <b>gersonjcumbane@gmail.com</b> e <b>click@payrolltech.co.mz</b>.
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {paymentProofs.map((proof) => {
              const isPending = proof.status === 'PENDENTE_PAGAMENTO';
              const isApproved = proof.status === 'CREDENCIAIS_ENVIADAS';
              const isRejected = proof.status === 'REJEITADO';
              const amountMatch = Number(proof.valorTransferido) >= Number(proof.valorEsperado);

              return (
                <div
                  key={proof.id}
                  className={`rounded-2xl p-4 border transition-all space-y-3 ${
                    isPending
                      ? 'bg-amber-50/40 border-amber-200'
                      : isApproved
                      ? 'bg-emerald-50/30 border-emerald-200'
                      : 'bg-rose-50/30 border-rose-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-xs font-black text-slate-950">{proof.empresa}</h4>
                        <span className="px-2 py-0.5 bg-blue-100 text-blue-900 rounded text-[9px] font-black uppercase">
                          {proof.planoEscolhido} · {proof.billingCycle === 'anual' ? 'Anual' : 'Mensal'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        <b>Resp.:</b> {proof.responsavel} · <b>NUIT:</b> <span className="font-mono">{proof.nuit}</span>
                      </p>
                      <p className="text-[11px] text-blue-900 font-mono font-bold">
                        {proof.email} <span className="text-slate-400">|</span> <span className="text-emerald-700">{proof.telefone}</span>
                      </p>
                    </div>

                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                      isPending
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : isApproved
                        ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                        : 'bg-rose-100 text-rose-900 border border-rose-300'
                    }`}>
                      {isPending && <Clock size={11} />}
                      {isApproved && <CheckCircle2 size={11} />}
                      {isRejected && <XCircle size={11} />}
                      {isPending ? 'Aguardando Confirmação' : isApproved ? 'Confirmado & Emitido' : 'Recusado'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white/90 border border-slate-200/80 rounded-xl p-2.5 text-[10px]">
                    <div>
                      <span className="text-slate-400 font-bold uppercase block text-[9px]">Canal</span>
                      <span className="font-extrabold text-slate-800">{proof.metodoTransferencia}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-bold uppercase block text-[9px]">Referência</span>
                      <span className="font-mono font-extrabold text-slate-900 select-all">{proof.referenciaTransferencia}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-bold uppercase block text-[9px]">Data Transf.</span>
                      <span className="font-mono font-bold text-slate-800">{proof.dataTransferencia}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-bold uppercase block text-[9px]">Valor Transferido</span>
                      <span className={`font-mono font-black ${amountMatch ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {formatMzn(proof.valorTransferido)}
                      </span>
                      <span className="block text-[8.5px] text-slate-400 font-mono">
                        Pacote: {formatMzn(proof.valorEsperado)}
                      </span>
                    </div>
                  </div>

                  {proof.comprovativoNome && (
                    <div className="flex items-center justify-between text-[10px] bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                      <span className="text-slate-600 font-semibold truncate">
                        📎 <b>Comprovativo:</b> {proof.comprovativoNome}
                        {proof.comprovativoTamanhoBytes ? ` (${Math.max(1, Math.round(proof.comprovativoTamanhoBytes / 1024))} KB)` : ''}
                      </span>
                      {proof.hasProofFile && (
                        <button
                          type="button"
                          onClick={() => handlePreviewProofFile(proof.id)}
                          disabled={loadingProofFileId === proof.id}
                          className="inline-flex items-center gap-1 text-blue-900 hover:text-blue-700 font-black uppercase text-[9.5px] shrink-0 ml-2 cursor-pointer"
                        >
                          <Eye size={12} />
                          {loadingProofFileId === proof.id ? 'A abrir...' : 'Ver Comprovativo'}
                        </button>
                      )}
                    </div>
                  )}

                  {isApproved && proof.activationCodePrefix && (
                    <div className="text-[10px] bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-emerald-900 font-medium flex flex-wrap items-center justify-between gap-2">
                      <span>
                        🔑 Código emitido: <b className="font-mono">{proof.activationCodePrefix}</b>
                        {proof.ativadoEm ? ' · Conta já activada pelo cliente' : ' · Aguardando activação do cliente'}
                      </span>
                    </div>
                  )}

                  {isRejected && proof.motivoRejeicao && (
                    <div className="text-[10px] bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-rose-900">
                      <b>Motivo da recusa:</b> {proof.motivoRejeicao}
                    </div>
                  )}

                  {activeRejectId === proof.id ? (
                    <div className="bg-white border border-rose-200 rounded-xl p-3 space-y-2">
                      <label className="text-[10px] font-bold text-rose-900 block">
                        Motivo da recusa do comprovativo (enviado ao cliente):
                      </label>
                      <input
                        type="text"
                        value={rejectReasonText}
                        onChange={(e) => setRejectReasonText(e.target.value)}
                        placeholder="Ex: Referência não localizada no extracto bancário."
                        className="w-full px-2.5 py-1.5 bg-rose-50/40 border border-rose-200 rounded-lg text-xs focus:outline-none focus:border-rose-500"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRejectId(null);
                            setRejectReasonText('');
                          }}
                          className="px-3 py-1 text-[10px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectPaymentProof(proof)}
                          disabled={rejectingProofId === proof.id}
                          className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white rounded-lg text-[10px] font-extrabold uppercase cursor-pointer"
                        >
                          {rejectingProofId === proof.id ? 'A recusar...' : 'Confirmar Recusa'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {!isApproved && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRejectId(proof.id);
                            setRejectReasonText('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-[10px] font-extrabold uppercase cursor-pointer transition-colors"
                        >
                          <XCircle size={13} />
                          Recusar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleConfirmPaymentProof(proof)}
                        disabled={confirmingProofId === proof.id}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white rounded-xl text-[10px] font-extrabold uppercase cursor-pointer shadow-xs transition-colors"
                      >
                        <CheckCircle2 size={13} />
                        {confirmingProofId === proof.id
                          ? 'A confirmar...'
                          : isApproved
                          ? 'Reemitir Código & Credenciais'
                          : 'Confirmar Pagamento & Emitir Código/Credenciais'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Painel de Notificações de Solicitação de Credenciais em Tempo Real */}
      {credentialRequests.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-5 shadow-xs space-y-3 print:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-amber-500 text-white rounded-xl">
                <Bell size={16} />
              </div>
              <div>
                <h3 className="text-xs font-black text-amber-950 uppercase tracking-wider">
                  Notificações de Solicitação de Credenciais ({credentialRequests.length})
                </h3>
                <p className="text-[11px] text-amber-800">
                  Clientes que solicitaram credenciais de acesso na página oficial (sincronizado via Firebase).
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {credentialRequests.slice(0, 6).map((req) => (
              <div key={req.id} className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs flex flex-col justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900">{req.empresa}</span>
                    <span className="text-[9px] font-black uppercase px-2 py-0.5 bg-blue-100 text-blue-900 rounded">
                      {req.plano || 'Starter'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 font-medium">
                    <b>Resp:</b> {req.responsavel || 'N/D'} | <b>NUIT:</b> {req.nuit || 'N/D'}
                  </p>
                  <p className="text-[11px] text-blue-900 font-mono font-bold">{req.email}</p>
                  <p className="text-[11px] text-emerald-700 font-bold">Tel: {req.telefone}</p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm(true);
                      setNome(req.empresa || '');
                      setNuit(req.nuit && req.nuit !== 'Não informado' ? req.nuit : '');
                      setEmail(req.email || '');
                      setTelefone(req.telefone || '');
                      setSubPlan(req.plano === 'Business' || req.plano === 'Gold' ? 'Gold' : req.plano === 'Growth' || req.plano === 'Silver' ? 'Silver' : 'Bronze');
                      setFeeBase(String(getPlanFeeMzn(req.plano)));
                      setFeePorSlip(String(getPlanExtraSlipFeeMzn(req.plano)));
                    }}
                    className="flex-1 py-1.5 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Provisionar Credenciais
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCredentialRequest(req)}
                    disabled={deletingRequestId === req.id}
                    className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-[10px] font-bold uppercase cursor-pointer transition-colors shrink-0 disabled:opacity-50"
                    title="Eliminar solicitação e bloquear acesso"
                  >
                    {deletingRequestId === req.id ? '...' : 'Eliminar'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Client Form Collapsible Panel (Hidden during print) */}
      {showAddForm && (
        <div className="bg-white rounded-2xl p-6 shadow-md border border-blue-100 space-y-6 print:hidden">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Building2 className="text-blue-900" size={18} />
              Registar Nova Empresa Cliente (Outsourcing)
            </h3>
            <p className="text-[11px] text-slate-500">
              Insira os dados de registo oficiais e configure o modelo comercial de facturação para processamento de salários.
            </p>
          </div>

          <form onSubmit={handleAddClient} className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Nome Oficial da Empresa *</label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Comercial Maputo Lda"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">NUIT Oficial (9 Dígitos) *</label>
              <input
                type="text"
                required
                maxLength={9}
                value={nuit}
                onChange={(e) => setNuit(e.target.value.replace(/\D/g, ''))}
                placeholder="Ex: 400123456"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">NUEL (Licença de Atividade)</label>
              <input
                type="text"
                value={nuel}
                onChange={(e) => setNuel(e.target.value)}
                placeholder="Ex: 10099443"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">E-mail de Contacto</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Ex: rh@cliente.co.mz"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Telefone Oficial</label>
              <input
                type="text"
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="Ex: +258 84 111 2222"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Regime de IVA</label>
              <select
                value={regimeIva}
                onChange={(e) => setRegimeIva(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              >
                <option value="Isento">Isento (Artigo 9 do CIVA)</option>
                <option value="Geral (16%)">Regime Geral (16% IVA)</option>
                <option value="Simplificado (12.5%)">Regime Simplificado (12.5%)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Endereço (Rua e Nº)</label>
              <input
                type="text"
                value={endereco}
                onChange={(e) => setEndereco(e.target.value)}
                placeholder="Ex: Av. 25 de Setembro, nº 500"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Província</label>
              <input
                type="text"
                value={provincia}
                onChange={(e) => setProvincia(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Distrito</label>
              <input
                type="text"
                value={distrito}
                onChange={(e) => setDistrito(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <label className="text-[11px] font-bold text-slate-700">Logótipo da Empresa Cliente (Upload PNG/JPG ou URL)</label>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  {isRenderableLogoUrl(logo) ? (
                    <img src={logo} alt="Preview" className="w-full h-full object-contain p-0.5" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="text-[10px] font-black text-slate-400">{getCompanyInitials(nome || 'EM')}</span>
                  )}
                </div>
                <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold cursor-pointer transition-colors shrink-0">
                  Carregar Ficheiro
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      if (file.size > 2 * 1024 * 1024) {
                        showError('O logótipo excede o limite de 2 MB.');
                        return;
                      }
                      const reader = new FileReader();
                      reader.onloadend = async () => {
                        const rawUrl = String(reader.result || '');
                        const av = await scanFileForMalware({
                          base64: rawUrl.split(',')[1] || '',
                          mimeType: file.type || 'image/png',
                          fileName: file.name,
                          maxBytes: 2 * 1024 * 1024
                        });
                        if (!av.safe) {
                          showError(`Ficheiro bloqueado: ${av.reason}`);
                          return;
                        }
                        try {
                          const normalized = await normalizeLogoToPngDataUrl(rawUrl, 280);
                          setLogo(normalized);
                        } catch {
                          setLogo(rawUrl);
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                <input
                  type="text"
                  value={logo}
                  onChange={(e) => setLogo(e.target.value)}
                  placeholder="Ou cole https://link.com/logo.png"
                  className="flex-1 min-w-[180px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
                />
                {logo && (
                  <button
                    type="button"
                    onClick={() => setLogo('')}
                    className="px-2.5 py-2 text-[11px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Fee Fixo Base Mensal (MT) *</label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-slate-400 text-xs font-mono font-bold">MT</span>
                <input
                  type="number"
                  required
                  value={feeBase}
                  onChange={(e) => setFeeBase(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Fee por Recibo de Salário (MT) *</label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-slate-400 text-xs font-mono font-bold">MT</span>
                <input
                  type="number"
                  required
                  value={feePorSlip}
                  onChange={(e) => setFeePorSlip(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Senha do Cliente (SaaS · opcional p/ auto-geração)</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Deixe vazio para gerar senha forte automática"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900 font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Plano de Assinatura *</label>
              <select
                value={subPlan}
                onChange={(e) => {
                  const next = e.target.value as 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
                  setSubPlan(next);
                  if (next !== 'Platinum') {
                    setFeeBase(String(getPlanFeeMzn(next)));
                    setFeePorSlip(String(getPlanExtraSlipFeeMzn(next)));
                  }
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              >
                <option value="Bronze">Starter · Bronze ({formatMzn(getPlanFeeMzn('Bronze'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                <option value="Silver">Profissional · Silver ({formatMzn(getPlanFeeMzn('Silver'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                <option value="Gold">Empresarial · Gold ({formatMzn(getPlanFeeMzn('Gold'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                <option value="Platinum">Platinum · Personalizado</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Estado da Assinatura *</label>
              <select
                value={subStatus}
                onChange={(e) => setSubStatus(e.target.value as any)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              >
                <option value="ativo">Ativo (Acesso Total)</option>
                <option value="pendente">Pendente (Início Recente)</option>
                <option value="suspenso">Suspenso (Acesso Bloqueado)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-700">Data de Expiração/Renovação *</label>
              <input
                type="date"
                required
                value={nextBillingDate}
                onChange={(e) => setNextBillingDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900/10 focus:border-blue-900"
              />
            </div>

            <div className="md:col-span-3 pt-2 flex justify-end">
              <button
                type="submit"
                disabled={addingClient}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg active:scale-95 transition-all cursor-pointer"
              >
                {addingClient && <RefreshCw size={14} className="animate-spin" />}
                {addingClient ? 'A registar empresa...' : 'Registar Cliente e Iniciar Acordo Comercial'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main Grid View: Clients List + Invoice Display */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
        
        {/* LEFT 3 COLS: Clients Cards (Hidden during print if not selected) */}
        <div className="lg:col-span-3 space-y-4 print:hidden">
          <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <Briefcase size={16} className="text-slate-500" />
            Portfólio de Clientes Ativos
          </h3>

          {loading ? (
            <div className="bg-white rounded-2xl p-12 border border-slate-100 text-center flex flex-col items-center justify-center space-y-2">
              <div className="w-6 h-6 border-2 border-blue-900 border-t-transparent rounded-full animate-spin"></div>
              <p className="text-xs text-slate-500">A carregar carteira de empresas...</p>
            </div>
          ) : clients.length === 0 ? (
            <div className="bg-white rounded-2xl p-12 border border-slate-100 text-center">
              <p className="text-xs text-slate-500">Nenhum cliente registado ainda.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {clients.map((client) => {
                const isFoundersCo = client.id === 'cli_founders';
                return (
                  <div 
                    key={client.id}
                    className={`rounded-2xl p-5 border transition-all hover:shadow-md ${
                      client.isActive 
                        ? 'border-blue-900 ring-2 ring-blue-900/10' 
                        : 'border-slate-100'
                    } ${
                      isFoundersCo 
                        ? 'bg-gradient-to-br from-blue-50/70 via-indigo-50/20 to-white border-blue-200 shadow-sm shadow-blue-500/5' 
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-12 h-12 rounded-xl overflow-hidden shrink-0 flex items-center justify-center border ${
                          isFoundersCo 
                            ? 'bg-blue-900 border-blue-950 text-white' 
                            : 'bg-slate-50 border-slate-100'
                        }`}>
                          {isFoundersCo ? (
                            <Sparkles size={24} className="text-white animate-pulse" />
                          ) : isRenderableLogoUrl(client.logo) ? (
                            <img src={client.logo} alt={client.nome} className="w-full h-full object-contain p-1 bg-white" referrerPolicy="no-referrer" />
                          ) : (
                            <span className="text-xs font-black text-slate-600">{getCompanyInitials(client.nome)}</span>
                          )}
                        </div>
                        
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-extrabold text-slate-950">
                              {client.nome}
                              {isFoundersCo && (
                                <span className="ml-1.5 text-[9px] font-black text-blue-900 bg-blue-100/80 px-2 py-0.5 rounded-md border border-blue-200">
                                  ADMIN WORKSPACE
                                </span>
                              )}
                            </h4>
                            {client.isActive && (
                              <span className="px-2 py-0.5 bg-blue-100 text-blue-900 text-[9px] font-extrabold rounded-full tracking-wider uppercase flex items-center gap-1">
                                <CheckCircle size={10} />
                                Activo no ERP
                              </span>
                            )}
                            
                            {/* Plan Badge */}
                            <span className={`px-2 py-0.5 text-[9px] font-extrabold rounded-md tracking-wider uppercase border ${
                              isFoundersCo 
                                ? 'bg-blue-900 text-white border-blue-950 shadow-sm shadow-blue-900/20' 
                                : 'bg-indigo-50 text-indigo-700 border-indigo-100'
                            }`}>
                              {isFoundersCo ? '👑 ERP Original (Mestre)' : `👑 ${client.subscription_plan || 'Bronze'}`}
                            </span>

                          {/* Status Badge */}
                          {isFoundersCo ? (
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-100 text-[9px] font-extrabold rounded-md tracking-wider uppercase">
                              Permanente
                            </span>
                          ) : client.subscription_status === 'ativo' ? (
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-100 text-[9px] font-extrabold rounded-md tracking-wider uppercase">
                              Activa
                            </span>
                          ) : client.subscription_status === 'suspenso' ? (
                            <span className="px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-100 text-[9px] font-extrabold rounded-md tracking-wider uppercase">
                              Suspensa
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-100 text-[9px] font-extrabold rounded-md tracking-wider uppercase">
                              Pendente
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400 font-medium">
                          <span className="font-semibold text-slate-600">NUIT: {client.nuit}</span>
                          <span className="flex items-center gap-0.5">
                            <MapPin size={10} />
                            {client.distrito}, {client.provincia}
                          </span>
                        </div>
                        {/* Credentials helper */}
                        <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
                          <span className="text-slate-500 font-semibold">Login:</span>
                          <span className="text-blue-900 font-bold bg-slate-50 px-1 rounded select-all">{client.email || 'N/D'}</span>
                          <span className="text-slate-400 font-semibold">| Senha:</span>
                          <span className="text-slate-500 font-mono bg-slate-50 px-1 rounded">•••••••• (Encriptada)</span>
                          {!isFoundersCo && (
                            <>
                              <span className="text-slate-400 font-semibold">| Expira:</span>
                              <span className="text-slate-600 font-bold">{client.next_billing_date || getDefaultNextBillingDate()}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right space-y-1">
                      <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Acordo de Fee Mensal</span>
                      <p className="text-sm font-black text-slate-900 font-mono">
                        {isFoundersCo ? '0.00 MT' : `${client.billingFeeMzn.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} MT`}
                      </p>
                      <span className="text-[9px] text-slate-400 block font-medium">
                        {isFoundersCo ? 'Uso Interno Administrativo' : `${client.fee_base.toLocaleString('pt-PT')} MT base + ${client.fee_por_slip} MT/recibo`}
                      </span>
                    </div>
                  </div>

                  {/* Client Statistics Section */}
                  <div className="mt-4 pt-4 border-t border-slate-50 grid grid-cols-3 gap-3 text-center">
                    <div className="bg-slate-50/50 rounded-xl p-2.5">
                      <span className="text-[9px] text-slate-400 font-bold block uppercase">Colaboradores</span>
                      <span className="text-xs font-black text-slate-800 font-mono">{client.countEmployees}</span>
                    </div>
                    
                    <div className="bg-slate-50/50 rounded-xl p-2.5">
                      <span className="text-[9px] text-slate-400 font-bold block uppercase">Folha Bruta Est.</span>
                      <span className="text-xs font-black text-slate-800 font-mono">
                        {client.payrollGrossTotal.toLocaleString('pt-PT')} MT
                      </span>
                    </div>

                    <div className="bg-slate-50/50 rounded-xl p-2.5">
                      <span className="text-[9px] text-slate-400 font-bold block uppercase">Regime Fiscal</span>
                      <span className="text-[10px] font-bold text-slate-700 truncate">{client.regime_iva}</span>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3">
                      {!isFoundersCo ? (
                        <>
                          <button
                            onClick={() => selectInvoiceClientAndSync(client)}
                            className={`inline-flex items-center gap-1 text-[11px] font-bold hover:underline cursor-pointer transition-colors ${
                              selectedInvoiceClient?.id === client.id ? 'text-blue-900' : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            <FileText size={14} className="text-blue-900" />
                            Visualizar Fatura de Honorários
                          </button>

                          <button
                            onClick={() => handleDeleteClient(client.id, client.nome)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-800 hover:underline cursor-pointer transition-colors"
                            title="Eliminar este cliente permanentemente"
                          >
                            <Trash2 size={13} />
                            Eliminar
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-blue-900 bg-blue-50/50 px-2.5 py-1.5 rounded-xl border border-blue-100">
                          <ShieldCheck size={14} className="text-blue-900" />
                          Espaço Master • Sem Faturação SaaS
                        </div>
                      )}
                    </div>

                    {!isFoundersCo && client.email && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handleImpersonateClient(client)}
                          disabled={impersonatingClientId === client.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-extrabold bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200/70 transition-all cursor-pointer disabled:opacity-50"
                          title="Abrir o sistema autenticado como este cliente"
                        >
                          <LogIn size={12} />
                          {impersonatingClientId === client.id ? 'A entrar...' : 'Entrar na Conta'}
                        </button>
                        <button
                          onClick={() => handleSendFirebaseReset(client.email)}
                          disabled={sendingResetEmail === client.email.toLowerCase().trim()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[10px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/70 transition-all cursor-pointer disabled:opacity-50"
                          title="Enviar e-mail de redefinição Firebase Auth"
                        >
                          <Send size={11} />
                          {sendingResetEmail === client.email.toLowerCase().trim() ? 'A enviar...' : 'Link Firebase'}
                        </button>
                      </div>
                    )}

                    {!client.isActive && (
                      <button
                        onClick={() => handleSelectClient(client.id)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[10px] font-extrabold active:scale-95 transition-all cursor-pointer border ${
                          isFoundersCo 
                            ? 'bg-blue-950 hover:bg-slate-900 text-white border-blue-950 shadow-md shadow-blue-950/20' 
                            : 'bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200/50'
                        }`}
                      >
                        {isFoundersCo ? 'Regressar ao ERP Mestre' : 'Alternar ERP para esta Empresa'}
                        <ArrowRight size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>

        {/* RIGHT 2 COLS: Fatura de Prestação de Serviços (Print friendly structure) */}
        <div className="lg:col-span-2 space-y-4 print:col-span-5 print:w-full">
          
          {/* PAINEL DE CONTROLO DE ASSINATURA SAAS (Hidden during print) */}
          {selectedInvoiceClient && (
            <div className="bg-white border border-indigo-100 rounded-2xl p-5 shadow-sm space-y-4 print:hidden">
              <div className="border-b border-slate-100 pb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="text-indigo-600" size={14} />
                    Gestão de Assinatura SaaS: {selectedInvoiceClient.nome}
                  </h4>
                  <p className="text-[10px] text-slate-400">Gere o acesso do cliente e a facturação da subscrição.</p>
                </div>
              </div>

              <form onSubmit={handleUpdateSubscription} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-600">Estado do Acesso</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as any)}
                      className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="ativo">Ativo (Acesso Liberado)</option>
                      <option value="suspenso">Suspenso (Bloqueado)</option>
                      <option value="pendente">Pendente (Aguardando Pagto)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-600">Plano Contratado</label>
                    <select
                      value={editPlan}
                      onChange={(e) => {
                        const next = e.target.value as 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
                        setEditPlan(next);
                        if (next !== 'Platinum') {
                          setEditFeeBase(String(getPlanFeeMzn(next)));
                          setEditFeePorSlip(String(getPlanExtraSlipFeeMzn(next)));
                        }
                      }}
                      className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="Bronze">Starter · Bronze ({formatMzn(getPlanFeeMzn('Bronze'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                      <option value="Silver">Profissional · Silver ({formatMzn(getPlanFeeMzn('Silver'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                      <option value="Gold">Empresarial · Gold ({formatMzn(getPlanFeeMzn('Gold'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                      <option value="Platinum">Platinum · Custom</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-600">Fee Mensal Fixo (MT)</label>
                    <input
                      type="number"
                      value={editFeeBase}
                      onChange={(e) => setEditFeeBase(e.target.value)}
                      className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-600">Fee Por Recibo (MT)</label>
                    <input
                      type="number"
                      value={editFeePorSlip}
                      onChange={(e) => setEditFeePorSlip(e.target.value)}
                      className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium font-mono"
                    />
                  </div>

                  <div className="space-y-1 col-span-2">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-600">Nova Senha de Acesso (Opcional)</label>
                        <input
                          type="password"
                          value={editPassword}
                          onChange={(e) => setEditPassword(e.target.value)}
                          placeholder="Deixe em branco para manter"
                          className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium font-mono text-blue-900 bg-blue-50/30 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-600">Data de Expiração</label>
                        <input
                          type="date"
                          value={editNextBillingDate}
                          onChange={(e) => setEditNextBillingDate(e.target.value)}
                          className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                    {editPassword.trim() && (
                      <div className="space-y-1 pt-2">
                        <label className="text-[10px] font-bold text-slate-600">
                          Senha Anterior Firebase Auth (opcional, se já existia outra senha)
                        </label>
                        <input
                          type="password"
                          value={editPreviousPassword}
                          onChange={(e) => setEditPreviousPassword(e.target.value)}
                          placeholder="Só preencha se souber a senha antiga do Firebase Auth"
                          className="w-full px-2 py-1.5 bg-amber-50/40 border border-amber-200 rounded-lg text-xs font-medium font-mono focus:outline-none focus:ring-1 focus:ring-amber-600"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 col-span-2 pt-1 border-t border-slate-100">
                    <label className="text-[10px] font-bold text-slate-600 block">Logótipo Próprio desta Empresa (Documentos & Recibos)</label>
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                        {isRenderableLogoUrl(editLogo) ? (
                          <img src={editLogo} alt="Logo" className="w-full h-full object-contain p-0.5 bg-white" referrerPolicy="no-referrer" />
                        ) : (
                          <span className="text-[9px] font-black text-slate-400">
                            {getCompanyInitials(selectedInvoiceClient.nome)}
                          </span>
                        )}
                      </div>
                      <label className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold cursor-pointer shrink-0">
                        Carregar
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            if (file.size > 2 * 1024 * 1024) {
                              showError('O logótipo excede o limite de 2 MB.');
                              return;
                            }
                            const reader = new FileReader();
                            reader.onloadend = async () => {
                              const rawUrl = String(reader.result || '');
                              const av = await scanFileForMalware({
                                base64: rawUrl.split(',')[1] || '',
                                mimeType: file.type || 'image/png',
                                fileName: file.name,
                                maxBytes: 2 * 1024 * 1024
                              });
                              if (!av.safe) {
                                showError(`Ficheiro bloqueado: ${av.reason}`);
                                return;
                              }
                              try {
                                const normalized = await normalizeLogoToPngDataUrl(rawUrl, 280);
                                setEditLogo(normalized);
                              } catch {
                                setEditLogo(rawUrl);
                              }
                            };
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        value={editLogo}
                        onChange={(e) => setEditLogo(e.target.value)}
                        placeholder="URL ou Data URL PNG"
                        className="flex-1 min-w-0 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                      {editLogo && (
                        <button
                          type="button"
                          onClick={() => setEditLogo('')}
                          className="px-2 py-1.5 text-[10px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer shrink-0"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={updatingSubscription}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors"
                  >
                    {updatingSubscription ? 'A guardar...' : 'Guardar Alterações da Assinatura'}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="flex items-center justify-between print:hidden">
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Coins size={16} className="text-emerald-600" />
              Fatura de Outsourcing Mensal
            </h3>
            
            {selectedInvoiceClient && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const dd = (d: Date) => `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
                    const due = new Date(now.getTime() + 12 * 24 * 60 * 60 * 1000);
                    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                    const docNumber = `${documentType === 'fatura' ? 'FT' : 'RC'}-OUT-${ym}/${selectedInvoiceClient.nuit.substring(5)}`;
                    const isExempt = selectedInvoiceClient.regime_iva === 'Isento';
                    const subtotalVal = selectedInvoiceClient.billingFeeMzn;
                    const ivaVal = isExempt ? 0 : subtotalVal * 0.16;
                    const totalComIva = subtotalVal + ivaVal;
                    const blob = generateA4CommercialDocPdfBlob({
                      titulo: documentType === 'fatura' ? 'FACTURA PROFORMA' : 'RECIBO DE LIQUIDAÇÃO',
                      numeroDocumento: docNumber,
                      dataEmissao: dd(now),
                      dataVencimento: documentType === 'fatura' ? dd(due) : undefined,
                      empresa: {
                        nome: CLICKPAY_OFFICIAL_CONTACT.nome,
                        nuit: CLICKPAY_OFFICIAL_CONTACT.nuit,
                        nuel: CLICKPAY_OFFICIAL_CONTACT.nuel,
                        endereco: CLICKPAY_OFFICIAL_CONTACT.endereco,
                        provincia: CLICKPAY_OFFICIAL_CONTACT.cidade,
                        telefone: CLICKPAY_OFFICIAL_CONTACT.telefone,
                        email: CLICKPAY_OFFICIAL_CONTACT.email,
                        logo: '/assets/brand/clickpay-logo.png'
                      },
                      entidade: {
                        nome: selectedInvoiceClient.nome,
                        nuit: selectedInvoiceClient.nuit,
                        endereco: selectedInvoiceClient.endereco,
                        email: selectedInvoiceClient.email
                      },
                      itens: [
                        {
                          codigo: 'SO-001',
                          descricao: 'Honorário Fixo Mensal (Plataforma SaaS ClickPay)',
                          quantidade: 1,
                          precoUnitario: selectedInvoiceClient.fee_base,
                          taxaIva: isExempt ? 0 : 16,
                          total: selectedInvoiceClient.fee_base
                        },
                        {
                          codigo: 'SO-002',
                          descricao: `Processamento de Recibos (${selectedInvoiceClient.countEmployees} colaboradores)`,
                          quantidade: selectedInvoiceClient.countEmployees,
                          precoUnitario: selectedInvoiceClient.fee_por_slip,
                          taxaIva: isExempt ? 0 : 16,
                          total: selectedInvoiceClient.fee_por_slip * selectedInvoiceClient.countEmployees
                        }
                      ],
                      valorBase: subtotalVal,
                      valorIvaTotal: ivaVal,
                      valorTotalGeral: totalComIva
                    });
                    downloadBlobAsFile(blob, `${docNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-[10px] font-bold transition-colors cursor-pointer shadow-xs"
                >
                  <Download size={12} />
                  PDF A4
                </button>
                <button
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 hover:border-blue-300 rounded-lg text-[10px] font-bold text-slate-700 hover:text-blue-900 transition-colors cursor-pointer shadow-xs"
                >
                  <Printer size={12} className="text-rose-500" />
                  {documentType === 'fatura' ? 'Imprimir Fatura' : 'Imprimir Recibo'}
                </button>
              </div>
            )}
          </div>

          {selectedInvoiceClient && (
            <div className="flex bg-slate-100 p-1 rounded-xl gap-1 print:hidden mb-4 border border-slate-200">
              <button
                onClick={() => setDocumentType('fatura')}
                className={`flex-1 py-1.5 text-center rounded-lg font-bold text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                  documentType === 'fatura'
                    ? 'bg-blue-900 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                🧾 Fatura Proforma
              </button>
              <button
                onClick={() => setDocumentType('recibo')}
                className={`flex-1 py-1.5 text-center rounded-lg font-bold text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                  documentType === 'recibo'
                    ? 'bg-blue-900 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                💸 Recibo ClickPay ERP
              </button>
            </div>
          )}

          {selectedInvoiceClient ? (
            (() => {
              const now = new Date();
              const dd = (d: Date) => `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
              const due = new Date(now.getTime() + 12 * 24 * 60 * 60 * 1000);
              const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
              const emissionDateStr = dd(now);
              const dueDateStr = dd(due);
              const refFtNumber = `FT-OUT-${ym}/${selectedInvoiceClient.nuit.substring(5)}`;
              const docNumber = `${documentType === 'fatura' ? 'FT' : 'RC'}-OUT-${ym}/${selectedInvoiceClient.nuit.substring(5)}`;
              const isExempt = selectedInvoiceClient.regime_iva === 'Isento';
              const subtotalVal = selectedInvoiceClient.billingFeeMzn;
              const ivaVal = isExempt ? 0 : subtotalVal * 0.16;
              const totalComIva = subtotalVal + ivaVal;
              const hashControlo = computeDocumentHashCode(docNumber, totalComIva, '402302399');

              return (
                <div
                  data-a4-print-sheet="true"
                  className="bg-white border border-slate-900 w-full max-w-[210mm] min-h-[297mm] mx-auto px-6 py-6 sm:px-8 sm:py-8 shadow-sm flex flex-col justify-between gap-5 text-slate-900 relative print:border-none print:shadow-none print:p-2 print:max-w-none print:w-full"
                >
                  <div className="space-y-5">
                    {/* ClickPay ERP Enterprise Header Layout */}
                    <div className="flex flex-col sm:flex-row justify-between items-start border-b-2 border-slate-900 pb-4 gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2.5">
                          <img src="/assets/brand/clickpay-logo.png" alt="ClickPay" className="h-14 w-auto object-contain" referrerPolicy="no-referrer" />
                          <div>
                            <span className="text-sm font-bold text-slate-950 block uppercase tracking-tight">ClickPay Moçambique, Lda</span>
                            <span className="text-[9px] font-mono text-slate-500 tracking-wider uppercase">ERP &amp; Fintech · NUEL 105086659</span>
                          </div>
                        </div>
                        <p className="text-[10px] text-slate-700 leading-snug">
                          {CLICKPAY_OFFICIAL_CONTACT.localizacaoLinha}<br />
                          <span className="font-mono tabular-nums"><b>NUIT:</b> {CLICKPAY_OFFICIAL_CONTACT.nuit}</span> | <b>Tel:</b> {CLICKPAY_OFFICIAL_CONTACT.telefone}<br />
                          <b>E-mail:</b> {CLICKPAY_OFFICIAL_CONTACT.email}
                        </p>
                      </div>

                      {/* ClickPay ERP Doc Type and Metadata Box */}
                      <div className="border border-slate-900 w-full sm:w-64 overflow-hidden text-[10px] bg-white shrink-0">
                        <div className="bg-slate-900 text-white font-bold px-3 py-1.5 flex items-center justify-between uppercase text-[10px] tracking-wider">
                          <span>{documentType === 'fatura' ? 'Fatura Proforma' : 'Recibo de Liquidação'}</span>
                          <span className="font-mono text-[9px] text-slate-300">ORIGINAL</span>
                        </div>
                        <div className="grid grid-cols-2 divide-x divide-y divide-slate-300 border-t border-slate-900 bg-white text-slate-800">
                          <div className="p-1.5 col-span-2 bg-slate-50 flex items-center justify-between">
                            <span className="text-[8.5px] text-slate-500 uppercase font-semibold">Documento N.º</span>
                            <span className="font-mono tabular-nums font-bold text-slate-950 text-[11px]">
                              {docNumber}
                            </span>
                          </div>
                          <div className="p-1.5">
                            <span className="text-[8px] text-slate-500 block uppercase font-semibold">Data Emissão</span>
                            <span className="font-mono tabular-nums font-semibold text-slate-950">{emissionDateStr}</span>
                          </div>
                          {documentType === 'fatura' ? (
                            <div className="p-1.5">
                              <span className="text-[8px] text-slate-500 block uppercase font-semibold">Vencimento</span>
                              <span className="font-mono tabular-nums font-semibold text-rose-700">{dueDateStr}</span>
                            </div>
                          ) : (
                            <div className="p-1.5">
                              <span className="text-[8px] text-slate-500 block uppercase font-semibold">Ref. Fatura</span>
                              <span className="font-mono tabular-nums font-semibold text-slate-950">{refFtNumber}</span>
                            </div>
                          )}
                          <div className="p-1.5">
                            <span className="text-[8px] text-slate-500 block uppercase font-semibold">Moeda</span>
                            <span className="font-semibold text-slate-950">MZN (Metical)</span>
                          </div>
                          <div className="p-1.5">
                            <span className="text-[8px] text-slate-500 block uppercase font-semibold">Página</span>
                            <span className="font-mono tabular-nums font-semibold text-slate-950">1 / 1</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Envelope Window & Conditions Layout */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[10px]">
                      <div className="text-[9.5px] text-slate-600 space-y-1 bg-slate-50 p-3 border border-slate-300">
                        <p className="font-bold text-slate-900 uppercase tracking-wider text-[8.5px]">Condições Gerais &amp; Enquadramento</p>
                        <p><b>Regime Fiscal:</b> {isExempt ? 'Isento de IVA' : 'IVA Normal (16%) — Moçambique'}</p>
                        <p><b>Vencimento:</b> Factura para conferência e registo contabilístico até à data limite.</p>
                        <p><b>Modo Activo:</b> Facturação &amp; Pagamentos Integrados (M-Pesa / e-Mola / Transferência Bancária).</p>
                      </div>

                      <div className="border border-slate-900 p-3 bg-white">
                        <span className="text-[8.5px] text-slate-500 font-bold uppercase tracking-wider block mb-1">Exmo.(s) Senhor(es)</span>
                        <h5 className="font-bold text-slate-950 text-xs uppercase">{selectedInvoiceClient.nome}</h5>
                        <div className="text-[9.5px] text-slate-700 mt-1 space-y-0.5 leading-snug">
                          <p className="font-mono tabular-nums"><b>NUIT:</b> {selectedInvoiceClient.nuit}</p>
                          <p><b>Endereço:</b> {selectedInvoiceClient.endereco || 'Maputo, Moçambique'}</p>
                          <p><b>E-mail:</b> {selectedInvoiceClient.email || 'N/D'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Document Specific Content */}
                    {documentType === 'fatura' ? (
                      <div className="space-y-2">
                        <span className="text-[8.5px] text-slate-600 font-bold uppercase tracking-wider block">
                          Discriminação de Artigos / Serviços
                        </span>
                        <div className="border border-slate-900 overflow-hidden text-[10px]">
                          <table className="w-full text-left border-collapse">
                            <thead className="bg-slate-900 text-white font-bold text-[9px] uppercase tracking-wider">
                              <tr className="divide-x divide-slate-700">
                                <th className="p-2 w-16">Artigo</th>
                                <th className="p-2">Descrição / Serviço Prestado</th>
                                <th className="p-2 w-14 text-center">Qtd.</th>
                                <th className="p-2 w-24 text-right">Pr. Unit.</th>
                                <th className="p-2 w-14 text-center">Desc.%</th>
                                <th className="p-2 w-16 text-center">IVA</th>
                                <th className="p-2 w-24 text-right">Total (MT)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-slate-800 bg-white">
                              <tr className="divide-x divide-slate-200">
                                <td className="p-2 font-mono tabular-nums font-bold text-slate-950">SO-001</td>
                                <td className="p-2">
                                  <span className="font-semibold text-slate-950 block uppercase text-[9.5px]">Honorário Fixo Mensal (Plataforma SaaS)</span>
                                  <span className="text-[8.5px] text-slate-500 block mt-0.5">Subscrição e manutenção base do portal ERP de salários e faturação.</span>
                                </td>
                                <td className="p-2 text-center font-mono tabular-nums">1,00</td>
                                <td className="p-2 text-right font-mono tabular-nums">{selectedInvoiceClient.fee_base.toFixed(2)}</td>
                                <td className="p-2 text-center font-mono tabular-nums">0,00</td>
                                <td className="p-2 text-center font-mono tabular-nums">{!isExempt ? '16,0%' : 'Isento'}</td>
                                <td className="p-2 text-right font-mono tabular-nums font-bold text-slate-950">{selectedInvoiceClient.fee_base.toFixed(2)}</td>
                              </tr>
                              <tr className="divide-x divide-slate-200">
                                <td className="p-2 font-mono tabular-nums font-bold text-slate-950">SO-002</td>
                                <td className="p-2">
                                  <span className="font-semibold text-slate-950 block uppercase text-[9.5px]">Processamento de Recibos (Payslips)</span>
                                  <span className="text-[8.5px] text-slate-500 block mt-0.5">Emissão e cálculo fiscal auditado ({selectedInvoiceClient.countEmployees} colaboradores ativos).</span>
                                </td>
                                <td className="p-2 text-center font-mono tabular-nums">{selectedInvoiceClient.countEmployees.toFixed(2)}</td>
                                <td className="p-2 text-right font-mono tabular-nums">{selectedInvoiceClient.fee_por_slip.toFixed(2)}</td>
                                <td className="p-2 text-center font-mono tabular-nums">0,00</td>
                                <td className="p-2 text-center font-mono tabular-nums">{!isExempt ? '16,0%' : 'Isento'}</td>
                                <td className="p-2 text-right font-mono tabular-nums font-bold text-slate-950">{(selectedInvoiceClient.fee_por_slip * selectedInvoiceClient.countEmployees).toFixed(2)}</td>
                              </tr>
                              <tr className="divide-x divide-slate-200">
                                <td className="p-2 font-mono tabular-nums font-bold text-slate-950">SO-003</td>
                                <td className="p-2">
                                  <span className="font-semibold text-slate-950 block uppercase text-[9.5px]">Gestão de Guias INSS &amp; IRPS</span>
                                  <span className="text-[8.5px] text-slate-500 block mt-0.5">Geração e conformidade mensal da folha SISSMO e Modelo M/19.</span>
                                </td>
                                <td className="p-2 text-center font-mono tabular-nums">1,00</td>
                                <td className="p-2 text-right font-mono tabular-nums">0,00</td>
                                <td className="p-2 text-center font-mono tabular-nums">0,00</td>
                                <td className="p-2 text-center font-mono tabular-nums">Isento</td>
                                <td className="p-2 text-right font-mono tabular-nums text-slate-500 font-semibold">0,00</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="p-3 bg-slate-50 border border-slate-300 text-slate-800 text-[10px] leading-relaxed">
                          Declaramos que recebemos de <b className="text-slate-950 uppercase">{selectedInvoiceClient.nome}</b> (NUIT <b className="font-mono tabular-nums">{selectedInvoiceClient.nuit}</b>) a quantia total de{' '}
                          <b className="text-slate-950 font-mono tabular-nums">
                            {totalComIva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                          </b>{' '}
                          (<b>{numeroParaExtenso(totalComIva)}</b>) referente à liquidação integral do documento abaixo especificado.
                        </div>

                        <div className="border border-slate-900 overflow-hidden text-[10px]">
                          <table className="w-full text-left border-collapse">
                            <thead className="bg-slate-900 text-white font-bold text-[9px] uppercase tracking-wider">
                              <tr className="divide-x divide-slate-700">
                                <th className="p-2 w-32">N.º Documento</th>
                                <th className="p-2">Descrição / Detalhe</th>
                                <th className="p-2 w-24 text-center">Emissão</th>
                                <th className="p-2 w-28 text-right">Valor Original</th>
                                <th className="p-2 w-28 text-right">Liquidado (MT)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-slate-800 bg-white">
                              <tr className="divide-x divide-slate-200">
                                <td className="p-2 font-mono tabular-nums font-bold text-slate-950">{refFtNumber}</td>
                                <td className="p-2">
                                  <span className="font-semibold text-slate-950 block uppercase text-[9.5px]">Liquidação de Honorários Mensais</span>
                                  <span className="text-[8.5px] text-slate-500 block mt-0.5">Processamento mensal SaaS ClickPay ERP</span>
                                </td>
                                <td className="p-2 text-center font-mono tabular-nums font-semibold">{emissionDateStr}</td>
                                <td className="p-2 text-right font-mono tabular-nums">{totalComIva.toFixed(2)}</td>
                                <td className="p-2 text-right font-mono tabular-nums font-bold text-emerald-800">{totalComIva.toFixed(2)}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Footer pinned to bottom of A4 sheet */}
                  <div className="space-y-4 pt-3 border-t-2 border-slate-900 a4-avoid-break">
                    <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                      {/* Quadro de Resumo de Impostos */}
                      <div className="border border-slate-900 overflow-hidden w-full sm:w-64 text-[9px] bg-white">
                        <div className="bg-slate-100 border-b border-slate-900 text-slate-950 font-bold p-1.5 text-center uppercase tracking-wider">
                          Quadro de Resumo de Impostos
                        </div>
                        <table className="w-full text-left">
                          <thead>
                            <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-300">
                              <th className="p-1.5">Taxa</th>
                              <th className="p-1.5 text-right">Incidência</th>
                              <th className="p-1.5 text-right">Imposto</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 text-slate-800 font-mono tabular-nums">
                            <tr>
                              <td className="p-1.5 font-semibold">{!isExempt ? 'IVA 16%' : 'Isento'}</td>
                              <td className="p-1.5 text-right">{subtotalVal.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-1.5 text-right">{ivaVal.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Quadro de Totais */}
                      <div className="w-full sm:w-64 border border-slate-900 text-[10px] overflow-hidden bg-white">
                        <div className="p-1.5 flex justify-between border-b border-slate-200">
                          <span className="text-slate-600 font-semibold">Total Ilíquido</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-950">{subtotalVal.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>
                        <div className="p-1.5 flex justify-between border-b border-slate-200">
                          <span className="text-slate-600 font-semibold">Total Desconto</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-950">0,00 MT</span>
                        </div>
                        <div className="p-1.5 flex justify-between border-b border-slate-900 bg-slate-50">
                          <span className="text-slate-600 font-semibold">Total Impostos (IVA)</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-950">{ivaVal.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>
                        <div className="p-2 flex justify-between bg-slate-900 text-white font-bold items-center">
                          <span className="uppercase text-[9px] tracking-wider">Total Documento</span>
                          <span className="font-mono tabular-nums text-xs">
                            {totalComIva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Coordenadas Bancárias */}
                    <div className="p-2.5 bg-slate-50 border border-slate-300 space-y-1 text-[9px] text-slate-700">
                      <span className="font-bold text-slate-950 block uppercase tracking-wide">
                        Coordenadas Bancárias &amp; Carteiras Móveis (ClickPay Moçambique, Lda)
                      </span>
                      <div className="grid grid-cols-2 gap-2 pt-0.5 font-mono tabular-nums text-[8.5px] text-slate-800">
                        <div className="p-1.5 bg-white border border-slate-200">
                          <b className="text-slate-950 block">MILLENNIUM BIM</b>
                          NIB: 000100000033141505157 · Titular: ClickPay Moçambique, Lda
                        </div>
                        <div className="p-1.5 bg-white border border-slate-200">
                          <b className="text-slate-950 block">PAGAMENTOS ONLINE</b>
                          Bloqueados · Apenas Facturação Ativa
                        </div>
                      </div>
                    </div>

                    {/* Assinaturas */}
                    <div className="grid grid-cols-2 gap-8 text-center pt-1">
                      <div className="space-y-1">
                        <div className="border-b border-slate-400 w-48 mx-auto h-5" />
                        <p className="text-[8.5px] text-slate-700 uppercase font-semibold">Assinatura Autorizada (ClickPay)</p>
                      </div>
                      <div className="space-y-1">
                        <div className="border-b border-slate-400 w-48 mx-auto h-5" />
                        <p className="text-[8.5px] text-slate-700 uppercase font-semibold">Exmo.(s) Senhor(es) (O Cliente)</p>
                      </div>
                    </div>

                    {/* Rodapé ClickPay ERP Enterprise + Processado por computador */}
                    <div className="border-t border-slate-900 pt-2 flex flex-wrap justify-between items-center gap-2 text-[8.5px] text-slate-600">
                      <span className="font-bold text-slate-950 uppercase tracking-wide">
                        {CLICKPAY_COMPUTER_NOTE}
                      </span>
                      <span className="font-mono tabular-nums">
                        Ref. Controlo: {hashControlo} · Original · Página 1 / 1
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="bg-white rounded-2xl p-12 border border-slate-100 text-center">
              <p className="text-xs text-slate-400">Selecione um cliente para visualizar o seu demonstrativo de faturação mensal.</p>
            </div>
          )}
        </div>

      </div>

      {/* SEÇÃO FIREBASE AUTHENTICATION MANAGER (GESTÃO COMPLETA DE LOGINS DO PROPRIETÁRIO) */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-xl border border-slate-800 space-y-6 mt-8 print:hidden" id="firebase-auth-control-panel">
        <div className="border-b border-slate-800 pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="px-2 py-0.5 bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded-full text-[9px] font-extrabold tracking-wider uppercase">
              🔥 Integração Firebase Sincronizada
            </span>
            <h3 className="text-base font-black tracking-tight flex items-center gap-2 text-slate-100">
              <Key className="text-indigo-400" size={18} />
              Gestor de Contas de Acesso (Firebase Auth)
            </h3>
            <p className="text-[11px] text-slate-400 leading-relaxed max-w-2xl">
              Crie, actualize, altere palavras-passe e gere múltiplas sessões de utilizadores no sistema. Cada conta criada aqui é automaticamente sincronizada com o Firebase Authentication para garantir a segurança dos acessos individuais dos seus clientes.
            </p>
          </div>
          <button
            onClick={fetchFbUsers}
            className="p-2 bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-white rounded-xl text-xs font-bold transition-all border border-slate-700/50 flex items-center gap-2 active:scale-95 cursor-pointer self-start md:self-auto animate-none"
            title="Sincronizar utilizadores com Firebase"
          >
            <RefreshCw size={14} className={loadingFbUsers ? "animate-spin text-indigo-400" : ""} />
            Sincronizar Lista
          </button>
        </div>

        {isEmailPasswordDisabled && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-5 text-xs text-amber-200 space-y-3 animate-none">
            <div className="flex items-center gap-2 text-amber-400 font-extrabold text-sm">
              <span className="p-1.5 bg-amber-500/20 rounded-lg text-amber-300">⚠️</span>
              Provedor "E-mail/Senha" desativado no Firebase!
            </div>
            <p className="leading-relaxed text-[11px] text-slate-300">
              O Firebase retornou o erro <code className="font-mono bg-slate-950 px-1 py-0.5 rounded text-rose-300">OPERATION_NOT_ALLOWED</code>. Isto significa que o provedor de autenticação por E-mail e Palavra-passe ainda não está ativo no seu projeto Firebase.
            </p>
            <div className="text-[11px] text-slate-300 space-y-2">
              <p className="font-bold text-slate-200">Como corrigir isso em 1 minuto:</p>
              <ol className="list-decimal pl-5 space-y-1.5 text-slate-400">
                <li>Aceda ao seu <a href={`https://console.firebase.google.com/project/${fbProjectId}/authentication/providers`} target="_blank" rel="noreferrer" className="underline text-indigo-400 hover:text-indigo-300 font-extrabold inline-flex items-center gap-1">Firebase Console <ArrowUpRight size={12} /></a>.</li>
                <li>Clique no separador <strong className="text-slate-200">Authentication</strong> no menu lateral esquerdo.</li>
                <li>Vá até <strong className="text-slate-200">Sign-in method</strong> (Método de início de sessão).</li>
                <li>Clique em <strong className="text-slate-200">Adicionar novo provedor</strong> (ou selecione <strong className="text-slate-200">E-mail/Senha</strong>).</li>
                <li>Ative o botão de alternância (Habilitar) e clique em <strong className="text-indigo-400">Guardar</strong>.</li>
              </ol>
            </div>
            <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-[10px] text-emerald-400 font-medium">
              💡 <strong>Garantia de Funcionamento:</strong> O sistema activou automaticamente uma alternativa de autenticação local segura para que possa continuar, juntamente com os seus clientes, a iniciar sessão e a testar todas as funcionalidades do sistema sem interrupções!
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* COLUNA 1: Form para criar login */}
          <div className="bg-slate-950 rounded-xl p-5 border border-slate-800 space-y-4">
            <div>
              <h4 className="text-xs font-extrabold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                <UserPlus className="text-indigo-400" size={14} />
                Registar Novo Login
              </h4>
              <p className="text-[10px] text-slate-500">Crie credenciais prontas para o Firebase Auth.</p>
            </div>

            <form onSubmit={handleCreateFbUser} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 block">E-mail de Acesso (Login) *</label>
                <input
                  type="email"
                  required
                  value={newFbEmail}
                  onChange={(e) => setNewFbEmail(e.target.value)}
                  placeholder="rh@empresa.co.mz"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-semibold text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 block">Palavra-passe de Acesso *</label>
                <input
                  type="password"
                  required
                  value={newFbPassword}
                  onChange={(e) => setNewFbPassword(e.target.value)}
                  placeholder="Min. 6 caracteres"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-mono text-slate-100 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 block">Nível de Função de Utilizador</label>
                <select
                  value={newFbRole}
                  onChange={(e) => setNewFbRole(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-semibold text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  <option value="CLIENTE_EMPRESA">Cliente Empresa (Gestor de RH da Empresa Cliente)</option>
                </select>
              </div>

              {newFbRole === 'CLIENTE_EMPRESA' && (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 block">Associar ao Contexto de Empresa</label>
                  <select
                    value={newFbCompanyId}
                    onChange={(e) => setNewFbCompanyId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-semibold text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="">-- Escolher Empresa do Portfólio --</option>
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>{c.nome} (NUIT: {c.nuit})</option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="submit"
                className="w-full py-2 px-3 bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white rounded-xl text-xs font-bold transition-all shadow-md hover:shadow-lg hover:shadow-indigo-500/10 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <UserPlus size={14} />
                Registar no Firebase Auth
              </button>
            </form>
          </div>

          {/* COLUNA 2 e 3: Tabela/Lista dos Logins Cadastrados */}
          <div className="lg:col-span-2 bg-slate-950 rounded-xl p-5 border border-slate-800 space-y-4">
            <div>
              <h4 className="text-xs font-extrabold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                <Users className="text-indigo-400" size={14} />
                Logins Sincronizados no Firebase ({fbUsers.length})
              </h4>
              <p className="text-[10px] text-slate-500">Credenciais ativas, níveis de permissão e redefinição de senhas.</p>
            </div>

            {loadingFbUsers ? (
              <div className="py-12 text-center text-slate-500 text-xs flex flex-col items-center gap-2">
                <RefreshCw size={20} className="animate-spin text-indigo-500" />
                A comunicar com o Firebase Authentication...
              </div>
            ) : fbUsers.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-xs">
                Nenhum utilizador registado no Firebase ainda.
              </div>
            ) : (
              <div className="border border-slate-850 rounded-xl overflow-hidden divide-y divide-slate-850 max-h-[380px] overflow-y-auto">
                {fbUsers.map((user: any) => (
                  <div key={user.email} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-900/50 transition-colors">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="p-1 bg-slate-900 text-indigo-400 rounded-lg">
                          <Lock size={12} />
                        </span>
                        <span className="text-xs font-extrabold text-slate-100 select-all">{user.email}</span>
                        
                        {/* Role Badge */}
                        <span className={`px-2 py-0.5 text-[8px] font-extrabold rounded uppercase tracking-wider ${
                          user.role === 'SUPER_ADMIN_PAYROLL'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        }`}>
                          {user.role === 'SUPER_ADMIN_PAYROLL' ? 'Super Admin' : 'Cliente ERP'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-slate-400 font-medium">
                        <span className="text-slate-500 font-semibold">Contexto:</span>
                        <span className="text-slate-300 font-bold flex items-center gap-1">
                          <Building2 size={10} className="text-slate-500" />
                          {user.companyName}
                        </span>
                        <span className="text-slate-600">|</span>
                        <span className="text-slate-500 font-semibold">Senha:</span>
                        <span className="text-slate-400 font-mono bg-slate-900 px-1 rounded">••••••••</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:sm:self-auto">
                      {editingUserEmail === user.email ? (
                        <div className="flex items-center gap-2 bg-slate-900 p-1.5 rounded-xl border border-slate-800">
                          <input
                            type="text"
                            value={editingUserPassword}
                            onChange={(e) => setEditingUserPassword(e.target.value)}
                            placeholder="Nova Senha"
                            className="px-2 py-1 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono font-semibold focus:outline-none w-28 text-slate-100"
                          />
                          <button
                            onClick={() => handleUpdateFbUser(user.email)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold transition-all cursor-pointer"
                          >
                            Salvar
                          </button>
                          <button
                            onClick={() => {
                              setEditingUserEmail(null);
                              setEditingUserPassword('');
                            }}
                            className="px-2 py-1 text-slate-400 hover:text-white text-[10px] font-medium cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            onClick={() => {
                              setEditingUserEmail(user.email);
                              setEditingUserPassword('');
                            }}
                            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white rounded-xl text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw size={11} />
                            Mudar Senha
                          </button>

                          {!['gersonjcumbane@gmail.com', 'click@payrolltech.co.mz'].includes(String(user.email || '').toLowerCase().trim()) && (
                            <button
                              onClick={() => handleDeleteFbUser(user.email)}
                              className="p-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 rounded-xl transition-all border border-rose-500/10 cursor-pointer"
                              title="Remover este utilizador"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* Modal: Visualização do Comprovativo Submetido */}
      {previewProofModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                  Comprovativo de Transferência
                </h4>
                <p className="text-[11px] text-slate-500">
                  {previewProofModal.fileName} ({Math.max(1, Math.round(previewProofModal.sizeBytes / 1024))} KB)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPreviewedFile(previewProofModal)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                >
                  <Download size={12} />
                  Descarregar
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewProofModal(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  aria-label="Fechar pré-visualização"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex-1 bg-slate-100 flex items-center justify-center min-h-[360px]">
              {previewProofModal.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewProofModal.fileName}
                  src={`data:application/pdf;base64,${previewProofModal.base64}`}
                  className="w-full h-[65vh] rounded-xl border border-slate-300 bg-white"
                />
              ) : previewProofModal.mimeType.startsWith('image/') ? (
                <img
                  src={`data:${previewProofModal.mimeType};base64,${previewProofModal.base64}`}
                  alt={previewProofModal.fileName}
                  className="max-w-full max-h-[65vh] rounded-xl shadow-md object-contain"
                />
              ) : (
                <div className="text-center space-y-3 p-6">
                  <FileText size={32} className="mx-auto text-slate-400" />
                  <p className="text-xs text-slate-600">Pré-visualização não suportada para este tipo de ficheiro.</p>
                  <button
                    type="button"
                    onClick={() => handleDownloadPreviewedFile(previewProofModal)}
                    className="px-4 py-2 bg-blue-900 text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Descarregar Ficheiro
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Código de Ativação e Credenciais Emitidos após Confirmação */}
      {issuedCredModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden border border-emerald-200 shadow-2xl">
            <div className="bg-emerald-800 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 size={20} className="text-emerald-200" />
                <div>
                  <h4 className="text-sm font-black">Pagamento Confirmado · Credenciais Emitidas</h4>
                  <p className="text-[11px] text-emerald-100">{issuedCredModal.empresa}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIssuedCredModal(null)}
                className="p-1 text-emerald-100 hover:text-white cursor-pointer"
                aria-label="Fechar janela"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-emerald-800 font-bold">Pacote Activado:</span>
                  <span className="font-black text-slate-950">
                    {issuedCredModal.plano} ({issuedCredModal.billingCycle === 'anual' ? 'Anual' : 'Mensal'}) · {formatMzn(issuedCredModal.feeBase)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-emerald-200/70 pt-2">
                  <span className="text-emerald-800 font-bold">Código de Ativação:</span>
                  <span className="font-mono font-black text-sm text-emerald-950 bg-white px-2.5 py-1 rounded-lg border border-emerald-300 select-all">
                    {issuedCredModal.activationCode}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-emerald-800 font-bold">E-mail de Acesso:</span>
                  <span className="font-mono font-bold text-slate-900 select-all">{issuedCredModal.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-emerald-800 font-bold">Palavra-passe Emitida:</span>
                  <span className="font-mono font-black text-slate-950 bg-white px-2 py-0.5 rounded border border-emerald-200 select-all">
                    {issuedCredModal.password}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-emerald-800 font-bold">Próxima Renovação:</span>
                  <span className="font-mono font-bold text-slate-800">{issuedCredModal.nextBillingDate}</span>
                </div>
              </div>

              {(!issuedCredModal.cloudSync?.firestoreSynced ||
                issuedCredModal.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged') && (
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-[11px] space-y-2">
                  <p className="font-semibold">
                    {issuedCredModal.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged'
                      ? `⚠️ A conta Firebase Auth (${issuedCredModal.email}) já existia com uma senha anterior — no sistema público no ar poderá ser necessário redefinir a senha Firebase.`
                      : `⚠️ Sincronização pendente com o Cloud Firestore (${issuedCredModal.cloudSync?.firestoreError || 'sessão Google do Fundador não autorizada'}). Clique abaixo para publicar imediatamente no sistema no ar.`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {!issuedCredModal.cloudSync?.firestoreSynced && (
                      <button
                        type="button"
                        disabled={syncingCloud}
                        onClick={async () => {
                          const ok = await handleSyncPortfolioToCloud();
                          if (ok) {
                            setIssuedCredModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    cloudSync: { ...(prev.cloudSync || {}), firestoreSynced: true }
                                  }
                                : prev
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-lg text-[10.5px] font-bold cursor-pointer"
                      >
                        <Cloud size={12} />
                        {syncingCloud ? 'A sincronizar...' : 'Sincronizar Firestore Agora'}
                      </button>
                    )}
                    {issuedCredModal.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged' && (
                      <button
                        type="button"
                        disabled={sendingResetEmail === issuedCredModal.email}
                        onClick={() => handleSendFirebaseReset(issuedCredModal.email)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white rounded-lg text-[10.5px] font-bold cursor-pointer"
                      >
                        <Key size={12} />
                        {sendingResetEmail === issuedCredModal.email
                          ? 'A enviar link...'
                          : 'Enviar Link de Redefinição Firebase'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className={`p-3 rounded-xl border text-[11px] space-y-2 ${
                issuedCredModal.emailDelivery?.sucesso
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}>
                <p>
                  {issuedCredModal.emailDelivery?.sucesso
                    ? `✅ E-mail enviado realmente para ${issuedCredModal.email}${issuedCredModal.founderEmails?.length ? ` e para todos os e-mails do Fundador (${issuedCredModal.founderEmails.join(', ')})` : ''} via ${issuedCredModal.emailDelivery.gateway}.`
                    : `⚠️ O utilizador foi criado, mas o e-mail automático NÃO foi entregue (${issuedCredModal.emailDelivery?.error || issuedCredModal.emailDelivery?.erro || 'nenhum gateway Gmail/SMTP activo nesta sessão'}). Use o botão "Autorizar Gmail e Enviar Agora" abaixo ou envie manualmente.`}
                </p>
                {!issuedCredModal.emailDelivery?.sucesso && (
                  <button
                    type="button"
                    disabled={sendingGmailCreds}
                    onClick={handleSendIssuedCredsViaGmail}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    <Mail size={13} />
                    {sendingGmailCreds
                      ? 'A enviar via Gmail...'
                      : hasGmailAuthorization()
                      ? 'Enviar Agora via Gmail (Cliente + Fundador)'
                      : 'Autorizar Gmail e Enviar Agora (Cliente + Fundador)'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleCopyIssuedCredentials(issuedCredModal)}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[11px] font-bold cursor-pointer"
                >
                  <Copy size={13} />
                  Copiar Tudo
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadIssuedTxt(issuedCredModal)}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-xl text-[11px] font-bold cursor-pointer"
                >
                  <Download size={13} />
                  Descarregar .TXT
                </button>
                {issuedCredModal.mailtoUrl && (
                  <a
                    href={issuedCredModal.mailtoUrl}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-900 hover:bg-blue-950 text-white rounded-xl text-[11px] font-bold"
                  >
                    <Send size={13} />
                    Abrir App de E-mail
                    <ExternalLink size={11} />
                  </a>
                )}
                {issuedCredModal.whatsappUrl && (
                  <a
                    href={issuedCredModal.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold"
                  >
                    <MessageCircle size={13} />
                    Enviar via WhatsApp
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
