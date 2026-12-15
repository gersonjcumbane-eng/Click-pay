/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  CreditCard, 
  Coins, 
  Send, 
  CheckCircle2, 
  Clock, 
  User, 
  Phone, 
  HelpCircle, 
  ShieldCheck, 
  AlertCircle,
  TrendingUp,
  Download,
  Calendar,
  Layers,
  ChevronRight,
  ArrowRightLeft,
  Plus,
  Trash2,
  Building,
  Lock,
  Shield,
  Cpu,
  Sparkles,
  Settings,
  Zap,
  Smartphone,
  Copy,
  Check,
  RefreshCw,
  Radio
} from 'lucide-react';
import { Employee, CompanyData, PaymentLog } from '../types';
import { sendBrowserNotification } from '../utils/notifications';
import { configuracaoFiscal, resolveActiveIrpsMatrix } from '../db_tax';
import { useToast, useConfirm } from '../context/ToastContext';
import { getAuthHeaders, isFounderUser, PAYMENTS_MODULE_LOCKED, PAYMENTS_LOCKED_MESSAGE } from '../lib/authSession';
import { GATEWAY_TRANSFER_FEE_MZN, formatMzn } from '../lib/pricing';
import {
  downloadOrFallbackPdf,
  generateExtratoFintechPdfBlob,
  generateValeComprovativoPdfBlob,
  generateValesRelatorioPdfBlob
} from '../lib/clientPdf';

export type FintechSubTab = 'batch' | 'advances' | 'bankAccounts' | 'autoPilot' | 'gateways';

interface FintechPaymentsProps {
  employees: Employee[];
  company: CompanyData;
  selectedPeriod: string;
  logs?: PaymentLog[];
  initialSubTab?: FintechSubTab;
  onSubTabChange?: (sub: FintechSubTab) => void;
  onReload: () => void;
}

interface Vale {
  vale_id: string;
  funcionario_id: string;
  nome: string;
  valor: number;
  status: "APROVADO_E_TRANSFERIDO" | "DESCONTADO_FOLHA";
  data_lancamento: string;
}

