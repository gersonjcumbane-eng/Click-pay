/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Building2, 
  Settings2, 
  Percent, 
  Save, 
  CheckCircle2, 
  Coins,
  MapPin,
  FileText,
  Upload,
  Globe,
  Mail,
  Phone,
  Receipt,
  Image as ImageIcon,
  Cloud,
  Download,
  RefreshCw,
  FileSpreadsheet,
  Database,
  Trash2,
  AlertTriangle,
  Lock,
  KeyRound,
  QrCode
} from 'lucide-react';
import { CompanyData, ConfigFiscal, EscalaoFiscalMoz } from '../types';
import { resolveActiveIrpsMatrix } from '../db_tax';
import { useToast } from '../context/ToastContext';
import EnvironmentMasking from './EnvironmentMasking';
import SystemQrModal from './SystemQrModal';
import { auth, db, doc, setDoc, collection, onSnapshot, query, limit } from '../lib/firebase';
import { scanFileForMalware } from '../lib/security';
import { getAuthHeaders, syncActiveFirebaseToken, isFounderUser } from '../lib/authSession';
import { getCompanyInitials, isRenderableLogoUrl, normalizeLogoToPngDataUrl } from '../lib/logoUtils';

interface CorporateSettingsProps {
  company: CompanyData;
  config: ConfigFiscal;
  onSave: (config: ConfigFiscal, company: CompanyData) => Promise<boolean>;
  onReset?: () => Promise<void>;
  onResetCosts?: () => Promise<void>;
  userRole?: string | null;
  availableCompanies?: any[];
  onSwitchCompany?: (companyId: string) => Promise<void>;
  onNavigateTab?: (tab: string) => void;
}

