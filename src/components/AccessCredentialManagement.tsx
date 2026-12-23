/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShieldCheck, 
  KeyRound, 
  Lock, 
  Unlock, 
  Copy, 
  Check, 
  RefreshCw, 
  UserPlus, 
  Trash2, 
  AlertTriangle, 
  Send, 
  Smartphone, 
  Mail, 
  FileText, 
  Sparkles, 
  ShieldAlert, 
  Globe, 
  Building, 
  CheckCircle2,
  Eye,
  EyeOff,
  Download,
  Clock,
  Zap,
  Server,
  Layers,
  PhoneCall,
  ExternalLink,
  Cloud,
  X,
  LogIn
} from 'lucide-react';
import { CompanyData } from '../types';
import { useToast, useConfirm } from '../context/ToastContext';
import {
  getAuthHeaders,
  isFounderUser,
  hasGmailAuthorization,
  setMemoryFirebaseToken,
  setMemoryGoogleAccessToken
} from '../lib/authSession';
import {
  auth,
  ensureFreshFirebaseToken,
  updateLocalVaultPassword,
  syncUpdatedCredentialsToFirestore,
  purgeEntityFromFirestore,
  purgeUnauthorizedAndNamedEntitiesFromFirestore,
  authorizeGmailSender,
  signInWithGoogleAccount,
  sendFirebasePasswordResetEmail,
  isVerifiedFounderGoogleConnected,
  waitForVerifiedFounderGoogle
} from '../lib/firebase';
import { GATEWAY_TRANSFER_FEE_MZN, formatMzn, getPlanFeeMzn } from '../lib/pricing';

interface AccessCredentialManagementProps {
  company: CompanyData;
  onUpdateCompany?: (updated: CompanyData) => void;
  userRole?: string | null;
}

interface SystemUser {
  id: string;
  name: string;
  email: string;
  passwordMasked: string;
  passwordConfigured?: boolean;
  rawPassword?: string;
  role: string;
  roleLabel: string;
  plan: string;
  companyName: string;
  phone: string;
  status: 'ativo' | 'inativo';
  createdAt: string;
  lastLogin: string;
  apiTokenPrefix?: string;
}

interface ApiToken {
  id: string;
  name: string;
  tokenPrefix: string;
  fullToken?: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  status: 'ativo' | 'revogado';
  createdBy: string;
}

interface AuditLog {
  id: string;
  timestamp: string;
  event: string;
  details: string;
  userEmail: string;
  status: 'sucesso' | 'pendente' | 'bloqueado' | 'aviso';
  notifiedTo: string;
  meta?: any;
}