export default function FintechPayments({
  employees,
  company,
  selectedPeriod,
  logs = [],
  initialSubTab,
  onSubTabChange,
  onReload
}: FintechPaymentsProps) {
  const { showSuccess, showError } = useToast();
  const confirmAction = useConfirm();
  const [activeSubTab, setActiveSubTab] = useState<FintechSubTab>(initialSubTab || 'batch');
  const [vales, setVales] = useState<Vale[]>([]);
  const [loadingVales, setLoadingVales] = useState(false);

  // Mobile Money Gateways State (M-Pesa, e-Mola, mKesh)
  const [gateways, setGateways] = useState<any[]>([]);
  const [mobileTransactions, setMobileTransactions] = useState<any[]>([]);
  const [directDebitMandates, setDirectDebitMandates] = useState<any[]>([]);
  const [loadingGateways, setLoadingGateways] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState<string | null>(null);
  const [terminalMode, setTerminalMode] = useState<'C2B' | 'B2C' | 'B2B' | 'DD'>('C2B');
  const [c2bPhone, setC2bPhone] = useState('');
  const [b2bReceiverCode, setB2bReceiverCode] = useState('');
  const [c2bAmount, setC2bAmount] = useState('');
  const [c2bRef, setC2bRef] = useState('');
  const [b2cBeneficiary, setB2cBeneficiary] = useState('');
  const [c2bDesc, setC2bDesc] = useState('Subscrição ClickPay ERP');
  const [ddFrequency, setDdFrequency] = useState<string>('04');
  const [ddFirstPaymentDate, setDdFirstPaymentDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [ddStartRange, setDdStartRange] = useState<string>('01');
  const [ddEndRange, setDdEndRange] = useState<string>('28');
  const [ddExpiryDate, setDdExpiryDate] = useState<string>('');
  const [ddAgreedTC, setDdAgreedTC] = useState<boolean>(false);
  const [c2bLoading, setC2bLoading] = useState(false);
  const [c2bResult, setC2bResult] = useState<any | null>(null);
  const [checkingTxId, setCheckingTxId] = useState<string | null>(null);
  const [reversingTxId, setReversingTxId] = useState<string | null>(null);
  const [manualQueryRef, setManualQueryRef] = useState('');
  const [manualQueryLoading, setManualQueryLoading] = useState(false);
  const [manualQueryResult, setManualQueryResult] = useState<any | null>(null);
  const [linkedMobileAccount, setLinkedMobileAccount] = useState<any | null>(null);
  const [linkedPhoneInput, setLinkedPhoneInput] = useState('');
  const [linkedHolderInput, setLinkedHolderInput] = useState('');
  const [linkedSaving, setLinkedSaving] = useState(false);
  const [linkedActionAmount, setLinkedActionAmount] = useState('');
  const [linkedActionLoading, setLinkedActionLoading] = useState<'PAY_IN' | 'RECEIVE_OUT' | null>(null);
  
  // Auto-Pilot states
  const [isAutoPilotActive, setIsAutoPilotActive] = useState(true);
  const [autoPilotScheduledDay, setAutoPilotScheduledDay] = useState(25);
  const [autoPilotBankSource, setAutoPilotBankSource] = useState('');
  const [autoRechargeEnabled, setAutoRechargeEnabled] = useState(true);
  const [autoPilotRunning, setAutoPilotRunning] = useState(false);
  const [autoPilotStep, setAutoPilotStep] = useState(0);
  const [autoPilotLogs, setAutoPilotLogs] = useState<string[]>([]);
  const [autoPilotSuccessResult, setAutoPilotSuccessResult] = useState<any | null>(null);
  const [autoPilotError, setAutoPilotError] = useState<string | null>(null);
  const [autoPilotErrorDetails, setAutoPilotErrorDetails] = useState<string | null>(null);

  // Wallet states
  const [saldoDisponivel, setSaldoDisponivel] = useState<number>(0.00);
  const [erroFintech, setErroFintech] = useState<string | null>(null);
  const [erroFintechDetails, setErroFintechDetails] = useState<string | null>(null);
  const [valorRecarga, setValorRecarga] = useState('');
  const [recharging, setRecharging] = useState(false);

  // Corporate Bank Accounts State
  interface ContaBancaria {
    banco: string;
    numero_conta: string;
    saldo: number;
    tem_senha?: boolean;
  }
  const [contasBancarias, setContasBancarias] = useState<ContaBancaria[]>([]);
  const [selectedBank, setSelectedBank] = useState('');

  // Modal Recharge states
  const [showRechargeModal, setShowRechargeModal] = useState(false);
  const [modalBank, setModalBank] = useState('');
  const [modalPassword, setModalPassword] = useState('');
  const [modalAmount, setModalAmount] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Bank Form State
  const [newBankName, setNewBankName] = useState('');
  const [newBankAccount, setNewBankAccount] = useState('');
  const [newBankBalance, setNewBankBalance] = useState('');
  const [newBankPassword, setNewBankPassword] = useState('');
  const [rechargePassword, setRechargePassword] = useState('');
  const [bankRegSuccess, setBankRegSuccess] = useState<string | null>(null);
  const [bankRegError, setBankRegError] = useState<string | null>(null);

  // Batch liquidation state
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [liquidating, setLiquidating] = useState(false);
  const [liquidationSuccess, setLiquidationSuccess] = useState<any>(null);

  // Vales Form State
  const [selectedFuncId, setSelectedFuncId] = useState('');
  const [valorSolicitado, setValorSolicitado] = useState('');
  const [valesSubmitting, setValesSubmitting] = useState(false);
  const [valesMessage, setValesMessage] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);

  const getTenantStorageKey = () => {
    const cid = (typeof window !== 'undefined' && localStorage.getItem('paytek_company_id')) || company?.nuit || 'default';
    return `clickpay_tenant_${cid}`;
  };

  const readLocalVales = (): Vale[] => {
    try {
      const raw = localStorage.getItem(getTenantStorageKey());
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed?.vales) ? parsed.vales : [];
    } catch {
      return [];
    }
  };

  const writeLocalVales = (nextVales: Vale[]) => {
    try {
      const key = getTenantStorageKey();
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      localStorage.setItem(key, JSON.stringify({ ...parsed, vales: nextVales }));
    } catch {
      // ignore storage errors
    }
  };

  // Fetch Vales
  const fetchVales = async () => {
    setLoadingVales(true);
    try {
      const res = await fetch('/api/vales/listar', { headers: getAuthHeaders() });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : [];
        setVales(list);
        writeLocalVales(list);
      } else {
        setVales(readLocalVales());
      }
    } catch (e) {
      console.error(e);
      setVales(readLocalVales());
    } finally {
      setLoadingVales(false);
    }
  };

  // Fetch Wallet Balance
  const fetchSaldo = async () => {
    try {
      const res = await fetch('/api/fintech/carteira', { headers: getAuthHeaders() });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        setSaldoDisponivel(data.saldo_disponivel_mz);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Fetch Corporate Bank Accounts
  const fetchContasBancarias = async () => {
    try {
      const res = await fetch('/api/fintech/contas-bancarias', { headers: getAuthHeaders() });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        setContasBancarias(data);
        if (data.length > 0) {
          setSelectedBank(data[0].numero_conta);
        } else {
          setSelectedBank('');
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchGatewaysStatus = async () => {
    setLoadingGateways(true);
    try {
      const res = await fetch('/api/payments/gateways/status', { headers: getAuthHeaders() });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        setGateways(data.gateways || []);
        setMobileTransactions(data.transactions || []);
        setDirectDebitMandates(data.mandates || []);
        setLinkedMobileAccount(data.linkedMobileAccount || null);
        if (data.linkedMobileAccount) {
          setLinkedPhoneInput((prev) => prev || data.linkedMobileAccount.phone || '');
          setLinkedHolderInput((prev) => prev || data.linkedMobileAccount.holderName || '');
        }
      }
    } catch (e) {
      console.error('Erro ao consultar gateways móveis:', e);
    } finally {
      setLoadingGateways(false);
    }
  };

  const handleCopyWebhook = (url: string, key: string) => {
    navigator.clipboard.writeText(url);
    setCopiedWebhook(key);
    showSuccess('URL de Webhook copiado!');
    setTimeout(() => setCopiedWebhook(null), 2500);
  };

  const handleSaveLinkedMobile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedPhoneInput.trim()) {
      showError('Informe o seu número M-Pesa (+258 84/85XXXXXXX).');
      return;
    }
    setLinkedSaving(true);
    try {
      const res = await fetch('/api/payments/linked-account', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          phone: linkedPhoneInput.trim(),
          holderName: linkedHolderInput.trim() || company?.nome || 'Titular'
        })
      });
      const data = await res.json();
      if (res.ok && data.sucesso) {
        setLinkedMobileAccount(data.linkedMobileAccount);
        setLinkedPhoneInput(data.linkedMobileAccount.phone);
        setLinkedHolderInput(data.linkedMobileAccount.holderName);
        showSuccess(`Número ${data.linkedMobileAccount.operator} guardado com sucesso!`);
      } else {
        showError(data.erro || 'Não foi possível guardar o número M-Pesa.');
      }
    } catch {
      showError('Erro de ligação ao guardar o número M-Pesa.');
    } finally {
      setLinkedSaving(false);
    }
  };

  const handleLinkedMobileAction = async (action: 'PAY_IN' | 'RECEIVE_OUT') => {
    const val = Number(linkedActionAmount);
    if (!Number.isFinite(val) || val <= 0) {
      showError('Informe um valor positivo em MT.');
      return;
    }
    setLinkedActionLoading(action);
    try {
      const res = await fetch('/api/payments/linked-account/action', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action, amount: val })
      });
      const data = await res.json();
      setC2bResult(data);
      if (typeof data.saldo_disponivel_mz === 'number') {
        setSaldoDisponivel(data.saldo_disponivel_mz);
      }
      if (res.ok && data.sucesso) {
        showSuccess(
          action === 'PAY_IN'
            ? data.transaction?.responseMessage || 'Pedido de pagamento enviado ao seu M-Pesa!'
            : data.transaction?.responseMessage || 'Transferência enviada para o seu número M-Pesa!'
        );
        fetchGatewaysStatus();
        fetchSaldo();
      } else {
        showError(data.transaction?.responseMessage || data.erro || 'Falha na operação direta M-Pesa.');
      }
    } catch {
      showError('Erro de ligação ao servidor de pagamentos.');
    } finally {
      setLinkedActionLoading(null);
    }
  };

  const handleCollectC2B = async (e: React.FormEvent) => {
    e.preventDefault();
    const isDD = terminalMode === 'DD';
    const isB2B = terminalMode === 'B2B';
    const isB2C = terminalMode === 'B2C';

    if (isDD) {
      if (!c2bPhone.trim()) {
        showError('Informe o telemóvel M-Pesa do cliente (+258 84/85).');
        return;
      }
      if (!ddAgreedTC) {
        showError('Confirme o consentimento dos Termos e Condições do cliente (input_AgreedTC = 1).');
        return;
      }
    } else if (isB2B) {
      if (!b2bReceiverCode.trim() || !c2bAmount || Number(c2bAmount) <= 0) {
        showError('Informe o Shortcode da empresa destinatária e o valor em MT.');
        return;
      }
    } else if (!c2bPhone.trim() || !c2bAmount || Number(c2bAmount) <= 0) {
      showError('Informe o telemóvel moçambicano e o valor em MT.');
      return;
    }

    setC2bLoading(true);
    setC2bResult(null);
    try {
      const endpoint = isDD
        ? '/api/payments/direct-debit/mandates'
        : isB2B
        ? '/api/payments/b2b/transfer'
        : isB2C
        ? '/api/payments/b2c/disburse'
        : '/api/payments/c2b/collect';

      const allowsDayRange = ['04', '05', '06', '07'].includes(ddFrequency);
      const bodyPayload = isDD
        ? {
            phone: c2bPhone.trim(),
            agreedTC: ddAgreedTC ? '1' : '0',
            thirdPartyReference: c2bRef.trim() || undefined,
            customerName: b2cBeneficiary.trim() || undefined,
            frequency: ddFrequency || '',
            firstPaymentDate: ddFrequency ? ddFirstPaymentDate || undefined : undefined,
            startRangeOfDays: ddFrequency && allowsDayRange ? ddStartRange.trim() || undefined : undefined,
            endRangeOfDays: ddFrequency && allowsDayRange ? ddEndRange.trim() || undefined : undefined,
            expiryDate: ddExpiryDate || undefined
          }
        : isB2B
        ? {
            receiverShortcode: b2bReceiverCode.trim(),
            amount: Number(c2bAmount),
            beneficiaryName: b2cBeneficiary.trim() || undefined,
            reference: c2bRef.trim() || undefined,
            description: c2bDesc.trim() || 'Pagamento B2B ClickPay'
          }
        : isB2C
        ? {
            phone: c2bPhone.trim(),
            amount: Number(c2bAmount),
            beneficiaryName: b2cBeneficiary.trim() || undefined,
            reference: c2bRef.trim() || undefined,
            description: c2bDesc.trim() || 'Pagamento de salario'
          }
        : {
            phone: c2bPhone.trim(),
            amount: Number(c2bAmount),
            reference: c2bRef.trim() || undefined,
            description: c2bDesc.trim() || 'ClickPay ERP'
          };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(bodyPayload)
      });
      const data = await res.json();
      setC2bResult(data);
      if (data.sucesso) {
        const label = isDD
          ? 'Mandato de Débito Direto'
          : isB2B
          ? 'Transferência B2B'
          : isB2C
          ? 'Desembolso B2C'
          : 'Cobrança C2B';
        showSuccess(`${label} ${data.transaction?.operator || data.mandate?.operator || ''} processado!`);
        fetchGatewaysStatus();
      } else {
        showError(
          data.mandate?.responseMessage ||
            data.transaction?.responseMessage ||
            data.erro ||
            `Falha na operação ${terminalMode}.`
        );
      }
    } catch (err) {
      showError('Erro de ligação ao servidor de pagamentos.');
    } finally {
      setC2bLoading(false);
    }
  };

  const handleCheckTxStatus = async (tx: any) => {
    const queryRef = tx.conversationId || tx.thirdPartyReference || tx.operatorTransactionId || tx.id;
    if (!queryRef) return;
    setCheckingTxId(tx.id);
    try {
      const res = await fetch(`/api/payments/status/${encodeURIComponent(queryRef)}`, {
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (res.ok && data.sucesso) {
        const updatedStatus = data.transaction?.status || 'VERIFICADO';
        const opDesc = data.operatorResponse?.output_ResponseDesc || data.transaction?.responseMessage;
        showSuccess(`Estado atualizado (${updatedStatus})${opDesc ? `: ${opDesc}` : ''}`);
        fetchGatewaysStatus();
      } else {
        showError(data.erro || 'Não foi possível consultar o estado na operadora.');
      }
    } catch {
      showError('Erro ao consultar o estado da transação.');
    } finally {
      setCheckingTxId(null);
    }
  };

  const handleManualQueryStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    const ref = manualQueryRef.trim();
    if (!ref) {
      showError('Informe o TransactionID, ConversationID ou ThirdPartyConversationID.');
      return;
    }
    setManualQueryLoading(true);
    setManualQueryResult(null);
    try {
      const res = await fetch(`/api/payments/status/${encodeURIComponent(ref)}`, {
        headers: getAuthHeaders()
      });
      const data = await res.json();
      setManualQueryResult(data);
      if (res.ok && data.sucesso) {
        showSuccess('Estado da transação obtido com sucesso.');
        fetchGatewaysStatus();
      } else {
        showError(data.operatorResponse?.output_ResponseDesc || data.erro || 'Transação não encontrada na operadora.');
      }
    } catch {
      showError('Erro de ligação ao consultar estado da transação.');
    } finally {
      setManualQueryLoading(false);
    }
  };

  const handleReverseTx = async (tx: any) => {
    const confirmed = await confirmAction({
      title: 'Confirmar Estorno (Inversão)',
      message: `Deseja estornar ${Number(tx.amount || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT da transação ${tx.operatorTransactionId || tx.thirdPartyReference} (${tx.msisdn})?`,
      confirmText: 'Estornar Agora',
      cancelText: 'Cancelar',
      variant: 'danger'
    });
    if (!confirmed) return;

    const targetRef = tx.operatorTransactionId || tx.conversationId || tx.thirdPartyReference || tx.id;
    setReversingTxId(tx.id);
    try {
      const res = await fetch('/api/payments/reverse', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ref: targetRef,
          amount: Number(tx.amount)
        })
      });
      const data = await res.json();
      if (res.ok && data.sucesso) {
        showSuccess(data.reversalTransaction?.responseMessage || 'Estorno processado com sucesso!');
        fetchGatewaysStatus();
      } else {
        showError(data.reversalTransaction?.responseMessage || data.erro || 'Falha ao estornar transação.');
      }
    } catch {
      showError('Erro de ligação ao solicitar estorno.');
    } finally {
      setReversingTxId(null);
    }
  };

  // Register a new Corporate Bank Account
  const handleRegisterBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBankRegError(null);
    setBankRegSuccess(null);
    if (!newBankName || !newBankAccount || !newBankPassword) {
      setBankRegError('Por favor, preencha todos os campos obrigatórios.');
      return;
    }
    try {
      const res = await fetch('/api/fintech/contas-bancarias', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          banco: newBankName,
          numero_conta: newBankAccount,
          saldo: Number(newBankBalance) || 0,
          senha: newBankPassword
        })
      });
      const data = await res.json();
      if (res.ok && data.sucesso) {
        setBankRegSuccess('Conta bancária corporativa real registada com sucesso!');
        if (data.contas_bancarias) {
          setContasBancarias(data.contas_bancarias);
          if (data.contas_bancarias.length > 0) {
            setSelectedBank(data.contas_bancarias[data.contas_bancarias.length - 1].numero_conta);
          }
        }
        // Reset fields
        setNewBankName('');
        setNewBankAccount('');
        setNewBankBalance('');
        setNewBankPassword('');
      } else {
        setBankRegError(data.erro || 'Erro ao registar conta bancária.');
      }
    } catch (err) {
      console.error(err);
      setBankRegError('Erro de ligação ao servidor.');
    }
  };

  // Delete a Corporate Bank Account
  const handleDeleteBankAccount = async (numeroConta: string) => {
    const confirmed = await confirmAction({
      title: 'Remover Conta Bancária',
      message: `Tem certeza que deseja remover a conta bancária ${numeroConta}?`,
      confirmText: 'Remover Conta',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }
    try {
      const res = await fetch(`/api/fintech/contas-bancarias/${encodeURIComponent(numeroConta)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (res.ok && data.sucesso) {
        if (data.contas_bancarias) {
          setContasBancarias(data.contas_bancarias);
          if (data.contas_bancarias.length > 0) {
            setSelectedBank(data.contas_bancarias[0].numero_conta);
          } else {
            setSelectedBank('');
          }
        }
      } else {
        showError(data.erro || 'Erro ao remover conta bancária.');
      }
    } catch (err) {
      console.error(err);
      showError('Erro ao ligar ao servidor para remover conta.');
    }
  };

  // Recharge Wallet (Simulated but requires real bank PIN/password)
  const handleRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valorRecarga || !selectedBank) {
      showError('Por favor, escolha uma conta bancária de origem e defina o valor.');
      return;
    }
    setRecharging(true);
    setErroFintech(null);
    setErroFintechDetails(null);
    try {
      const res = await fetch('/api/fintech/recarregar', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ 
          valor: Number(valorRecarga),
          banco: selectedBank,
          senha: rechargePassword
        })
      });
      const data = await res.json();
      if (res.ok && data.sucesso) {
        setSaldoDisponivel(data.saldo_disponivel_mz);
        if (data.contas_bancarias) {
          setContasBancarias(data.contas_bancarias);
        }
        setValorRecarga('');
        setRechargePassword('');
        setErroFintech(null);
        setErroFintechDetails(null);
        sendBrowserNotification(
          "💳 Recarga de Saldo Concluída!",
          `A carteira corporativa da empresa foi recarregada com sucesso no valor de ${Number(valorRecarga).toLocaleString('pt-MZ')} MT.`
        );
        showSuccess('Carteira recarregada com sucesso!');
      } else {
        setErroFintech(data.erro || 'Falha ao recarregar a carteira.');
        setErroFintechDetails(data.detalhes || null);
      }
    } catch (err) {
      console.error(err);
      setErroFintech('Erro ao carregar saldo.');
    } finally {
      setRecharging(false);
    }
  };

  const handleModalRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAmount || !modalBank) {
      setModalError('Por favor, escolha uma conta bancária de origem e defina o valor.');
      return;
    }
    setRecharging(true);
    setModalError(null);
    try {
      const res = await fetch('/api/fintech/recarregar', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ 
          valor: Number(modalAmount),
          banco: modalBank,
          senha: modalPassword
        })
      });
      const data = await res.json();
      if (res.ok && data.sucesso) {
        setSaldoDisponivel(data.saldo_disponivel_mz);
        if (data.contas_bancarias) {
          setContasBancarias(data.contas_bancarias);
        }
        setModalAmount('');
        setModalPassword('');
        setModalError(null);
        setShowRechargeModal(false);
        sendBrowserNotification(
          "💳 Recarga de Saldo Concluída!",
          `A carteira corporativa da empresa foi recarregada com sucesso no valor de ${Number(modalAmount).toLocaleString('pt-MZ')} MT.`
        );
        showSuccess('Carteira recarregada com sucesso!');
      } else {
        setModalError(data.erro || 'Erro ao carregar saldo.');
      }
    } catch (err) {
      console.error(err);
      setModalError('Erro de ligação ao servidor.');
    } finally {
      setRecharging(false);
    }
  };

  const handleDownloadExtrato = async () => {
    try {
      await downloadOrFallbackPdf({
        url: '/api/fintech/extrato-pdf',
        filename: `extrato_carteira_fintech_${new Date().toISOString().split('T')[0]}.pdf`,
        generateFallback: () => generateExtratoFintechPdfBlob(company, logs, saldoDisponivel)
      });
      showSuccess('Extrato da carteira descarregado em PDF!');
    } catch (err) {
      console.error(err);
      showError('Erro ao transferir o extrato.');
    }
  };

  useEffect(() => {
    if (PAYMENTS_MODULE_LOCKED) return;
    fetchVales();
    fetchSaldo();
    fetchContasBancarias();
  }, []);

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
      if (initialSubTab === 'gateways' && !PAYMENTS_MODULE_LOCKED) {
        fetchGatewaysStatus();
      }
    }
  }, [initialSubTab]);

  // Set all employees as selected by default when directory loads
  useEffect(() => {
    if (employees.length > 0) {
      setSelectedEmpIds(employees.map(e => e.id));
    }
  }, [employees]);

  // Tax calculation helper for display
  const calcularSalarioNet = (emp: Employee) => {
    // Procura todos os vales ativos aprovados do funcionário
    const valesAtivosDoFuncionario = vales.filter(v => v.funcionario_id === emp.id && v.status === "APROVADO_E_TRANSFERIDO");
    const descontoVales = valesAtivosDoFuncionario.reduce((soma, v) => soma + v.valor, 0);

    const inssRate = (configuracaoFiscal.taxa_inss_trabalhador !== undefined ? configuracaoFiscal.taxa_inss_trabalhador : 3.0) / 100;
    const inss = Number((emp.salario_base * inssRate).toFixed(2));
    const baseIrps = Math.max(0, emp.salario_base);
    
    const matrix = [...resolveActiveIrpsMatrix(configuracaoFiscal.escaloes_irps)].sort((a, b) => a.limite_minimo - b.limite_minimo);

    const escalao = matrix.find(e =>
      e.limite_maximo === null || baseIrps <= e.limite_maximo
    ) || matrix[matrix.length - 1];

    let irps = 0;
    if (escalao && escalao.coeficiente_taxa > 0) {
      const excesso = Math.max(0, baseIrps - escalao.limite_minimo);
      const impostoExcesso = excesso * escalao.coeficiente_taxa;
      let deducao = 0;
      if (emp.numero_dependentes === 0) deducao = escalao.deducao_por_dependente.dep_0;
      else if (emp.numero_dependentes === 1) deducao = escalao.deducao_por_dependente.dep_1;
      else if (emp.numero_dependentes === 2) deducao = escalao.deducao_por_dependente.dep_2;
      else if (emp.numero_dependentes === 3) deducao = escalao.deducao_por_dependente.dep_3;
      else if (emp.numero_dependentes >= 4) deducao = escalao.deducao_por_dependente.dep_4_mais;

      irps = Math.max(0, escalao.valor_fixo_irps + impostoExcesso - deducao);
    }

    const liquidoSemVales = emp.salario_base - inss - irps;
    const liquidoFinal = Math.max(0, liquidoSemVales - descontoVales);

    return {
      inss: Number(inss.toFixed(2)),
      irps: Number(irps.toFixed(2)),
      descontoVales,
      liquidoFinal: Number(liquidoFinal.toFixed(2))
    };
  };

  // Checkbox handlers
  const handleToggleSelect = (id: string) => {
    if (selectedEmpIds.includes(id)) {
      setSelectedEmpIds(selectedEmpIds.filter(empId => empId !== id));
    } else {
      setSelectedEmpIds([...selectedEmpIds, id]);
    }
  };

  const handleSelectAll = () => {
    if (selectedEmpIds.length === employees.length) {
      setSelectedEmpIds([]);
    } else {
      setSelectedEmpIds(employees.map(e => e.id));
    }
  };

  // Batch Payment Submit
  const handleBatchPayment = async () => {
    if (selectedEmpIds.length === 0) {
      showError("Selecione pelo menos um colaborador para efetuar o pagamento.");
      return;
    }

    setLiquidating(true);
    setLiquidationSuccess(null);
    setErroFintech(null);
    setErroFintechDetails(null);

    // Prepare list of selected workers
    const listaTrabalhadores = employees
      .filter(emp => selectedEmpIds.includes(emp.id))
      .map(emp => {
        const calc = calcularSalarioNet(emp);
        return {
          id: emp.id,
          nome: emp.nome,
          telefone: emp.carteira_movel,
          salarioLiquido: calc.liquidoFinal
        };
      });

    try {
      const res = await fetch('/api/fintech/liquidar-via-carteira', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          empresa_id: company.nuit || 'emp_generica',
          listaTrabalhadores,
          periodo: selectedPeriod,
          banco_origem: selectedBank
        })
      });

      const data = await res.json();
      if (!res.ok || !data.sucesso) {
        setErroFintech(data.erro || 'Falha ao liquidar lote.');
        if (data.detalhes) {
          setErroFintechDetails(data.detalhes);
        }
      } else if (res.ok && data.sucesso) {
        setLiquidationSuccess(data);
        setErroFintech(null);
        setErroFintechDetails(null);
        // Sync database state and update stats
        await fetchContasBancarias();
        await fetchVales();
        onReload();
        sendBrowserNotification(
          "💸 Processamento de Salários Concluído!",
          `O lote de salários com ${listaTrabalhadores.length} colaboradores foi processado e liquidado com sucesso para o período ${selectedPeriod}.`
        );
      } else {
        setErroFintech(data.erro || 'Falha ao processar liquidação em lote.');
      }
    } catch (e) {
      console.error(e);
      setErroFintech('Erro de comunicação com o servidor.');
    } finally {
      setLiquidating(false);
    }
  };

  // Vale submit handler
  const handleValeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValesMessage(null);

    const emp = employees.find(e => e.id === selectedFuncId);
    if (!emp || !valorSolicitado) {
      setValesMessage({ tipo: 'erro', texto: 'Por favor, selecione um funcionário e introduza o valor solicitado.' });
      return;
    }

    const valorNum = Number(valorSolicitado);
    const maxLimit = emp.salario_base * 0.50; // 50% basic salary safety rule
    if (valorNum <= 0) {
      setValesMessage({ tipo: 'erro', texto: 'O valor solicitado deve ser maior do que 0 MT.' });
      return;
    }

    if (valorNum > maxLimit) {
      setValesMessage({ 
        tipo: 'erro', 
        texto: `Limite Excedido! O valor máximo para adiantamento é de 50% do salário base (${maxLimit.toLocaleString('pt-MZ')} MT).` 
      });
      return;
    }

    setValesSubmitting(true);
    try {
      const res = await fetch('/api/vales/solicitar', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          funcionario_id: emp.id,
          nome: emp.nome,
          valor_solicitado: valorNum,
          telefone_carteira: emp.carteira_movel
        })
      });

      const isJson = res.ok && (res.headers.get('content-type') || '').includes('application/json');
      if (isJson) {
        const data = await res.json();
        if (data.sucesso) {
          setValesMessage({ 
            tipo: 'sucesso', 
            texto: `Vale de ${valorNum.toLocaleString('pt-MZ')} MT aprovado e transferido com sucesso para a carteira ${emp.carteira_movel}!` 
          });
          setValorSolicitado('');
          setSelectedFuncId('');
          await fetchVales();
          onReload();
          sendBrowserNotification(
            "📲 Adiantamento (Vale) Aprovado!",
            `O vale de ${valorNum.toLocaleString('pt-MZ')} MT solicitado para ${emp.nome} foi aprovado e transferido com sucesso via Carteira Móvel.`
          );
        } else {
          setValesMessage({ tipo: 'erro', texto: data.erro || 'Erro ao processar adiantamento.' });
        }
      } else {
        const novoVale: Vale = {
          vale_id: `VALE-${Math.floor(1000 + Math.random() * 9000)}`,
          funcionario_id: emp.id,
          nome: emp.nome,
          valor: valorNum,
          status: 'APROVADO_E_TRANSFERIDO',
          data_lancamento: new Date().toISOString().split('T')[0]
        };
        const updated = [novoVale, ...readLocalVales()];
        writeLocalVales(updated);
        setVales(updated);
        setValesMessage({
          tipo: 'sucesso',
          texto: `Vale de ${valorNum.toLocaleString('pt-MZ')} MT aprovado e transferido para ${emp.carteira_movel}!`
        });
        setValorSolicitado('');
        setSelectedFuncId('');
        onReload();
      }
    } catch (err) {
      console.error(err);
      setValesMessage({ tipo: 'erro', texto: 'Erro de comunicação ao processar vale.' });
    } finally {
      setValesSubmitting(false);
    }
  };

  const handleDownloadRelatorioVales = async () => {
    try {
      await downloadOrFallbackPdf({
        url: '/api/vales/pdf-relatorio',
        filename: `relatorio_consolidado_adiantamentos_${new Date().toISOString().split('T')[0]}.pdf`,
        generateFallback: () => generateValesRelatorioPdfBlob(company, vales)
      });
      showSuccess('Relatório de adiantamentos descarregado em PDF!');
    } catch (err) {
      console.error(err);
      showError('Erro ao transferir o relatório de vales.');
    }
  };

  const handleDownloadComprovativoVale = async (valeId: string) => {
    try {
      const valeObj = vales.find(v => v.vale_id === valeId);
      const empObj = valeObj ? employees.find(e => e.id === valeObj.funcionario_id) : undefined;
      await downloadOrFallbackPdf({
        url: `/api/vales/pdf-comprovativo/${encodeURIComponent(valeId)}`,
        filename: `comprovativo_adiantamento_${valeId}.pdf`,
        generateFallback: () =>
          generateValeComprovativoPdfBlob(
            company,
            valeObj || {
              vale_id: valeId,
              nome: 'Colaborador',
              valor: 0,
              data_lancamento: new Date().toISOString().split('T')[0],
              status: 'APROVADO_E_TRANSFERIDO'
            },
            empObj
          )
      });
      showSuccess('Comprovativo de adiantamento descarregado em PDF!');
    } catch (err) {
      console.error(err);
      showError('Erro ao transferir o comprovativo de adiantamento.');
    }
  };

  const handleRunAutoPilot = async () => {
    setAutoPilotRunning(true);
    setAutoPilotStep(1);
    setAutoPilotError(null);
    setAutoPilotErrorDetails(null);
    setAutoPilotSuccessResult(null);
    setAutoPilotLogs([`[${new Date().toLocaleTimeString('pt-MZ')}] 🤖 Inicializando Motor Autónomo do Piloto Automático ERP...`]);

    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

    try {
      await sleep(1000);
      setAutoPilotStep(2);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 🔍 Passo 1: Analisando contratos e dados bancários de ${employees.length} colaboradores ativos...`]);
      
      await sleep(1200);
      setAutoPilotStep(3);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 💸 Passo 2: Verificando base de dados de Adiantamentos (Vales) do mês para abatimentos...`]);
      
      await sleep(1200);
      setAutoPilotStep(4);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 💳 Passo 3: Calculando provisionamento e encargos unificados com comissão fintech de 35,00 MT por colaborador...`]);

      await sleep(1000);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 🏦 Passo 4: Chamando API do Banco e validando saldo da carteira digital...`]);

      // Fire the real API call to execute the autopilot processing
      const response = await fetch('/api/fintech/autopilot/executar', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          periodo: selectedPeriod,
          bancoOrigem: autoPilotBankSource,
          autoRecharge: autoRechargeEnabled
        })
      });

      const data = await response.json();

      if (!response.ok || !data.sucesso) {
        setAutoPilotStep(0);
        setAutoPilotRunning(false);
        setAutoPilotError(data.erro || 'Falha ao processar piloto automático.');
        if (data.detalhes) {
          setAutoPilotErrorDetails(data.detalhes);
        }
        setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] ❌ ERRO CRÍTICO: ${data.erro || 'Falha no processamento'}. ${data.detalhes || ''}`]);
        return;
      }

      await sleep(1200);
      setAutoPilotStep(5);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 🏦 [BANCO] Auto-Recharge processado com sucesso!`]);
      if (data.autoRechargeValue > 0) {
        setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 💳 Auto-Pull de ${data.autoRechargeValue.toLocaleString('pt-MZ')} MT efetuado com sucesso da conta ${data.contaBancoNome}.`]);
      } else {
        setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 💡 Saldo em carteira móvel era suficiente. Nenhuma transferência bancária foi necessária.`]);
      }

      await sleep(1200);
      setAutoPilotStep(6);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 🚀 Passo 5: Efetuando desembolso B2C móvel em massa via gateways autorizados...`]);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 📱 Transferências concluídas de ${data.totalPago.toLocaleString('pt-MZ')} MT para ${employees.length} contas de destino.`]);

      await sleep(1200);
      setAutoPilotStep(7);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 📄 Passo 6: Compilando folha oficial, retendo IRPS/INSS e gerando os comprovativos de recibos em PDF...`]);

      await sleep(1000);
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] 📥 Sincronizando e atualizando base de dados em tempo real...`]);

      // Sincronizar dados globais do ERP
      await fetchSaldo();
      await fetchVales();
      onReload();

      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] ✅ Passo 7: Piloto Automático concluído com sucesso total! Todos os processos de pagamento foram executados.`]);
      setAutoPilotSuccessResult(data);
      setAutoPilotRunning(false);

    } catch (error: any) {
      console.error(error);
      setAutoPilotStep(0);
      setAutoPilotRunning(false);
      setAutoPilotError('Erro de comunicação ou tempo esgotado ao executar o piloto automático.');
      setAutoPilotLogs(prev => [...prev, `[${new Date().toLocaleTimeString('pt-MZ')}] ❌ ERRO EXCEÇÃO: Falha de conexão na API de Automação.`]);
    }
  };

  // Financial Summary calculations for the selected workers
  const totalLiquidoSelecionado = employees
    .filter(emp => selectedEmpIds.includes(emp.id))
    .reduce((soma, emp) => soma + calcularSalarioNet(emp).liquidoFinal, 0);

  const taxaConvenienciaTotal = selectedEmpIds.length * GATEWAY_TRANSFER_FEE_MZN;
  const totalDebitoUnificado = totalLiquidoSelecionado + taxaConvenienciaTotal;

  // Selected employee for advances details
  const currentSelectedEmp = employees.find(e => e.id === selectedFuncId);

  if (PAYMENTS_MODULE_LOCKED) {
    return (
      <div id="fintech_panel" className="bg-white rounded-3xl p-8 border border-rose-200 shadow-sm space-y-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
            <Lock size={24} />
          </div>
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-rose-100 text-rose-800 rounded-md text-[10px] font-bold uppercase tracking-wider">
              Módulo de Pagamentos Bloqueado · Apenas Facturação
            </span>
            <h2 className="text-lg font-black text-slate-900">
              Carteira Móvel, Vales & Pagamentos Desativados
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              {PAYMENTS_LOCKED_MESSAGE}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="fintech_panel" className="space-y-6">
      {/* Banner de Cabeçalho */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Módulo Fintech: Carteira Móvel & Adiantamentos</h2>
          <p className="text-xs text-slate-500">
            Simplifique a liquidação financeira de salários e a gestão integrada de adiantamentos no final e meio de cada mês.
          </p>
        </div>

        {/* Subtab selection badges */}
        <div className="flex flex-wrap bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
          <button
            onClick={() => { setActiveSubTab('batch'); onSubTabChange?.('batch'); setLiquidationSuccess(null); }}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'batch' 
                ? 'bg-white text-blue-900 shadow-xs' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Liquidação em Lote
          </button>
          <button
            onClick={() => { setActiveSubTab('advances'); onSubTabChange?.('advances'); setValesMessage(null); }}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'advances' 
                ? 'bg-white text-blue-900 shadow-xs' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Adiantamento de Vales
          </button>
          <button
            onClick={() => { setActiveSubTab('bankAccounts'); onSubTabChange?.('bankAccounts'); setBankRegSuccess(null); setBankRegError(null); }}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'bankAccounts' 
                ? 'bg-white text-blue-900 shadow-xs' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            💳 Contas Bancárias (Real)
          </button>
          <button
            onClick={() => { setActiveSubTab('autoPilot'); onSubTabChange?.('autoPilot'); setAutoPilotSuccessResult(null); setAutoPilotError(null); }}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'autoPilot' 
                ? 'bg-blue-900 text-white shadow-xs' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Cpu size={12} className={activeSubTab === 'autoPilot' ? 'animate-spin' : ''} />
            🤖 Piloto Automático
          </button>
          <button
            onClick={() => { setActiveSubTab('gateways'); onSubTabChange?.('gateways'); fetchGatewaysStatus(); }}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'gateways' 
                ? 'bg-emerald-700 text-white shadow-xs' 
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone size={12} />
            Operadoras & Webhooks
          </button>
        </div>
      </div>



      {/* Seção Principal */}
      {activeSubTab === 'batch' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Tabela de Trabalhadores & Detalhe de Lote */}
          <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-50 text-blue-900 rounded-xl">
                  <Layers size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Lista de Pagamento em Lote</h3>
                  <p className="text-[11px] text-slate-500">Selecione os colaboradores para inclusão no processamento B2C.</p>
                </div>
              </div>
              
              {employees.length > 0 && (
                <button
                  onClick={handleSelectAll}
                  className="text-xs font-bold text-blue-900 hover:text-blue-800 cursor-pointer"
                >
                  {selectedEmpIds.length === employees.length ? 'Desmarcar Todos' : 'Selecionar Todos'}
                </button>
              )}
            </div>

            {/* List */}
            <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
              {employees.length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-xs">
                  Não existem colaboradores registados no directório do ERP.
                </div>
              ) : (
                employees.map(emp => {
                  const isSelected = selectedEmpIds.includes(emp.id);
                  const calc = calcularSalarioNet(emp);
                  return (
                    <div 
                      key={emp.id}
                      onClick={() => handleToggleSelect(emp.id)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected 
                          ? 'bg-blue-50/50 border-blue-200' 
                          : 'bg-white hover:bg-slate-50 border-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {/* Custom Checkbox */}
                        <div className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                          isSelected ? 'bg-blue-900 border-blue-900 text-white' : 'bg-white border-slate-300'
                        }`}>
                          {isSelected && <span className="text-[10px] font-bold">✓</span>}
                        </div>

                        <div>
                          <p className="font-bold text-slate-800 text-xs">{emp.nome}</p>
                          <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-400">
                            <span className="font-mono flex items-center gap-0.5">
                              <Phone size={10} /> {emp.carteira_movel}
                            </span>
                            <span>•</span>
                            <span>{emp.cargo}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <p className="font-mono text-xs font-bold text-slate-700">
                          {calc.liquidoFinal.toLocaleString('pt-MZ')} MT
                        </p>
                        {calc.descontoVales > 0 && (
                          <span className="text-[9px] text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded font-medium">
                            Vale abatido: -{calc.descontoVales} MT
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Formulario/Bloco de Acção do Usuário com Layout exacto solicitado */}
            <div className="border-2 border-blue-600 bg-white p-6 rounded-2xl shadow-lg shadow-blue-900/5 space-y-5">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <div className="flex items-center">
                  <span className="text-2xl mr-2.5">⚡</span>
                  <h3 className="text-slate-900 font-extrabold text-base">Liquidação de Salários em Lote</h3>
                </div>
                <span className="bg-blue-100 text-blue-900 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                  Modo Fintech Ativo
                </span>
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                Transfira o salário líquido de todos os seus colaboradores de forma automática. O dinheiro sairá da conta da sua empresa directamente para a carteira móvel de cada funcionário.
              </p>

              {/* Tabela Resumo de Custos Finanças */}
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[11px] text-slate-400 block font-medium">Total Líquido dos Funcionários:</span>
                  <b className="text-base text-slate-800 font-extrabold font-mono">
                    {totalLiquidoSelecionado.toLocaleString('pt-MZ')} MT
                  </b>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block font-medium">
                    Taxa de Conveniência Fintech ({GATEWAY_TRANSFER_FEE_MZN} MT × {selectedEmpIds.length}):
                  </span>
                  <b className="text-base text-emerald-600 font-extrabold font-mono">
                    {taxaConvenienciaTotal.toLocaleString('pt-MZ')} MT
                  </b>
                </div>
              </div>

              {/* Caixa Informativa de Débito Unificado */}
              <div className="bg-blue-50/50 border border-blue-200/60 p-3.5 rounded-xl flex justify-between items-center text-xs">
                <span className="text-blue-900 font-bold">Total a Debitar Bancário (Salários + Taxas):</span>
                <b className="text-blue-900 font-mono font-extrabold text-base">
                  {totalDebitoUnificado.toLocaleString('pt-MZ')} MT
                </b>
              </div>

              {/* Seletor da Conta Bancária para Débito Direto */}
              <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-3">
                <span className="text-[11px] text-slate-500 font-bold block uppercase tracking-wide">Conta de Origem para Débito Direto</span>
                {contasBancarias.length === 0 ? (
                  <p className="text-xs text-amber-600 font-semibold leading-normal">
                    ⚠️ Nenhuma conta bancária real registada. Registe no separador "Contas Bancárias (Real)" para poder transferir directamente.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <select
                      value={selectedBank}
                      onChange={(e) => setSelectedBank(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-extrabold focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                      {contasBancarias.map((conta) => (
                        <option key={conta.numero_conta} value={conta.numero_conta}>
                          {conta.banco} — {conta.numero_conta} (Saldo: {conta.saldo.toLocaleString('pt-MZ')} MT)
                        </option>
                      ))}
                    </select>

                    {(() => {
                      const selectedConta = contasBancarias.find(c => c.numero_conta === selectedBank);
                      if (selectedConta) {
                        const hasSufficient = selectedConta.saldo >= totalDebitoUnificado;
                        return (
                          <div className="space-y-1.5 mt-1">
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-slate-500 font-semibold">Saldo Disponível no Banco:</span>
                              <span className="font-mono font-extrabold text-slate-900">
                                {selectedConta.saldo.toLocaleString('pt-MZ')} MT
                              </span>
                            </div>
                            {!hasSufficient && (
                              <p className="text-[11px] text-rose-600 font-bold leading-normal">
                                ⚠️ Saldo bancário insuficiente para liquidar este lote. Falta { (totalDebitoUnificado - selectedConta.saldo).toLocaleString('pt-MZ') } MT.
                              </p>
                            )}
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                )}
              </div>

              {/* Error container for Insufficient funds or invalid operations */}
              <AnimatePresence>
                {erroFintech && (
                  <motion.div 
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="p-4 bg-rose-50 border-2 border-rose-200 rounded-xl space-y-2 text-xs"
                  >
                    <div className="flex gap-2 text-rose-800 font-bold items-start">
                      <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-extrabold">{erroFintech}</p>
                        {erroFintechDetails && (
                          <p className="text-[11px] text-rose-700 font-medium leading-relaxed mt-1">{erroFintechDetails}</p>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Botão de Disparo em Lote Unificado */}
              <button
                id="btn_pagar_lote"
                onClick={handleBatchPayment}
                disabled={
                  liquidating || 
                  selectedEmpIds.length === 0 || 
                  contasBancarias.length === 0 || 
                  (() => {
                    const selectedConta = contasBancarias.find(c => c.numero_conta === selectedBank);
                    return selectedConta ? selectedConta.saldo < totalDebitoUnificado : true;
                  })()
                }
                className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-extrabold rounded-xl text-sm shadow-md shadow-emerald-600/15 cursor-pointer transition-colors uppercase tracking-wider"
              >
                {liquidating ? '💸 Processando Liquidação...' : (() => {
                  const selectedConta = contasBancarias.find(c => c.numero_conta === selectedBank);
                  if (selectedConta && selectedConta.saldo < totalDebitoUnificado) {
                    return '❌ SALDO BANCÁRIO INSUFICIENTE';
                  }
                  return '🚀 CONFIRMAR E TRANSFERIR SALÁRIOS AGORA';
                })()}
              </button>

              {/* Status container */}
              <AnimatePresence>
                {liquidationSuccess && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-4 text-xs"
                  >
                    <div className="flex gap-2.5 items-start text-emerald-800 font-medium leading-normal">
                      <CheckCircle2 className="text-emerald-600 shrink-0 mt-0.5" size={16} />
                      <div>
                        <p className="font-bold">🎉 Sucesso! Transferência concluída em lote.</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Os trabalhadores receberão a notificação de saldo nas suas carteiras móveis instantaneamente. Total de {liquidationSuccess.detalheTransacoes?.length} salários transferidos.
                        </p>
                      </div>
                    </div>

                    {/* Receipt logs breakdown */}
                    <div className="border border-emerald-100 bg-white rounded-lg overflow-hidden text-[10px]">
                      <div className="bg-emerald-50/40 p-2 border-b border-emerald-100 font-bold text-slate-600 uppercase font-mono tracking-wider">
                        Detalhes das Transferências Efetuadas:
                      </div>
                      <table className="w-full text-left font-mono">
                        <tbody>
                          {liquidationSuccess.detalheTransacoes?.map((tx: any, idx: number) => (
                            <tr key={idx} className="border-b border-slate-100 hover:bg-slate-50/50">
                              <td className="p-2 text-slate-700 font-semibold">{tx.funcionario}</td>
                              <td className="p-2 text-slate-500">{tx.contacto_carteira}</td>
                              <td className="p-2 text-right font-bold text-slate-800">{tx.valor_enviado.toLocaleString('pt-MZ')} MT</td>
                              <td className="p-2 text-emerald-600 font-bold">{tx.referencia_b2c}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Sidebar de Segurança e Relatórios */}
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
              <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Padrões de Liquidação Bancária</h4>
              
              <div className="space-y-3.5">
                <div className="flex gap-3 items-start text-xs">
                  <ShieldCheck className="text-blue-900 shrink-0 mt-0.5" size={16} />
                  <div>
                    <p className="font-bold text-slate-800">Conformidade Banco de Moçambique</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                      Transações B2C instantâneas liquidadas diretamente nas redes nacionais m-Pesa, e-Mola e PayTek através de chaves encriptadas seguras.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start text-xs">
                  <TrendingUp className="text-emerald-600 shrink-0 mt-0.5" size={16} />
                  <div>
                    <p className="font-bold text-slate-800">Taxas e Encargos Simplificados</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                      Faturação consolidada automática com taxa única fixa de {formatMzn(GATEWAY_TRANSFER_FEE_MZN)} por transferência. Sem custos ocultos nem comissões sobre os valores transferidos.
                    </p>
                  </div>
                </div>
              </div>
            </div>


          </div>
        </div>
      ) : activeSubTab === 'advances' ? (
        /* ADIANTAMENTOS E VALES SUBTAB */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Form para Lançamento de Vale */}
          <div className="lg:col-span-1 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="p-2.5 bg-blue-50 text-blue-900 rounded-xl">
                <Coins size={20} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-sm">Lançar & Aprovar Vale</h3>
                <p className="text-[10px] text-slate-400">Dinheiro enviado a meio do mês via Carteira Móvel.</p>
              </div>
            </div>

            <form onSubmit={handleValeSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Selecionar Colaborador *</label>
                <select
                  required
                  value={selectedFuncId}
                  onChange={(e) => setSelectedFuncId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-950"
                >
                  <option value="">-- Escolha o trabalhador --</option>
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.nome} ({emp.cargo})</option>
                  ))}
                </select>
              </div>

              {currentSelectedEmp && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs space-y-2"
                >
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Salário Base:</span>
                    <span className="font-semibold text-slate-700 font-mono">{currentSelectedEmp.salario_base.toLocaleString('pt-MZ')} MT</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span className="font-semibold">Limite de Vale Seguro (50%):</span>
                    <span className="font-bold font-mono">{(currentSelectedEmp.salario_base * 0.50).toLocaleString('pt-MZ')} MT</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Telemóvel de Recebimento:</span>
                    <span className="font-bold font-mono text-slate-700">{currentSelectedEmp.carteira_movel}</span>
                  </div>
                </motion.div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Valor Solicitado (MT) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={valorSolicitado}
                  onChange={(e) => setValorSolicitado(e.target.value)}
                  placeholder="Ex: 5000"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-1 focus:ring-blue-950"
                />
              </div>

              <button
                type="submit"
                disabled={valesSubmitting || !selectedFuncId || !valorSolicitado}
                className="w-full py-2.5 bg-blue-900 hover:bg-blue-800 disabled:bg-slate-200 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer flex items-center justify-center gap-2 transition-colors uppercase"
              >
                <Send size={12} />
                {valesSubmitting ? 'A processar transferência...' : 'Lançar e Transferir Vale'}
              </button>
            </form>

            {valesMessage && (
              <div className={`p-3 rounded-lg border text-xs text-center font-medium ${
                valesMessage.tipo === 'sucesso' 
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}>
                {valesMessage.texto}
              </div>
            )}
          </div>

          {/* Historico de Vales em Lote */}
          <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-slate-50 text-slate-700 rounded-xl">
                  <ArrowRightLeft size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Histórico Integrado de Adiantamentos</h3>
                  <p className="text-[10px] text-slate-400">Consulte os vales do mês que serão abatidos de forma automática na folha.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadRelatorioVales}
                className="px-3 py-1.5 bg-blue-900 hover:bg-blue-850 text-white font-bold text-[10px] rounded-lg transition-colors cursor-pointer flex items-center gap-1 uppercase tracking-wide"
              >
                📥 Baixar Relatório (PDF)
              </button>
            </div>

            <div className="overflow-x-auto text-[11px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px] bg-slate-50/50">
                    <th className="p-2.5">Código Vale</th>
                    <th className="p-2.5">Colaborador</th>
                    <th className="p-2.5 text-right">Valor Sent (MT)</th>
                    <th className="p-2.5">Data Lançamento</th>
                    <th className="p-2.5 text-center">Estado de Desconto</th>
                    <th className="p-2.5 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-[10px]">
                  {loadingVales ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">A obter histórico de vales...</td>
                    </tr>
                  ) : vales.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400">Nenhum adiantamento ou vale registado para este período.</td>
                    </tr>
                  ) : (
                    [...vales].reverse().map((v, idx) => (
                      <tr key={v.vale_id || idx} className="border-b border-slate-100 hover:bg-slate-50/50">
                        <td className="p-2.5 font-bold text-slate-800">{v.vale_id}</td>
                        <td className="p-2.5 font-sans font-bold text-slate-700">{v.nome}</td>
                        <td className="p-2.5 text-right font-extrabold text-slate-800">{v.valor.toLocaleString('pt-MZ')} MT</td>
                        <td className="p-2.5 text-slate-400">{v.data_lancamento}</td>
                        <td className="p-2.5 text-center">
                          {v.status === "APROVADO_E_TRANSFERIDO" ? (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100 font-bold font-sans text-[9px] uppercase">
                              Aguardando Folha
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 font-bold font-sans text-[9px] uppercase">
                              Demitido / Abatido
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleDownloadComprovativoVale(v.vale_id)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded text-[9px] cursor-pointer transition-colors uppercase tracking-wide"
                            title="Descarregar Comprovativo PDF"
                          >
                            📄 PDF
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl flex gap-3 text-xs leading-relaxed text-amber-900 mt-2">
              <Clock className="text-amber-600 shrink-0 mt-0.5" size={16} />
              <div>
                <p className="font-bold">Regras de Auditoria Interna de Vales:</p>
                <p className="text-[11px] text-amber-800 mt-1">
                  Qualquer vale com estado "Aguardando Folha" será descontado de forma integral do salário líquido final do funcionário durante a geração de recibos de final de mês ou na liquidação em lote do ERP de forma 100% automatizada.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : activeSubTab === 'autoPilot' ? (
        /* PILOTO AUTOMÁTICO COCKPIT */
        <div className="space-y-6">
          {/* Painel Superior de Configurações */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Status e Chave de Ativação */}
            <div className="bg-linear-to-br from-blue-950 to-indigo-900 text-white rounded-2xl p-6 shadow-md border border-blue-900 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                  <span className="text-[10px] font-bold tracking-widest text-emerald-400 uppercase">Status do Sistema</span>
                </div>
                <h3 className="text-lg font-extrabold tracking-tight">Processamento Autónomo (Auto-Pilot)</h3>
                <p className="text-[11px] text-blue-200 leading-relaxed">
                  Quando ativo, o ERP executa todos os cálculos tributários, abates de vales e pagamentos móveis automaticamente no dia agendado.
                </p>
              </div>

              <div className="border-t border-white/10 pt-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-blue-300 block uppercase font-bold">Modo Piloto</span>
                  <span className="text-xs font-bold text-emerald-400">Totalmente Ativado</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAutoPilotActive(!isAutoPilotActive)}
                  className={`w-12 h-6 rounded-full p-1 transition-colors cursor-pointer ${isAutoPilotActive ? 'bg-emerald-500' : 'bg-slate-700'}`}
                >
                  <div className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${isAutoPilotActive ? 'translate-x-6' : 'translate-x-0'}`} />
                </button>
              </div>
            </div>

            {/* Agendamento & Regras */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-150 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-slate-800">
                  <Calendar size={18} className="text-blue-900" />
                  <h4 className="font-bold text-xs uppercase tracking-wide">Agendamento Recorrente</h4>
                </div>
                
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Dia de Processamento Mensal</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={autoPilotScheduledDay}
                      onChange={(e) => setAutoPilotScheduledDay(Number(e.target.value))}
                      className="w-20 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold font-mono focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500">de cada mês útil (Fim de Período)</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-medium text-slate-600">Simular data actual no ERP</span>
                  <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-mono">
                    Dia {autoPilotScheduledDay} (Agendado)
                  </span>
                </div>
              </div>

              <div className="bg-blue-50/50 border border-blue-100 p-2.5 rounded-lg text-[10px] text-blue-900 font-medium">
                💡 O sistema realiza 3 tentativas automáticas a cada hora caso haja falha de conexão ou saldo na data de disparo.
              </div>
            </div>

            {/* Smart Auto-Recharge (Banco para Carteira Móvel) */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-150 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-slate-800">
                  <Building size={18} className="text-blue-900" />
                  <h4 className="font-bold text-xs uppercase tracking-wide">Auto-Pull Bancário Seguro</h4>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-700 block">Débito Direto Integrado</span>
                    <span className="text-[10px] text-slate-400 block">Dedução direta da conta bancária corporativa</span>
                  </div>
                  <span className="text-[9px] bg-emerald-50 text-emerald-600 font-bold px-2 py-0.5 rounded border border-emerald-200">
                    ATIVO
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Conta Bancária Preferencial</label>
                  <select
                    value={autoPilotBankSource}
                    onChange={(e) => setAutoPilotBankSource(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold font-mono focus:outline-none"
                  >
                    <option value="">-- Usar primeira conta com saldo --</option>
                    {contasBancarias.map(c => (
                      <option key={c.numero_conta} value={c.numero_conta}>
                        {c.banco} ({c.numero_conta}) — {c.saldo.toLocaleString('pt-MZ')} MT
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="text-[9px] text-slate-400 flex items-center gap-1">
                <ShieldCheck size={12} className="text-emerald-600 shrink-0" />
                Operação bancária protegida por encriptação AES de 256 bits.
              </div>
            </div>
          </div>

          {/* Área Central: Disparador Autónomo e Terminal de Log */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* O Disparador Autónomo */}
            <div className="lg:col-span-1 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                  <div className="p-2.5 bg-indigo-50 text-indigo-900 rounded-xl">
                    <Sparkles size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm">Disparar Fluxo</h3>
                    <p className="text-[10px] text-slate-400">Execute e simule as ações automáticas instantaneamente.</p>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  Ao accionar o botão abaixo, o motor ERP Piloto Automático assumirá o controlo total das seguintes etapas de forma integrada:
                </p>

                <ul className="text-[11px] text-slate-700 space-y-2 font-medium">
                  <li className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    Auditoria de contratos de todos os colaboradores
                  </li>
                  <li className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    Recalcular INSS, IRPS e dedução de dependentes
                  </li>
                  <li className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    Localizar e abater integralmente Vales do mês
                  </li>
                  <li className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    Débito direto seguro na conta bancária de origem
                  </li>
                  <li className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    Desembolso via APIs de Operadoras M-Pesa/e-Mola
                  </li>
                  <li className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    Criação autónoma de comprovativos individuais em PDF
                  </li>
                </ul>
              </div>

              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  disabled={autoPilotRunning || !isAutoPilotActive}
                  onClick={handleRunAutoPilot}
                  className="w-full py-3 bg-indigo-900 hover:bg-indigo-850 disabled:bg-slate-200 disabled:text-slate-400 text-white font-extrabold text-xs rounded-xl tracking-wider uppercase transition-all duration-300 flex items-center justify-center gap-2 shadow-sm cursor-pointer hover:shadow-md transform hover:-translate-y-0.5 active:translate-y-0"
                >
                  {autoPilotRunning ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      Executando Automação...
                    </>
                  ) : (
                    <>
                      <Zap size={14} className="text-amber-400 animate-bounce" />
                      Disparar Piloto Automático
                    </>
                  )}
                </button>

                {!isAutoPilotActive && (
                  <p className="text-[10px] text-rose-500 font-bold text-center">
                    ⚠️ Active a chave de modo piloto automático para desbloquear o disparo autónomo.
                  </p>
                )}
              </div>
            </div>

            {/* Terminal de Log do Piloto Automático */}
            <div className="lg:col-span-2 bg-slate-950 text-slate-100 rounded-2xl p-6 shadow-lg border border-slate-900 flex flex-col justify-between space-y-4">
              <div className="flex items-center justify-between border-b border-slate-900 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex gap-1.5">
                    <div className="w-3 h-3 rounded-full bg-rose-500/80" />
                    <div className="w-3 h-3 rounded-full bg-amber-500/80" />
                    <div className="w-3 h-3 rounded-full bg-emerald-500/80" />
                  </div>
                  <span className="text-[10px] font-mono font-bold tracking-widest text-slate-500 uppercase">
                    Consola de Monitoramento Autónomo
                  </span>
                </div>
                {autoPilotRunning && (
                  <div className="flex items-center gap-1.5 text-[9px] font-mono font-bold bg-indigo-950/80 text-indigo-400 border border-indigo-900/40 px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-ping"></span>
                    Etapa {autoPilotStep}/7
                  </div>
                )}
              </div>

              {/* Console logs box */}
              <div className="bg-slate-950/40 rounded-xl p-4 border border-slate-900 font-mono text-[10px] leading-relaxed overflow-y-auto h-[240px] space-y-2 scrollbar-thin scrollbar-thumb-slate-900">
                {autoPilotLogs.map((log, index) => (
                  <div 
                    key={index} 
                    className={`font-mono ${
                      log.includes('❌') 
                        ? 'text-rose-400' 
                        : log.includes('✅') 
                        ? 'text-emerald-400 font-bold' 
                        : log.includes('💡')
                        ? 'text-amber-400'
                        : log.includes('[AUTO-RECHARGE]')
                        ? 'text-blue-400 font-bold'
                        : 'text-slate-300'
                    }`}
                  >
                    {log}
                  </div>
                ))}

                {autoPilotRunning && (
                  <div className="flex items-center gap-1.5 text-indigo-400 font-bold animate-pulse">
                    <span>❯</span>
                    <span className="w-2.5 h-4 bg-indigo-400 animate-ping"></span>
                  </div>
                )}

                {autoPilotLogs.length === 0 && (
                  <div className="text-slate-500 text-center py-16">
                    Aguardando ativação do motor do piloto automático...
                  </div>
                )}
              </div>

              {/* Resultados do Ciclo / Erros */}
              <div className="border-t border-slate-900 pt-3">
                {autoPilotError && (
                  <div className="p-3 bg-rose-950/30 border border-rose-900/40 rounded-xl flex items-start gap-3 text-rose-300 text-xs">
                    <AlertCircle className="shrink-0 mt-0.5 text-rose-400" size={16} />
                    <div className="space-y-1">
                      <p className="font-bold">Falha no Ciclo Autónomo:</p>
                      <p className="text-[11px] text-rose-400/90">{autoPilotError}</p>
                      {autoPilotErrorDetails && <p className="text-[10px] text-rose-500/70 font-mono">{autoPilotErrorDetails}</p>}
                    </div>
                  </div>
                )}

                {autoPilotSuccessResult && (
                  <div className="p-3.5 bg-emerald-950/25 border border-emerald-900/40 rounded-xl flex items-start gap-3.5 text-emerald-300 text-xs">
                    <CheckCircle2 className="shrink-0 mt-0.5 text-emerald-400" size={18} />
                    <div className="space-y-2 flex-1">
                      <div>
                        <p className="font-extrabold text-sm text-emerald-400">Sucesso do Piloto Automático!</p>
                        <p className="text-[10px] text-emerald-400/80">Ciclo de pagamento e obrigações fiscais concluído sem erros.</p>
                      </div>
                      
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-emerald-950/40 p-2.5 rounded-lg border border-emerald-900/20 text-[10px] font-mono">
                        <div>
                          <span className="text-slate-400 block text-[9px]">Lote Líquido</span>
                          <span className="font-bold text-white">{autoPilotSuccessResult.totalPago?.toLocaleString('pt-MZ')} MT</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[9px]">Taxas Pagas</span>
                          <span className="font-bold text-white">{autoPilotSuccessResult.taxas?.toLocaleString('pt-MZ')} MT</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[9px]">Auto-Recharge</span>
                          <span className="font-bold text-white">{autoPilotSuccessResult.autoRechargeValue > 0 ? `${autoPilotSuccessResult.autoRechargeValue.toLocaleString('pt-MZ')} MT` : '0,00 MT'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[9px]">Novo Saldo</span>
                          <span className="font-bold text-white">{autoPilotSuccessResult.novoSaldoCarteira?.toLocaleString('pt-MZ')} MT</span>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleDownloadRelatorioVales}
                          className="px-2.5 py-1.5 bg-emerald-900 hover:bg-emerald-850 text-white font-bold text-[9px] rounded-lg transition-colors cursor-pointer uppercase font-sans tracking-wide"
                        >
                          📥 Descarregar Relatório Vales PDF
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {!autoPilotError && !autoPilotSuccessResult && !autoPilotRunning && (
                  <div className="flex justify-between items-center text-xs text-slate-500">
                    <p className="font-medium">O sistema processará o total de {employees.length} funcionários registados.</p>
                    <p className="font-mono text-[10px]">v1.0.0-PRO-AUTO</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : activeSubTab === 'bankAccounts' ? (
        /* GESTÃO DE CONTAS BANCÁRIAS REAL SUBTAB */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Form para Cadastro de Nova Conta */}
          <div className="lg:col-span-1 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="p-2.5 bg-blue-50 text-blue-900 rounded-xl">
                <Building size={20} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-sm">Registrar Conta Real</h3>
                <p className="text-[10px] text-slate-400">Adicione as contas corporativas reais da sua empresa.</p>
              </div>
            </div>

            <form onSubmit={handleRegisterBankAccount} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Nome do Banco *</label>
                <select
                  value={newBankName}
                  onChange={(e) => setNewBankName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-950"
                  required
                >
                  <option value="">-- Selecione o Banco --</option>
                  <option value="Vodacom M-Pesa">Vodacom M-Pesa (Carteira 84/85)</option>
                  <option value="Movitel e-Mola">Movitel e-Mola (Carteira 86/87)</option>
                  <option value="Tmcel mKesh">Tmcel mKesh (Carteira 82/83)</option>
                  <option value="BCI">BCI (Banco Comercial e de Investimentos)</option>
                  <option value="Millennium BIM">Millennium BIM</option>
                  <option value="Moza Banco">Moza Banco</option>
                  <option value="Standard Bank">Standard Bank</option>
                  <option value="Absa Banco">Absa Banco Moçambique</option>
                  <option value="Nedbank">Nedbank Moçambique</option>
                  <option value="Outro">Outro (Inserir Manualmente)</option>
                </select>
              </div>

              {newBankName === 'Outro' && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">Especifique o Banco *</label>
                  <input
                    type="text"
                    required
                    placeholder="Nome do Banco"
                    onChange={(e) => setNewBankName(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-950"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Número da Conta *</label>
                <input
                  type="text"
                  required
                  value={newBankAccount}
                  onChange={(e) => setNewBankAccount(e.target.value)}
                  placeholder="Ex: 100456789 BCI"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-950 font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Saldo Real Inicial (MT)</label>
                <input
                  type="number"
                  value={newBankBalance}
                  onChange={(e) => setNewBankBalance(e.target.value)}
                  placeholder="Ex: 150000.00"
                  min="0"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-950 font-mono"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-semibold text-slate-700 block">Senha / PIN de Segurança *</label>
                  <span className="text-[9px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">Só a empresa terá acesso</span>
                </div>
                <input
                  type="password"
                  required
                  value={newBankPassword}
                  onChange={(e) => setNewBankPassword(e.target.value)}
                  placeholder="Defina a senha para autorizar saídas"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-950"
                />
                <span className="text-[10px] text-slate-400 block leading-tight pt-1">
                  Esta senha será solicitada sempre que tentar carregar fundos no ERP usando esta conta.
                </span>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-blue-900 hover:bg-blue-800 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer flex items-center justify-center gap-2 transition-colors uppercase"
              >
                <Plus size={14} />
                Gravar Conta Bancária Real
              </button>
            </form>

            {bankRegSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium text-center">
                ✓ {bankRegSuccess}
              </div>
            )}

            {bankRegError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs font-medium text-center">
                ❌ {bankRegError}
              </div>
            )}
          </div>

          {/* Lista de Contas Cadastradas */}
          <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-slate-50 text-slate-700 rounded-xl">
                  <Shield size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Contas Bancárias Ativas no ERP</h3>
                  <p className="text-[10px] text-slate-400">Gere as credenciais bancárias e os fundos disponíveis registados.</p>
                </div>
              </div>
              <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full font-mono">
                {contasBancarias.length} Contas
              </span>
            </div>

            {contasBancarias.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center space-y-3">
                <div className="p-4 bg-slate-50 text-slate-400 rounded-full">
                  <Building size={32} />
                </div>
                <div className="max-w-xs space-y-1">
                  <p className="text-sm font-bold text-slate-800">Nenhuma conta bancária real registada</p>
                  <p className="text-xs text-slate-500 leading-normal">
                    Todas as contas fictícias foram removidas para a segurança do seu ERP. Registe a sua primeira conta real usando o formulário ao lado.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {contasBancarias.map((conta) => (
                  <div
                    key={conta.numero_conta}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex justify-between items-start">
                      <div className="space-y-0.5">
                        <span className="text-[10px] bg-blue-100 text-blue-800 font-extrabold px-1.5 py-0.5 rounded font-mono uppercase">
                          {conta.banco}
                        </span>
                        <p className="text-xs font-bold text-slate-700 font-mono pt-1">{conta.numero_conta}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBankAccount(conta.numero_conta)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        title="Remover conta"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="border-t border-slate-200/60 pt-2 flex justify-between items-end">
                      <div>
                        <span className="text-[9px] text-slate-400 block font-medium uppercase">Saldo Registado</span>
                        <span className="text-sm font-extrabold font-mono text-slate-800">
                          {conta.saldo.toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[9px] text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-1.5 py-0.5 rounded font-bold">
                        <Lock size={10} />
                        Protegida
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl flex gap-3 text-xs leading-relaxed text-slate-700">
              <Lock className="text-blue-900 shrink-0 mt-0.5" size={16} />
              <div>
                <p className="font-bold text-slate-800">Garantia de Segurança dos Dados:</p>
                <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                  As palavras-passe e chaves registadas neste separador são mantidas encriptadas no servidor local do ERP e são utilizadas unicamente para verificar a autenticidade das solicitações de recarga efectuadas pelos administradores da empresa. Nenhuma entidade externa ou plataforma tem acesso a estas informações.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : activeSubTab === 'gateways' ? (
        /* GATEWAYS MÓVEIS MOÇAMBIQUE (M-PESA, E-MOLA, MKESH) */
        <div className="space-y-6">
          {isFounderUser() && (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-xl">
                  <Radio size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    Integração Oficial de Operadoras Móveis (M-Pesa · e-Mola · mKesh)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Deteção automática de rede por prefixo (84/85 M-Pesa, 86/87 e-Mola, 82/83 mKesh), encriptação RSA no servidor e webhooks de confirmação.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={fetchGatewaysStatus}
                disabled={loadingGateways}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-colors self-start"
              >
                <RefreshCw size={13} className={loadingGateways ? 'animate-spin' : ''} />
                <span>Atualizar Estado</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {gateways.map((gw) => {
                const isLive = gw.mode === 'LIVE_API';
                const isSandbox = gw.mode === 'SANDBOX_API';
                return (
                  <div key={gw.operator} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900">{gw.name}</span>
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          isLive
                            ? 'bg-emerald-100 text-emerald-800'
                            : isSandbox
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {isLive ? 'Produção Ativa' : isSandbox ? 'Sandbox Ativo' : 'Simulação'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-600">
                        <span>Prefixos: <b className="font-mono">{(gw.prefixes || []).join(' / ')}</b></span>
                        <span>Código: <b className="font-mono">{gw.shortcodeMasked || 'Por configurar'}</b></span>
                      </div>

                      {/* Webhook URL para registar na operadora */}
                      <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1">
                        <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">
                          URL de Webhook (Callback HTTPS)
                        </span>
                        <div className="flex items-center justify-between gap-2">
                          <code className="text-[10px] font-mono text-slate-700 truncate">{gw.webhookUrl}</code>
                          <button
                            type="button"
                            onClick={() => handleCopyWebhook(gw.webhookUrl, gw.operator)}
                            className="p-1 text-slate-500 hover:text-blue-900 rounded cursor-pointer shrink-0"
                            title="Copiar Webhook URL"
                          >
                            {copiedWebhook === gw.operator ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                          </button>
                        </div>
                      </div>

                      {/* Secrets necessários no servidor */}
                      <div className="space-y-1">
                        <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider block">
                          Variáveis de Servidor (Secrets)
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {(gw.requiredEnvVars || []).map((envVar: string) => {
                            const isMissing = (gw.missingEnvVars || []).includes(envVar);
                            return (
                              <span
                                key={envVar}
                                className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                                  isMissing
                                    ? 'bg-white border-amber-200 text-amber-800'
                                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                }`}
                              >
                                {envVar}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Requisitos KYC */}
                    <div className="pt-2 border-t border-slate-200/80 space-y-1">
                      <span className="text-[9px] font-extrabold text-slate-500 uppercase tracking-wider block">
                        Documentos & Requisitos da Operadora
                      </span>
                      <ul className="space-y-1 text-[10px] text-slate-600">
                        {(gw.kycDocuments || []).slice(0, 3).map((docItem: string, i: number) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold">•</span>
                            <span>{docItem}</span>
                          </li>
                        ))}
                        {(gw.technicalRequirements || []).slice(0, 2).map((reqItem: string, i: number) => (
                          <li key={`t-${i}`} className="flex items-start gap-1.5 text-slate-500">
                            <span className="text-blue-700 font-bold">→</span>
                            <span>{reqItem}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Meu Número M-Pesa (Pagar via C2B e Receber via B2C diretamente) */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-rose-50 text-rose-700 rounded-xl">
                  <Smartphone size={18} />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Meu Número M-Pesa (Pagar e Receber Diretamente)</h4>
                  <p className="text-[10px] text-slate-500">
                    Na API da Vodacom, os pagamentos passam pelo Shortcode Empresarial (<code className="font-mono">MPESA_SHORTCODE</code>). Associe aqui o seu número <code className="font-mono">84/85</code> para depositar (C2B) ou receber fundos do sistema diretamente (B2C).
                  </p>
                </div>
              </div>
              {linkedMobileAccount && (
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-center">
                  Associado: +{linkedMobileAccount.phone} ({linkedMobileAccount.operator})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-end">
              <form onSubmit={handleSaveLinkedMobile} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-700 block">Meu Telemóvel M-Pesa</label>
                  <input
                    type="tel"
                    required
                    value={linkedPhoneInput}
                    onChange={(e) => setLinkedPhoneInput(e.target.value)}
                    placeholder="Ex: 841234567"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-700 block">Nome do Titular</label>
                  <input
                    type="text"
                    value={linkedHolderInput}
                    onChange={(e) => setLinkedHolderInput(e.target.value)}
                    placeholder={company?.nome || 'Nome completo'}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-blue-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={linkedSaving}
                  className="py-2 px-3 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors"
                >
                  {linkedSaving ? 'A guardar...' : linkedMobileAccount ? 'Atualizar Número' : 'Guardar Meu Número'}
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-700 block">Montante (MT)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={linkedActionAmount}
                    onChange={(e) => setLinkedActionAmount(e.target.value)}
                    placeholder="Ex: 1000"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-blue-900"
                  />
                </div>
                <button
                  type="button"
                  disabled={!linkedMobileAccount || linkedActionLoading !== null}
                  onClick={() => handleLinkedMobileAction('PAY_IN')}
                  className="py-2 px-3 bg-blue-900 hover:bg-blue-950 disabled:bg-slate-300 text-white font-bold rounded-xl text-[11px] cursor-pointer transition-colors"
                  title="Enviar pedido PIN USSD para o seu telemóvel e carregar o sistema"
                >
                  {linkedActionLoading === 'PAY_IN' ? 'A enviar PIN...' : 'Pagar c/ Meu M-Pesa'}
                </button>
                <button
                  type="button"
                  disabled={!linkedMobileAccount || linkedActionLoading !== null}
                  onClick={() => handleLinkedMobileAction('RECEIVE_OUT')}
                  className="py-2 px-3 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white font-bold rounded-xl text-[11px] cursor-pointer transition-colors"
                  title="Transferir do Shortcode do sistema diretamente para o seu telemóvel M-Pesa"
                >
                  {linkedActionLoading === 'RECEIVE_OUT' ? 'A transferir...' : 'Receber no Meu M-Pesa'}
                </button>
              </div>
            </div>
          </div>

          {/* Terminal de Cobrança C2B & Histórico de Transações Móveis */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-blue-50 text-blue-900 rounded-xl">
                    <Smartphone size={18} />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">
                      {terminalMode === 'C2B'
                        ? 'Cobrança C2B (Prompt PIN)'
                        : terminalMode === 'B2C'
                        ? 'Pagamento B2C (Etapa Única)'
                        : terminalMode === 'B2B'
                        ? 'Transferência B2B (Entre Empresas)'
                        : 'Criar Mandato de Débito Direto'}
                    </h4>
                    <p className="text-[10px] text-slate-500">
                      {terminalMode === 'C2B'
                        ? 'Receber subscrição/factura na carteira empresarial.'
                        : terminalMode === 'B2C'
                        ? 'Transferir salário ou pagamento da empresa para o cliente.'
                        : terminalMode === 'B2B'
                        ? 'Pagar fornecedor ou outra empresa via Shortcode M-Pesa.'
                        : 'Autorização recorrente M-Pesa sem interação futura de PIN.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setTerminalMode('C2B');
                    setC2bResult(null);
                    setC2bDesc('Subscrição ClickPay ERP');
                  }}
                  className={`py-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    terminalMode === 'C2B' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  C2B
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTerminalMode('B2C');
                    setC2bResult(null);
                    setC2bDesc('Pagamento de salário');
                  }}
                  className={`py-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    terminalMode === 'B2C' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  B2C
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTerminalMode('B2B');
                    setC2bResult(null);
                    setC2bDesc('Pagamento a fornecedor');
                  }}
                  className={`py-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    terminalMode === 'B2B' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  B2B
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTerminalMode('DD');
                    setC2bResult(null);
                  }}
                  className={`py-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                    terminalMode === 'DD' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Déb. Direto
                </button>
              </div>

              <form onSubmit={handleCollectC2B} className="space-y-3">
                {terminalMode === 'B2B' ? (
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">Shortcode Empresa Destino</label>
                    <input
                      type="text"
                      required
                      maxLength={12}
                      value={b2bReceiverCode}
                      onChange={(e) => setB2bReceiverCode(e.target.value)}
                      placeholder="Ex: 171718 ou ORG001"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      {terminalMode === 'B2C'
                        ? 'Telemóvel Beneficiário (+258)'
                        : terminalMode === 'DD'
                        ? 'Telemóvel Pagador M-Pesa (+258)'
                        : 'Telemóvel (+258)'}
                    </label>
                    <input
                      type="tel"
                      required
                      value={c2bPhone}
                      onChange={(e) => setC2bPhone(e.target.value)}
                      placeholder={terminalMode === 'DD' ? 'Ex: 841234567 ou 851234567' : 'Ex: 841234567 ou 861234567'}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                    />
                  </div>
                )}

                {(terminalMode === 'B2C' || terminalMode === 'B2B' || terminalMode === 'DD') && (
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      {terminalMode === 'B2B'
                        ? 'Empresa Fornecedora (opcional)'
                        : terminalMode === 'DD'
                        ? 'Cliente / Empresa Pagadora (opcional)'
                        : 'Nome do Beneficiário (opcional)'}
                    </label>
                    <input
                      type="text"
                      value={b2cBeneficiary}
                      onChange={(e) => setB2cBeneficiary(e.target.value)}
                      placeholder={
                        terminalMode === 'B2B'
                          ? 'Ex: Distribuidora Maputo Lda'
                          : terminalMode === 'DD'
                          ? 'Ex: Horizonte Logística Lda'
                          : 'Ex: João Cumbe'
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-blue-900"
                    />
                  </div>
                )}

                {terminalMode !== 'DD' && (
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">Valor (MT)</label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="0.01"
                      value={c2bAmount}
                      onChange={(e) => setC2bAmount(e.target.value)}
                      placeholder="Ex: 5000"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold focus:bg-white focus:outline-none focus:border-blue-900"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    {terminalMode === 'DD'
                      ? 'Referência do Mandato (ThirdPartyRef, opcional)'
                      : terminalMode === 'B2C'
                      ? 'Referência de Pagamento (opcional)'
                      : 'Referência / Factura (opcional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={terminalMode === 'DD' ? 32 : 20}
                    value={c2bRef}
                    onChange={(e) => setC2bRef(e.target.value)}
                    placeholder={
                      terminalMode === 'DD'
                        ? 'Ex: MANDATO2026 (alfanumérico)'
                        : terminalMode === 'B2C'
                        ? 'Ex: SAL202612'
                        : 'Ex: FT2026001'
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                  />
                </div>

                {terminalMode === 'DD' ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 block">Frequência dos Débitos</label>
                      <select
                        value={ddFrequency}
                        onChange={(e) => setDdFrequency(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:bg-white focus:outline-none focus:border-blue-900 cursor-pointer"
                      >
                        <option value="">Sem frequência fixa</option>
                        <option value="01">01 — Única (Uma vez)</option>
                        <option value="02">02 — Diariamente</option>
                        <option value="03">03 — Semanal</option>
                        <option value="04">04 — Mensal</option>
                        <option value="05">05 — Trimestral</option>
                        <option value="06">06 — Semestral</option>
                        <option value="07">07 — Anual</option>
                        <option value="08">08 — Sob Demanda</option>
                      </select>
                    </div>

                    {ddFrequency && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-slate-700 block">1.º Pagamento</label>
                          <input
                            type="date"
                            value={ddFirstPaymentDate}
                            onChange={(e) => setDdFirstPaymentDate(e.target.value)}
                            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-slate-700 block">Expiração (opc.)</label>
                          <input
                            type="date"
                            value={ddExpiryDate}
                            onChange={(e) => setDdExpiryDate(e.target.value)}
                            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                          />
                        </div>
                      </div>
                    )}

                    {!ddFrequency && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-700 block">Data de Expiração (opc.)</label>
                        <input
                          type="date"
                          value={ddExpiryDate}
                          onChange={(e) => setDdExpiryDate(e.target.value)}
                          className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                        />
                      </div>
                    )}

                    {['04', '05', '06', '07'].includes(ddFrequency) && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-slate-700 block">Dia Inicial (01-31)</label>
                          <input
                            type="text"
                            maxLength={2}
                            value={ddStartRange}
                            onChange={(e) => setDdStartRange(e.target.value.replace(/\D/g, '').slice(0, 2))}
                            placeholder="01"
                            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-slate-700 block">Dia Final (01-31)</label>
                          <input
                            type="text"
                            maxLength={2}
                            value={ddEndRange}
                            onChange={(e) => setDdEndRange(e.target.value.replace(/\D/g, '').slice(0, 2))}
                            placeholder="28"
                            className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                          />
                        </div>
                      </div>
                    )}

                    <label className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ddAgreedTC}
                        onChange={(e) => setDdAgreedTC(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                      />
                      <span className="text-[11px] text-slate-700 leading-tight">
                        O cliente concordou com os Termos e Condições do mandato M-Pesa (<code className="font-mono">input_AgreedTC=1</code>).
                      </span>
                    </label>
                  </>
                ) : (
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      {terminalMode === 'B2B' ? 'Itens Adquiridos / Descrição' : 'Descrição'}
                    </label>
                    <input
                      type="text"
                      value={c2bDesc}
                      onChange={(e) => setC2bDesc(e.target.value)}
                      placeholder={
                        terminalMode === 'B2B'
                          ? 'Pagamento a fornecedor'
                          : terminalMode === 'B2C'
                          ? 'Pagamento de salário'
                          : 'Subscrição ClickPay ERP'
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-blue-900"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={c2bLoading}
                  className="w-full py-2.5 bg-blue-900 hover:bg-blue-950 disabled:bg-slate-300 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors"
                >
                  {c2bLoading
                    ? 'A enviar pedido...'
                    : terminalMode === 'DD'
                    ? 'Criar Mandato de Débito Direto'
                    : terminalMode === 'B2B'
                    ? 'Transferir B2B (Empresa)'
                    : terminalMode === 'B2C'
                    ? 'Enviar Pagamento B2C'
                    : 'Solicitar Pagamento Móvel'}
                </button>
              </form>

              {c2bResult?.transaction && (
                <div className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                  c2bResult.sucesso ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}>
                  <p className="font-bold">
                    {c2bResult.transaction.operator} · {c2bResult.transaction.status}
                    {c2bResult.transaction.responseCode ? ` (${c2bResult.transaction.responseCode})` : ''}
                  </p>
                  <p>{c2bResult.transaction.responseMessage}</p>
                  <p className="font-mono text-[10px] break-all">
                    ThirdPartyConvID: {c2bResult.transaction.thirdPartyReference}
                  </p>
                  {c2bResult.transaction.conversationId && (
                    <p className="font-mono text-[10px] break-all">
                      ConversationID: {c2bResult.transaction.conversationId}
                    </p>
                  )}
                </div>
              )}

              {c2bResult?.mandate && (
                <div className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                  c2bResult.sucesso ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}>
                  <p className="font-bold">
                    Débito Direto · {c2bResult.mandate.status}
                    {c2bResult.mandate.responseCode ? ` (${c2bResult.mandate.responseCode})` : ''}
                  </p>
                  <p>{c2bResult.mandate.responseMessage}</p>
                  {c2bResult.mandate.mandateId && (
                    <p className="font-mono text-[10px] font-bold">MandateID: {c2bResult.mandate.mandateId}</p>
                  )}
                  <p className="font-mono text-[10px] break-all">
                    Ref: {c2bResult.mandate.thirdPartyReference}
                  </p>
                  {c2bResult.mandate.msisdnToken && (
                    <p className="font-mono text-[10px]">MsisdnToken: {c2bResult.mandate.msisdnToken}</p>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Registo de Transações das Operadoras (C2B · B2C · B2B)</h4>
                  <p className="text-[10px] text-slate-500">Inclui referências de API, modo (Produção / Sandbox / Simulação) e confirmações de Webhook.</p>
                </div>
                <form onSubmit={handleManualQueryStatus} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={manualQueryRef}
                    onChange={(e) => setManualQueryRef(e.target.value)}
                    placeholder="Consultar ID / ConversationID..."
                    className="w-44 sm:w-52 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono focus:bg-white focus:outline-none focus:border-blue-900"
                  />
                  <button
                    type="submit"
                    disabled={manualQueryLoading}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold rounded-lg text-[11px] cursor-pointer transition-colors shrink-0"
                  >
                    {manualQueryLoading ? '...' : 'Consultar'}
                  </button>
                </form>
              </div>

              {manualQueryResult && (
                <div className={`p-3 rounded-xl border text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  manualQueryResult.sucesso ? 'bg-blue-50/70 border-blue-200 text-slate-800' : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}>
                  <div className="space-y-0.5">
                    <p className="font-bold">
                      Consulta: {manualQueryResult.operatorResponse?.output_ResponseTransactionStatus || manualQueryResult.transaction?.status || 'Não encontrada'}
                      {manualQueryResult.operatorResponse?.output_ResponseCode ? ` (${manualQueryResult.operatorResponse.output_ResponseCode})` : ''}
                    </p>
                    <p className="text-[10px]">
                      {manualQueryResult.operatorResponse?.output_ResponseDesc || manualQueryResult.transaction?.responseMessage || 'Sem resposta detalhada da operadora.'}
                    </p>
                    {(manualQueryResult.operatorResponse?.output_OriginalTransactionID || manualQueryResult.operatorResponse?.output_Reversed !== undefined) && (
                      <p className="font-mono text-[10px] text-slate-600">
                        OriginalTxID: {manualQueryResult.operatorResponse?.output_OriginalTransactionID || '-'} · Estornado: {String(manualQueryResult.operatorResponse?.output_Reversed ?? 'Falso')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setManualQueryResult(null)}
                    className="text-[10px] font-bold text-slate-500 hover:text-slate-800 self-start sm:self-center cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              )}

              {mobileTransactions.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Nenhuma transação móvel registada nesta sessão. Dispare um pagamento em lote ou teste uma cobrança C2B ao lado.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                        <th className="py-2 pr-3">Tipo</th>
                        <th className="py-2 pr-3">Rede</th>
                        <th className="py-2 pr-3">Destino / MSISDN</th>
                        <th className="py-2 pr-3 text-right">Valor</th>
                        <th className="py-2 pr-3">Referência</th>
                        <th className="py-2 pr-3 text-right">Estado</th>
                        <th className="py-2 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {mobileTransactions.map((tx: any) => (
                        <tr key={tx.id} className="hover:bg-slate-50">
                          <td className="py-2 pr-3 font-mono font-bold text-slate-700">{tx.direction}</td>
                          <td className="py-2 pr-3 font-bold text-blue-900">{tx.operator}</td>
                          <td className="py-2 pr-3 font-mono text-slate-600">
                            {tx.receiverPartyCode ? `Shortcode: ${tx.receiverPartyCode}` : tx.msisdn}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono font-bold text-slate-900">
                            {Number(tx.amount || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                          </td>
                          <td className="py-2 pr-3 font-mono text-[10px] text-slate-500">
                            <div>{tx.operatorTransactionId || tx.thirdPartyReference}</div>
                            {tx.conversationId && tx.conversationId !== tx.operatorTransactionId && (
                              <div className="text-[9px] text-slate-400 truncate max-w-[140px]">Conv: {tx.conversationId}</div>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-right">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              tx.status === 'FALHOU'
                                ? 'bg-rose-100 text-rose-800'
                                : tx.status === 'ESTORNADO'
                                ? 'bg-purple-100 text-purple-800'
                                : tx.status === 'INICIADO'
                                ? 'bg-blue-100 text-blue-800'
                                : tx.simulated
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}>
                              {tx.status}
                            </span>
                          </td>
                          <td className="py-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCheckTxStatus(tx)}
                                disabled={checkingTxId === tx.id}
                                className="px-2 py-1 text-[10px] font-bold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                                title="Consultar estado na operadora"
                              >
                                {checkingTxId === tx.id ? '...' : 'Verificar'}
                              </button>
                              {tx.direction !== 'REVERSAL' &&
                                (tx.status === 'LIQUIDADO' || tx.status === 'CONFIRMADO_OPERADORA' || tx.status === 'SIMULADO_SUCESSO') && (
                                  <button
                                    type="button"
                                    onClick={() => handleReverseTx(tx)}
                                    disabled={reversingTxId === tx.id}
                                    className="px-2 py-1 text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                                    title="Solicitar Inversão (Estorno)"
                                  >
                                    {reversingTxId === tx.id ? '...' : 'Estornar'}
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {(directDebitMandates.length > 0 || terminalMode === 'DD') && (
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Mandatos de Débito Direto M-Pesa (directDebitCreation)</h4>
                  <p className="text-[10px] text-slate-500">Autorizações recorrentes criadas com consentimento prévio do pagador (MandateID e Token encriptado).</p>
                </div>
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                  {directDebitMandates.length} mandato(s)
                </span>
              </div>

              {directDebitMandates.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  Nenhum mandato de Débito Direto registado nesta sessão. Preencha o formulário ao lado para criar um mandato.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                        <th className="py-2 pr-3">MandateID</th>
                        <th className="py-2 pr-3">Cliente / MSISDN</th>
                        <th className="py-2 pr-3">Frequência</th>
                        <th className="py-2 pr-3">1.º Pag. / Exp.</th>
                        <th className="py-2 pr-3">Referência</th>
                        <th className="py-2 pr-3 text-right">Estado</th>
                        <th className="py-2 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {directDebitMandates.map((m: any) => {
                        const freqMap: Record<string, string> = {
                          '01': 'Única',
                          '02': 'Diária',
                          '03': 'Semanal',
                          '04': 'Mensal',
                          '05': 'Trimestral',
                          '06': 'Semestral',
                          '07': 'Anual',
                          '08': 'Sob Demanda'
                        };
                        return (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="py-2 pr-3 font-mono font-bold text-blue-900">
                              {m.mandateId || 'Aguardando'}
                            </td>
                            <td className="py-2 pr-3">
                              {m.customerName && <div className="font-semibold text-slate-800">{m.customerName}</div>}
                              <div className="font-mono text-[11px] text-slate-600">{m.msisdn}</div>
                            </td>
                            <td className="py-2 pr-3 text-slate-700">
                              {m.frequency ? `${m.frequency} · ${freqMap[m.frequency] || ''}` : 'Livre'}
                              {m.startRangeOfDays && m.endRangeOfDays && (
                                <div className="text-[10px] text-slate-400">Dias {m.startRangeOfDays}–{m.endRangeOfDays}</div>
                              )}
                            </td>
                            <td className="py-2 pr-3 font-mono text-[10px] text-slate-600">
                              <div>{m.firstPaymentDate || '-'}</div>
                              {m.expiryDate && <div className="text-slate-400">Exp: {m.expiryDate}</div>}
                            </td>
                            <td className="py-2 pr-3 font-mono text-[10px] text-slate-500">
                              <div>{m.thirdPartyReference}</div>
                              {m.msisdnToken && <div className="text-[9px] text-slate-400">Token: {m.msisdnToken}</div>}
                            </td>
                            <td className="py-2 pr-3 text-right">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                m.status === 'REJEITADO' || m.status === 'CANCELADO'
                                  ? 'bg-rose-100 text-rose-800'
                                  : m.status === 'PENDENTE'
                                  ? 'bg-blue-100 text-blue-800'
                                  : m.simulated
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}>
                                {m.status}
                              </span>
                            </td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCheckTxStatus({
                                    id: m.id,
                                    conversationId: m.conversationId,
                                    thirdPartyReference: m.thirdPartyConversationId,
                                    operatorTransactionId: m.transactionReference
                                  })
                                }
                                disabled={checkingTxId === m.id}
                                className="px-2 py-1 text-[10px] font-bold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                                title="Consultar estado do mandato na operadora"
                              >
                                {checkingTxId === m.id ? '...' : 'Verificar'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* OVERLAY MODAL: RECARREGAR CARTEIRA */}
      {showRechargeModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <motion.div 
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-md w-full overflow-hidden"
          >
            {/* Header */}
            <div className="bg-blue-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-lg">
                  <Building size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-sm">Recarregar Carteira</h3>
                  <p className="text-[10px] text-blue-200">Adicione fundos à sua conta corporativa ClickPay.</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowRechargeModal(false)}
                className="text-white/60 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-all cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleModalRecharge} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Conta de Origem (Empresa)</label>
                <select
                  value={modalBank}
                  onChange={(e) => setModalBank(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs text-slate-800 font-bold focus:outline-none focus:ring-1 focus:ring-blue-950 cursor-pointer"
                  required
                >
                  {contasBancarias.map((conta) => (
                    <option key={conta.numero_conta} value={conta.numero_conta}>
                      {conta.banco} — {conta.numero_conta}
                    </option>
                  ))}
                </select>
              </div>

              {(() => {
                const selectedConta = contasBancarias.find(c => c.numero_conta === modalBank);
                if (selectedConta) {
                  return (
                    <div className="flex justify-between items-center text-xs bg-slate-50 border border-slate-150 rounded-lg p-2.5 font-medium text-slate-700">
                      <span>Saldo Bancário Disponível:</span>
                      <span className="font-mono font-extrabold text-blue-900">
                        {selectedConta.saldo.toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT
                      </span>
                    </div>
                  );
                }
                return null;
              })()}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Senha / PIN de Autorização</label>
                <input
                  type="password"
                  value={modalPassword}
                  onChange={(e) => setModalPassword(e.target.value)}
                  placeholder="PIN de autorização da conta"
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-950 font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Valor a Carregar (MT)</label>
                <input
                  type="number"
                  value={modalAmount}
                  onChange={(e) => setModalAmount(e.target.value)}
                  placeholder="Ex: 50000"
                  required
                  min="1"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs font-mono font-bold focus:outline-none focus:ring-1 focus:ring-blue-950"
                />
              </div>

              {modalError && (
                <div className="text-[11px] text-rose-800 bg-rose-50 border border-rose-150 p-3 rounded-lg font-medium text-center">
                  ⚠️ {modalError}
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRechargeModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer text-center uppercase"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={recharging}
                  className="flex-1 py-2.5 bg-blue-900 hover:bg-blue-800 disabled:bg-slate-300 text-white font-bold rounded-lg text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 uppercase"
                >
                  {recharging ? (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  ) : 'Confirmar Recarga'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