export default function CorporateSettings({
  company,
  config,
  onSave,
  onReset,
  onResetCosts,
  userRole: propUserRole,
  availableCompanies,
  onSwitchCompany,
  onNavigateTab
}: CorporateSettingsProps) {
  const { showSuccess, showError, showInfo } = useToast();
  const localUserRole = localStorage.getItem('paytek_role');
  const userRole = propUserRole || localUserRole;
  const isSuperAdmin = isFounderUser(userRole);
  const isClient = !isSuperAdmin;
  const [qrModalOpen, setQrModalOpen] = useState(false);

  // Company state
  const [nome, setNome] = useState(company.nome || "Sua Empresa Lda");
  const [pais, setPais] = useState(company.pais || "Moçambique");
  const [provincia, setProvincia] = useState(company.provincia || "Maputo Cidade");
  const [distrito, setDistrito] = useState(company.distrito || "Maputo Cidade");
  const [regimeIva, setRegimeIva] = useState(company.regime_iva || "IVA Normal");
  const [sectorNegocio, setSectorNegocio] = useState(company.sector_negocio || "Comércio & Retalho");
  const [tamanhoEmpresa, setTamanhoEmpresa] = useState(company.tamanho_empresa || "Microempresa (1-5 Colaboradores)");
  const [regimeFiscalPme, setRegimeFiscalPme] = useState(company.regime_fiscal_pme || "ISPC (Imposto Simplificado 3%)");
  const [nuel, setNuel] = useState(company.nuel || "");
  const [nuit, setNuit] = useState(company.nuit || "400111222");
  const [email, setEmail] = useState(company.email || "click@payrolltech.co.mz");
  const [telefone, setTelefone] = useState(company.telefone || "+258 84 201 4173 / +258 86 139 0061");
  const [logo, setLogo] = useState(company.logo || "");

  useEffect(() => {
    setNome(company.nome || "");
    setPais(company.pais || "Moçambique");
    setProvincia(company.provincia || "Maputo Cidade");
    setDistrito(company.distrito || "Maputo Cidade");
    setRegimeIva(company.regime_iva || "IVA Normal");
    setSectorNegocio(company.sector_negocio || "Comércio & Retalho");
    setTamanhoEmpresa(company.tamanho_empresa || "Microempresa (1-5 Colaboradores)");
    setRegimeFiscalPme(company.regime_fiscal_pme || "ISPC (Imposto Simplificado 3%)");
    setNuel(company.nuel || "");
    setNuit(company.nuit || "");
    setEmail(company.email || "");
    setTelefone(company.telefone || "");
    setLogo(company.logo || "");
  }, [
    company.nome,
    company.pais,
    company.provincia,
    company.distrito,
    company.regime_iva,
    company.sector_negocio,
    company.tamanho_empresa,
    company.regime_fiscal_pme,
    company.nuel,
    company.nuit,
    company.email,
    company.telefone,
    company.logo
  ]);

  // Tax state
  const [taxaInssTrabalhador, setTaxaInssTrabalhador] = useState(config.taxa_inss_trabalhador);
  const [taxaInssEntidade, setTaxaInssEntidade] = useState(config.taxa_inss_entidade);
  const [valorIpaMensal, setValorIpaMensal] = useState(config.valor_ipa_mensal);

  // Formulas state
  const [divisorDiasFaltas, setDivisorDiasFaltas] = useState(config.divisor_dias_faltas || 30);
  const [formulaFaltasModelo, setFormulaFaltasModelo] = useState(config.formula_faltas_modelo || "(Salário Base / Divisor) * Dias de Faltas");
  const [formulaIrpsModelo, setFormulaIrpsModelo] = useState(config.formula_irps_modelo || "Valor Fixo + (Salário Bruto Ajustado - Limite Mínimo) * Taxa - Dedução por Dependente");
  const [escaloesIrps, setEscaloesIrps] = useState<EscalaoFiscalMoz[]>(() => {
    return JSON.parse(JSON.stringify(resolveActiveIrpsMatrix(config.escaloes_irps)));
  });

  const [savingPerfil, setSavingPerfil] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [showPerfilSuccess, setShowPerfilSuccess] = useState(false);
  const [showConfigSuccess, setShowConfigSuccess] = useState(false);

  // Backup States
  const [backups, setBackups] = useState<any[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [triggeringBackup, setTriggeringBackup] = useState(false);
  const [backupStep, setBackupStep] = useState('');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const loadBackupHistory = async () => {
    if (!isSuperAdmin) return;
    setLoadingBackups(true);
    try {
      const res = await fetch('/api/backup/history', { headers: getAuthHeaders() });
      const data = await res.json();
      if (Array.isArray(data)) {
        setBackups(data);
      }
    } catch (err) {
      console.error('Erro ao carregar histórico de backups:', err);
    } finally {
      setLoadingBackups(false);
    }
  };

  React.useEffect(() => {
    if (!isSuperAdmin) return;
    loadBackupHistory();
    let unsubSnap: (() => void) | undefined;

    const detachSnap = () => {
      if (unsubSnap) {
        unsubSnap();
        unsubSnap = undefined;
      }
    };

    const unsubAuth = auth.onAuthStateChanged((user) => {
      detachSnap();
      const fbEmail = String(user?.email || '').toLowerCase().trim();
      if (!user || !user.emailVerified || fbEmail !== 'gersonjcumbane@gmail.com') {
        return;
      }
      try {
        unsubSnap = onSnapshot(query(collection(db, 'backups'), limit(100)), (snap) => {
          const fbBackups: any[] = [];
          snap.forEach((docSnap) => {
            fbBackups.push({ id: docSnap.id, ...docSnap.data() });
          });
          if (fbBackups.length > 0) {
            setBackups((prev) => {
              const merged = [...prev];
              fbBackups.forEach((fbBkp) => {
                if (!merged.some((m) => m.id === fbBkp.id)) {
                  merged.unshift(fbBkp);
                }
              });
              return merged;
            });
          }
        }, () => {
          // ignore permission errors on listener teardown
        });
      } catch {
        // ignore listener setup error
      }
    });

    return () => {
      unsubAuth();
      detachSnap();
    };
  }, [company.nuit, isSuperAdmin]);

  const handleTriggerBackup = async () => {
    setTriggeringBackup(true);
    setBackupStep('A ligar à nuvem ClickPay com encriptação SSL...');
    await new Promise(resolve => setTimeout(resolve, 600));
    setBackupStep('A ler tabelas de colaboradores, contratos, senhas e remunerações...');
    await new Promise(resolve => setTimeout(resolve, 600));
    setBackupStep('A sincronizar cópia de segurança em tempo real na nuvem...');
    await new Promise(resolve => setTimeout(resolve, 500));

    try {
      const res = await fetch('/api/backup/trigger', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ tipo: 'Manual (ClickPay Cloud Sync)' })
      });
      const data = await res.json();
      if (data.success) {
        if (data.backup) {
          try {
            await setDoc(doc(db, 'backups', data.backup.id), {
              id: data.backup.id,
              empresaId: data.backup.empresaId,
              empresaNome: data.backup.empresaNome,
              timestamp: data.backup.timestamp,
              tipo: data.backup.tipo,
              quantidadeColaboradores: data.backup.quantidadeColaboradores,
              quantidadeLancamentos: data.backup.quantidadeLancamentos,
              tamanhoKb: data.backup.tamanhoKb,
              syncedWithFirebase: true,
              createdAt: new Date().toISOString()
            }, { merge: true });
          } catch (fbErr) {
            console.warn('Aviso ao gravar backup no Firebase Firestore:', fbErr);
          }
        }
        setBackupStep('Cópia de segurança sincronizada com sucesso na nuvem!');
        showSuccess('Cópia de segurança gravada no servidor e na nuvem ClickPay!');
        await new Promise(resolve => setTimeout(resolve, 800));
        loadBackupHistory();
      } else {
        showError(data.error || 'Erro ao criar cópia de segurança.');
      }
    } catch (err) {
      console.error(err);
      showError('Erro ao conectar com servidor de backups.');
    } finally {
      setTriggeringBackup(false);
      setBackupStep('');
    }
  };

  const handleRestoreBackup = async (id: string) => {
    setRestoringId(id);
    setShowRestoreConfirm(null);
    try {
      const res = await fetch(`/api/backup/restore/${id}`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (data.success) {
        showSuccess(data.mensagem || 'Cópia de segurança restaurada!');
        setTimeout(() => window.location.reload(), 1200);
      } else {
        showError(data.error || 'Erro ao restaurar cópia de segurança.');
      }
    } catch (err) {
      console.error(err);
      showError('Erro de comunicação ao restaurar cópia de segurança.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleEscalaoChange = (index: number, field: string, value: any) => {
    const updated = [...escaloesIrps];
    if (field.startsWith('deducao_')) {
      const depField = field.replace('deducao_', '');
      updated[index].deducao_por_dependente = {
        ...updated[index].deducao_por_dependente,
        [depField]: Number(value)
      };
    } else {
      updated[index] = {
        ...updated[index],
        [field]: field === 'intervalo' ? value : (value === '' ? null : Number(value))
      };
    }
    setEscaloesIrps(updated);
  };

  const exportEmployeesCSV = (employeesList: any[]) => {
    const headers = ["ID", "Nome Completo", "NUIT", "Nº INSS", "Cargo", "Salário Base (MT)", "Nº Dependentes", "Carteira Móvel"];
    const rows = employeesList.map(e => [
      e.id,
      `"${e.nome.replace(/"/g, '""')}"`,
      e.nuit,
      e.inss_numero,
      `"${e.cargo.replace(/"/g, '""')}"`,
      e.salario_base,
      e.numero_dependentes,
      e.carteira_movel
    ]);
    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `colaboradores_paytek_${company.nuit}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportSalariesCSV = (logs: any[]) => {
    const headers = ["ID Lançamento", "ID Colaborador", "Nome do Colaborador", "Carteira Móvel", "Salário Líquido (MT)", "Estado", "Período", "Data e Hora", "ID de Transação"];
    const rows = logs.map(l => [
      l.id,
      l.employeeId,
      `"${l.employeeName.replace(/"/g, '""')}"`,
      l.carteira_movel,
      l.salarioLiquido,
      l.status,
      `"${l.periodo.replace(/"/g, '""')}"`,
      l.timestamp,
      l.txId || ''
    ]);
    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `historico_salarios_paytek_${company.nuit}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const readLocalTenantArrays = () => {
    const founderMode = isFounderUser(localStorage.getItem('paytek_role'));
    const cid = localStorage.getItem('paytek_company_id') || (founderMode ? 'cli_founders' : 'isolated_client');
    const tenantRaw = localStorage.getItem(`clickpay_tenant_${cid}`);
    if (tenantRaw) {
      try {
        const parsed = JSON.parse(tenantRaw);
        return {
          employees: Array.isArray(parsed.employees) ? parsed.employees : [],
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        };
      } catch {}
    }
    return { employees: [], logs: [] };
  };

  const handleLocalExport = async (format: 'json' | 'csv-employees' | 'csv-salaries') => {
    setExporting(format);
    try {
      const headers = getAuthHeaders();
      const [resEmp, resLogs] = await Promise.all([
        fetch('/api/employees', { headers }).catch(() => null),
        fetch('/api/logs', { headers }).catch(() => null),
      ]);

      let employeesList: any[] | null = null;
      let logsList: any[] | null = null;

      if (resEmp && resEmp.ok && (resEmp.headers.get('content-type') || '').includes('application/json')) {
        const parsed = await resEmp.json();
        if (Array.isArray(parsed)) employeesList = parsed;
      }
      if (resLogs && resLogs.ok && (resLogs.headers.get('content-type') || '').includes('application/json')) {
        const parsed = await resLogs.json();
        if (Array.isArray(parsed)) logsList = parsed;
      }

      if (!employeesList || !logsList) {
        const local = readLocalTenantArrays();
        if (!employeesList) employeesList = local.employees;
        if (!logsList) logsList = local.logs;
      }

      if (format === 'json') {
        const fullDb = {
          empresa: company,
          exportDate: new Date().toISOString(),
          employees: employeesList,
          paymentLogs: logsList,
          parameters: config
        };
        const blob = new Blob([JSON.stringify(fullDb, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `erp_export_clickpay_${company.nuit}.json`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else if (format === 'csv-employees') {
        exportEmployeesCSV(employeesList);
      } else if (format === 'csv-salaries') {
        exportSalariesCSV(logsList);
      }
      showSuccess('Exportação concluída com sucesso!');
    } catch (err) {
      console.error(err);
      showError('Erro ao processar exportação de dados.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadMctdLetter = async () => {
    setExporting('mctd-docx');
    try {
      const res = await fetch('/api/documentos/carta-pedido-apoio-docx', {
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.erro || errData.error || 'Acesso restrito ao Fundador.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Carta_Pedido_Apoio_Stand_MCTD_ClickPay.docx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showError(err?.message || 'Erro ao descarregar carta MCTD.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadCleanSourceZip = async () => {
    setExporting('clean-source-zip');
    try {
      const res = await fetch('/api/admin/export-clean-source', {
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Não foi possível descarregar o pacote ZIP.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'clickpay-vodacom-mpesa-limpo.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showSuccess('Pacote clickpay-vodacom-mpesa-limpo.zip descarregado com sucesso!');
    } catch (err: any) {
      console.error(err);
      showError(err?.message || 'Erro ao descarregar o pacote de código limpo.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadBackup = async (bkp: any) => {
    try {
      const res = await fetch(`/api/backup/download/${bkp.id}`, {
        headers: getAuthHeaders()
      }).catch(() => null);

      if (res && res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup_clickpay_${bkp.id}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return;
      }

      if (bkp.snapshot) {
        const blob = new Blob([JSON.stringify(bkp.snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup_clickpay_${bkp.id}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return;
      }

      showError('Backup não disponível para descarregar neste ambiente.');
    } catch (err) {
      console.error(err);
      showError('Erro ao descarregar cópia de segurança.');
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleLogoUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        showError("O ficheiro de logótipo excede o tamanho máximo permitido de 2MB.");
        return;
      }
      const reader = new FileReader();
      reader.onloadend = async () => {
        const result = reader.result as string;
        const base64Part = result.split(',')[1] || '';
        const avScan = await scanFileForMalware({
          base64: base64Part,
          mimeType: file.type || 'image/png',
          fileName: file.name,
          maxBytes: 2 * 1024 * 1024
        });
        if (!avScan.safe) {
          showError(`Imagem bloqueada pelo Antivírus ClickPay: ${avScan.reason}`);
          return;
        }
        try {
          const normalizedPng = await normalizeLogoToPngDataUrl(result, 280);
          setLogo(normalizedPng || result);
        } catch {
          setLogo(result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePerfilSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPerfil(true);
    setShowPerfilSuccess(false);

    const payload = {
      nome,
      pais,
      provincia,
      distrito,
      regime_iva: regimeIva,
      sector_negocio: sectorNegocio,
      tamanho_empresa: tamanhoEmpresa,
      regime_fiscal_pme: regimeFiscalPme,
      nuel,
      nuit,
      email,
      telefone,
      logo
    };

    try {
      await syncActiveFirebaseToken(false);
      const resPerfil = await fetch('/api/empresa/atualizar-perfil', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });

      const isJson = (resPerfil.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        showError('Resposta inválida do servidor ao guardar perfil da empresa.');
        return;
      }
      const dataPerfil = await resPerfil.json();
      if (!resPerfil.ok || !dataPerfil.sucesso) {
        showError(dataPerfil.erro || dataPerfil.error || 'Erro ao guardar perfil da empresa.');
        return;
      }

      const saved = await onSave({
        taxa_inss_trabalhador: Number(taxaInssTrabalhador),
        taxa_inss_entidade: Number(taxaInssEntidade),
        valor_ipa_mensal: Number(valorIpaMensal),
        divisor_dias_faltas: Number(divisorDiasFaltas),
        formula_faltas_modelo: formulaFaltasModelo,
        formula_irps_modelo: formulaIrpsModelo,
        escaloes_irps: escaloesIrps
      }, {
        nome,
        nuit,
        endereco: `${provincia || ''}${provincia && distrito ? ', ' : ''}${distrito || ''}`,
        pais,
        provincia,
        distrito,
        regime_iva: regimeIva,
        sector_negocio: sectorNegocio,
        tamanho_empresa: tamanhoEmpresa,
        regime_fiscal_pme: regimeFiscalPme,
        nuel,
        email,
        telefone,
        logo
      });

      if (!saved) {
        return;
      }

      try {
        await setDoc(doc(db, 'companies', nuit || 'default'), {
          nome,
          nuit,
          endereco: `${provincia || ''}${provincia && distrito ? ', ' : ''}${distrito || ''}`,
          pais,
          provincia,
          distrito,
          regime_iva: regimeIva,
          sector_negocio: sectorNegocio,
          tamanho_empresa: tamanhoEmpresa,
          regime_fiscal_pme: regimeFiscalPme,
          nuel,
          email,
          telefone,
          logo: logo ? String(logo).substring(0, 145000) : '',
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (fbErr) {
        console.warn('Aviso ao sincronizar perfil na nuvem:', fbErr);
      }

      setShowPerfilSuccess(true);
      showSuccess('Perfil da empresa guardado e sincronizado com sucesso!');
      setTimeout(() => setShowPerfilSuccess(false), 4000);
    } catch (err) {
      console.error(err);
      showError("Erro de comunicação ao guardar perfil fiscal.");
    } finally {
      setSavingPerfil(false);
    }
  };

  const handleConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setShowConfigSuccess(false);

    try {
      const saved = await onSave({
        taxa_inss_trabalhador: Number(taxaInssTrabalhador),
        taxa_inss_entidade: Number(taxaInssEntidade),
        valor_ipa_mensal: Number(valorIpaMensal),
        divisor_dias_faltas: Number(divisorDiasFaltas),
        formula_faltas_modelo: formulaFaltasModelo,
        formula_irps_modelo: formulaIrpsModelo,
        escaloes_irps: escaloesIrps
      }, {
        nome,
        nuit,
        endereco: `${provincia || ''}${provincia && distrito ? ', ' : ''}${distrito || ''}`,
        pais,
        provincia,
        distrito,
        regime_iva: regimeIva,
        nuel,
        email,
        telefone,
        logo
      });

      if (!saved) {
        return;
      }

      setShowConfigSuccess(true);
      showSuccess('Alterações de configuração fiscal guardadas com sucesso!');
      setTimeout(() => setShowConfigSuccess(false), 4000);
    } catch (err) {
      console.error(err);
      showError("Erro ao guardar parâmetros fiscais.");
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div id="settings_panel" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Configurações Gerais &amp; Perfil Fiscal</h2>
          <p className="text-xs text-slate-500">
            Modifique o registo institucional da sua empresa, configure o regime tributário e ajuste parâmetros de retenção para Moçambique.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setQrModalOpen(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <QrCode size={15} className="text-blue-900" />
          <span>Código QR de Acesso</span>
        </button>
      </div>

      <SystemQrModal
        isOpen={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
      />

      {/* SELECIONAR EMPRESA / SWITCH COMPANY (Exclusivo Super Admin) */}
      {isSuperAdmin && availableCompanies && availableCompanies.length > 1 && onSwitchCompany && (
        <div id="company_switcher_settings" className="bg-gradient-to-r from-blue-900 to-indigo-900 rounded-2xl p-6 text-white shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/10 rounded-xl text-amber-400">
              <Building2 size={24} />
            </div>
            <div>
              <h3 className="font-extrabold text-base">Selecionar Empresa Autorizada</h3>
              <p className="text-xs text-slate-300">Trocar contexto e visualizar dados de outras filiais ou clientes sob a sua gestão.</p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="flex-1">
              <select
                value={availableCompanies.find(c => c.isActive)?.id || ''}
                onChange={(e) => onSwitchCompany(e.target.value)}
                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-white/50 cursor-pointer"
                id="company-switcher-settings-select"
                title="Selecionar Empresa"
              >
                {availableCompanies.map((c) => (
                  <option key={c.id} value={c.id} className="text-slate-800 bg-white font-medium">
                    {c.nome} ({c.nuit})
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={() => {
                const selectEl = document.getElementById('company-switcher-settings-select') as HTMLSelectElement;
                if (selectEl) {
                  onSwitchCompany(selectEl.value);
                }
              }}
              className="px-6 py-3 bg-white hover:bg-slate-100 text-blue-900 font-bold rounded-xl text-xs transition-all uppercase shadow-md cursor-pointer text-center"
              title="Trocar"
              id="company-switcher-settings-btn"
            >
              Trocar
            </button>
          </div>
        </div>
      )}

      {/* ENVIRONMENT MASKING & ACESSO CREDENCIAIS (Exclusivo Super Admin) */}
      {isSuperAdmin && (
        <>
          <EnvironmentMasking userRole={userRole} containerId="settings_panel" />

          {/* BANNER DE ACESSO, OTP & CREDENCIAIS */}
          <div className="p-4 bg-white border border-slate-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-900 text-white rounded-xl shadow-xs shrink-0">
                <KeyRound size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-950">
                  Gestão de Acesso, Níveis de Permissão, Tokens de API &amp; OTP (2FA)
                </h4>
                <p className="text-xs text-slate-500">
                  Identificadores Oficiais ClickPay (NUIT: 402302399 | NUEL: 105086659), geração automática de credenciais e alertas ao Fundador.
                </p>
              </div>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('credentials')}
                className="py-2 px-4 bg-blue-900 hover:bg-blue-950 active:bg-blue-900 text-white text-xs font-bold rounded-xl transition-all cursor-pointer shrink-0 shadow-xs"
              >
                Abrir Gestão de Credenciais &amp; OTP →
              </button>
            )}
          </div>
        </>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Form Column: Perfil da Empresa (Exactly formatted as specified) */}
        <div className={`bg-white rounded-2xl p-6 shadow-sm border-2 border-blue-600 space-y-6 ${isClient ? 'lg:col-span-12 max-w-4xl mx-auto' : 'lg:col-span-7'}`}>
          <div className="flex justify-between items-start border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3.5">
              <div className="p-3 bg-blue-50 text-blue-900 rounded-xl font-bold text-lg">
                🏢
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Perfil da Empresa</h3>
                <p className="text-[11px] text-slate-500">Confirme os dados fiscais e de contacto.</p>
              </div>
            </div>
            <span className="bg-blue-50 text-blue-900 text-[10px] font-extrabold px-3 py-0.5 rounded-full uppercase tracking-wider">
              REGISTO ERP ATIVO
            </span>
          </div>

          <form onSubmit={handlePerfilSubmit} className="space-y-5">
            {/* SELETOR MULTI-SECTOR PME / ADAPTADOR UNIVERSAL */}
            <div className="bg-gradient-to-br from-blue-900 via-blue-950 to-slate-900 rounded-2xl p-5 text-white shadow-md space-y-4 border border-blue-800">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="p-2 bg-blue-500/30 text-blue-300 rounded-xl text-lg">⚡</span>
                  <div>
                    <h4 className="font-black text-sm text-white">Adaptador Universal para Micro & Pequenas Empresas (PMEs)</h4>
                    <p className="text-[11px] text-blue-100">
                      Selecione o ramo de negócio para adaptar categorias, faturas, regime tributário e modelos operacionais.
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-extrabold bg-blue-500/30 text-blue-200 border border-blue-400/30 px-2.5 py-1 rounded-full uppercase tracking-wider hidden sm:block">
                  PME Mozambique Ready
                </span>
              </div>

              {/* 9 Sector Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                {[
                  { id: 'Comércio & Retalho', icon: '🛒', nome: 'Comércio & Retalho', desc: 'Lojas, Mercearias, Supermercados, Ferragens, Farmácias', regime: 'ISPC 3%', regimeIva: 'Isento' },
                  { id: 'Prestação de Serviços & Tecnologia', icon: '💼', nome: 'Serviços & Consultoria', desc: 'TI, Contabilidade, Advocacia, Engenharia, Consultoria', regime: 'IVA 16%', regimeIva: 'IVA Normal' },
                  { id: 'Restauração & Hotelaria', icon: '🍽️', nome: 'Restauração & Hotelaria', desc: 'Restaurantes, Cafés, Bares, Fast-Food, Pátios, Guesthouses', regime: 'ISPC 3%', regimeIva: 'Isento' },
                  { id: 'Construção & Obras', icon: '🏗️', nome: 'Construção & Obras', desc: 'Empreiteiros, Pintura, Climatização, Canalização, Eletricidade', regime: 'IVA 16%', regimeIva: 'IVA Normal' },
                  { id: 'Indústria & Oficina', icon: '🛠️', nome: 'Oficina & Manufatura', desc: 'Carpintarias, Serralharias, Oficinas Mecânicas, Panificação', regime: 'ISPC 3%', regimeIva: 'Isento' },
                  { id: 'Transporte & Logística', icon: '🚚', nome: 'Transporte & Logística', desc: 'Transporte de Cargas, Fretes, Chapas, Táxis, Entregas', regime: 'ISPC 3%', regimeIva: 'Isento' },
                  { id: 'Educação & Formação', icon: '🏫', nome: 'Educação & Formação', desc: 'Creches, Escolas Privadas, Explicações, Academias', regime: 'Isento Art. 9º', regimeIva: 'Isento' },
                  { id: 'Saúde & Beleza', icon: '🩺', nome: 'Saúde & Estética', desc: 'Clínicas Médicas, Salões de Beleza, Barbearias, Spas', regime: 'Isento Art. 9º', regimeIva: 'Isento' },
                  { id: 'Agricultura & Agronegócio', icon: '🌾', nome: 'Agricultura & Agronegócio', desc: 'Machambas, Avicultura, Pecuária, Processamento', regime: 'ISPC 3%', regimeIva: 'Isento' }
                ].map((s) => {
                  const active = sectorNegocio === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSectorNegocio(s.id);
                        setRegimeIva(s.regimeIva);
                        setRegimeFiscalPme(s.regime.includes('ISPC') ? 'ISPC (Imposto Simplificado 3%)' : s.regime.includes('Art. 9º') ? 'Isento de IVA (Artigo 9º)' : 'Regime Geral IVA (16%)');
                      }}
                      className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        active 
                          ? 'bg-blue-600/40 border-blue-400 text-white shadow-lg ring-2 ring-blue-400/40' 
                          : 'bg-white/5 border-white/10 text-blue-100 hover:bg-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-lg">{s.icon}</span>
                        <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                          active ? 'bg-blue-400 text-blue-950' : 'bg-white/10 text-blue-200'
                        }`}>
                          {s.regime}
                        </span>
                      </div>
                      <div className="font-extrabold text-xs leading-snug">{s.nome}</div>
                      <div className="text-[10px] text-blue-200 line-clamp-2 mt-0.5 font-normal leading-tight">{s.desc}</div>
                    </button>
                  );
                })}
              </div>

              {/* Regimes Fiscais & Porte da Empresa Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-blue-100 block">Porte / Dimensão da Microempresa</label>
                  <select
                    value={tamanhoEmpresa}
                    onChange={(e) => setTamanhoEmpresa(e.target.value)}
                    className="w-full px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-blue-400"
                  >
                    <option value="Microempresa (1-5 Colaboradores)" className="bg-slate-900 text-white">Microempresa (1 a 5 Colaboradores)</option>
                    <option value="Pequena Empresa (6-20 Colaboradores)" className="bg-slate-900 text-white">Pequena Empresa (6 a 20 Colaboradores)</option>
                    <option value="Média Empresa (21-50 Colaboradores)" className="bg-slate-900 text-white">Média Empresa (21 a 50 Colaboradores)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200 block">Enquadramento Tributário PME</label>
                  <select
                    value={regimeFiscalPme}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRegimeFiscalPme(val);
                      if (val.includes('16%')) {
                        setRegimeIva('IVA Normal');
                      } else {
                        setRegimeIva('Isento');
                      }
                    }}
                    className="w-full px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-emerald-400"
                  >
                    <option value="ISPC (Imposto Simplificado 3%)" className="bg-slate-900 text-white">ISPC - Imposto Simplificado 3% (Microempresas &lt; 2,5M MT)</option>
                    <option value="Regime Geral IVA (16%)" className="bg-slate-900 text-white">Regime Geral do IVA 16% (PGC-NIRF)</option>
                    <option value="Isento de IVA (Artigo 9º)" className="bg-slate-900 text-white">Isento de IVA (Artigo 9º do Código do IVA)</option>
                  </select>
                </div>
              </div>
            </div>
            {/* Logo da Empresa */}
            <div className="space-y-2">
              <label className="block mb-2 font-semibold text-[13px] text-slate-700">
                Logótipo Próprio da Empresa (Aplicado nos Recibos e Documentos)
              </label>
              <div className="flex items-center gap-5 mb-6">
                <div className="w-20 h-20 border border-slate-300 rounded-lg flex items-center justify-center bg-white overflow-hidden shrink-0">
                  {isRenderableLogoUrl(logo) ? (
                    <img
                      src={logo}
                      alt={nome || 'Logótipo da Empresa'}
                      className="w-[70px] h-auto max-h-[70px] object-contain"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <span className="text-sm font-black text-slate-700 tracking-tight">{getCompanyInitials(nome)}</span>
                      <span className="text-[9px] text-slate-400">Sem logo</span>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleLogoChange}
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleLogoUploadClick}
                      className="bg-white hover:bg-slate-50 border border-slate-300 px-4 py-2 rounded-md text-[13px] font-semibold text-slate-800 cursor-pointer transition-colors"
                    >
                      Carregar / Alterar Logótipo
                    </button>
                    {logo && (
                      <button
                        type="button"
                        onClick={() => setLogo('')}
                        className="px-3 py-2 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-md text-xs font-semibold cursor-pointer"
                      >
                        Remover Logótipo
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    PNG ou JPG (máx. 2MB). Este logótipo aparecerá em todos os recibos, guias e PDFs desta empresa.
                  </div>
                </div>
              </div>
            </div>

            {/* Nome da Empresa */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 block">Nome da Empresa *</label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: suaempresa, lda"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold"
              />
            </div>

            {/* País */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 block">País</label>
              <select
                value={pais}
                onChange={(e) => setPais(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold"
              >
                <option value="Moçambique">Moçambique</option>
              </select>
            </div>

            {/* Província e Distrito */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">Província / Estado</label>
                <select
                  value={provincia}
                  onChange={(e) => setProvincia(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold"
                >
                  <option value="">Seleccione</option>
                  <option value="Maputo Cidade">Maputo Cidade</option>
                  <option value="Maputo Província">Maputo Província</option>
                  <option value="Gaza">Gaza</option>
                  <option value="Inhambane">Inhambane</option>
                  <option value="Sofala">Sofala</option>
                  <option value="Manica">Manica</option>
                  <option value="Tete">Tete</option>
                  <option value="Zambézia">Zambézia</option>
                  <option value="Nampula">Nampula</option>
                  <option value="Niassa">Niassa</option>
                  <option value="Cabo Delgado">Cabo Delgado</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">Distrito / Cidade</label>
                <input
                  type="text"
                  value={distrito}
                  onChange={(e) => setDistrito(e.target.value)}
                  placeholder="Distrito / Cidade"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold"
                />
              </div>
            </div>

            {/* Regime de IVA */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 block">🧾 Regime de IVA</label>
              <select
                value={regimeIva}
                onChange={(e) => setRegimeIva(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold"
              >
                <option value="IVA Normal">IVA Normal</option>
                <option value="Isento">Isento</option>
              </select>
              <div className="bg-slate-50 border border-slate-200 p-3 rounded-lg text-[10px] text-slate-500 mt-1 leading-relaxed">
                Regime normal de IVA (16%) — contabilidade completa. Iremos criar as taxas de imposto correspondentes automaticamente.
              </div>
            </div>

            {/* NUEL e NUIT */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">NUEL</label>
                <input
                  type="text"
                  value={nuel}
                  onChange={(e) => setNuel(e.target.value)}
                  placeholder="10012145"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">NUIT</label>
                <input
                  type="text"
                  value={nuit}
                  onChange={(e) => setNuit(e.target.value)}
                  placeholder="123456789"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold font-mono"
                />
              </div>
            </div>

            {/* Email e Telefone */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="empresa@exemplo.co.mz"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 block">Telefone</label>
                <input
                  type="text"
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  placeholder="+258..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-600 text-slate-800 font-semibold font-mono"
                />
              </div>
            </div>

            {/* DOMÍNIO & PRESENÇA WEB DA EMPRESA */}
            <div className="bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 rounded-2xl p-5 text-white border border-blue-800 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                    🌐
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-white">Domínio Web & Portal Oficial</h4>
                    <p className="text-[10px] text-slate-300">Compatibilidade nativa com a zona DNS de Moçambique.</p>
                  </div>
                </div>
                <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded font-black uppercase">
                  clickpay.co.mz
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="bg-white/10 p-3 rounded-xl border border-white/10 space-y-1">
                  <span className="text-[9px] text-slate-300 font-bold block uppercase">Endereço Web Ativo</span>
                  <p className="font-mono font-bold text-emerald-400 text-[11px] truncate">https://clickpay.co.mz</p>
                  <span className="text-[9px] text-slate-300 block">✓ Certificado SSL/TLS 256-bit</span>
                </div>
                <div className="bg-white/10 p-3 rounded-xl border border-white/10 space-y-1">
                  <span className="text-[9px] text-slate-300 font-bold block uppercase">Apontamento DNS Moçambique</span>
                  <p className="font-mono font-bold text-blue-300 text-[11px]">CNAME: app.clickpay.co.mz</p>
                  <span className="text-[9px] text-slate-300 block">✓ CIUEM / TDM Moçambique</span>
                </div>
              </div>

              <div className="text-[10px] text-slate-300 bg-white/5 p-2.5 rounded-xl border border-white/10 flex items-center justify-between">
                <span>Os links de faturas e recibos emitidos utilizam a chancela segura <b>clickpay.co.mz</b>.</span>
              </div>
            </div>

            {/* Form Actions */}
            <div className="space-y-3.5 pt-2">
              {showPerfilSuccess && (
                <motion.div
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-3 bg-emerald-50 text-emerald-800 border border-emerald-100 rounded-xl text-xs font-semibold flex items-center gap-2"
                >
                  <CheckCircle2 className="text-emerald-600 shrink-0" size={16} />
                  Perfil fiscal da empresa guardado com sucesso no ERP!
                </motion.div>
              )}

              <button
                type="submit"
                disabled={savingPerfil}
                className="w-full py-3.5 bg-blue-900 hover:bg-blue-800 disabled:bg-slate-300 text-white font-extrabold rounded-xl text-xs tracking-wider uppercase transition-colors shadow-md cursor-pointer flex items-center justify-center gap-2"
              >
                <Save size={14} />
                {savingPerfil ? 'A GRAVAR PERFIL...' : 'GRAVAR PERFIL FISCAL'}
              </button>
            </div>
          </form>
        </div>

        {/* Right Form Column: Parâmetros Fiscais (INSS & IPA) */}
        {!isClient && (
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-6">
            <div className="flex items-center gap-3 border-b border-slate-50 pb-4">
              <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-xl font-bold">
                <Percent size={20} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-sm">Parâmetros de Retenção</h3>
                <p className="text-[10px] text-slate-400">Taxas e impostos regulamentados.</p>
              </div>
            </div>

            <form onSubmit={handleConfigSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">INSS Trabalhador (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={taxaInssTrabalhador}
                    onChange={(e) => setTaxaInssTrabalhador(Number(e.target.value))}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <span className="text-[9px] text-slate-400 block">Padrão Moçambique: 3.0%</span>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">INSS Entidade Patronal (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={taxaInssEntidade}
                    onChange={(e) => setTaxaInssEntidade(Number(e.target.value))}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <span className="text-[9px] text-slate-400 block">Padrão Moçambique: 4.0%</span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">IPA Mensal (Imposto Autárquico)</label>
                <input
                  type="number"
                  required
                  value={valorIpaMensal}
                  onChange={(e) => setValorIpaMensal(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <span className="text-[9px] text-slate-400 block">Padrão Moçambique: 0.0 MT</span>
              </div>

              {/* DESCONTO POR FALTAS */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                  Desconto por Faltas
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">Divisor de Dias (Faltas)</label>
                    <input
                      type="number"
                      required
                      value={divisorDiasFaltas}
                      onChange={(e) => setDivisorDiasFaltas(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <span className="text-[9px] text-slate-400 block">Moçambique comercial: 30 dias.</span>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">Fórmula de Desconto por Faltas</label>
                    <input
                      type="text"
                      required
                      value={formulaFaltasModelo}
                      onChange={(e) => setFormulaFaltasModelo(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <span className="text-[9px] text-slate-400 block">Legislação Moçambicana para actualização.</span>
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 font-mono text-[10px] text-slate-500">
                  ⚡ <b>Fórmula em Execução:</b> (Salário Base / {divisorDiasFaltas}) × Dias Faltas
                </div>
              </div>

              {/* DESCONTO DE IRPS & ESCALÕES */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                  Fórmula de Retenção de IRPS
                </h4>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600 block">Expressão Matemática Geral</label>
                  <input
                    type="text"
                    required
                    value={formulaIrpsModelo}
                    onChange={(e) => setFormulaIrpsModelo(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <span className="text-[9px] text-slate-400 block">Modelo matemático da retenção na fonte.</span>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center pb-1">
                    <label className="text-[11px] font-bold text-slate-700 block">Escalões Fiscais de IRPS (Tabela Progressiva)</label>
                    <span className="text-[9px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-bold font-mono">Lei nº 11/2025</span>
                  </div>

                  <div className="space-y-3.5 max-h-80 overflow-y-auto pr-1">
                    {escaloesIrps.map((esc, index) => (
                      <div key={index} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                        <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
                          <span className="text-xs font-bold text-indigo-950 font-mono">{esc.intervalo}</span>
                          <span className="text-[10px] text-slate-500 italic">Limites em MT</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[9px] font-semibold text-slate-500 block">Lim. Mínimo (MT)</label>
                            <input
                              type="number"
                              required
                              value={esc.limite_minimo}
                              onChange={(e) => handleEscalaoChange(index, 'limite_minimo', e.target.value)}
                              className="w-full p-1.5 bg-white border border-slate-200 rounded text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-semibold text-slate-500 block">Lim. Máximo (MT)</label>
                            <input
                              type="number"
                              placeholder="Sem limite"
                              value={esc.limite_maximo === null ? '' : esc.limite_maximo}
                              onChange={(e) => handleEscalaoChange(index, 'limite_maximo', e.target.value)}
                              className="w-full p-1.5 bg-white border border-slate-200 rounded text-xs font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[9px] font-semibold text-slate-500 block">Taxa Marginal (Coeficiente)</label>
                            <input
                              type="number"
                              step="0.01"
                              required
                              value={esc.coeficiente_taxa}
                              onChange={(e) => handleEscalaoChange(index, 'coeficiente_taxa', e.target.value)}
                              className="w-full p-1.5 bg-white border border-slate-200 rounded text-xs font-mono"
                            />
                            <span className="text-[9px] text-slate-400">Ex: 0.15 = 15%</span>
                          </div>
                          <div>
                            <label className="text-[9px] font-semibold text-slate-500 block">Valor Fixo IRPS (MT)</label>
                            <input
                              type="number"
                              required
                              value={esc.valor_fixo_irps}
                              onChange={(e) => handleEscalaoChange(index, 'valor_fixo_irps', e.target.value)}
                              className="w-full p-1.5 bg-white border border-slate-200 rounded text-xs font-mono"
                            />
                          </div>
                        </div>

                        {/* Deduções por dependentes */}
                        <div className="space-y-1 bg-white p-2 rounded-lg border border-slate-200">
                          <span className="text-[9px] font-bold text-slate-600 block">Deduções por Dependentes (MT a Abater)</span>
                          <div className="grid grid-cols-5 gap-1 text-[9px] text-slate-500">
                            <div>
                              <span>0 Dep.</span>
                              <input
                                type="number"
                                required
                                value={esc.deducao_por_dependente.dep_0}
                                onChange={(e) => handleEscalaoChange(index, 'deducao_dep_0', e.target.value)}
                                className="w-full p-1 bg-slate-50 border border-slate-200 rounded text-center font-mono"
                              />
                            </div>
                            <div>
                              <span>1 Dep.</span>
                              <input
                                type="number"
                                required
                                value={esc.deducao_por_dependente.dep_1}
                                onChange={(e) => handleEscalaoChange(index, 'deducao_dep_1', e.target.value)}
                                className="w-full p-1 bg-slate-50 border border-slate-200 rounded text-center font-mono"
                              />
                            </div>
                            <div>
                              <span>2 Dep.</span>
                              <input
                                type="number"
                                required
                                value={esc.deducao_por_dependente.dep_2}
                                onChange={(e) => handleEscalaoChange(index, 'deducao_dep_2', e.target.value)}
                                className="w-full p-1 bg-slate-50 border border-slate-200 rounded text-center font-mono"
                              />
                            </div>
                            <div>
                              <span>3 Dep.</span>
                              <input
                                type="number"
                                required
                                value={esc.deducao_por_dependente.dep_3}
                                onChange={(e) => handleEscalaoChange(index, 'deducao_dep_3', e.target.value)}
                                className="w-full p-1 bg-slate-50 border border-slate-200 rounded text-center font-mono"
                              />
                            </div>
                            <div>
                              <span>4+ Dep.</span>
                              <input
                                type="number"
                                required
                                value={esc.deducao_por_dependente.dep_4_mais}
                                onChange={(e) => handleEscalaoChange(index, 'deducao_dep_4_mais', e.target.value)}
                                className="w-full p-1 bg-slate-50 border border-slate-200 rounded text-center font-mono"
                              />
                            </div>
                          </div>
                        </div>

                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                {showConfigSuccess && (
                  <motion.div
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-3 bg-emerald-50 text-emerald-800 border border-emerald-100 rounded-xl text-xs font-semibold flex items-center gap-2"
                  >
                    <CheckCircle2 className="text-emerald-600 shrink-0" size={16} />
                    Parâmetros actualizados! Taxas aplicadas em todos os cálculos.
                  </motion.div>
                )}

                <button
                  type="submit"
                  disabled={savingConfig}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold rounded-xl shadow-md cursor-pointer text-xs flex items-center justify-center gap-2 transition-colors uppercase tracking-wider"
                >
                  <Save size={14} />
                  {savingConfig ? 'A gravar...' : 'Gravar Parâmetros'}
                </button>
              </div>
            </form>
          </div>

          <div className="bg-slate-900 text-white p-5 rounded-2xl shadow-sm space-y-3.5">
            <h4 className="font-bold text-[10px] text-amber-400 uppercase tracking-widest font-mono">Nota de Auditoria Fiscal</h4>
            <p className="text-[10px] text-slate-300 leading-relaxed font-sans">
              Em Moçambique, a declaração de remunerações (INSS) deve ser submetida até ao dia 10 de cada mês através do portal SISSMO, e a entrega do IRPS retido na fonte através da Guia Modelo M/19 até ao dia 20. Para o IVA (Modelo A) o prazo é até ao último dia do mês seguinte, e no ISPC (Modelo 30) o apuramento de 3% é trimestral. Garanta que os dados de NUIT e NUEL estão em conformidade legal para evitar coimas fiscais da Autoridade Tributária.
            </p>
          </div>

          {/* SECÇÃO: DOWNLOAD & EXPORTAÇÃO LOCAL */}
          <div id="export_panel" className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-50 pb-3">
              <div className="p-2.5 bg-blue-50 text-blue-950 rounded-xl font-bold">
                <Download size={20} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-sm">Download & Exportação</h3>
                <p className="text-[10px] text-slate-400">Descarregue o histórico fiscal do ERP.</p>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Descarregue cópias locais imediatas dos dados da sua empresa no formato compatível com Excel (CSV) ou sistemas de contabilidade (JSON):
              </p>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => handleLocalExport('csv-employees')}
                  className="w-full py-2.5 px-3 bg-slate-50 hover:bg-slate-100 disabled:bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="text-emerald-600" size={15} />
                    Colaboradores (.CSV)
                  </span>
                  <span className="text-[10px] text-slate-400">Descarregar</span>
                </button>

                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => handleLocalExport('csv-salaries')}
                  className="w-full py-2.5 px-3 bg-slate-50 hover:bg-slate-100 disabled:bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="text-blue-600" size={15} />
                    Histórico de Salários (.CSV)
                  </span>
                  <span className="text-[10px] text-slate-400">Descarregar</span>
                </button>

                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => handleLocalExport('json')}
                  className="w-full py-2.5 px-3 bg-slate-50 hover:bg-slate-100 disabled:bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Database className="text-indigo-600" size={15} />
                    Instantâneo ERP Completo (.JSON)
                  </span>
                  <span className="text-[10px] text-slate-400">Download</span>
                </button>

                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={handleDownloadMctdLetter}
                  className="w-full py-2.5 px-3 bg-blue-50 hover:bg-blue-100 disabled:opacity-60 border border-blue-200 rounded-xl text-xs font-bold text-blue-900 flex items-center justify-between transition-colors cursor-pointer shadow-xs"
                  title="Descarregar carta formal em formato Microsoft Word (.docx)"
                >
                  <span className="flex items-center gap-2">
                    <FileText className="text-blue-700" size={15} />
                    Carta de Pedido de Apoio MCTD (.DOCX / Word)
                  </span>
                  <span className="text-[10px] bg-blue-200 text-blue-900 font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider font-mono">Word</span>
                </button>

                <a
                  href="/api/download/logo-clickpay-png"
                  download="ClickPay_Logo.png"
                  className="w-full py-2.5 px-3 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-900 flex items-center justify-between transition-colors cursor-pointer shadow-xs"
                  title="Descarregar logótipo oficial ClickPay em formato PNG"
                >
                  <span className="flex items-center gap-2">
                    <img src="/assets/brand/clickpay-logo.png" alt="ClickPay" className="h-6 w-auto object-contain" referrerPolicy="no-referrer" />
                    Logótipo Oficial ClickPay (.PNG)
                  </span>
                  <span className="text-[10px] bg-emerald-200 text-emerald-950 font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider font-mono">PNG</span>
                </a>

                <a
                  href="/api/download/logo-clickpay-transparent-png"
                  download="ClickPay_Logo_Transparente.png"
                  className="w-full py-2.5 px-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 flex items-center justify-between transition-colors cursor-pointer shadow-xs"
                  title="Descarregar logótipo ClickPay com fundo transparente para artes de workshop e redes sociais"
                >
                  <span className="flex items-center gap-2">
                    <img src="/assets/brand/clickpay-logo.png" alt="ClickPay Transparente" className="h-6 w-auto object-contain" referrerPolicy="no-referrer" />
                    Logótipo ClickPay Fundo Transparente (.PNG)
                  </span>
                  <span className="text-[10px] bg-slate-200 text-slate-800 font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider font-mono">TRANSP.</span>
                </a>

                {isSuperAdmin && (
                  <button
                    type="button"
                    disabled={exporting !== null}
                    onClick={handleDownloadCleanSourceZip}
                    className="w-full py-3 px-3 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 border border-slate-800 rounded-xl text-xs font-bold text-white flex items-center justify-between transition-colors cursor-pointer shadow-sm"
                    title="Descarregar pacote de código-fonte limpo para envio à Vodacom M-Pesa e parceiros"
                  >
                    <span className="flex items-center gap-2 text-left">
                      <Download className="text-emerald-400 shrink-0" size={15} />
                      <span>
                        {exporting === 'clean-source-zip'
                          ? 'A descarregar pacote (.ZIP)...'
                          : 'Código Limpo — Vodacom & Parceiros (.ZIP)'}
                      </span>
                    </span>
                    <span className="text-[10px] bg-emerald-500 text-slate-950 font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider font-mono shrink-0">
                      ZIP
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* SECÇÃO: BACKUP AUTOMÁTICO NA NUVEM */}
          <div id="cloud_backup_panel" className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-50 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-indigo-50 text-indigo-700 rounded-xl font-bold">
                  <Cloud size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Backup Seguro na Nuvem</h3>
                  <p className="text-[10px] text-slate-400">Sincronização redundante automática.</p>
                </div>
              </div>
              <span className="flex items-center gap-1 text-[9px] bg-emerald-50 text-emerald-800 font-bold px-2 py-0.5 rounded-full border border-emerald-100 shrink-0 font-mono">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
                SINC. ATIVO
              </span>
            </div>

            <div className="space-y-4">
              <p className="text-[11px] text-slate-500 leading-relaxed">
                O software <b>ClickPay</b> executa <b>salvaguardas automáticas na nuvem</b> sempre que regista novos funcionários ou conclui o processamento salarial dos seus colaboradores.
              </p>

              {/* Step backup indicator */}
              {triggeringBackup ? (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="animate-spin text-indigo-600" size={14} />
                    <span className="text-xs font-bold text-slate-800">A processar backup na Nuvem...</span>
                  </div>
                  <p className="text-[10px] text-slate-500 animate-pulse">{backupStep}</p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleTriggerBackup}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                >
                  <Cloud size={14} />
                  CRIAR CÓPIA DE SEGURANÇA IMEDIATA
                </button>
              )}

              {/* Backups List */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                  <span>Histórico de Backups na Nuvem</span>
                  <button 
                    type="button"
                    onClick={loadBackupHistory} 
                    className="hover:text-indigo-600 flex items-center gap-1 cursor-pointer"
                    title="Actualizar histórico"
                  >
                    <RefreshCw size={10} className={loadingBackups ? "animate-spin" : ""} />
                    Actualizar
                  </button>
                </div>

                {backups.length === 0 ? (
                  <p className="text-[10px] text-slate-400 text-center py-2 italic bg-slate-50 rounded-lg">
                    Nenhum backup encontrado na nuvem para esta empresa.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 divide-y divide-slate-100">
                    {backups.map((bkp) => (
                      <div key={bkp.id} className="pt-2 flex flex-col gap-1 first:pt-0">
                        <div className="flex justify-between items-start text-[11px]">
                          <div>
                            <span className="font-semibold text-slate-800 block">
                              {bkp.tipo}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono block">
                              🕒 {bkp.timestamp}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 font-semibold bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                            {bkp.tamanhoKb} KB
                          </span>
                        </div>

                        <div className="flex justify-between items-center text-[10px] text-slate-500 pb-1">
                          <span>
                            👥 {bkp.quantidadeColaboradores} col. | 💸 {bkp.quantidadeLancamentos} sal.
                          </span>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDownloadBackup(bkp)}
                              className="text-indigo-600 hover:text-indigo-800 font-bold hover:underline flex items-center gap-0.5 cursor-pointer"
                              title="Descarregar ficheiro JSON"
                            >
                              <Download size={10} /> Download
                            </button>

                            {bkp.snapshot && (
                              <>
                                <span className="text-slate-300">|</span>
                                {showRestoreConfirm === bkp.id ? (
                                  <div className="flex items-center gap-1 bg-amber-50 p-1 rounded border border-amber-200">
                                    <span className="text-[9px] text-amber-800 font-black">Restaurar?</span>
                                    <button
                                      type="button"
                                      disabled={restoringId !== null}
                                      onClick={() => handleRestoreBackup(bkp.id)}
                                      className="bg-amber-600 hover:bg-amber-700 text-white font-extrabold px-1 rounded text-[9px] cursor-pointer"
                                    >
                                      Sim
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setShowRestoreConfirm(null)}
                                      className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-1 rounded text-[9px] cursor-pointer"
                                    >
                                      Não
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={restoringId !== null}
                                    onClick={() => setShowRestoreConfirm(bkp.id)}
                                    className="text-emerald-600 hover:text-emerald-800 font-bold hover:underline flex items-center gap-0.5 cursor-pointer"
                                    title="Restaurar base de dados para o estado deste backup"
                                  >
                                    <RefreshCw size={10} /> Restaurar
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SECÇÃO: ADMINISTRAÇÃO DO SISTEMA & RESET */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-50 pb-3">
              <div className="p-2.5 bg-rose-50 text-rose-700 rounded-xl font-bold">
                <Trash2 size={20} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-sm">Ações do Sistema</h3>
                <p className="text-[10px] text-slate-400">Gerir dados e custos do ERP.</p>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Opções administrativas para reiniciar simulações ou limpar valores acumulados do exercício financeiro.
              </p>

              <div className="grid grid-cols-1 gap-2 pt-1">
                {onResetCosts && (
                  <button
                    type="button"
                    onClick={() => onResetCosts()}
                    className="w-full py-2.5 px-3 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl text-xs font-bold text-rose-700 flex items-center justify-between transition-all cursor-pointer shadow-xs"
                    title="Zera todos os valores financeiros de Janeiro a Dezembro mantendo os cadastros"
                  >
                    <span className="flex items-center gap-2">
                      <RefreshCw className="text-rose-600 shrink-0" size={15} />
                      Zerar Histórico de Custos (Jan-Dez)
                    </span>
                    <span className="text-[9px] bg-rose-100 text-rose-800 font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider font-mono">Reset Custos</span>
                  </button>
                )}

                {onReset && (
                  <button
                    type="button"
                    onClick={() => onReset()}
                    className="w-full py-2.5 px-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between transition-colors cursor-pointer"
                    title="Limpa todo o banco de dados incluindo funcionários e clientes"
                  >
                    <span className="flex items-center gap-2">
                      <Trash2 className="text-slate-600" size={15} />
                      Limpeza Total da Base de Dados
                    </span>
                    <span className="text-[10px] text-slate-400 font-bold">Zerar Tudo</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