export default function AccessCredentialManagement({
  company,
  onUpdateCompany,
  userRole
}: AccessCredentialManagementProps) {
  const { showSuccess, showError, showInfo } = useToast();
  const confirmAction = useConfirm();
  const isSuperAdmin = isFounderUser(userRole);

  // 1. Identificadores Oficiais ClickPayroll
  const [nuit, setNuit] = useState<string>(company.nuit || '402302399');
  const [nuel, setNuel] = useState<string>(company.nuel || '105086659');
  const [savingFiscal, setSavingFiscal] = useState<boolean>(false);

  // 2. Segurança OTP & Notificações
  const [otpRequired, setOtpRequired] = useState<boolean>(true);
  const [founderEmail] = useState<string>('gersonjcumbane@gmail.com');
  const [founderEmails, setFounderEmails] = useState<string[]>([
    'gersonjcumbane@gmail.com',
    'click@payrolltech.co.mz'
  ]);
  const [founderPhones] = useState<string[]>(['+258 86 139 0061', '+258 84 201 4173']);
  const [testingOtp, setTestingOtp] = useState<boolean>(false);
  const [togglingOtp, setTogglingOtp] = useState<boolean>(false);

  // 3. Utilizadores e Tokens
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // 4. Modal de Geração Automática de Credenciais
  const [clientsPortfolio, setClientsPortfolio] = useState<Array<{ id: string; nome: string; nuit?: string; subscription_plan?: string; email?: string }>>([]);
  const [showGenModal, setShowGenModal] = useState<boolean>(false);
  const [genNome, setGenNome] = useState<string>('');
  const [genEmail, setGenEmail] = useState<string>('');
  const [genRole, setGenRole] = useState<string>('CLIENTE_EMPRESA');
  const [genPlan, setGenPlan] = useState<string>('Silver');
  const [genPhone, setGenPhone] = useState<string>('+258 84 ');
  const [genCompanyId, setGenCompanyId] = useState<string>('');
  const [generating, setGenerating] = useState<boolean>(false);
  const [generatedResult, setGeneratedResult] = useState<any | null>(null);

  // 5. Modal de Novo Token
  const [showTokenModal, setShowTokenModal] = useState<boolean>(false);
  const [tokenName, setTokenName] = useState<string>('');
  const [tokenScopes, setTokenScopes] = useState<string[]>(['payroll:read', 'invoicing:write']);
  const [creatingToken, setCreatingToken] = useState<boolean>(false);

  // 6. Modal de Atualização / Rotação de Credenciais & Permissões de Acesso
  const [showUpdateCredModal, setShowUpdateCredModal] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<SystemUser | null>(null);
  const [updateTargetEmail, setUpdateTargetEmail] = useState<string>('gersonjcumbane@gmail.com');
  const [editName, setEditName] = useState<string>('');
  const [editRole, setEditRole] = useState<string>('CLIENTE_EMPRESA');
  const [editPlan, setEditPlan] = useState<string>('Bronze');
  const [editPhone, setEditPhone] = useState<string>('');
  const [editCompanyName, setEditCompanyName] = useState<string>('');
  const [editStatus, setEditStatus] = useState<'ativo' | 'inativo'>('ativo');
  const [updateNewPassword, setUpdateNewPassword] = useState<string>('');
  const [updateConfirmPassword, setUpdateConfirmPassword] = useState<string>('');
  const [updatePreviousPassword, setUpdatePreviousPassword] = useState<string>('');
  const [showNewPwd, setShowNewPwd] = useState<boolean>(false);
  const [updatingCreds, setUpdatingCreds] = useState<boolean>(false);
  const [impersonatingEmail, setImpersonatingEmail] = useState<string | null>(null);

  // Segredos de Visualização Única (One-time Secrets emitidos na sessão)
  const [oneTimePasswords, setOneTimePasswords] = useState<Record<string, string>>({});
  const [oneTimeTokenModal, setOneTimeTokenModal] = useState<{
    name: string;
    token: string;
    tokenPrefix: string;
    isRotated: boolean;
  } | null>(null);
  const [rotatedUserModal, setRotatedUserModal] = useState<any | null>(null);
  const [rotatingUserId, setRotatingUserId] = useState<string | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [rotatingTokenId, setRotatingTokenId] = useState<string | null>(null);
  const [provisioningPackages, setProvisioningPackages] = useState<boolean>(false);
  const [packageCredsModal, setPackageCredsModal] = useState<Array<{
    id: string;
    packageLabel: string;
    priceLabel: string;
    plan: string;
    name: string;
    companyName: string;
    email: string;
    rawPassword: string;
  }> | null>(null);
  const [packageCredsMeta, setPackageCredsMeta] = useState<{
    founderEmails?: string[];
    emailDelivery?: any;
    mailtoFounderUrl?: string;
    cloudSync?: {
      firebaseAuthSynced?: boolean;
      firebaseAuthStatus?: string;
      firebaseAuthMessage?: string;
      firestoreSynced?: boolean;
      firestoreError?: string;
    };
  } | null>(null);
  const [sendingGmailKey, setSendingGmailKey] = useState<string | null>(null);
  const [syncingCloud, setSyncingCloud] = useState<boolean>(false);
  const [isGoogleCloudConnected, setIsGoogleCloudConnected] = useState<boolean>(() => isVerifiedFounderGoogleConnected());
  const autoCloudSyncDoneRef = React.useRef<boolean>(false);
  const [sendingResetEmail, setSendingResetEmail] = useState<string | null>(null);
  const [cloudSyncWarning, setCloudSyncWarning] = useState<{
    message: string;
    email?: string;
    firebaseAuthStatus?: string;
    companyId?: string;
  } | null>(null);

  // 7. Clipboard Feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyToClipboard = (text: string, key: string, label: string = 'Texto') => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    showSuccess(`${label} copiado para a área de transferência!`);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  // Carregar dados gerais do servidor (Apenas Super Admin)
  const loadData = async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      await ensureFreshFirebaseToken();
      const res = await fetch('/api/access/overview', {
        headers: getAuthHeaders()
      });
      if (res.status === 401) {
        showError('Sessão expirada ou sem permissão. Termine sessão e volte a entrar.');
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.users) {
          setUsers(
            (data.users as SystemUser[]).filter((u) => {
              const combined = `${u.name || ''} ${u.companyName || ''} ${u.email || ''} ${u.id || ''}`.toLowerCase();
              const compact = combined.replace(/\s+/g, '');
              return (
                !combined.includes('postcode') &&
                !compact.includes('postcode&addresses') &&
                !combined.includes('dress code') &&
                !compact.includes('dresscode')
              );
            })
          );
        }
        if (data.tokens) setTokens(data.tokens);
        if (data.auditLogs) setAuditLogs(data.auditLogs);
        if (data.securityConfig) {
          setOtpRequired(data.securityConfig.requireOtpOnLogin ?? true);
          if (Array.isArray(data.securityConfig.founderEmails) && data.securityConfig.founderEmails.length > 0) {
            setFounderEmails(data.securityConfig.founderEmails);
          }
        }
        if (data.nuitNuel) {
          if (data.nuitNuel.nuit) setNuit(data.nuitNuel.nuit);
          if (data.nuitNuel.nuel) setNuel(data.nuitNuel.nuel);
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        showError(errData.erro || 'Não foi possível carregar os dados de acesso.');
      }
      const clientsRes = await fetch('/api/clients', { headers: getAuthHeaders() }).catch(() => null);
      if (clientsRes && clientsRes.ok) {
        const cList = await clientsRes.json().catch(() => []);
        if (Array.isArray(cList)) {
          setClientsPortfolio(
            cList.filter((c: any) => c && c.id && c.nome)
          );
        }
      }
    } catch (err) {
      console.warn('Erro ao carregar visão geral de acessos:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    purgeUnauthorizedAndNamedEntitiesFromFirestore().catch(() => {});
    loadData();
    waitForVerifiedFounderGoogle().then((connected) => setIsGoogleCloudConnected(connected));
    const unsubAuth = auth.onIdTokenChanged(async (user) => {
      const fbEmail = String(user?.email || '').toLowerCase().trim();
      const verified = Boolean(
        user &&
          user.emailVerified &&
          (fbEmail === 'gersonjcumbane@gmail.com' ||
            fbEmail === 'click@payrolltech.co.mz')
      );
      setIsGoogleCloudConnected(verified);
      if (verified && !autoCloudSyncDoneRef.current) {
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
          }
        } catch {
          // silent background sync
        }
      } else if (!verified) {
        autoCloudSyncDoneRef.current = false;
      }
    });
    return () => unsubAuth();
  }, [isSuperAdmin]);

  // Salvar NUIT e NUEL globalmente na configuração da empresa
  const handleSaveNuitNuel = async () => {
    if (!nuit || !nuel) {
      showError('O NUIT e o NUEL não podem ficar em branco.');
      return;
    }
    setSavingFiscal(true);
    try {
      const res = await fetch('/api/access/update-nuit-nuel', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ nuit, nuel })
      });
      const data = await res.json();
      if (data.sucesso) {
        showSuccess(`NUIT (${nuit}) e NUEL (${nuel}) gravados globalmente no ERP!`);
        if (onUpdateCompany) {
          onUpdateCompany({
            ...company,
            nuit: nuit.trim(),
            nuel: nuel.trim()
          });
        }
        loadData();
      } else {
        showError(data.erro || 'Falha ao gravar identificadores.');
      }
    } catch (err: any) {
      showError('Erro de conexão ao gravar NUIT/NUEL.');
    } finally {
      setSavingFiscal(false);
    }
  };

  // Restaurar padrões oficiais
  const handleResetOfficial = () => {
    setNuit('402302399');
    setNuel('105086659');
    showInfo('Valores restaurados para o oficial: NUIT 402302399 e NUEL 105086659.');
  };

  // Alternar / Trocar se o utilizador digitou invertido
  const handleSwapValues = () => {
    const temp = nuit;
    setNuit(nuel);
    setNuel(temp);
    showInfo('NUIT e NUEL alternados. Clique em "Salvar Globalmente" para aplicar.');
  };

  // Alternar exigência de OTP
  const handleToggleOtp = async () => {
    setTogglingOtp(true);
    const nextVal = !otpRequired;
    try {
      const res = await fetch('/api/access/toggle-otp', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ requireOtpOnLogin: nextVal })
      });
      if (res.ok) {
        setOtpRequired(nextVal);
        showSuccess(`Verificação OTP no login ${nextVal ? 'ATIVADA' : 'DESATIVADA'}! Fundador notificado.`);
        loadData();
      } else {
        showError('Falha ao atualizar segurança OTP.');
      }
    } catch (err) {
      showError('Erro de conexão ao alterar configuração de OTP.');
    } finally {
      setTogglingOtp(false);
    }
  };

  // Testar envio de OTP e notificação ao Fundador
  const handleTestNotification = async () => {
    setTestingOtp(true);
    try {
      const res = await fetch('/api/access/test-notification', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' })
      });
      const data = await res.json();
      if (data.sucesso) {
        showSuccess(`Alerta de Teste & Código OTP (${data.codigoOtpTeste}) disparados para ${data.notificadoPara}!`);
        loadData();
      } else {
        showError(data.erro || 'Falha ao testar notificação.');
      }
    } catch (err) {
      showError('Erro ao disparar teste de notificação.');
    } finally {
      setTestingOtp(false);
    }
  };

  const handleSendCredentialsViaGmail = async (
    key: 'generated' | 'rotated' | 'packages',
    payload: { actionTitle: string; accounts: any[]; targetDesc: string }
  ) => {
    try {
      setSendingGmailKey(key);
      if (!hasGmailAuthorization()) {
        const authRes = await authorizeGmailSender();
        if (!authRes.ok) {
          showError(authRes.error || 'Não foi possível ligar a conta Gmail.');
          return;
        }
      }
      const confirmed = await confirmAction({
        title: 'Confirmar Envio de E-mail via Gmail',
        message: `Confirma o envio real das credenciais via Gmail para ${payload.targetDesc}?`,
        confirmText: 'Enviar via Gmail Agora',
        variant: 'info'
      });
      if (!confirmed) return;

      const res = await fetch('/api/mail/send-credentials', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          actionTitle: payload.actionTitle,
          accounts: payload.accounts
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.sucesso) {
        if (key === 'generated' && data?.emailDelivery) {
          setGeneratedResult((prev: any) => (prev ? { ...prev, emailDelivery: data.emailDelivery } : prev));
        } else if (key === 'rotated' && data?.emailDelivery) {
          setRotatedUserModal((prev: any) => (prev ? { ...prev, emailDelivery: data.emailDelivery } : prev));
        } else if (key === 'packages' && data?.emailDelivery) {
          setPackageCredsMeta((prev) => (prev ? { ...prev, emailDelivery: data.emailDelivery } : prev));
        }
        throw new Error(data?.erro || 'Falha ao enviar e-mail via Gmail.');
      }

      if (key === 'generated') {
        setGeneratedResult((prev: any) =>
          prev ? { ...prev, emailDelivery: data.emailDelivery, founderEmails: data.founderEmails || prev.founderEmails } : prev
        );
      } else if (key === 'rotated') {
        setRotatedUserModal((prev: any) =>
          prev ? { ...prev, emailDelivery: data.emailDelivery, founderEmails: data.founderEmails || prev.founderEmails } : prev
        );
      } else if (key === 'packages') {
        setPackageCredsMeta((prev) =>
          prev ? { ...prev, emailDelivery: data.emailDelivery, founderEmails: data.founderEmails || prev.founderEmails } : prev
        );
      }
      showSuccess(`E-mail enviado via ${data.emailDelivery?.gateway || 'Gmail'} para ${payload.targetDesc}!`);
    } catch (err: any) {
      showError(err?.message || 'Erro ao enviar e-mail via Gmail.');
    } finally {
      setSendingGmailKey(null);
    }
  };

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
          `A conta Firebase Auth de ${targetEmail || 'este utilizador'} já existia com uma senha anterior. ` +
          `Envie o link oficial de redefinição Firebase ou peça ao utilizador para actualizar com Google no login.`,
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
          `Credencial guardada apenas localmente — não sincronizada no Cloud Firestore (${detail}). ` +
          `Clique em "Autorizar Google & Sincronizar Agora" para garantir acesso imediato no sistema no ar.`,
        email: targetEmail,
        firebaseAuthStatus: cloudSync?.firebaseAuthStatus,
        companyId
      });
    } else {
      setCloudSyncWarning(null);
    }
    return { isCloudOk, fbDrift };
  };

  const handleSyncAllToCloud = async (specificClientId?: string) => {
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
        const msg = data?.erro || data?.error || data?.mensagem || 'Falha ao sincronizar com o Cloud Firestore.';
        setCloudSyncWarning({ message: msg, companyId: specificClientId });
        showError(msg);
        return false;
      }
      setCloudSyncWarning(null);
      showSuccess(data.mensagem || 'Credenciais e empresas sincronizadas com o Cloud Firestore!');
      loadData();
      return true;
    } catch (err: any) {
      showError(err?.message || 'Erro de rede ao sincronizar com a nuvem.');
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
        throw new Error(data?.erro || clientFallback.error || 'Falha ao enviar o link de redefinição.');
      }
    } catch (err: any) {
      showError(err?.message || 'Erro ao enviar redefinição de palavra-passe Firebase.');
    } finally {
      setSendingResetEmail(null);
    }
  };

  // Submeter formulário de geração automática de credenciais
  const handleGenerateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genNome.trim() || !genEmail.trim()) {
      showError('Nome e E-mail são obrigatórios.');
      return;
    }
    if (hasGmailAuthorization()) {
      const confirmed = await confirmAction({
        title: 'Confirmar Criação e Envio de E-mail',
        message: `Confirma a geração de credenciais para "${genNome.trim()}" (${genEmail.trim()}) e o envio via Gmail para o utilizador e e-mails do Fundador?`,
        confirmText: 'Gerar e Enviar E-mail',
        variant: 'info'
      });
      if (!confirmed) return;
    }
    setGenerating(true);
    try {
      await ensureFreshFirebaseToken();
      const selectedCompany = clientsPortfolio.find((c) => c.id === genCompanyId);
      const res = await fetch('/api/access/auto-generate-credential', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          nome: genNome.trim(),
          email: genEmail.trim(),
          role: genRole,
          plan: genPlan,
          phone: genPhone.trim(),
          companyId: genCompanyId || undefined,
          companyName: selectedCompany?.nome || genNome.trim()
        })
      });
      const data = await res.json();
      if (data.sucesso) {
        let fsOutcome: any = { ok: false, updatedDocs: 0 };
        let emailKey = genEmail.trim().toLowerCase();
        let resolvedClientId = data.companyId || data.usuario?.companyId;
        if (data.usuario?.email && data.usuario?.rawPassword) {
          emailKey = String(data.usuario.email).toLowerCase().trim();
          resolvedClientId = data.companyId || data.usuario?.companyId;
          setOneTimePasswords(prev => ({ ...prev, [emailKey]: data.usuario.rawPassword }));
          updateLocalVaultPassword(emailKey, data.usuario.rawPassword, data.usuario.companyName, resolvedClientId, 'ativo').catch(() => {});
          fsOutcome = await syncUpdatedCredentialsToFirestore({
            email: emailKey,
            newPassword: data.usuario.rawPassword,
            clientId: resolvedClientId,
            companyId: resolvedClientId,
            isTeamUser: Boolean(data.isTeamUser) || data.usuario.role !== 'CLIENTE_EMPRESA' || resolvedClientId === 'cli_founders',
            companyName: data.usuario.companyName,
            name: data.usuario.name,
            role: data.usuario.role,
            phone: data.usuario.phone,
            plan: data.usuario.plan,
            feeBase: getPlanFeeMzn(data.usuario.plan),
            status: 'ativo'
          });
        }
        const { isCloudOk, fbDrift } = evaluateCloudSyncFeedback(
          data?.cloudSync,
          fsOutcome,
          emailKey,
          resolvedClientId
        );
        setGeneratedResult({
          ...data.usuario,
          founderEmails: data.founderEmails || founderEmails,
          emailDelivery: data.emailDelivery,
          mailtoFounderUrl: data.mailtoFounderUrl,
          cloudSync: {
            ...(data.cloudSync || {}),
            firestoreSynced: isCloudOk,
            firestoreError: data.cloudSync?.firestoreError || fsOutcome?.error
          }
        });
        if (fbDrift || !isCloudOk) {
          showInfo(
            fbDrift
              ? `Credenciais geradas localmente, mas o Firebase Auth de ${emailKey} já existia com outra senha.`
              : `Credenciais geradas localmente. Clique em "Sincronizar Nuvem Firebase" para publicar no sistema no ar.`
          );
        } else {
          showSuccess(
            data.emailDelivery?.sucesso
              ? `Credenciais geradas, sincronizadas na nuvem e enviadas por e-mail para ${genEmail.trim()} e Fundador!`
              : `Credenciais geradas e sincronizadas no Firebase. Autorize o Gmail abaixo para enviar o e-mail.`
          );
        }
        setGenNome('');
        setGenEmail('');
        setGenCompanyId('');
        loadData();
      } else {
        showError(data.erro || 'Erro ao gerar credenciais.');
      }
    } catch (err) {
      showError('Erro de rede ao gerar credenciais.');
    } finally {
      setGenerating(false);
    }
  };

  // Criar novo token de API
  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenName.trim()) {
      showError('Informe uma identificação para o Token de API.');
      return;
    }
    setCreatingToken(true);
    try {
      const res = await fetch('/api/access/tokens', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: tokenName.trim(),
          scopes: tokenScopes
        })
      });
      const data = await res.json();
      if (data.sucesso) {
        showSuccess(`Token "${tokenName}" gerado com sucesso!`);
        setShowTokenModal(false);
        setTokenName('');
        if (data.token?.fullToken) {
          setOneTimeTokenModal({
            name: data.token.name || tokenName.trim(),
            token: data.token.fullToken,
            tokenPrefix: data.token.tokenPrefix,
            isRotated: false
          });
        }
        loadData();
      } else {
        showError(data.erro || 'Falha ao criar token.');
      }
    } catch (err) {
      showError('Erro ao criar token de API.');
    } finally {
      setCreatingToken(false);
    }
  };

  const handleRotateToken = async (tokenObj: ApiToken) => {
    const confirmed = await confirmAction({
      title: 'Rodar Chave de API',
      message: `Gerar uma nova chave criptográfica para "${tokenObj.name}"? A chave anterior deixará de ser válida imediatamente.`,
      confirmText: 'Rodar Chave',
      variant: 'warning'
    });
    if (!confirmed) return;

    setRotatingTokenId(tokenObj.id);
    try {
      const res = await fetch(`/api/access/tokens/${tokenObj.id}/rotate`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' })
      });
      const data = await res.json();
      if (res.ok && data.sucesso && data.token?.fullToken) {
        setOneTimeTokenModal({
          name: data.token.name || tokenObj.name,
          token: data.token.fullToken,
          tokenPrefix: data.token.tokenPrefix,
          isRotated: true
        });
        showSuccess(data.mensagem || 'Chave de API rodada com sucesso!');
        loadData();
      } else {
        showError(data.erro || 'Não foi possível rodar o token de API.');
      }
    } catch {
      showError('Erro de conexão ao rodar chave de API.');
    } finally {
      setRotatingTokenId(null);
    }
  };

  const openUpdateCredentialsFor = (userOrEmail: SystemUser | string) => {
    const targetUser =
      typeof userOrEmail === 'string'
        ? users.find(u => u.email.toLowerCase().trim() === userOrEmail.toLowerCase().trim()) || null
        : userOrEmail;

    setEditingUser(targetUser);
    setUpdateTargetEmail(targetUser ? targetUser.email : String(userOrEmail));
    setEditName(targetUser?.name || '');
    setEditRole(targetUser?.role || 'CLIENTE_EMPRESA');
    setEditPlan(targetUser?.plan || 'Bronze');
    setEditPhone(targetUser?.phone || '');
    setEditCompanyName(targetUser?.companyName || company.nome || '');
    setEditStatus(targetUser?.status || 'ativo');
    setUpdateNewPassword('');
    setUpdateConfirmPassword('');
    setUpdatePreviousPassword('');
    setShowNewPwd(false);
    setShowUpdateCredModal(true);
  };

  const handleImpersonateAccount = async (u: SystemUser) => {
    const emailNorm = String(u.email || '').toLowerCase().trim();
    if (!emailNorm) {
      showError('Este utilizador não tem e-mail de acesso configurado.');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Entrar na Conta do Utilizador',
      message: `Deseja abrir sessão direta no sistema como ${u.name} (${emailNorm})? Poderá terminar sessão a qualquer momento para regressar ao painel do Fundador.`,
      confirmText: 'Entrar na Conta',
      variant: 'info'
    });
    if (!confirmed) return;

    try {
      setImpersonatingEmail(emailNorm);
      const res = await fetch('/api/clients/impersonate', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ email: emailNorm })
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
      localStorage.setItem('paytek_company_id', data.usuario.empresa_id || '');
      localStorage.setItem('paytek_company_name', data.usuario.nome_empresa || u.companyName || '');
      if (data.usuario.subscription_plan) localStorage.setItem('paytek_sub_plan', data.usuario.subscription_plan);
      if (data.usuario.subscription_status) localStorage.setItem('paytek_sub_status', data.usuario.subscription_status);
      if (data.usuario.next_billing_date) localStorage.setItem('paytek_sub_expire', data.usuario.next_billing_date);
      showSuccess(data.mensagem || `Sessão iniciada como ${emailNorm}.`);
      setTimeout(() => window.location.reload(), 250);
    } catch (err: any) {
      showError(err?.message || 'Erro ao aceder à conta selecionada.');
    } finally {
      setImpersonatingEmail(null);
    }
  };

  const generateStrongPassword = () => {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$!';
    const arr = new Uint32Array(12);
    crypto.getRandomValues(arr);
    let pwd = 'CP!';
    for (let i = 0; i < arr.length; i++) {
      pwd += charset[arr[i] % charset.length];
    }
    setUpdateNewPassword(pwd);
    setUpdateConfirmPassword(pwd);
    setShowNewPwd(true);
  };

  const handleRotateUserPassword = async (u: SystemUser) => {
    const confirmed = await confirmAction({
      title: 'Rodar Palavra-Passe do Utilizador',
      message: `Gerar e activar imediatamente uma nova palavra-passe aleatória para ${u.name} (${u.email})? A senha anterior deixará de funcionar.`,
      confirmText: 'Gerar Nova Senha',
      variant: 'warning'
    });
    if (!confirmed) return;

    setRotatingUserId(u.id);
    try {
      await ensureFreshFirebaseToken();
      const res = await fetch(`/api/access/users/${u.id}/rotate-password`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' })
      });
      const data = await res.json();
      if (res.ok && data.sucesso && data.rawPassword) {
        const emailKey = String(data.email || u.email).toLowerCase().trim();
        setOneTimePasswords(prev => ({ ...prev, [emailKey]: data.rawPassword }));
        await updateLocalVaultPassword(emailKey, data.rawPassword, data.companyName).catch(() => {});
        const fsOutcome = await syncUpdatedCredentialsToFirestore({
          email: emailKey,
          newPassword: data.rawPassword,
          clientId: data.companyId,
          companyId: data.companyId,
          isTeamUser: Boolean(data.isTeamUser) || (data.role || u.role) !== 'CLIENTE_EMPRESA',
          companyName: data.companyName || u.companyName,
          name: data.name || u.name,
          role: data.role || u.role,
          phone: u.phone,
          plan: data.plan || u.plan,
          status: u.status
        });
        const { isCloudOk, fbDrift } = evaluateCloudSyncFeedback(
          data?.cloudSync,
          fsOutcome,
          emailKey
        );
        setRotatedUserModal({
          ...data,
          cloudSync: {
            ...(data.cloudSync || {}),
            firestoreSynced: isCloudOk,
            firestoreError: data.cloudSync?.firestoreError || fsOutcome?.error
          }
        });
        if (fbDrift || !isCloudOk) {
          showInfo(
            fbDrift
              ? `Senha rodada localmente, mas o Firebase Auth de ${emailKey} manteve a senha antiga.`
              : `Senha rodada localmente. Autorize a sua sessão Google para sincronizar no Cloud Firestore.`
          );
        } else {
          showSuccess(data.mensagem || `Palavra-passe rodada e sincronizada na nuvem para ${emailKey}!`);
        }
        loadData();
      } else {
        showError(data.erro || 'Não foi possível rodar a palavra-passe.');
      }
    } catch {
      showError('Erro de conexão ao rodar palavra-passe.');
    } finally {
      setRotatingUserId(null);
    }
  };

  const handleDeleteSystemUser = async (u: SystemUser) => {
    const emailNorm = String(u.email || '').toLowerCase().trim();
    if (u.id === 'usr_mestre_01' || emailNorm === 'gersonjcumbane@gmail.com' || u.role === 'SUPER_ADMIN_PAYROLL') {
      showError('A conta mestre do Fundador não pode ser eliminada.');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Eliminar Utilizador do Sistema',
      message: `Tem a certeza que deseja eliminar permanentemente "${u.name}" (${u.email}) do sistema? Todas as credenciais associadas serão revogadas.`,
      confirmText: 'Eliminar Utilizador',
      variant: 'danger'
    });
    if (!confirmed) return;

    setDeletingUserId(u.id);
    try {
      await ensureFreshFirebaseToken().catch(() => null);
      const res = await fetch(`/api/access/users/${encodeURIComponent(u.id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.sucesso) {
        showError(data.erro || 'Não foi possível eliminar o utilizador.');
        return;
      }
      const removedIds: string[] = Array.isArray(data.deletedClientIds) ? data.deletedClientIds : [];
      if (removedIds.length > 0) {
        await Promise.all(
          removedIds.map((cid) =>
            purgeEntityFromFirestore({
              clientId: cid,
              email: emailNorm,
              name: u.name
            }).catch(() => null)
          )
        );
      } else {
        await purgeEntityFromFirestore({
          email: emailNorm,
          name: u.name
        }).catch(() => null);
      }
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
      showSuccess(data.mensagem || `Utilizador ${u.name} eliminado com sucesso.`);
      loadData();
    } catch {
      showError('Erro de conexão ao eliminar utilizador.');
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleProvisionPackageCredentials = async () => {
    const confirmed = await confirmAction({
      title: 'Gerar Novas Credenciais dos Pacotes & Equipa',
      message: 'Gerar e activar imediatamente novas palavras-passe para Starter, Profissional, Empresarial, RH e Contabilidade? As senhas anteriores destas contas deixarão de funcionar.',
      confirmText: 'Gerar Novas Credenciais',
      variant: 'warning'
    });
    if (!confirmed) return;

    setProvisioningPackages(true);
    try {
      await ensureFreshFirebaseToken();
      const res = await fetch('/api/access/provision-package-credentials', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' })
      });
      const data = await res.json().catch(() => ({}));
      const provisionedList = Array.isArray(data.allAccounts)
        ? data.allAccounts
        : Array.isArray(data.packages)
        ? data.packages
        : [];
      if (res.ok && data.sucesso && provisionedList.length > 0) {
        const pwdMap: Record<string, string> = {};
        let allFsOk = true;
        let lastFsErr: string | undefined;
        for (const pkg of provisionedList) {
          const emailKey = String(pkg.email || '').toLowerCase().trim();
          if (emailKey && pkg.rawPassword) {
            pwdMap[emailKey] = pkg.rawPassword;
            await updateLocalVaultPassword(emailKey, pkg.rawPassword, pkg.companyName, pkg.clientId, 'ativo').catch(() => {});
            const fsOut = await syncUpdatedCredentialsToFirestore({
              email: emailKey,
              newPassword: pkg.rawPassword,
              clientId: pkg.clientId,
              companyId: pkg.clientId,
              isTeamUser: pkg.group === 'team' || pkg.role !== 'CLIENTE_EMPRESA',
              name: pkg.name,
              role: pkg.role,
              companyName: pkg.companyName,
              plan: pkg.plan,
              feeBase: getPlanFeeMzn(pkg.plan),
              status: 'ativo'
            });
            if (!fsOut.ok) {
              allFsOk = false;
              lastFsErr = fsOut.error;
            }
          }
        }
        const effectiveCloudOk = Boolean(data?.cloudSync?.firestoreSynced || allFsOk);
        evaluateCloudSyncFeedback(
          { ...(data?.cloudSync || {}), firestoreSynced: effectiveCloudOk, firestoreError: lastFsErr },
          { ok: effectiveCloudOk, error: lastFsErr }
        );
        setOneTimePasswords((prev) => ({ ...prev, ...pwdMap }));
        setPackageCredsMeta({
          founderEmails: data.founderEmails || founderEmails,
          emailDelivery: data.emailDelivery,
          mailtoFounderUrl: data.mailtoFounderUrl,
          cloudSync: {
            ...(data.cloudSync || {}),
            firestoreSynced: effectiveCloudOk,
            firestoreError: data?.cloudSync?.firestoreError || lastFsErr
          }
        });
        setPackageCredsModal(provisionedList);
        if (!effectiveCloudOk) {
          showInfo('Novas credenciais geradas localmente. Clique em "Sincronizar Nuvem Firebase" para gravar no Firestore.');
        } else {
          showSuccess(
            data.emailDelivery?.sucesso
              ? data.mensagem || 'Novas credenciais geradas, sincronizadas e enviadas ao Fundador!'
              : 'Novas credenciais geradas e sincronizadas. Autorize o Gmail na janela para enviar o resumo por e-mail.'
          );
        }
        loadData();
      } else {
        showError(data.erro || 'Não foi possível gerar as credenciais dos pacotes.');
      }
    } catch {
      showError('Erro de conexão ao gerar credenciais dos pacotes.');
    } finally {
      setProvisioningPackages(false);
    }
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = updateTargetEmail.trim().toLowerCase();
    const cleanPwd = updateNewPassword.trim();
    if (!cleanEmail) {
      showError('O e-mail alvo é obrigatório.');
      return;
    }
    if (cleanPwd.length > 0 && cleanPwd.length < 8) {
      showError('A nova palavra-passe deve ter pelo menos 8 caracteres.');
      return;
    }
    if (cleanPwd && cleanPwd !== updateConfirmPassword.trim()) {
      showError('As palavras-passe digitadas não coincidem.');
      return;
    }
    if (!editingUser && !cleanPwd) {
      showError('Introduza a nova palavra-passe (mínimo 8 caracteres).');
      return;
    }

    setUpdatingCreds(true);
    try {
      await ensureFreshFirebaseToken();
      if (editingUser) {
        const patchRes = await fetch(`/api/access/users/${editingUser.id}`, {
          method: 'PATCH',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            name: editName.trim(),
            email: cleanEmail,
            role: editRole,
            plan: editPlan,
            phone: editPhone.trim(),
            companyName: editCompanyName.trim(),
            status: editStatus
          })
        });
        const patchData = await patchRes.json().catch(() => ({}));
        if (!patchRes.ok || !patchData.sucesso) {
          showError(patchData.erro || 'Não foi possível actualizar o perfil do utilizador.');
          return;
        }
      }

      let serverCloudSync: any = null;
      let fsOutcome: any = { ok: true, updatedDocs: 0 };
      let targetCid: string | undefined;

      if (cleanPwd) {
        const res = await fetch('/api/access/update-credentials', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            targetEmail: cleanEmail,
            newPassword: cleanPwd,
            ...(updatePreviousPassword.trim() ? { previousPassword: updatePreviousPassword.trim() } : {})
          })
        });
        const data = await res.json();
        if (!res.ok || !data.sucesso) {
          showError(data.erro || 'Não foi possível atualizar a palavra-passe.');
          return;
        }
        serverCloudSync = data.cloudSync;
        targetCid = data.companyId;
        setOneTimePasswords(prev => ({ ...prev, [cleanEmail]: cleanPwd }));
        await updateLocalVaultPassword(cleanEmail, cleanPwd, editCompanyName || undefined, data.companyId).catch(() => {});
        fsOutcome = await syncUpdatedCredentialsToFirestore({
          email: editingUser?.email || cleanEmail,
          newEmail: cleanEmail,
          newPassword: cleanPwd,
          clientId: data.companyId,
          companyId: data.companyId,
          isTeamUser: (editRole || editingUser?.role) !== 'CLIENTE_EMPRESA',
          status: editStatus,
          name: editName || undefined,
          role: editRole || undefined,
          phone: editPhone || undefined,
          companyName: editCompanyName || undefined,
          plan: editPlan || undefined,
          feeBase: editPlan ? getPlanFeeMzn(editPlan) : undefined
        });
      } else if (editingUser) {
        fsOutcome = await syncUpdatedCredentialsToFirestore({
          email: editingUser.email,
          newEmail: cleanEmail,
          isTeamUser: (editRole || editingUser.role) !== 'CLIENTE_EMPRESA',
          status: editStatus,
          name: editName || undefined,
          role: editRole || undefined,
          phone: editPhone || undefined,
          companyName: editCompanyName || undefined,
          plan: editPlan || undefined,
          feeBase: editPlan ? getPlanFeeMzn(editPlan) : undefined
        });
      }

      const { isCloudOk, fbDrift } = evaluateCloudSyncFeedback(
        serverCloudSync,
        fsOutcome,
        cleanEmail,
        targetCid
      );

      if (fbDrift || !isCloudOk) {
        showInfo(
          fbDrift
            ? `Credenciais de ${cleanEmail} actualizadas localmente, mas o Firebase Auth manteve a senha antiga. Use "Enviar Link de Redefinição Firebase" no banner acima.`
            : `Dados de ${cleanEmail} actualizados localmente. Autorize a sua sessão Google para sincronizar no Cloud Firestore.`
        );
      } else {
        showSuccess(
          cleanPwd
            ? `Credenciais de ${cleanEmail} actualizadas e sincronizadas no Firebase!`
            : `Permissões e dados de ${cleanEmail} actualizados com sucesso!`
        );
      }
      setShowUpdateCredModal(false);
      setUpdateNewPassword('');
      setUpdateConfirmPassword('');
      loadData();
    } catch {
      showError('Erro de conexão ao atualizar credenciais.');
    } finally {
      setUpdatingCreds(false);
    }
  };

  // Revogar token
  const handleRevokeToken = async (id: string, name: string) => {
    const confirmed = await confirmAction({
      title: 'Revogar Token de API',
      message: `Tem a certeza que deseja revogar o token "${name}"? Todas as integrações ativas com esta chave deixarão de funcionar imediatamente.`,
      confirmText: 'Revogar Token',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }
    try {
      const res = await fetch(`/api/access/tokens/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (data.sucesso) {
        showSuccess(`Token revogado com sucesso!`);
        loadData();
      } else {
        showError(data.erro || 'Falha ao revogar token.');
      }
    } catch (err) {
      showError('Erro ao revogar token.');
    }
  };

  // Descarregar ficha de credenciais
  const downloadCredentialsTxt = (user: any) => {
    const emailKey = String(user.email || '').toLowerCase().trim();
    const oneTimePwd = user.rawPassword || oneTimePasswords[emailKey];
    const content = `=====================================================
CLICKPAY MOÇAMBIQUE - FICHA DE ACESSO AO SISTEMA ERP
=====================================================
Utilizador: ${user.name}
E-mail de Acesso: ${user.email}
Palavra-Passe: ${oneTimePwd || '(Encriptada — utilize Rodar Senha no painel para emitir nova)'}
Nível de Acesso: ${user.roleLabel || user.role}
Plano Atribuído: ${user.plan}
Empresa: ${user.companyName || company.nome}
NUIT Oficial: ${nuit}
NUEL Oficial: ${nuel}

TOKEN DE API EXCLUSIVO:
${user.apiToken || user.apiTokenPrefix || 'Gerado no painel'}

PORTAL DE ACESSO:
https://clickpay.co.mz/
Data de Emissão: ${new Date().toLocaleDateString('pt-MZ')}

AVISO DE SEGURANÇA:
Por motivos de conformidade legal e segurança cibernética,
todas as palavras-passe são armazenadas em hash PBKDF2-SHA256
e todos os acessos são auditados com OTP (2FA).
Os e-mails do Fundador (gersonjcumbane@gmail.com e click@payrolltech.co.mz) são notificados em cada tentativa.
=====================================================`;

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Credenciais_ClickPay_${user.email.replace(/[@.]/g, '_')}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showSuccess('Ficha de credenciais descarregada com sucesso!');
  };

  if (!isSuperAdmin) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 mx-auto rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
          <Lock size={22} />
        </div>
        <h2 className="text-lg font-bold text-slate-950">Acesso Restrito ao Fundador</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          As credenciais, chaves de API e configurações de segurança do sistema são exclusivas do Fundador.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* 1. Header Hero com Identidade Executiva */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8 shadow-xs">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="p-2 bg-blue-900 text-white rounded-xl shadow-xs">
                <ShieldCheck size={22} strokeWidth={2.2} />
              </span>
              <h1 className="text-2xl font-black text-slate-950 tracking-tight">
                Gestão de Acesso, OTP & Credenciais
              </h1>
            </div>
            <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
              Controlo centralizado de utilizadores, níveis de permissão, tokens de API e autenticação em dois passos (OTP). 
              Notificações de segurança são despachadas instantaneamente para o Fundador em qualquer tentativa de acesso.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleSyncAllToCloud()}
              disabled={syncingCloud}
              className={`py-2.5 px-4 border text-xs font-bold rounded-xl flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                isGoogleCloudConnected
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300'
              }`}
              title="Publicar credenciais e empresas para o Cloud Firestore (sistema no ar)"
            >
              <Cloud size={16} className={syncingCloud ? 'animate-pulse' : ''} />
              <span>
                {syncingCloud
                  ? 'A sincronizar...'
                  : isGoogleCloudConnected
                  ? 'Base de Dados Cloud Ligada · Sincronizar'
                  : 'Ligar Google & Gravar na Base de Dados'}
              </span>
            </button>
            <button
              onClick={() => openUpdateCredentialsFor(founderEmail)}
              className="py-2.5 px-4 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              <KeyRound size={16} />
              <span>Actualizar Minha Senha</span>
            </button>
            <button
              onClick={handleProvisionPackageCredentials}
              disabled={provisioningPackages}
              className="py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              {provisioningPackages ? <RefreshCw size={16} className="animate-spin" /> : <KeyRound size={16} />}
              <span>Novas Credenciais (3 Pacotes)</span>
            </button>
            <button
              onClick={() => setShowGenModal(true)}
              className="py-2.5 px-4 bg-blue-900 hover:bg-blue-950 active:bg-blue-900 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              <Sparkles size={16} />
              <span>Gerar Credenciais Automaticamente</span>
            </button>
            <button
              onClick={loadData}
              disabled={loading}
              className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors cursor-pointer"
              title="Recarregar dados de acesso"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {!isGoogleCloudConnected && !cloudSyncWarning && (
          <div className="mt-5 p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Cloud size={18} className="text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="text-xs font-black text-amber-950 uppercase block">
                  Ligar Conta Google do Fundador para Gravação Directa na Base de Dados
                </span>
                <p className="text-xs text-amber-900 leading-relaxed">
                  Autorize a sua conta Google verificada (<strong>gersonjcumbane@gmail.com</strong>) para gravar todas as credenciais e utilizadores directamente no Cloud Firestore.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={syncingCloud}
              onClick={() => handleSyncAllToCloud()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
            >
              <Cloud size={14} />
              {syncingCloud ? 'A ligar...' : 'Ligar Google & Sincronizar Agora'}
            </button>
          </div>
        )}

        {cloudSyncWarning && (
          <div className="mt-5 p-4 bg-amber-50 border border-amber-300 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="text-xs font-black text-amber-950 uppercase block">
                  Atenção à Sincronização na Nuvem (Sistema no Ar)
                </span>
                <p className="text-xs text-amber-900 leading-relaxed">{cloudSyncWarning.message}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={syncingCloud}
                onClick={() => handleSyncAllToCloud(cloudSyncWarning.companyId)}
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
                  <KeyRound size={13} />
                  {sendingResetEmail === cloudSyncWarning.email
                    ? 'A enviar link...'
                    : 'Enviar Link de Redefinição Firebase'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setCloudSyncWarning(null)}
                className="p-1 text-amber-700 hover:text-amber-950 rounded cursor-pointer"
                aria-label="Dispensar aviso"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Quick Stats Bar */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-100">
          <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              Utilizadores Ativos
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-black text-slate-950">{users.length}</span>
              <span className="text-[11px] text-emerald-600 font-semibold">100% Auditados</span>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              Proteção OTP (2FA)
            </span>
            <div className="flex items-center gap-2 mt-1">
              <span className={`w-2 h-2 rounded-full ${otpRequired ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span className="text-sm font-bold text-slate-900">
                {otpRequired ? 'Ativo em Todos Logins' : 'Desativado'}
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              Tokens de API Ativos
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-black text-slate-950">
                {tokens.filter(t => t.status === 'ativo').length}
              </span>
              <span className="text-[11px] text-slate-500 font-medium">Chaves Válidas</span>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              Notificação Fundador ({founderEmails.length} e-mails)
            </span>
            <div className="flex items-center gap-1.5 mt-1 truncate" title={founderEmails.join(', ')}>
              <Mail size={13} className="text-blue-900 shrink-0" />
              <span className="text-xs font-bold text-slate-900 truncate">
                {founderEmails.join(' · ')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Cartão de Identificadores Fiscais Oficiais (NUIT & NUEL) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-7 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Building size={18} className="text-blue-900" />
              <h2 className="text-base font-bold text-slate-950">
                Identificadores Oficiais da ClickPay (AT & Registo Comercial)
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Estes valores são inseridos automaticamente em facturas M/01, folhas de pagamento, guias de INSS e relatórios fiscais.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSwapValues}
              className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Inverter posições do NUIT e NUEL caso digitados trocados"
            >
              <RefreshCw size={13} />
              <span>Inverter NUIT / NUEL</span>
            </button>
            <button
              onClick={handleResetOfficial}
              className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              title="Restaurar NUIT oficial: 402302399 e NUEL oficial: 105086659"
            >
              Restaurar Oficiais
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Campo NUIT */}
          <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="input-nuit-clickpay" className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <span>NUIT Oficial (ClickPay Moçambique)</span>
              </label>
              <span className="text-[10px] font-mono font-bold bg-blue-100 text-blue-950 px-2 py-0.5 rounded">
                Oficial AT: 402302399
              </span>
            </div>
            <input
              id="input-nuit-clickpay"
              type="text"
              value={nuit}
              onChange={(e) => setNuit(e.target.value)}
              placeholder="Ex: 402302399 ou 105086659"
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900 focus:border-transparent"
            />
            <p className="text-[11px] text-slate-500">
              Número Único de Identificação Tributária registado perante a Autoridade Tributária de Moçambique.
            </p>
          </div>

          {/* Campo NUEL */}
          <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="input-nuel-clickpay" className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <span>NUEL Oficial (Conservatória de Registo)</span>
              </label>
              <span className="text-[10px] font-mono font-bold bg-indigo-100 text-indigo-950 px-2 py-0.5 rounded">
                Oficial: 105086659
              </span>
            </div>
            <input
              id="input-nuel-clickpay"
              type="text"
              value={nuel}
              onChange={(e) => setNuel(e.target.value)}
              placeholder="Ex: 105086659 ou 402302399"
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900 focus:border-transparent"
            />
            <p className="text-[11px] text-slate-500">
              Número Único das Entidades Legais no Balcão de Atendimento Único e Conservatória de Maputo.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end pt-2">
          <button
            onClick={handleSaveNuitNuel}
            disabled={savingFiscal}
            className="py-2.5 px-5 bg-blue-900 hover:bg-blue-950 active:bg-blue-900 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-60"
          >
            {savingFiscal ? <RefreshCw size={15} className="animate-spin" /> : <CheckCircle2 size={16} />}
            <span>Salvar Globalmente na Configuração da Empresa</span>
          </button>
        </div>
      </div>

      {/* 3. Painel de Segurança OTP & Notificações ao Fundador */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-7 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert size={18} className="text-blue-900" />
              <h2 className="text-base font-bold text-slate-950">
                Autenticação de 2 Fatores (OTP) & Notificações de Acesso
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Quando habilitado, todo utilizador deve inserir um código de 6 dígitos enviado e auditado. O Fundador é avisado em tempo real de cada tentativa.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleTestNotification}
              disabled={testingOtp}
              className="py-2 px-3.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold rounded-xl flex items-center gap-2 transition-colors cursor-pointer"
            >
              {testingOtp ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
              <span>Testar Disparo de Alerta & OTP</span>
            </button>
          </div>
        </div>

        {/* Toggle & Recipient Card */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Status do OTP Toggle */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between gap-4">
            <div>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                Regra de Acesso
              </span>
              <p className="text-sm font-bold text-slate-900">
                Exigir Código OTP no Login
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Gera um código temporário de 6 dígitos válido por 5 minutos em cada início de sessão.
              </p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200/80">
              <span className={`text-xs font-bold ${otpRequired ? 'text-emerald-700' : 'text-slate-500'}`}>
                {otpRequired ? 'ATIVADO (Obrigatório)' : 'DESATIVADO (Livre)'}
              </span>
              <button
                onClick={handleToggleOtp}
                disabled={togglingOtp}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none ${
                  otpRequired ? 'bg-blue-900' : 'bg-slate-300'
                }`}
                title={otpRequired ? 'Clique para desativar' : 'Clique para ativar'}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    otpRequired ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Destinatário Principal de Alertas */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 lg:col-span-2">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              Canais Oficiais de Notificação do Fundador
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
              <div className="p-3 bg-white border border-slate-200 rounded-lg flex items-center gap-3">
                <span className="p-2 bg-blue-50 text-blue-900 rounded-md">
                  <Mail size={16} />
                </span>
                <div className="min-w-0">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">
                    E-mails do Fundador ({founderEmails.length})
                  </span>
                  <p className="text-xs font-bold text-slate-900 break-words">
                    {founderEmails.join(' · ')}
                  </p>
                </div>
              </div>

              <div className="p-3 bg-white border border-slate-200 rounded-lg flex items-center gap-3">
                <span className="p-2 bg-emerald-50 text-emerald-900 rounded-md">
                  <PhoneCall size={16} />
                </span>
                <div className="min-w-0">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">SMS & WhatsApp</span>
                  <p className="text-xs font-bold text-slate-900 truncate">{founderPhones.join(' | ')}</p>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              ✓ Notificação em tempo real enviada a cada login e em toda emissão de novas credenciais com carimbo de data/hora oficial.
            </p>
          </div>
        </div>
      </div>

      {/* 4. Tabela de Utilizadores & Níveis de Acesso */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound size={18} className="text-blue-900" />
              <h2 className="text-base font-bold text-slate-950">
                Utilizadores & Níveis de Acesso ao Sistema
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Lista de administradores, gestores setoriais e clientes empresa registados com os respetivos planos e permissões.
            </p>
          </div>

          <button
            onClick={() => setShowGenModal(true)}
            className="py-2 px-3.5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-xl flex items-center gap-2 transition-all cursor-pointer self-start sm:self-auto"
          >
            <UserPlus size={15} />
            <span>Novo Utilizador</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200/80 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Utilizador</th>
                <th className="py-3 px-4">Nível de Acesso (Função)</th>
                <th className="py-3 px-4">Plano ERP</th>
                <th className="py-3 px-4">Empresa / Contacto</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {users.map((u) => {
                const isSuperAdmin = u.role === 'SUPER_ADMIN_PAYROLL';
                const roleBadgeColor = isSuperAdmin 
                  ? 'bg-purple-100 text-purple-950 border-purple-200' 
                  : u.role === 'GESTOR_RH' 
                  ? 'bg-blue-100 text-blue-950 border-blue-200'
                  : u.role === 'CONTABILISTA'
                  ? 'bg-emerald-100 text-emerald-950 border-emerald-200'
                  : 'bg-slate-100 text-slate-900 border-slate-200';

                return (
                  <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center text-xs shrink-0">
                          {u.name.substring(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-950 truncate">{u.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-bold border ${roleBadgeColor}`}>
                        {u.roleLabel || u.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900">
                        {u.plan}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-slate-900 truncate max-w-[180px]">{u.companyName}</p>
                      <p className="text-[11px] text-slate-500">{u.phone}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          u.status === 'inativo'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${u.status === 'inativo' ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                          {u.status === 'inativo' ? 'Inativo' : 'Ativo'}
                        </span>
                        <p className={`text-[10px] font-semibold ${u.passwordConfigured === false ? 'text-amber-700' : 'text-slate-400'}`}>
                          {u.passwordConfigured === false ? 'Aguarda definição de senha' : 'Hash PBKDF2 activo'}
                        </p>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!isSuperAdmin && (
                          <button
                            onClick={() => handleImpersonateAccount(u)}
                            disabled={impersonatingEmail === u.email.toLowerCase().trim()}
                            className="p-1.5 text-indigo-700 hover:text-indigo-950 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                            title="Entrar diretamente nesta conta (Acesso Fundador)"
                          >
                            <LogIn size={14} />
                          </button>
                        )}
                        <button
                          onClick={() => handleSendFirebaseReset(u.email)}
                          disabled={sendingResetEmail === u.email.toLowerCase().trim()}
                          className="p-1.5 text-amber-700 hover:text-amber-950 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          title="Enviar link oficial de redefinição de senha Firebase"
                        >
                          <Send size={14} />
                        </button>
                        <button
                          onClick={() => openUpdateCredentialsFor(u)}
                          className="p-1.5 text-blue-900 hover:text-blue-950 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          title="Editar permissões e actualizar palavra-passe"
                        >
                          <KeyRound size={14} />
                        </button>
                        <button
                          onClick={() => handleRotateUserPassword(u)}
                          disabled={rotatingUserId === u.id}
                          className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          title="Rodar palavra-passe instantaneamente (1 clique)"
                        >
                          <RefreshCw size={14} className={rotatingUserId === u.id ? 'animate-spin' : ''} />
                        </button>
                        <button
                          onClick={() => copyToClipboard(u.email, `email_${u.id}`, 'E-mail')}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          title="Copiar e-mail"
                        >
                          {copiedKey === `email_${u.id}` ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                        </button>
                        <button
                          onClick={() => downloadCredentialsTxt(u)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          title="Descarregar Ficha de Acesso (.txt)"
                        >
                          <Download size={14} />
                        </button>
                        {!isSuperAdmin && u.email.toLowerCase() !== 'gersonjcumbane@gmail.com' && (
                          <button
                            onClick={() => handleDeleteSystemUser(u)}
                            disabled={deletingUserId === u.id}
                            className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                            title="Eliminar utilizador do sistema"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Tabela de Tokens de API Ativos */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Server size={18} className="text-blue-900" />
              <h2 className="text-base font-bold text-slate-950">
                Tokens de API Ativos & Integrações Externas
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Chaves de integração segura para o SISSMO do INSS, facturação, POS e carteiras móveis.
            </p>
          </div>

          <button
            onClick={() => setShowTokenModal(true)}
            className="py-2 px-3.5 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-2 transition-all cursor-pointer self-start sm:self-auto"
          >
            <KeyRound size={15} />
            <span>Gerar Novo Token de API</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200/80 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Identificação / Finalidade</th>
                <th className="py-3 px-4">Prefixo da Chave</th>
                <th className="py-3 px-4">Escopos Permitidos</th>
                <th className="py-3 px-4">Criado Em</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {tokens.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4">
                    <p className="font-bold text-slate-950">{t.name}</p>
                    <p className="text-[11px] text-slate-400">Criado por: {t.createdBy}</p>
                  </td>
                  <td className="py-3.5 px-4">
                    <code className="text-[11px] font-mono bg-slate-100 text-slate-800 px-2 py-1 rounded">
                      {t.tokenPrefix}
                    </code>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap gap-1">
                      {t.scopes.map((s, idx) => (
                        <span key={idx} className="text-[10px] bg-slate-100 text-slate-700 font-mono px-1.5 py-0.5 rounded">
                          {s}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-slate-500 text-[11px]">
                    {t.createdAt}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      t.status === 'ativo' 
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                        : 'bg-red-50 text-red-700 border border-red-200'
                    }`}>
                      {t.status === 'ativo' ? 'Ativo' : 'Revogado'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {t.status === 'ativo' ? (
                        <>
                          <button
                            onClick={() => handleRotateToken(t)}
                            disabled={rotatingTokenId === t.id}
                            className="p-1.5 text-blue-900 hover:text-blue-950 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                            title="Rodar chave de API (emite nova chave única)"
                          >
                            <RefreshCw size={14} className={rotatingTokenId === t.id ? 'animate-spin' : ''} />
                          </button>
                          <button
                            onClick={() => copyToClipboard(t.tokenPrefix, `token_${t.id}`, 'Prefixo do Token')}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            title="Copiar prefixo identificador (a chave completa é visível apenas na emissão/rotação)"
                          >
                            {copiedKey === `token_${t.id}` ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                          </button>
                          <button
                            onClick={() => handleRevokeToken(t.id, t.name)}
                            className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Revogar Token"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-slate-400 bg-slate-100 rounded-lg"
                          title={t.id === 'tok_fintech_mpesa_gw' ? 'Chave de pagamento revogada (sistema em modo Apenas Facturação)' : 'Token revogado'}
                        >
                          <Lock size={12} />
                          <span>Bloqueado</span>
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5B. Domínios Autorizados para Login Google (Firebase Auth) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe size={18} className="text-blue-900" />
              <h2 className="text-base font-bold text-slate-950">
                Domínios Autorizados (Firebase Auth & Login Google)
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Para o botão &quot;Entrar com Conta Google&quot; funcionar em todos os endereços publicados, adicione estes domínios em <strong>Authentication → Settings → Authorized domains</strong> na Consola Firebase (Projeto <code className="font-mono text-slate-700">future-charter-96ppv</code>).
            </p>
          </div>
          <a
            href="https://console.firebase.google.com/project/future-charter-96ppv/authentication/settings"
            target="_blank"
            rel="noopener noreferrer"
            className="py-2 px-3.5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <span>Abrir Consola Firebase</span>
            <ExternalLink size={13} />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {Array.from(
            new Set([
              ...(typeof window !== 'undefined' && window.location.hostname ? [window.location.hostname] : []),
              'clickpay.co.mz',
              'www.clickpay.co.mz',
              'ais-pre-onyr2rcwkiimgztjcry6l7-754110288282.us-east1.run.app',
              'ais-dev-onyr2rcwkiimgztjcry6l7-754110288282.us-east1.run.app'
            ])
          ).map((domain) => (
            <div
              key={domain}
              className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
            >
              <code className="font-mono font-semibold text-slate-800 truncate">{domain}</code>
              <button
                type="button"
                onClick={() => copyToClipboard(domain, `dom_${domain}`, 'Domínio')}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer shrink-0"
                title="Copiar domínio"
              >
                {copiedKey === `dom_${domain}` ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 6. Registo de Auditoria de Acessos & Notificações ao Fundador */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Clock size={18} className="text-blue-900" />
            <h2 className="text-base font-bold text-slate-950">
              Auditoria em Tempo Real: Tentativas de Acesso & Alertas ao Fundador
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            Últimos eventos registados
          </span>
        </div>

        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Nenhum evento registado na sessão recente.</p>
          ) : (
            auditLogs.map((log) => (
              <div 
                key={log.id} 
                className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${
                      log.status === 'sucesso' ? 'bg-emerald-500' : log.status === 'bloqueado' ? 'bg-red-500' : 'bg-amber-500'
                    }`} />
                    <span className="font-bold text-slate-900">{log.event}</span>
                    <span className="text-[10px] text-slate-400 font-mono">({log.userEmail})</span>
                  </div>
                  <p className="text-slate-600 truncate">{log.details}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-400 font-mono">
                  <span>{log.timestamp}</span>
                  <span className="bg-slate-200/80 text-slate-700 px-1.5 py-0.5 rounded text-[10px]">
                    Notificado Fundador
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* MODAL: Gerar Credenciais Automaticamente */}
      <AnimatePresence>
        {showGenModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xl w-full p-6 lg:p-7 space-y-5"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-blue-900 text-white rounded-xl">
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-950">
                      Gerar Credenciais Automaticamente
                    </h3>
                    <p className="text-xs text-slate-500">
                      Cria senha forte, token de API e despacha notificação para {founderEmail}.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setShowGenModal(false);
                    setGeneratedResult(null);
                  }}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Se acabou de gerar, mostra o resultado com botão de cópia */}
              {generatedResult ? (
                <div className="space-y-4">
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3">
                      <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                        <CheckCircle2 size={18} />
                        <span>Credenciais Geradas & Ativadas com Sucesso!</span>
                      </div>
                      {(!generatedResult.cloudSync?.firestoreSynced ||
                        generatedResult.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged') && (
                        <div className="p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-950 text-xs space-y-2">
                          <p>
                            {generatedResult.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged'
                              ? `⚠️ A conta Firebase Auth (${generatedResult.email}) já existia com senha anterior.`
                              : `⚠️ Pendente de sincronização Cloud Firestore (${generatedResult.cloudSync?.firestoreError || 'autorize Google Verificado'}).`}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {!generatedResult.cloudSync?.firestoreSynced && (
                              <button
                                type="button"
                                disabled={syncingCloud}
                                onClick={async () => {
                                  const ok = await handleSyncAllToCloud(generatedResult.companyId);
                                  if (ok) {
                                    setGeneratedResult((prev: any) =>
                                      prev ? { ...prev, cloudSync: { ...(prev.cloudSync || {}), firestoreSynced: true } } : prev
                                    );
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-900 text-white rounded text-[11px] font-bold cursor-pointer"
                              >
                                <Cloud size={12} />
                                {syncingCloud ? 'A sincronizar...' : 'Sincronizar Firestore Agora'}
                              </button>
                            )}
                            {generatedResult.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged' && (
                              <button
                                type="button"
                                disabled={sendingResetEmail === generatedResult.email}
                                onClick={() => handleSendFirebaseReset(generatedResult.email)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-700 text-white rounded text-[11px] font-bold cursor-pointer"
                              >
                                <KeyRound size={12} />
                                {sendingResetEmail === generatedResult.email ? 'A enviar...' : 'Enviar Link Firebase'}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    <div className={`p-2.5 rounded-lg border text-xs space-y-2 ${
                      generatedResult.emailDelivery?.sucesso
                        ? 'bg-white border-emerald-300 text-emerald-900'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}>
                      <p>
                        {generatedResult.emailDelivery?.sucesso
                          ? `✅ E-mail enviado realmente via ${generatedResult.emailDelivery.gateway} para ${generatedResult.email} e para os e-mails do Fundador (${(generatedResult.founderEmails || founderEmails).join(', ')}).`
                          : `⚠️ O utilizador já está activo no Firebase, mas o e-mail automático NÃO foi entregue (${generatedResult.emailDelivery?.error || 'nenhum canal Gmail/SMTP activo nesta sessão'}). Ligue o Gmail abaixo para enviar agora.`}
                      </p>
                      {!generatedResult.emailDelivery?.sucesso && (
                        <button
                          type="button"
                          disabled={sendingGmailKey === 'generated'}
                          onClick={() =>
                            handleSendCredentialsViaGmail('generated', {
                              actionTitle: 'Novas Credenciais ClickPay ERP',
                              targetDesc: `${generatedResult.email} e Fundador`,
                              accounts: [
                                {
                                  name: generatedResult.name,
                                  companyName: generatedResult.companyName,
                                  email: generatedResult.email,
                                  rawPassword: generatedResult.rawPassword,
                                  role: generatedResult.roleLabel || generatedResult.role,
                                  plan: generatedResult.plan,
                                  apiToken: generatedResult.apiToken
                                }
                              ]
                            })
                          }
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          <Mail size={13} />
                          <span>
                            {sendingGmailKey === 'generated'
                              ? 'A enviar via Gmail...'
                              : hasGmailAuthorization()
                              ? 'Enviar Agora via Gmail (Utilizador + Fundador)'
                              : 'Autorizar Gmail e Enviar Agora (Utilizador + Fundador)'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-emerald-200 space-y-2 text-xs">
                      <div className="flex justify-between items-center py-1 border-b border-slate-100">
                        <span className="text-slate-500">Utilizador:</span>
                        <span className="font-bold text-slate-900">{generatedResult.name}</span>
                      </div>
                      <div className="flex justify-between items-center py-1 border-b border-slate-100">
                        <span className="text-slate-500">E-mail de Login:</span>
                        <div className="flex items-center gap-2">
                          <code className="font-bold font-mono text-slate-900">{generatedResult.email}</code>
                          <button
                            onClick={() => copyToClipboard(generatedResult.email, 'res_email', 'E-mail')}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                          >
                            <Copy size={12} />
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-between items-center py-1 border-b border-slate-100">
                        <span className="text-slate-500">Palavra-Passe Inicial:</span>
                        <div className="flex items-center gap-2">
                          <code className="font-bold font-mono text-blue-900 bg-blue-50 px-2 py-0.5 rounded">
                            {generatedResult.rawPassword}
                          </code>
                          <button
                            onClick={() => copyToClipboard(generatedResult.rawPassword, 'res_pwd', 'Palavra-passe')}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                          >
                            <Copy size={12} />
                          </button>
                        </div>
                      </div>
                      <div className="flex justify-between items-center py-1">
                        <span className="text-slate-500">Token de API:</span>
                        <div className="flex items-center gap-2">
                          <code className="font-mono text-[10px] text-slate-700 truncate max-w-[200px]">
                            {generatedResult.apiToken}
                          </code>
                          <button
                            onClick={() => copyToClipboard(generatedResult.apiToken, 'res_tok', 'Token API')}
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 cursor-pointer"
                          >
                            <Copy size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                    {generatedResult.mailtoFounderUrl && (
                      <a
                        href={generatedResult.mailtoFounderUrl}
                        className="py-2 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
                      >
                        <Send size={13} />
                        <span>Abrir App de E-mail</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                    <button
                      onClick={() => downloadCredentialsTxt(generatedResult)}
                      className="py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Download size={14} />
                      <span>Descarregar TXT</span>
                    </button>
                    <button
                      onClick={() => setGeneratedResult(null)}
                      className="py-2 px-4 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                    >
                      Gerar Outro Utilizador
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleGenerateCredentials} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-800">Nome do Colaborador / Empresa</label>
                    <input
                      type="text"
                      required
                      value={genNome}
                      onChange={(e) => setGenNome(e.target.value)}
                      placeholder="Ex: Protótipo, Lda. ou Marta Manjate"
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-800">Empresa Cliente / Contexto (Opcional)</label>
                    <select
                      value={genCompanyId}
                      onChange={(e) => {
                        const nextCid = e.target.value;
                        setGenCompanyId(nextCid);
                        const chosen = clientsPortfolio.find((c) => c.id === nextCid);
                        if (chosen) {
                          if (!genNome.trim()) setGenNome(chosen.nome);
                          if (!genEmail.trim() && chosen.email && chosen.id !== 'cli_founders') {
                            setGenEmail(chosen.email);
                          }
                          if (chosen.subscription_plan) setGenPlan(chosen.subscription_plan);
                        }
                      }}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                    >
                      <option value="">-- Criar / Associar automaticamente pelo E-mail --</option>
                      {clientsPortfolio.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome} {c.nuit ? `(NUIT ${c.nuit})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-800">E-mail de Acesso</label>
                      <input
                        type="email"
                        required
                        value={genEmail}
                        onChange={(e) => setGenEmail(e.target.value)}
                        placeholder="Ex: cliente@empresa.co.mz"
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-800">Telemóvel (Para Notificações)</label>
                      <input
                        type="tel"
                        value={genPhone}
                        onChange={(e) => setGenPhone(e.target.value)}
                        placeholder="+258 84 123 4567"
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-800">Nível de Permissão (Função)</label>
                      <select
                        value={genRole}
                        onChange={(e) => setGenRole(e.target.value)}
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                      >
                        <option value="CLIENTE_EMPRESA">Cliente Empresa (Portal Completo)</option>
                        <option value="GESTOR_RH">Gestor de Recursos Humanos & Folha</option>
                        <option value="CONTABILISTA">Contabilista Certificado (PGC & Impostos)</option>
                        <option value="OPERADOR_VENDAS">Operador de Facturação & Vendas</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-800">Plano de Subscrição</label>
                      <select
                        value={genPlan}
                        onChange={(e) => setGenPlan(e.target.value)}
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                      >
                        <option value="Bronze">Starter (Bronze: {formatMzn(getPlanFeeMzn('Bronze'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                        <option value="Silver">Profissional (Silver: {formatMzn(getPlanFeeMzn('Silver'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                        <option value="Gold">Empresarial (Gold: {formatMzn(getPlanFeeMzn('Gold'))}/mês + {GATEWAY_TRANSFER_FEE_MZN} MT/transf.)</option>
                        <option value="Platinum">Platinum / Mestre (Custom)</option>
                      </select>
                    </div>
                  </div>

                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-950 space-y-1">
                    <span className="font-bold flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-blue-900" />
                      Geração Automática Segura
                    </span>
                    <p className="text-[11px] text-blue-800">
                      O sistema criará uma palavra-passe aleatória forte e sincronizará com o Firebase. As credenciais serão enviadas automaticamente para todos os e-mails do Fundador ({founderEmails.join(', ')}).
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowGenModal(false)}
                      className="py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={generating}
                      className="py-2.5 px-5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-xl flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                    >
                      {generating ? <RefreshCw size={15} className="animate-spin" /> : <Sparkles size={15} />}
                      <span>Gerar & Notificar Fundador</span>
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: Novo Token de API */}
      <AnimatePresence>
        {showTokenModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-5"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-slate-900 text-white rounded-xl">
                    <KeyRound size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-950">
                      Criar Novo Token de API
                    </h3>
                    <p className="text-xs text-slate-500">
                      Chave criptográfica para integração via webhook e serviços externos.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowTokenModal(false)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateToken} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-800">Finalidade / Nome do Token</label>
                  <input
                    type="text"
                    required
                    value={tokenName}
                    onChange={(e) => setTokenName(e.target.value)}
                    placeholder="Ex: Integração ERP Filial Beira"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-800">Escopos de Permissão</label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {[
                      { key: 'payroll:read', label: 'Consultar Folha (RH)', disabled: false },
                      { key: 'payroll:write', label: 'Emitir Recibos (RH)', disabled: false },
                      { key: 'invoicing:write', label: 'Emitir Faturas (Facturação)', disabled: false },
                      { key: 'sissmo:export', label: 'Exportar SISSMO INSS', disabled: false },
                      { key: 'reports:read', label: 'Relatórios Fiscais PGC', disabled: false },
                      { key: 'fintech:payout', label: 'Pagamentos (Bloqueado)', disabled: true }
                    ].map((scope) => {
                      const isSelected = !scope.disabled && tokenScopes.includes(scope.key);
                      return (
                        <label
                          key={scope.key}
                          onClick={() => {
                            if (scope.disabled) return;
                            if (isSelected) {
                              setTokenScopes(tokenScopes.filter(s => s !== scope.key));
                            } else {
                              setTokenScopes([...tokenScopes, scope.key]);
                            }
                          }}
                          className={`p-2.5 rounded-lg border flex items-center gap-2 transition-colors ${
                            scope.disabled
                              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-75'
                              : isSelected
                              ? 'bg-blue-50/80 border-blue-300 text-blue-950 font-semibold cursor-pointer'
                              : 'bg-slate-50 border-slate-200 text-slate-600 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={scope.disabled}
                            readOnly
                            className="rounded text-blue-900 pointer-events-none"
                          />
                          <span className="text-[11px] truncate">{scope.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowTokenModal(false)}
                    className="py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creatingToken}
                    className="py-2.5 px-5 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                  >
                    {creatingToken ? <RefreshCw size={15} className="animate-spin" /> : <KeyRound size={15} />}
                    <span>Gerar Token</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: Actualizar Credenciais & Permissões de Acesso */}
      <AnimatePresence>
        {showUpdateCredModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-blue-900 text-white rounded-xl">
                    <KeyRound size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-950">
                      Actualizar Credenciais &amp; Permissões
                    </h3>
                    <p className="text-xs text-slate-500">
                      Edite o perfil, função, estado ou redefina a palavra-passe com hash seguro.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowUpdateCredModal(false)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleUpdateCredentials} className="space-y-4">
                {editingUser && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200/80 rounded-xl">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-bold text-slate-700">Nome Completo / Titular</label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-700">Função / Nível de Acesso</label>
                      <select
                        value={editRole}
                        onChange={(e) => setEditRole(e.target.value)}
                        disabled={editingUser.role === 'SUPER_ADMIN_PAYROLL'}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100"
                      >
                        {editingUser.role === 'SUPER_ADMIN_PAYROLL' && (
                          <option value="SUPER_ADMIN_PAYROLL">Super Admin (Fundador)</option>
                        )}
                        <option value="GESTOR_RH">Gestor de RH &amp; Folha</option>
                        <option value="CONTABILISTA">Contabilista Certificado</option>
                        <option value="OPERADOR_VENDAS">Operador de Facturação</option>
                        <option value="CLIENTE_EMPRESA">Cliente Empresa</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-700">Estado da Conta</label>
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as 'ativo' | 'inativo')}
                        disabled={editingUser.email.toLowerCase() === 'gersonjcumbane@gmail.com'}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100"
                      >
                        <option value="ativo">Ativo</option>
                        <option value="inativo">Inativo (Bloqueado)</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-700">Plano ERP</label>
                      <select
                        value={editPlan}
                        onChange={(e) => setEditPlan(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                      >
                        <option value="Bronze">Bronze (Starter)</option>
                        <option value="Silver">Silver (Profissional)</option>
                        <option value="Gold">Gold (Empresarial)</option>
                        <option value="Platinum">Platinum / Mestre</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-700">Contacto / Telemóvel</label>
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-800">Conta / E-mail de Acesso</label>
                  <input
                    type="email"
                    required
                    value={updateTargetEmail}
                    onChange={(e) => setUpdateTargetEmail(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800">
                      Nova Palavra-Passe {editingUser ? '(opcional se editar apenas dados)' : ''}
                    </label>
                    <button
                      type="button"
                      onClick={generateStrongPassword}
                      className="text-[11px] font-bold text-blue-900 hover:underline cursor-pointer"
                    >
                      Gerar Senha Forte
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showNewPwd ? 'text' : 'password'}
                      required={!editingUser}
                      minLength={updateNewPassword ? 8 : undefined}
                      value={updateNewPassword}
                      onChange={(e) => setUpdateNewPassword(e.target.value)}
                      placeholder={editingUser ? 'Deixe em branco para manter a senha actual' : 'Mínimo 8 caracteres'}
                      className="w-full px-3.5 py-2 pr-10 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPwd((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showNewPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                {(updateNewPassword || !editingUser) && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-800">Confirmar Nova Palavra-Passe</label>
                      <input
                        type={showNewPwd ? 'text' : 'password'}
                        required={Boolean(updateNewPassword) || !editingUser}
                        minLength={8}
                        value={updateConfirmPassword}
                        onChange={(e) => setUpdateConfirmPassword(e.target.value)}
                        placeholder="Repita a nova palavra-passe"
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
                      />
                    </div>
                    {updateNewPassword.trim() && (
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-slate-600">
                          Senha Anterior Firebase Auth (opcional, caso a conta já existisse)
                        </label>
                        <input
                          type={showNewPwd ? 'text' : 'password'}
                          value={updatePreviousPassword}
                          onChange={(e) => setUpdatePreviousPassword(e.target.value)}
                          placeholder="Só preencha se souber a senha antiga do Firebase Auth"
                          className="w-full px-3.5 py-2 bg-amber-50/40 border border-amber-200 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-600"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowUpdateCredModal(false)}
                    className="py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={updatingCreds}
                    className="py-2.5 px-5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-xl flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                  >
                    {updatingCreds ? <RefreshCw size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                    <span>Guardar Alterações</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: Visualização Única da Nova Palavra-Passe Rodada */}
      <AnimatePresence>
        {rotatedUserModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-emerald-600 text-white rounded-xl">
                    <KeyRound size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-950">Nova Palavra-Passe Emitida</h3>
                    <p className="text-[11px] text-slate-500">Visível apenas agora — guarde antes de fechar.</p>
                  </div>
                </div>
                <button
                  onClick={() => setRotatedUserModal(null)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Conta:</span>
                  <span className="font-mono font-bold text-slate-900">{rotatedUserModal.email}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500">Nova Senha:</span>
                  <div className="flex items-center gap-1.5">
                    <code className="font-mono font-black text-blue-900 bg-blue-50 px-2.5 py-1 rounded border border-blue-200">
                      {rotatedUserModal.rawPassword}
                    </code>
                    <button
                      onClick={() => copyToClipboard(rotatedUserModal.rawPassword, 'rot_pwd', 'Nova Palavra-passe')}
                      className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-600 cursor-pointer"
                      title="Copiar Palavra-passe"
                    >
                      {copiedKey === 'rot_pwd' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              {(!rotatedUserModal.cloudSync?.firestoreSynced ||
                rotatedUserModal.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged') && (
                <div className="p-2.5 border border-amber-300 bg-amber-50 text-amber-950 rounded-xl text-[11px] space-y-2">
                  <p>
                    {rotatedUserModal.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged'
                      ? `⚠️ A conta Firebase Auth (${rotatedUserModal.email}) já existia com outra senha.`
                      : `⚠️ Pendente de sincronização Cloud Firestore (${rotatedUserModal.cloudSync?.firestoreError || 'autorize Google Verificado'}).`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {!rotatedUserModal.cloudSync?.firestoreSynced && (
                      <button
                        type="button"
                        disabled={syncingCloud}
                        onClick={async () => {
                          const ok = await handleSyncAllToCloud();
                          if (ok) {
                            setRotatedUserModal((prev: any) =>
                              prev ? { ...prev, cloudSync: { ...(prev.cloudSync || {}), firestoreSynced: true } } : prev
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-900 text-white rounded text-[11px] font-bold cursor-pointer"
                      >
                        <Cloud size={12} />
                        {syncingCloud ? 'A sincronizar...' : 'Sincronizar Firestore Agora'}
                      </button>
                    )}
                    {rotatedUserModal.cloudSync?.firebaseAuthStatus === 'email_exists_unchanged' && (
                      <button
                        type="button"
                        disabled={sendingResetEmail === rotatedUserModal.email}
                        onClick={() => handleSendFirebaseReset(rotatedUserModal.email)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-700 text-white rounded text-[11px] font-bold cursor-pointer"
                      >
                        <KeyRound size={12} />
                        {sendingResetEmail === rotatedUserModal.email ? 'A enviar...' : 'Enviar Link Firebase'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className={`p-2.5 border rounded-xl text-[11px] space-y-2 ${
                rotatedUserModal.emailDelivery?.sucesso
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}>
                <p>
                  {rotatedUserModal.emailDelivery?.sucesso
                    ? `✅ Nova senha enviada via ${rotatedUserModal.emailDelivery.gateway} para ${rotatedUserModal.email} e e-mails do Fundador (${(rotatedUserModal.founderEmails || founderEmails).join(', ')}).`
                    : `⚠️ Nova senha sincronizada com o Firebase, mas o e-mail automático NÃO foi entregue (${rotatedUserModal.emailDelivery?.error || 'sem gateway Gmail/SMTP activo nesta sessão'}).`}
                </p>
                {!rotatedUserModal.emailDelivery?.sucesso && (
                  <button
                    type="button"
                    disabled={sendingGmailKey === 'rotated'}
                    onClick={() =>
                      handleSendCredentialsViaGmail('rotated', {
                        actionTitle: 'Palavra-Passe Actualizada ClickPay ERP',
                        targetDesc: `${rotatedUserModal.email} e Fundador`,
                        accounts: [
                          {
                            name: rotatedUserModal.name,
                            companyName: rotatedUserModal.companyName,
                            email: rotatedUserModal.email,
                            rawPassword: rotatedUserModal.rawPassword,
                            role: rotatedUserModal.roleLabel || rotatedUserModal.role,
                            plan: rotatedUserModal.plan
                          }
                        ]
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    <Mail size={13} />
                    <span>{sendingGmailKey === 'rotated' ? 'A enviar via Gmail...' : 'Autorizar Gmail e Enviar Agora'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {rotatedUserModal.mailtoFounderUrl && (
                  <a
                    href={rotatedUserModal.mailtoFounderUrl}
                    className="py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <Send size={13} />
                    <span>Abrir App de E-mail</span>
                    <ExternalLink size={11} />
                  </a>
                )}
                <button
                  onClick={() => downloadCredentialsTxt(rotatedUserModal)}
                  className="py-2 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Descarregar Ficha .txt</span>
                </button>
                <button
                  onClick={() => setRotatedUserModal(null)}
                  className="py-2 px-4 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Concluir
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: Visualização Única das Credenciais dos 3 Pacotes */}
      <AnimatePresence>
        {packageCredsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-emerald-700 text-white rounded-xl">
                    <KeyRound size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-950">Novas Credenciais dos Pacotes &amp; Equipa</h3>
                    <p className="text-[11px] text-slate-500">Visíveis apenas agora — copie ou teste antes de fechar.</p>
                  </div>
                </div>
                <button
                  onClick={() => setPackageCredsModal(null)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-3">
                {packageCredsModal.map((pkg) => (
                  <div key={pkg.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-black text-slate-950">{pkg.packageLabel}</span>
                        <span className="ml-2 text-[11px] text-slate-500">· {pkg.priceLabel}</span>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-700">{pkg.companyName}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                        <span className="font-mono font-semibold text-slate-800 truncate">{pkg.email}</span>
                        <button
                          onClick={() => copyToClipboard(pkg.email, `pkg_em_${pkg.id}`, 'E-mail')}
                          className="p-1 hover:bg-slate-100 rounded text-slate-600 cursor-pointer shrink-0"
                        >
                          {copiedKey === `pkg_em_${pkg.id}` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                        </button>
                      </div>
                      <div className="flex items-center justify-between bg-blue-50 px-2.5 py-1.5 rounded-lg border border-blue-200">
                        <code className="font-mono font-black text-blue-950 truncate">{pkg.rawPassword}</code>
                        <button
                          onClick={() => copyToClipboard(pkg.rawPassword, `pkg_pw_${pkg.id}`, 'Palavra-passe')}
                          className="p-1 hover:bg-blue-100 rounded text-blue-800 cursor-pointer shrink-0"
                        >
                          {copiedKey === `pkg_pw_${pkg.id}` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {!packageCredsMeta?.cloudSync?.firestoreSynced && (
                <div className="p-2.5 border border-amber-300 bg-amber-50 text-amber-950 rounded-xl text-[11px] space-y-2">
                  <p>
                    ⚠️ As senhas foram actualizadas neste servidor, mas o Cloud Firestore ainda não confirmou gravação (
                    {packageCredsMeta?.cloudSync?.firestoreError || 'autorize Google Verificado do Fundador'}).
                  </p>
                  <button
                    type="button"
                    disabled={syncingCloud}
                    onClick={async () => {
                      const ok = await handleSyncAllToCloud();
                      if (ok) {
                        setPackageCredsMeta((prev) =>
                          prev ? { ...prev, cloudSync: { ...(prev.cloudSync || {}), firestoreSynced: true } } : prev
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-900 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    <Cloud size={12} />
                    {syncingCloud ? 'A sincronizar...' : 'Sincronizar Firestore Agora'}
                  </button>
                </div>
              )}

              <div className={`p-3 border rounded-xl text-[11px] space-y-2 ${
                packageCredsMeta?.emailDelivery?.sucesso
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}>
                <p>
                  {packageCredsMeta?.emailDelivery?.sucesso
                    ? `✅ Resumo enviado via ${packageCredsMeta.emailDelivery.gateway} para os e-mails do Fundador (${(packageCredsMeta?.founderEmails || founderEmails).join(', ')}).`
                    : `⚠️ Todas as senhas foram sincronizadas no Firebase, mas o resumo automático por e-mail NÃO foi enviado (${packageCredsMeta?.emailDelivery?.error || 'sem gateway Gmail/SMTP activo nesta sessão'}).`}
                </p>
                {!packageCredsMeta?.emailDelivery?.sucesso && (
                  <button
                    type="button"
                    disabled={sendingGmailKey === 'packages'}
                    onClick={() =>
                      handleSendCredentialsViaGmail('packages', {
                        actionTitle: 'Credenciais dos Pacotes & Equipa ClickPay',
                        targetDesc: (packageCredsMeta?.founderEmails || founderEmails).join(', '),
                        accounts: packageCredsModal || []
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    <Mail size={13} />
                    <span>{sendingGmailKey === 'packages' ? 'A enviar via Gmail...' : 'Autorizar Gmail e Enviar Resumo Agora'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {packageCredsMeta?.mailtoFounderUrl && (
                  <a
                    href={packageCredsMeta.mailtoFounderUrl}
                    className="py-2 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <Send size={13} />
                    <span>Abrir App de E-mail</span>
                    <ExternalLink size={11} />
                  </a>
                )}
                <button
                  onClick={() => setPackageCredsModal(null)}
                  className="py-2 px-4 bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Concluir
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: Visualização Única da Chave de API (Emissão / Rotação) */}
      <AnimatePresence>
        {oneTimeTokenModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-slate-900 text-white rounded-xl">
                    <Server size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-950">
                      {oneTimeTokenModal.isRotated ? 'Nova Chave de API Rodada' : 'Nova Chave de API Criada'}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Por segurança, esta chave completa não será exibida novamente após fechar.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setOneTimeTokenModal(null)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2.5 text-xs">
                <p className="font-bold text-slate-900">{oneTimeTokenModal.name}</p>
                <div className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-lg border border-amber-200">
                  <code className="font-mono text-[11px] font-bold text-slate-900 break-all">
                    {oneTimeTokenModal.token}
                  </code>
                  <button
                    onClick={() => copyToClipboard(oneTimeTokenModal.token, 'ot_token', 'Chave de API')}
                    className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700 cursor-pointer shrink-0"
                    title="Copiar chave completa"
                  >
                    {copiedKey === 'ot_token' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  onClick={() => setOneTimeTokenModal(null)}
                  className="py-2 px-4 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Já Guardei a Chave
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
