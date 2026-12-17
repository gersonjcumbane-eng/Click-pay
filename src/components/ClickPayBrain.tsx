import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Brain,
  FileCheck2,
  Send,
  ShieldAlert,
  HelpCircle,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  ArrowRight,
  RefreshCw,
  Smartphone,
  ExternalLink,
  Info,
  FileText,
  Image as ImageIcon,
  ShoppingCart,
  TrendingUp,
  Zap,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  XCircle,
  Eye,
  EyeOff,
  Download,
  Search,
  Mail,
  Layers,
  SlidersHorizontal,
  Trash2
} from 'lucide-react';
import { CompanyData, VendaItem, CompraItem } from '../types';
import { getAuthHeaders } from '../lib/authSession';

interface ClickPayBrainProps {
  company: CompanyData;
  onNavigateToTab?: (tab: string, subTab?: string) => void;
}

interface ExtractedLineItem {
  descricao: string;
  quantidade: number;
  precoUnitarioMzn: number;
  taxaIva: number;
  totalLinhaMzn: number;
}

interface QueueDocItem {
  id: string;
  fileName: string;
  sizeKb: number;
  mimeType: string;
  previewUrl?: string;
  status: 'reading' | 'ready' | 'committed' | 'settled' | 'duplicate' | 'closed_period' | 'error';
  errorMsg?: string;
  warningMsg?: string;
  ocrData?: any;
  verification?: any;
  form: {
    naturezaOperacao: 'COMPRA' | 'VENDA';
    tipoDocumentoCodigo: 'FT' | 'FR' | 'VD' | 'RC' | 'NC' | 'PF';
    contraparteNome: string;
    contraparteNuit: string;
    numeroDocumento: string;
    dataEmissao: string;
    descricao: string;
    categoria: string;
    subtotalMzn: string;
    taxaIva: number;
    valorIvaMzn: string;
    retencaoFonteMzn: string;
    valorTotalMzn: string;
    estado: 'Pago' | 'Cobrado' | 'Pendente';
    metodoPagamento: 'Transferencia_Bancaria' | 'M-Pesa' | 'E-Mola' | 'Caixa' | 'Outro';
    forcarDuplicado: boolean;
  };
  timestamp: string;
}

interface ContractAuditRecord {
  id: string;
  titulo: string;
  origem: string;
  analise: any;
  timestamp: string;
}

interface PolicySettings {
  diariaMaputo: number;
  diariaProvincias: number;
  diariaCaboDelgado: number;
  limiteRefeicao: number;
  valorKm: number;
  tectoSemNuit: number;
}

const COMPRA_CATEGORIAS = [
  { value: 'Mercadorias', label: 'Mercadorias / Stock' },
  { value: 'Insumos', label: 'Insumos / Matéria-Prima' },
  { value: 'Equipamentos', label: 'Equipamentos & TI' },
  { value: 'Servicos', label: 'Serviços Prestados' },
  { value: 'Renda', label: 'Renda & Aluguer' },
  { value: 'Transporte', label: 'Combustível & Transporte' },
  { value: 'Outros', label: 'Outros Custos' }
];

const VENDA_CATEGORIAS = [
  { value: 'Produtos', label: 'Venda de Produtos' },
  { value: 'Servicos', label: 'Prestação de Serviços' },
  { value: 'Consultoria', label: 'Consultoria Técnica' },
  { value: 'Assinatura', label: 'Assinaturas / Mensalidades' },
  { value: 'Outros', label: 'Outras Receitas' }
];

function computeDaysOverdue(dateStr?: string): number {
  if (!dateStr) return 0;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return 0;
  const diffMs = Date.now() - parsed.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

function buildInitialFormFromOcr(dados: any): QueueDocItem['form'] {
  const natureza: 'COMPRA' | 'VENDA' = dados?.naturezaOperacao === 'VENDA' ? 'VENDA' : 'COMPRA';
  const tipo = (['FT', 'FR', 'VD', 'RC', 'NC', 'PF'].includes(String(dados?.tipoDocumentoCodigo || '').toUpperCase())
    ? String(dados.tipoDocumentoCodigo).toUpperCase()
    : 'FT') as QueueDocItem['form']['tipoDocumentoCodigo'];
  const liquidado = Boolean(dados?.documentoLiquidado ?? ['FR', 'VD', 'RC'].includes(tipo));
  const estado: 'Pago' | 'Cobrado' | 'Pendente' =
    tipo === 'PF' ? 'Pendente' : liquidado ? (natureza === 'VENDA' ? 'Cobrado' : 'Pago') : 'Pendente';

  return {
    naturezaOperacao: natureza,
    tipoDocumentoCodigo: tipo,
    contraparteNome: String(dados?.contraparteNome || dados?.fornecedor || '').trim(),
    contraparteNuit: String(dados?.contraparteNuit || dados?.nuit || '').trim(),
    numeroDocumento: String(dados?.numeroFactura || '').trim(),
    dataEmissao: String(dados?.dataEmissao || new Date().toISOString().split('T')[0]).slice(0, 10),
    descricao: String(dados?.descricaoResumo || '').trim(),
    categoria: String(dados?.categoria || 'Servicos'),
    subtotalMzn: String(Number(dados?.subtotalMzn || 0).toFixed(2)),
    taxaIva: Number.isFinite(Number(dados?.taxaIva)) ? Number(dados.taxaIva) : 16,
    valorIvaMzn: String(Number(dados?.valorIvaMzn || 0).toFixed(2)),
    retencaoFonteMzn: String(Number(dados?.retencaoFonteMzn || 0).toFixed(2)),
    valorTotalMzn: String(Number(dados?.valorTotalMzn || 0).toFixed(2)),
    estado,
    metodoPagamento: (['Transferencia_Bancaria', 'M-Pesa', 'E-Mola', 'Caixa', 'Outro'].includes(dados?.metodoPagamento)
      ? dados.metodoPagamento
      : 'Transferencia_Bancaria') as any,
    forcarDuplicado: false
  };
}

export const ClickPayBrain: React.FC<ClickPayBrainProps> = ({ company, onNavigateToTab }) => {
  const [activeAssistant, setActiveAssistant] = useState<'ap' | 'ar' | 'contracts' | 'policy'>('ap');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Contexto Financeiro Real da Empresa Activa (AR, AP, IVA)
  const [liveVendas, setLiveVendas] = useState<VendaItem[]>([]);
  const [liveCompras, setLiveCompras] = useState<CompraItem[]>([]);
  const [liveIva, setLiveIva] = useState<any>(null);
  const [loadingContext, setLoadingContext] = useState<boolean>(false);

  const loadLiveFinancialContext = async () => {
    setLoadingContext(true);
    try {
      const headers = getAuthHeaders();
      const [vRes, cRes, iRes] = await Promise.all([
        fetch('/api/vendas', { headers }),
        fetch('/api/compras', { headers }),
        fetch('/api/financeiro/apuramento-iva', { headers })
      ]);
      if (vRes.ok) {
        const vData = await vRes.json();
        if (Array.isArray(vData)) setLiveVendas(vData);
      }
      if (cRes.ok) {
        const cData = await cRes.json();
        if (Array.isArray(cData)) setLiveCompras(cData);
      }
      if (iRes.ok) {
        const iData = await iRes.json();
        if (iData && typeof iData === 'object') setLiveIva(iData);
      }
    } catch {
      // Silencioso caso sessão ainda esteja a sincronizar
    } finally {
      setLoadingContext(false);
    }
  };

  useEffect(() => {
    loadLiveFinancialContext();
  }, [company?.nuit, company?.nome]);

  const pendingReceivables = useMemo(
    () =>
      liveVendas
        .filter((v) => v.estado === 'Pendente' && v.tipo_documento !== 'PF')
        .map((v) => ({
          ...v,
          diasAtraso: computeDaysOverdue(v.data)
        }))
        .sort((a, b) => b.diasAtraso - a.diasAtraso),
    [liveVendas]
  );

  const pendingPayables = useMemo(
    () => liveCompras.filter((c) => c.estado === 'Pendente'),
    [liveCompras]
  );

  const totalPendingAR = useMemo(
    () => pendingReceivables.reduce((acc, item) => acc + (Number(item.total_com_iva) || 0), 0),
    [pendingReceivables]
  );

  const totalPendingAP = useMemo(
    () => pendingPayables.reduce((acc, item) => acc + (Number(item.total_com_iva) || 0), 0),
    [pendingPayables]
  );

  // =========================================================
  // MÓDULO 1: LEITOR PDF/JPG & LANÇAMENTO EM LOTE
  // =========================================================
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [processingMode, setProcessingMode] = useState<'preview' | 'auto'>('preview');
  const [loadingInvoice, setLoadingInvoice] = useState<boolean>(false);
  const [committingInvoice, setCommittingInvoice] = useState<boolean>(false);
  const [uploadProgressLabel, setUploadProgressLabel] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [lastCommittedNature, setLastCommittedNature] = useState<'COMPRA' | 'VENDA' | null>(null);
  const [showRiskInfo, setShowRiskInfo] = useState<boolean>(false);
  const [showDocumentPreview, setShowDocumentPreview] = useState<boolean>(true);
  const [docQueue, setDocQueue] = useState<QueueDocItem[]>([]);
  const [selectedQueueId, setSelectedQueueId] = useState<string | null>(null);

  const activeQueueItem = useMemo(
    () => docQueue.find((item) => item.id === selectedQueueId) || docQueue[0] || null,
    [docQueue, selectedQueueId]
  );

  const readyBatchCount = useMemo(
    () =>
      docQueue.filter(
        (d) =>
          d.status === 'ready' &&
          !d.verification?.periodoFechado &&
          !d.verification?.duplicado &&
          Number(d.form.valorTotalMzn) > 0
      ).length,
    [docQueue]
  );

  const committedSessionCount = useMemo(
    () => docQueue.filter((d) => d.status === 'committed' || d.status === 'settled').length,
    [docQueue]
  );

  const updateQueueItem = (id: string, updater: (item: QueueDocItem) => QueueDocItem) => {
    setDocQueue((prev) => prev.map((it) => (it.id === id ? updater(it) : it)));
  };

  const updateActiveForm = (updater: (form: QueueDocItem['form']) => QueueDocItem['form']) => {
    if (!activeQueueItem) return;
    updateQueueItem(activeQueueItem.id, (item) => ({
      ...item,
      form: updater(item.form)
    }));
  };

  const handleNaturezaToggle = (newNatureza: 'COMPRA' | 'VENDA') => {
    updateActiveForm((prev) => {
      const validCats = (newNatureza === 'VENDA' ? VENDA_CATEGORIAS : COMPRA_CATEGORIAS).map((c) => c.value);
      const nextCat = validCats.includes(prev.categoria) ? prev.categoria : 'Servicos';
      const nextEstado: 'Pago' | 'Cobrado' | 'Pendente' =
        prev.estado === 'Pendente' ? 'Pendente' : newNatureza === 'VENDA' ? 'Cobrado' : 'Pago';
      return {
        ...prev,
        naturezaOperacao: newNatureza,
        categoria: nextCat,
        estado: nextEstado
      };
    });
  };

  const handleFinancialRecalc = (newSubtotalStr: string, newTax: number, newRetStr?: string) => {
    const sub = Math.max(0, Number(newSubtotalStr) || 0);
    const ret = Math.max(0, Number(newRetStr !== undefined ? newRetStr : activeQueueItem?.form.retencaoFonteMzn || 0) || 0);
    const iva = Number(((sub * newTax) / 100).toFixed(2));
    const total = Math.max(0, Number((sub + iva - ret).toFixed(2)));
    updateActiveForm((prev) => ({
      ...prev,
      subtotalMzn: newSubtotalStr,
      taxaIva: newTax,
      valorIvaMzn: iva.toFixed(2),
      retencaoFonteMzn: newRetStr !== undefined ? newRetStr : prev.retencaoFonteMzn,
      valorTotalMzn: total.toFixed(2)
    }));
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Falha ao ler o ficheiro "${file.name}".`));
      reader.readAsDataURL(file);
    });

  const processSingleDocument = async (payload: {
    base64: string;
    mimeType: string;
    fileName: string;
    sizeKb: number;
    previewUrl?: string;
    autoSave: boolean;
  }) => {
    const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const timestamp = new Date().toLocaleTimeString('pt-MZ', { hour: '2-digit', minute: '2-digit' });

    const placeholder: QueueDocItem = {
      id: docId,
      fileName: payload.fileName,
      sizeKb: payload.sizeKb,
      mimeType: payload.mimeType,
      previewUrl: payload.previewUrl,
      status: 'reading',
      form: buildInitialFormFromOcr(null),
      timestamp
    };

    setDocQueue((prev) => [placeholder, ...prev].slice(0, 15));
    setSelectedQueueId(docId);

    const res = await fetch('/api/brain/invoice-ocr', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        base64: payload.base64,
        mimeType: payload.mimeType,
        fileName: payload.fileName,
        autoSave: payload.autoSave
      })
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const msg = 'Resposta inesperada do servidor ao ler o documento.';
      updateQueueItem(docId, (it) => ({ ...it, status: 'error', errorMsg: msg }));
      throw new Error(msg);
    }

    const data = await res.json();
    if (!res.ok) {
      const errMsg = data?.error || 'Não foi possível ler o documento.';
      updateQueueItem(docId, (it) => ({
        ...it,
        status: data?.verificacao?.periodoFechado ? 'closed_period' : 'error',
        errorMsg: errMsg,
        ocrData: data?.dados || null,
        verification: data?.verificacao || null,
        form: data?.dados ? buildInitialFormFromOcr(data.dados) : it.form
      }));
      throw new Error(errMsg);
    }

    if (data.sucesso && data.dados) {
      const form = buildInitialFormFromOcr(data.dados);
      const natureza: 'COMPRA' | 'VENDA' = form.naturezaOperacao;
      let nextStatus: QueueDocItem['status'] = 'ready';
      let itemErr: string | undefined;

      if (data.verificacao?.periodoFechado) {
        nextStatus = 'closed_period';
      } else if (payload.autoSave) {
        if (data.duplicadoIgnorado) {
          nextStatus = 'duplicate';
          itemErr = `Duplicado bloqueado: "${data.dados.numeroFactura}" (${data.duplicadoIgnorado.entidade}).`;
        } else if (data.liquidadoExistente) {
          nextStatus = 'settled';
          setLastCommittedNature(natureza);
          setBannerSuccess(
            `Recibo aplicado com sucesso em ${natureza === 'VENDA' ? 'Vendas' : 'Compras'}!`
          );
          loadLiveFinancialContext();
        } else if (data.compraAdicionada || data.vendaAdicionada) {
          nextStatus = 'committed';
          setLastCommittedNature(natureza);
          setBannerSuccess(
            natureza === 'VENDA'
              ? `Venda (${form.tipoDocumentoCodigo}) lançada automaticamente em Vendas & Facturação!`
              : `Compra (${form.tipoDocumentoCodigo}) lançada automaticamente em Compras & Despesas!`
          );
          loadLiveFinancialContext();
        }
      } else if (data.verificacao?.duplicado) {
        nextStatus = 'duplicate';
      }

      updateQueueItem(docId, (it) => ({
        ...it,
        status: nextStatus,
        errorMsg: itemErr,
        warningMsg: data.avisoEstado,
        ocrData: data.dados,
        verification: data.verificacao || null,
        form
      }));
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 10);
    const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

    setLoadingInvoice(true);
    setBannerError(null);
    setBannerSuccess(null);

    let lastErr: string | null = null;
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const mime =
          (file.type || '').toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : (file.type || '').toLowerCase() || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

        if (!allowedTypes.has(mime)) {
          lastErr = `Formato não suportado em "${file.name}". Envie apenas PDF, JPG, PNG ou WebP.`;
          continue;
        }
        if (file.size > 10 * 1024 * 1024) {
          lastErr = `O ficheiro "${file.name}" excede o limite de 10 MB.`;
          continue;
        }

        setUploadProgressLabel(
          files.length > 1
            ? `A ler documento ${i + 1} de ${files.length}: ${file.name}`
            : `A ler e auditar "${file.name}"...`
        );

        try {
          const dataUrl = await readFileAsDataUrl(file);
          await processSingleDocument({
            base64: dataUrl,
            mimeType: mime,
            fileName: file.name,
            sizeKb: Math.max(1, Math.round(file.size / 1024)),
            previewUrl: dataUrl,
            autoSave: processingMode === 'auto'
          });
        } catch (err: any) {
          lastErr = err?.message || `Erro ao processar "${file.name}".`;
        }
      }
      if (lastErr) setBannerError(lastErr);
    } finally {
      setLoadingInvoice(false);
      setUploadProgressLabel(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const commitQueueItem = async (item: QueueDocItem, liquidarMatchId?: string) => {
    const res = await fetch('/api/brain/commit-document-entry', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        naturezaOperacao: item.form.naturezaOperacao,
        tipoDocumentoCodigo: item.form.tipoDocumentoCodigo,
        contraparteNome: item.form.contraparteNome,
        contraparteNuit: item.form.contraparteNuit,
        numeroDocumento: item.form.numeroDocumento,
        dataEmissao: item.form.dataEmissao,
        descricao: item.form.descricao,
        categoria: item.form.categoria,
        subtotalMzn: Number(item.form.subtotalMzn) || 0,
        taxaIva: Number(item.form.taxaIva) || 0,
        valorIvaMzn: Number(item.form.valorIvaMzn) || 0,
        valorTotalMzn: Number(item.form.valorTotalMzn) || 0,
        estado: item.form.estado,
        metodoPagamento: item.form.metodoPagamento,
        forcarDuplicado: item.form.forcarDuplicado,
        liquidarMatchId
      })
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('Resposta inesperada do servidor ao gravar o lançamento.');
    }
    const data = await res.json();
    if (!res.ok || !data.sucesso) {
      if (data.duplicado) {
        updateQueueItem(item.id, (prev) => ({
          ...prev,
          status: 'duplicate',
          verification: { ...(prev.verification || {}), duplicado: data.duplicado }
        }));
      }
      throw new Error(data.error || 'Erro ao lançar o documento no ERP.');
    }

    updateQueueItem(item.id, (prev) => ({
      ...prev,
      status: liquidarMatchId ? 'settled' : 'committed',
      errorMsg: undefined,
      warningMsg: data.avisoEstado || prev.warningMsg,
      verification: prev.verification
        ? { ...prev.verification, duplicado: null, pendenteParaLiquidar: liquidarMatchId ? null : prev.verification.pendenteParaLiquidar }
        : null
    }));

    return data;
  };

  const handleCommitActive = async (liquidarMatchId?: string) => {
    if (!activeQueueItem) return;
    setCommittingInvoice(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const data = await commitQueueItem(activeQueueItem, liquidarMatchId);
      setLastCommittedNature(activeQueueItem.form.naturezaOperacao);
      setBannerSuccess(data.mensagem || 'Documento lançado com sucesso no ERP!');
      await loadLiveFinancialContext();
    } catch (err: any) {
      setBannerError(err?.message || 'Erro ao confirmar lançamento.');
    } finally {
      setCommittingInvoice(false);
    }
  };

  const handleBatchCommitReady = async () => {
    const candidates = docQueue.filter(
      (d) =>
        d.status === 'ready' &&
        !d.verification?.periodoFechado &&
        !d.verification?.duplicado &&
        Number(d.form.valorTotalMzn) > 0
    );
    if (candidates.length === 0) return;

    setCommittingInvoice(true);
    setBannerError(null);
    setBannerSuccess(null);
    let okCount = 0;
    let lastNature: 'COMPRA' | 'VENDA' = 'COMPRA';

    try {
      for (const item of candidates) {
        try {
          await commitQueueItem(item);
          okCount++;
          lastNature = item.form.naturezaOperacao;
        } catch (err: any) {
          updateQueueItem(item.id, (prev) => ({ ...prev, errorMsg: err?.message }));
        }
      }
      if (okCount > 0) {
        setLastCommittedNature(lastNature);
        setBannerSuccess(`${okCount} de ${candidates.length} documentos lançados em lote no ERP com actualização automática do IVA e PGC.`);
        await loadLiveFinancialContext();
      }
    } finally {
      setCommittingInvoice(false);
    }
  };

  const handleRunExample = async (type: 'compra' | 'venda') => {
    setLoadingInvoice(true);
    setBannerError(null);
    setBannerSuccess(null);
    setUploadProgressLabel(
      type === 'venda' ? 'A simular leitura de Factura de Venda...' : 'A simular leitura de Factura TotalEnergies...'
    );
    try {
      await processSingleDocument({
        base64: type === 'venda' ? 'demo_base64_venda' : 'demo_base64_invoice',
        mimeType: 'application/pdf',
        fileName: type === 'venda' ? 'Exemplo_Venda_MozLog_FT.pdf' : 'Exemplo_TotalEnergies_FR.pdf',
        sizeKb: 142,
        autoSave: processingMode === 'auto'
      });
    } catch (err: any) {
      setBannerError(err?.message || 'Erro ao simular leitura.');
    } finally {
      setLoadingInvoice(false);
      setUploadProgressLabel(null);
    }
  };

  const handleExportSessionCsv = () => {
    if (docQueue.length === 0) return;
    let csv = '\uFEFFFicheiro;Natureza;Tipo;Entidade;NUIT;Numero;Data;Base (MZN);IVA (MZN);Retencao (MZN);Total (MZN);Estado IA\n';
    docQueue.forEach((d) => {
      const f = d.form;
      csv += `"${d.fileName.replace(/"/g, '""')}";"${f.naturezaOperacao}";"${f.tipoDocumentoCodigo}";"${f.contraparteNome.replace(/"/g, '""')}";"${f.contraparteNuit}";"${f.numeroDocumento}";"${f.dataEmissao}";${Number(f.subtotalMzn || 0).toFixed(2)};${Number(f.valorIvaMzn || 0).toFixed(2)};${Number(f.retencaoFonteMzn || 0).toFixed(2)};${Number(f.valorTotalMzn || 0).toFixed(2)};"${d.status}"\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clickpay_ia_auditoria_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // =========================================================
  // MÓDULO 2: COBRANÇA ACTIVA (AR LIGADO ÀS VENDAS REAIS)
  // =========================================================
  const [arSearch, setArSearch] = useState<string>('');
  const [arDelayFilter, setArDelayFilter] = useState<'all' | '7' | '15'>('all');
  const [selectedArId, setSelectedArId] = useState<string | null>(null);
  const [arManualMode, setArManualMode] = useState<boolean>(false);
  const [arManualDebt, setArManualDebt] = useState({
    cliente: '',
    telefone: '+25884',
    email: '',
    factura: 'FT-2026/',
    valorMT: 0,
    diasAtraso: 7
  });
  const [arChannel, setArChannel] = useState<'WhatsApp' | 'Email' | 'SMS'>('WhatsApp');
  const [arTone, setArTone] = useState<'auto' | 'cordial' | 'assertivo' | 'formal'>('auto');
  const [arPhoneInput, setArPhoneInput] = useState<string>('');
  const [arEmailInput, setArEmailInput] = useState<string>('');
  const [arNoteExtra, setArNoteExtra] = useState<string>('');
  const [loadingDunning, setLoadingDunning] = useState<boolean>(false);
  const [dunningMessage, setDunningMessage] = useState<string>('');
  const [arActionFeedback, setArActionFeedback] = useState<string | null>(null);

  const filteredReceivables = useMemo(() => {
    return pendingReceivables.filter((v) => {
      const matchesSearch =
        !arSearch.trim() ||
        v.cliente.toLowerCase().includes(arSearch.toLowerCase()) ||
        v.numero_factura.toLowerCase().includes(arSearch.toLowerCase());
      const matchesDays =
        arDelayFilter === 'all' ? true : arDelayFilter === '7' ? v.diasAtraso >= 7 : v.diasAtraso >= 15;
      return matchesSearch && matchesDays;
    });
  }, [pendingReceivables, arSearch, arDelayFilter]);

  const activeArTarget = useMemo(() => {
    if (arManualMode || filteredReceivables.length === 0) {
      return arManualDebt;
    }
    const found = filteredReceivables.find((v) => v.id === selectedArId) || filteredReceivables[0];
    return {
      id: found.id,
      cliente: found.cliente,
      telefone: arPhoneInput,
      email: arEmailInput,
      factura: found.numero_factura,
      valorMT: found.total_com_iva,
      diasAtraso: found.diasAtraso
    };
  }, [arManualMode, arManualDebt, filteredReceivables, selectedArId, arPhoneInput, arEmailInput]);

  const handleGenerateDunning = async () => {
    if (!activeArTarget.cliente || !activeArTarget.factura) return;
    setLoadingDunning(true);
    setArActionFeedback(null);
    try {
      const res = await fetch('/api/brain/dunning-message', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          clienteNome: activeArTarget.cliente,
          numeroFactura: activeArTarget.factura,
          valorMzn: activeArTarget.valorMT,
          diasAtraso: activeArTarget.diasAtraso,
          canal: arChannel,
          tomPersonalizado: arTone === 'auto' ? undefined : arTone,
          empresaNome: company.nome,
          mpesaNumero: company.telefone || '+258 84 990 0112',
          emolaNumero: '+258 86 990 0112',
          ibanSimo: '000100000033141505157',
          notaExtra: arNoteExtra
        })
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) return;
      const data = await res.json();
      if (data.sucesso) {
        setDunningMessage(data.mensagem);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingDunning(false);
    }
  };

  const handleSettleArInvoice = async (vendaId: string) => {
    setArActionFeedback(null);
    try {
      const res = await fetch(`/api/vendas/${vendaId}/liquidar`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ metodo: 'Transferencia_Bancaria' })
      });
      const data = await res.json();
      if (!res.ok) {
        setArActionFeedback(data?.error || 'Não foi possível liquidar esta factura neste momento.');
        return;
      }
      setArActionFeedback('Factura marcada como Cobrada e lançada no Livro de Caixa!');
      await loadLiveFinancialContext();
    } catch {
      setArActionFeedback('Erro ao comunicar liquidação com o servidor.');
    }
  };

  // =========================================================
  // MÓDULO 3: SENTINELA DE CONTRATOS REAIS (PDF/JPG/TEXTO)
  // =========================================================
  const contractFileInputRef = useRef<HTMLInputElement | null>(null);
  const [contractTitle, setContractTitle] = useState<string>('');
  const [contractText, setContractText] = useState<string>('');
  const [loadingContract, setLoadingContract] = useState<boolean>(false);
  const [contractError, setContractError] = useState<string | null>(null);
  const [contractList, setContractList] = useState<ContractAuditRecord[]>([]);
  const [activeContractId, setActiveContractId] = useState<string | null>(null);

  const activeContract = useMemo(
    () => contractList.find((c) => c.id === activeContractId) || contractList[0] || null,
    [contractList, activeContractId]
  );

  const runContractAnalysis = async (payload: {
    tituloContrato: string;
    origem: string;
    textoContrato?: string;
    base64?: string;
    mimeType?: string;
    fileName?: string;
  }) => {
    setLoadingContract(true);
    setContractError(null);
    try {
      const res = await fetch('/api/brain/analyze-contract', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          tituloContrato: payload.tituloContrato,
          textoContrato: payload.textoContrato,
          base64: payload.base64,
          mimeType: payload.mimeType,
          fileName: payload.fileName
        })
      });
      const data = await res.json();
      if (!res.ok || !data.sucesso) {
        throw new Error(data?.error || 'Não foi possível analisar o contrato.');
      }
      const record: ContractAuditRecord = {
        id: `ctr-${Date.now()}`,
        titulo: payload.tituloContrato || payload.fileName || 'Contrato Auditado',
        origem: payload.origem,
        analise: data.analise,
        timestamp: new Date().toLocaleTimeString('pt-MZ', { hour: '2-digit', minute: '2-digit' })
      };
      setContractList((prev) => [record, ...prev].slice(0, 10));
      setActiveContractId(record.id);
    } catch (err: any) {
      setContractError(err?.message || 'Erro na análise contratual.');
    } finally {
      setLoadingContract(false);
    }
  };

  const handleContractFileUpload = async (file: File | null) => {
    if (!file) return;
    const mime =
      (file.type || '').toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : (file.type || '').toLowerCase() || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
    if (file.size > 10 * 1024 * 1024) {
      setContractError('O ficheiro do contrato excede 10 MB.');
      return;
    }
    const base64 = await readFileAsDataUrl(file);
    await runContractAnalysis({
      tituloContrato: contractTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
      origem: file.name,
      base64,
      mimeType: mime,
      fileName: file.name
    });
    if (contractFileInputRef.current) contractFileInputRef.current.value = '';
  };

  // =========================================================
  // MÓDULO 4: CONSULTOR FISCAL & NORMAS PERSONALIZÁVEIS
  // =========================================================
  const policyStorageKey = `clickpay_policy_rules_${company?.nuit || company?.nome || 'default'}`;
  const [policySettings, setPolicySettings] = useState<PolicySettings>(() => {
    try {
      const saved = localStorage.getItem(policyStorageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
    return {
      diariaMaputo: 2500,
      diariaProvincias: 3500,
      diariaCaboDelgado: 4500,
      limiteRefeicao: 1800,
      valorKm: 18,
      tectoSemNuit: 500
    };
  });
  const [showPolicyConfig, setShowPolicyConfig] = useState<boolean>(false);
  const [policyQuestion, setPolicyQuestion] = useState<string>('');
  const [queryLoading, setQueryLoading] = useState<boolean>(false);
  const [policyResponses, setPolicyResponses] = useState<Array<{ sender: 'user' | 'engine'; text: string }>>([
    {
      sender: 'engine',
      text: `Consultor Fiscal e de Normas activo para ${company.nome || 'a sua empresa'} (${company.regime_fiscal_pme || 'Regime Geral IVA 16%'}). Pergunte sobre diárias internas, deduções de IVA (Art. 28 CIVA), retenções na fonte, INSS ou prazos fiscais da AT.`
    }
  ]);

  const updatePolicyField = (field: keyof PolicySettings, val: number) => {
    setPolicySettings((prev) => {
      const next = { ...prev, [field]: Math.max(0, val || 0) };
      try {
        localStorage.setItem(policyStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSendPolicyQuestion = async (perguntaTexto?: string) => {
    const q = (perguntaTexto || policyQuestion).trim();
    if (!q) return;
    const newHistory = [...policyResponses, { sender: 'user' as const, text: q }];
    setPolicyResponses(newHistory);
    setPolicyQuestion('');
    setQueryLoading(true);

    try {
      const res = await fetch('/api/brain/policy-query', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ pergunta: q, politicasEmpresa: policySettings })
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        throw new Error('Resposta inválida');
      }
      const data = await res.json();
      if (data.sucesso) {
        setPolicyResponses([...newHistory, { sender: 'engine', text: data.resposta }]);
      }
    } catch {
      setPolicyResponses([
        ...newHistory,
        { sender: 'engine', text: 'Não foi possível contactar o consultor neste momento. Tente novamente em instantes.' }
      ]);
    } finally {
      setQueryLoading(false);
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2500);
  };

  const saldoIvaVal = Number(liveIva?.saldoIVA || 0);

  return (
    <div className="space-y-6">
      {/* Cabeçalho Estratégico ClickPay IA */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 sm:p-8 border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-semibold text-blue-300 tracking-wide">
              ClickPay IA · Centro de Automação Contabilística e Fiscal
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <Brain className="text-blue-400 w-7 h-7 shrink-0" />
              <span>Automação Documental, Cobrança e Auditoria Fiscal</span>
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Leitura inteligente de facturas e recibos (PDF e imagem) com separação automática entre Compras e Vendas, recuperação activa ligada às facturas em aberto, análise jurídica de contratos e consultoria fiscal AT/INSS.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveAssistant('ar')}
              className="text-left p-3.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer"
            >
              <div className="text-[11px] text-slate-400">Por Receber (AR)</div>
              <div className="text-base font-bold text-white font-mono tabular-nums mt-0.5">
                {totalPendingAR.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
              </div>
              <div className="text-[11px] text-emerald-400 mt-0.5">
                {pendingReceivables.length} {pendingReceivables.length === 1 ? 'factura pendente' : 'facturas pendentes'}
              </div>
            </button>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[11px] text-slate-400">Por Pagar (AP)</div>
              <div className="text-base font-bold text-white font-mono tabular-nums mt-0.5">
                {totalPendingAP.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
              </div>
              <div className="text-[11px] text-blue-300 mt-0.5">
                {pendingPayables.length} {pendingPayables.length === 1 ? 'compra em aberto' : 'compras em aberto'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[11px] text-slate-400">Apuramento IVA</div>
              <div className={`text-base font-bold font-mono tabular-nums mt-0.5 ${saldoIvaVal > 0 ? 'text-amber-300' : 'text-emerald-400'}`}>
                {Math.abs(saldoIvaVal).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {saldoIvaVal > 0 ? 'A entregar ao Estado' : 'Crédito a recuperar'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[11px] text-slate-400">Empresa &amp; NUIT</div>
              <div className="text-xs font-bold text-white truncate max-w-[160px] mt-1">
                {company.nome || 'ClickPay ERP'}
              </div>
              <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                NUIT: {company.nuit || 'Não definido'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Navegação dos 4 Módulos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveAssistant('ap')}
          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
            activeAssistant === 'ap'
              ? 'bg-blue-900 text-white border-blue-900'
              : 'bg-white text-slate-800 border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className={`p-2 rounded-lg shrink-0 ${activeAssistant === 'ap' ? 'bg-white/15 text-white' : 'bg-blue-50 text-blue-800'}`}>
            <FileCheck2 size={18} />
          </div>
          <div className="min-w-0">
            <div className={`text-[11px] font-medium ${activeAssistant === 'ap' ? 'text-blue-200' : 'text-slate-500'}`}>
              01 · Principal
            </div>
            <h3 className="text-sm font-bold leading-snug">Leitor PDF/JPG IA</h3>
            <p className={`text-xs mt-0.5 ${activeAssistant === 'ap' ? 'text-blue-100' : 'text-slate-500'}`}>
              Compras &amp; Vendas em lote
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveAssistant('ar')}
          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
            activeAssistant === 'ar'
              ? 'bg-emerald-900 text-white border-emerald-900'
              : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className={`p-2 rounded-lg shrink-0 ${activeAssistant === 'ar' ? 'bg-white/15 text-white' : 'bg-emerald-50 text-emerald-800'}`}>
            <Send size={18} />
          </div>
          <div className="min-w-0">
            <div className={`text-[11px] font-medium ${activeAssistant === 'ar' ? 'text-emerald-200' : 'text-slate-500'}`}>
              02 · {pendingReceivables.length} em aberto
            </div>
            <h3 className="text-sm font-bold leading-snug">Cobrança Activa AR</h3>
            <p className={`text-xs mt-0.5 ${activeAssistant === 'ar' ? 'text-emerald-100' : 'text-slate-500'}`}>
              Facturas vencidas reais
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveAssistant('contracts')}
          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
            activeAssistant === 'contracts'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400'
          }`}
        >
          <div className={`p-2 rounded-lg shrink-0 ${activeAssistant === 'contracts' ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-800'}`}>
            <ShieldAlert size={18} />
          </div>
          <div className="min-w-0">
            <div className={`text-[11px] font-medium ${activeAssistant === 'contracts' ? 'text-slate-300' : 'text-slate-500'}`}>
              03 · PDF ou Texto
            </div>
            <h3 className="text-sm font-bold leading-snug">Sentinela Contratos</h3>
            <p className={`text-xs mt-0.5 ${activeAssistant === 'contracts' ? 'text-slate-200' : 'text-slate-500'}`}>
              Riscos, prazos e IPC
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveAssistant('policy')}
          className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
            activeAssistant === 'policy'
              ? 'bg-amber-900 text-white border-amber-900'
              : 'bg-white text-slate-800 border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className={`p-2 rounded-lg shrink-0 ${activeAssistant === 'policy' ? 'bg-white/15 text-white' : 'bg-amber-50 text-amber-800'}`}>
            <HelpCircle size={18} />
          </div>
          <div className="min-w-0">
            <div className={`text-[11px] font-medium ${activeAssistant === 'policy' ? 'text-amber-200' : 'text-slate-500'}`}>
              04 · AT / INSS / Interno
            </div>
            <h3 className="text-sm font-bold leading-snug">Consultor Fiscal</h3>
            <p className={`text-xs mt-0.5 ${activeAssistant === 'policy' ? 'text-amber-100' : 'text-slate-500'}`}>
              Normas e legislação MZ
            </p>
          </div>
        </button>
      </div>

      {/* Área Principal do Módulo Activo */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-8">
        {/* ========================================================= */}
        {/* MÓDULO 1: LEITOR INTELIGENTE & LANÇAMENTO EM LOTE */}
        {/* ========================================================= */}
        {activeAssistant === 'ap' && (
          <div className="space-y-6">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-5 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Leitor Inteligente de Facturas &amp; Recibos (Compras e Vendas)
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Carregue até 10 ficheiros (PDF, JPG, PNG, WebP). O motor identifica Emitente vs Adquirente pelo NUIT de{' '}
                  <strong className="text-slate-700">{company.nome}</strong>, confere o IVA (Art. 28 CIVA) e pré-visualiza o impacto contábil PGC.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowRiskInfo((v) => !v)}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Info size={14} className="text-blue-700" />
                  <span>Vantagens &amp; Salvaguardas</span>
                  {showRiskInfo ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                <button
                  type="button"
                  onClick={() => handleRunExample('compra')}
                  disabled={loadingInvoice || committingInvoice}
                  className="px-3.5 py-2 bg-white border border-slate-300 hover:border-blue-500 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  Exemplo Compra
                </button>
                <button
                  type="button"
                  onClick={() => handleRunExample('venda')}
                  disabled={loadingInvoice || committingInvoice}
                  className="px-3.5 py-2 bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  Exemplo Venda
                </button>
              </div>
            </div>

            {showRiskInfo && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-4 px-5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                <div className="space-y-1.5">
                  <div className="font-bold text-emerald-800 flex items-center gap-1.5">
                    <ShieldCheck size={15} />
                    <span>Vantagens Competitivas</span>
                  </div>
                  <ul className="space-y-1 text-slate-600 list-disc pl-4">
                    <li>Leitura em lote (1 a 10 facturas/recibos de uma só vez) com fila de conferência e visualização do documento original lado a lado.</li>
                    <li>Auditoria automática ao Art. 28 do CIVA: alerta quando o NUIT da sua empresa falta numa factura de compra (impedindo dedução indevida do IVA).</li>
                    <li>Conferência aritmética automática (Base + IVA - Retenção = Total) e deteção de duplicados ou facturas pendentes para liquidação.</li>
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <div className="font-bold text-amber-800 flex items-center gap-1.5">
                    <AlertTriangle size={15} />
                    <span>Cuidados &amp; Protecções Fiscais</span>
                  </div>
                  <ul className="space-y-1 text-slate-600 list-disc pl-4">
                    <li>Talões térmicos desbotados ou fotos tremidas podem exigir correção rápida no campo numérico antes do lançamento final.</li>
                    <li>Por segurança contábil, recomendamos manter <strong>Pré-visualizar &amp; Confirmar</strong> activo para evitar que Pró-formas (PF) entrem no IVA.</li>
                    <li>Períodos já encerrados no Dossier Fiscal são bloqueados contra lançamentos acidentais.</li>
                  </ul>
                </div>
              </div>
            )}

            {/* Barra de Modo e Upload */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 px-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <Zap size={15} className="text-blue-700 shrink-0" />
                <span>
                  <strong className="text-slate-900">Fluxo de Lançamento:</strong>{' '}
                  {processingMode === 'preview'
                    ? 'Conferência rápida antes de gravar no ERP (Recomendado).'
                    : 'Lançamento imediato após leitura (salvo duplicados ou período fechado).'}
                </span>
              </div>
              <div className="inline-flex rounded-lg bg-white border border-slate-200 p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setProcessingMode('preview')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    processingMode === 'preview' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pré-visualizar &amp; Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setProcessingMode('auto')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    processingMode === 'auto' ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Automático Directo
                </button>
              </div>
            </div>

            {bannerError && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-red-800 text-xs font-semibold">
                <XCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
                <span>{bannerError}</span>
              </div>
            )}

            {bannerSuccess && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-emerald-900 text-xs font-semibold">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  <span>{bannerSuccess}</span>
                </div>
                {onNavigateToTab && lastCommittedNature && (
                  <button
                    type="button"
                    onClick={() => onNavigateToTab('financeiro', lastCommittedNature === 'VENDA' ? 'vendas' : 'compras')}
                    className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <span>Ver em {lastCommittedNature === 'VENDA' ? 'Vendas' : 'Compras'}</span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>
            )}

            {/* Zona de Drag & Drop */}
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!loadingInvoice) setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (!loadingInvoice) handleFilesSelected(e.dataTransfer.files);
              }}
              onClick={() => !loadingInvoice && fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer flex flex-col items-center justify-center gap-2.5 ${
                isDragging ? 'border-blue-600 bg-blue-50/60' : 'border-slate-300 hover:border-blue-500 bg-slate-50/60'
              }`}
            >
              <div className="w-11 h-11 bg-blue-100 text-blue-800 rounded-xl flex items-center justify-center">
                {loadingInvoice ? <RefreshCw size={20} className="animate-spin" /> : <Upload size={20} />}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  {loadingInvoice && uploadProgressLabel
                    ? uploadProgressLabel
                    : 'Arraste e solte aqui as suas Facturas ou Recibos (PDF, JPG, PNG, WebP)'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Suporta envio individual ou em lote (até 10 ficheiros · máx. 10 MB cada)
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!loadingInvoice) fileInputRef.current?.click();
                }}
                disabled={loadingInvoice}
                className="px-4 py-2 bg-white border border-slate-300 hover:border-blue-500 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {loadingInvoice ? 'A Processar...' : 'Selecionar Ficheiro(s)'}
              </button>
            </div>

            {/* Fila de Lote (Batch Queue) */}
            {docQueue.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <Layers size={15} className="text-blue-700" />
                    <span>Fila de Documentos ({docQueue.length})</span>
                    {committedSessionCount > 0 && (
                      <span className="text-slate-500 font-normal">· {committedSessionCount} lançados</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {readyBatchCount > 1 && (
                      <button
                        type="button"
                        disabled={committingInvoice}
                        onClick={handleBatchCommitReady}
                        className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        Lançar Todos Prontos ({readyBatchCount})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleExportSessionCsv}
                      className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Download size={13} />
                      <span>Exportar CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDocQueue([]);
                        setSelectedQueueId(null);
                      }}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 hover:text-red-700 text-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
                      title="Limpar fila"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/70 text-[11px] text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">Documento</th>
                        <th className="py-2.5 px-3 font-semibold">Classificação</th>
                        <th className="py-2.5 px-3 font-semibold">Entidade</th>
                        <th className="py-2.5 px-3 font-semibold">Nº Doc</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Total (MZN)</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {docQueue.map((item) => {
                        const isSelected = activeQueueItem?.id === item.id;
                        return (
                          <tr
                            key={item.id}
                            onClick={() => setSelectedQueueId(item.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 px-4 font-medium text-slate-900 max-w-[190px] truncate">
                              {item.fileName}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] font-bold">
                              <span className={item.form.naturezaOperacao === 'VENDA' ? 'text-emerald-700' : 'text-blue-800'}>
                                {item.form.naturezaOperacao} · {item.form.tipoDocumentoCodigo}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 max-w-[180px] truncate">
                              {item.form.contraparteNome || '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                              {item.form.numeroDocumento || '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-slate-900 text-right">
                              {Number(item.form.valorTotalMzn || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">
                              {item.status === 'reading' && <span className="text-blue-700">A ler...</span>}
                              {item.status === 'ready' && <span className="text-slate-700">Por confirmar</span>}
                              {item.status === 'committed' && <span className="text-emerald-700">Lançado</span>}
                              {item.status === 'settled' && <span className="text-emerald-700">Liquidado</span>}
                              {item.status === 'duplicate' && <span className="text-amber-700">Duplicado</span>}
                              {item.status === 'closed_period' && <span className="text-red-700">Período fechado</span>}
                              {item.status === 'error' && <span className="text-red-700">Erro leitura</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Painel Lado a Lado: Visualizador Original + Auditoria & Conferência */}
            {activeQueueItem && activeQueueItem.status !== 'reading' && (
              <div className="border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 bg-white">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <div className="text-xs text-slate-500">
                      {activeQueueItem.fileName} · {activeQueueItem.sizeKb} KB · Período{' '}
                      <strong className="text-slate-800">{activeQueueItem.verification?.periodo || 'Actual'}</strong>
                      {activeQueueItem.ocrData?.confiancaLeitura !== undefined && (
                        <> · Confiança IA: <strong className="font-mono tabular-nums text-slate-800">{activeQueueItem.ocrData.confiancaLeitura}%</strong></>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">
                      Auditoria Fiscal &amp; Conferência do Lançamento
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeQueueItem.previewUrl && (
                      <button
                        type="button"
                        onClick={() => setShowDocumentPreview((v) => !v)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {showDocumentPreview ? <EyeOff size={14} /> : <Eye size={14} />}
                        <span>{showDocumentPreview ? 'Ocultar Original' : 'Ver Original'}</span>
                      </button>
                    )}

                    <div className="inline-flex rounded-lg bg-slate-100 p-1">
                      <button
                        type="button"
                        onClick={() => handleNaturezaToggle('COMPRA')}
                        className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                          activeQueueItem.form.naturezaOperacao === 'COMPRA'
                            ? 'bg-blue-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <ShoppingCart size={13} />
                        <span>COMPRA</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNaturezaToggle('VENDA')}
                        className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                          activeQueueItem.form.naturezaOperacao === 'VENDA'
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <TrendingUp size={13} />
                        <span>VENDA</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className={`grid grid-cols-1 gap-6 ${showDocumentPreview && activeQueueItem.previewUrl ? 'xl:grid-cols-12' : ''}`}>
                  {/* Visualizador Lateral do Documento Original */}
                  {showDocumentPreview && activeQueueItem.previewUrl && (
                    <div className="xl:col-span-5 border border-slate-200 rounded-xl bg-slate-50 overflow-hidden flex flex-col min-h-[340px] max-h-[640px]">
                      <div className="px-3.5 py-2 border-b border-slate-200 bg-white flex items-center justify-between text-xs text-slate-600">
                        <span className="font-semibold flex items-center gap-1.5 truncate">
                          {activeQueueItem.mimeType.includes('pdf') ? <FileText size={14} /> : <ImageIcon size={14} />}
                          <span className="truncate">{activeQueueItem.fileName}</span>
                        </span>
                      </div>
                      <div className="flex-1 overflow-auto flex items-center justify-center p-2">
                        {activeQueueItem.mimeType.includes('pdf') ? (
                          <object
                            data={activeQueueItem.previewUrl}
                            type="application/pdf"
                            className="w-full h-[540px] rounded-lg bg-white"
                          >
                            <p className="text-xs text-slate-500 p-4 text-center">
                              Pré-visualização de PDF não suportada neste browser. Confira os dados extraídos ao lado.
                            </p>
                          </object>
                        ) : (
                          <img
                            src={activeQueueItem.previewUrl}
                            alt={activeQueueItem.fileName}
                            className="max-w-full max-h-[560px] object-contain rounded-lg"
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Formulário & Auditoria Fiscal */}
                  <div className={`${showDocumentPreview && activeQueueItem.previewUrl ? 'xl:col-span-7' : ''} space-y-4`}>
                    {activeQueueItem.errorMsg && (
                      <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 font-semibold">
                        {activeQueueItem.errorMsg}
                      </div>
                    )}

                    {/* Parecer IA + Auditoria Art. 28 CIVA + Matemática */}
                    {activeQueueItem.ocrData && (
                      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 space-y-1.5">
                        <div>
                          <strong className="text-slate-900">Classificação:</strong> {activeQueueItem.ocrData.motivoClassificacao}
                        </div>
                        {activeQueueItem.ocrData.observacoesFiscais && (
                          <div className="text-slate-600">
                            <strong className="text-slate-800">Parecer AT:</strong> {activeQueueItem.ocrData.observacoesFiscais}
                          </div>
                        )}
                        {activeQueueItem.ocrData.contaPgcSugerida && (
                          <div className="text-blue-900 font-mono text-[11px] pt-1 border-t border-slate-200">
                            PGC-NIRF: {activeQueueItem.ocrData.contaPgcSugerida}
                          </div>
                        )}
                      </div>
                    )}

                    {activeQueueItem.ocrData?.elegivelIvaDedutivel === false && activeQueueItem.ocrData?.alertaIvaDedutivel && (
                      <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 flex items-start gap-2.5">
                        <AlertTriangle size={16} className="text-amber-700 shrink-0 mt-0.5" />
                        <span>{activeQueueItem.ocrData.alertaIvaDedutivel}</span>
                      </div>
                    )}

                    {activeQueueItem.ocrData?.somaConferida === false && (
                      <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 flex items-start gap-2.5">
                        <AlertTriangle size={16} className="text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          Diferença aritmética de {Number(activeQueueItem.ocrData.diferencaMatematicaMzn || 0).toFixed(2)} MT entre Base + IVA e Total do documento. Confira os valores abaixo antes de lançar.
                        </span>
                      </div>
                    )}

                    {activeQueueItem.verification?.periodoFechado && (
                      <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 font-semibold">
                        O período <strong>{activeQueueItem.verification.periodo}</strong> encontra-se fechado. Ajuste a data ou reabra o período no Dossier Fiscal.
                      </div>
                    )}

                    {activeQueueItem.verification?.duplicado && (
                      <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 space-y-2">
                        <div className="font-bold">
                          Possível Duplicado: já existe o documento {activeQueueItem.verification.duplicado.numero_factura} de{' '}
                          {activeQueueItem.verification.duplicado.entidade} (
                          {Number(activeQueueItem.verification.duplicado.total_com_iva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT).
                        </div>
                        <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeQueueItem.form.forcarDuplicado}
                            onChange={(e) =>
                              updateActiveForm((f) => ({ ...f, forcarDuplicado: e.target.checked }))
                            }
                          />
                          <span>Forçar lançamento mesmo existindo registo idêntico</span>
                        </label>
                      </div>
                    )}

                    {activeQueueItem.verification?.pendenteParaLiquidar && !activeQueueItem.verification?.duplicado && (
                      <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-950">
                        <div>
                          <div className="font-bold">Factura Pendente Correspondente Encontrada</div>
                          <div>
                            {activeQueueItem.verification.pendenteParaLiquidar.numero_factura} ·{' '}
                            {activeQueueItem.verification.pendenteParaLiquidar.entidade} ·{' '}
                            <span className="font-mono tabular-nums font-bold">
                              {Number(activeQueueItem.verification.pendenteParaLiquidar.total_com_iva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={committingInvoice || activeQueueItem.verification?.periodoFechado}
                          onClick={() => handleCommitActive(activeQueueItem.verification.pendenteParaLiquidar.id)}
                          className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          Liquidar Factura Pendente
                        </button>
                      </div>
                    )}

                    {/* Campos Editáveis */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Tipo Documento</label>
                        <select
                          value={activeQueueItem.form.tipoDocumentoCodigo}
                          onChange={(e) => {
                            const code = e.target.value as any;
                            const autoPaid = ['FR', 'VD', 'RC'].includes(code);
                            updateActiveForm((f) => ({
                              ...f,
                              tipoDocumentoCodigo: code,
                              estado:
                                code === 'PF'
                                  ? 'Pendente'
                                  : autoPaid
                                  ? f.naturezaOperacao === 'VENDA'
                                    ? 'Cobrado'
                                    : 'Pago'
                                  : 'Pendente'
                            }));
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        >
                          <option value="FT">FT · Factura (Crédito)</option>
                          <option value="FR">FR · Factura-Recibo (Paga)</option>
                          <option value="VD">VD · Venda a Dinheiro / POS</option>
                          <option value="RC">RC · Recibo de Liquidação</option>
                          <option value="NC">NC · Nota de Crédito</option>
                          <option value="PF">PF · Pró-Forma / Cotação</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          {activeQueueItem.form.naturezaOperacao === 'VENDA' ? 'Cliente *' : 'Fornecedor *'}
                        </label>
                        <input
                          type="text"
                          value={activeQueueItem.form.contraparteNome}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, contraparteNome: e.target.value }))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          NUIT ({/^\d{9}$/.test(activeQueueItem.form.contraparteNuit.replace(/\D/g, '')) ? '9 dígitos OK' : 'Verificar'})
                        </label>
                        <input
                          type="text"
                          value={activeQueueItem.form.contraparteNuit}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, contraparteNuit: e.target.value }))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Nº Documento *</label>
                        <input
                          type="text"
                          value={activeQueueItem.form.numeroDocumento}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, numeroDocumento: e.target.value }))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Data Emissão</label>
                        <input
                          type="date"
                          value={activeQueueItem.form.dataEmissao}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, dataEmissao: e.target.value }))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Categoria Contábil</label>
                        <select
                          value={activeQueueItem.form.categoria}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, categoria: e.target.value }))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        >
                          {(activeQueueItem.form.naturezaOperacao === 'VENDA' ? VENDA_CATEGORIAS : COMPRA_CATEGORIAS).map((cat) => (
                            <option key={cat.value} value={cat.value}>
                              {cat.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Estado Financeiro</label>
                        <select
                          value={activeQueueItem.form.estado}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, estado: e.target.value as any }))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        >
                          <option value="Pendente">Pendente (A Prazo)</option>
                          <option value={activeQueueItem.form.naturezaOperacao === 'VENDA' ? 'Cobrado' : 'Pago'}>
                            {activeQueueItem.form.naturezaOperacao === 'VENDA' ? 'Cobrado (Liquidado)' : 'Pago (Liquidado)'}
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Meio Pagamento</label>
                        <select
                          value={activeQueueItem.form.metodoPagamento}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, metodoPagamento: e.target.value as any }))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        >
                          <option value="Transferencia_Bancaria">Transferência Bancária</option>
                          <option value="M-Pesa">M-Pesa</option>
                          <option value="E-Mola">e-Mola</option>
                          <option value="Caixa">Caixa / Numerário</option>
                          <option value="Outro">Outro</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Descrição</label>
                        <input
                          type="text"
                          value={activeQueueItem.form.descricao}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, descricao: e.target.value }))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    {/* Valores Financeiros */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-200">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Base Tributável (MT)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={activeQueueItem.form.subtotalMzn}
                          onChange={(e) => handleFinancialRecalc(e.target.value, activeQueueItem.form.taxaIva)}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          IVA ({Number(activeQueueItem.form.valorIvaMzn || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT)
                        </label>
                        <select
                          value={activeQueueItem.form.taxaIva}
                          onChange={(e) => handleFinancialRecalc(activeQueueItem.form.subtotalMzn, Number(e.target.value))}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-blue-900 focus:outline-none focus:border-blue-500"
                        >
                          <option value={16}>16% (Geral)</option>
                          <option value={5}>5% (Reduzida)</option>
                          <option value={0}>0% (Isento)</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Retenção Fonte (MT)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={activeQueueItem.form.retencaoFonteMzn}
                          onChange={(e) => handleFinancialRecalc(activeQueueItem.form.subtotalMzn, activeQueueItem.form.taxaIva, e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Total Final (MT)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={activeQueueItem.form.valorTotalMzn}
                          onChange={(e) => updateActiveForm((f) => ({ ...f, valorTotalMzn: e.target.value }))}
                          className="w-full px-3 py-2 bg-emerald-50 border border-emerald-300 rounded-lg text-xs font-mono tabular-nums font-bold text-emerald-900 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Itens Extraídos da Factura */}
                    {Array.isArray(activeQueueItem.ocrData?.itens) && activeQueueItem.ocrData.itens.length > 0 && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                          Linhas / Artigos Detectados ({activeQueueItem.ocrData.itens.length})
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[11px]">
                            <thead className="text-slate-500 border-b border-slate-100">
                              <tr>
                                <th className="py-1.5 px-3 font-medium">Descrição</th>
                                <th className="py-1.5 px-2 font-medium text-right">Qtd</th>
                                <th className="py-1.5 px-2 font-medium text-right">Unitário</th>
                                <th className="py-1.5 px-3 font-medium text-right">Subtotal</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(activeQueueItem.ocrData.itens as ExtractedLineItem[]).map((it, idx) => (
                                <tr key={idx}>
                                  <td className="py-1.5 px-3 text-slate-800">{it.descricao}</td>
                                  <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">{it.quantidade}</td>
                                  <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                                    {Number(it.precoUnitarioMzn || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                                  </td>
                                  <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                                    {Number(it.totalLinhaMzn || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Botão Final de Confirmação */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
                      <div className="text-[11px] text-slate-500">
                        {activeQueueItem.status === 'committed' || activeQueueItem.status === 'settled'
                          ? 'Este documento já foi gravado no ERP nesta sessão.'
                          : 'Ao confirmar, os livros financeiros, apuramento de IVA e PGC são actualizados.'}
                      </div>
                      <button
                        type="button"
                        disabled={
                          committingInvoice ||
                          activeQueueItem.verification?.periodoFechado ||
                          activeQueueItem.status === 'committed' ||
                          activeQueueItem.status === 'settled'
                        }
                        onClick={() => handleCommitActive()}
                        className={`px-5 py-2.5 text-white text-xs font-bold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                          activeQueueItem.form.naturezaOperacao === 'VENDA'
                            ? 'bg-emerald-700 hover:bg-emerald-800'
                            : 'bg-blue-900 hover:bg-blue-950'
                        }`}
                      >
                        {committingInvoice ? (
                          <>
                            <RefreshCw size={14} className="animate-spin" />
                            <span>A Lançar...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={15} />
                            <span>
                              {activeQueueItem.status === 'committed' || activeQueueItem.status === 'settled'
                                ? 'Já Lançado no ERP'
                                : `Confirmar & Lançar em ${activeQueueItem.form.naturezaOperacao === 'VENDA' ? 'Vendas' : 'Compras'}`}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* MÓDULO 2: COBRANÇA ACTIVA AR LIGADA ÀS FACTURAS REAIS */}
        {/* ========================================================= */}
        {activeAssistant === 'ar' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Cobrança Activa Inteligente (Facturas Pendentes Reais)
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Lista em tempo real as facturas de venda em aberto da sua empresa, calcula os dias de atraso e redige cobranças personalizadas para WhatsApp, Email ou SMS.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setArManualMode((v) => !v)}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {arManualMode ? 'Ver Facturas do ERP' : 'Preencher Manualmente'}
                </button>
                <button
                  type="button"
                  onClick={loadLiveFinancialContext}
                  className="px-3 py-2 bg-white border border-slate-300 hover:border-emerald-500 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw size={13} className={loadingContext ? 'animate-spin' : ''} />
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            {arActionFeedback && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3">
                <span>{arActionFeedback}</span>
                {onNavigateToTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateToTab('financeiro', 'vendas')}
                    className="px-3 py-1 bg-emerald-700 text-white rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Abrir Vendas
                  </button>
                )}
              </div>
            )}

            {!arManualMode && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-sm">
                    <Search size={14} className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={arSearch}
                      onChange={(e) => setArSearch(e.target.value)}
                      placeholder="Filtrar cliente ou nº de factura..."
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-100 p-1 shrink-0">
                    {[
                      { id: 'all', label: `Todas (${pendingReceivables.length})` },
                      { id: '7', label: '+7 dias' },
                      { id: '15', label: '+15 dias' }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setArDelayFilter(tab.id as any)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          arDelayFilter === tab.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredReceivables.length === 0 ? (
                  <div className="p-8 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50/50 space-y-2">
                    <p className="text-xs font-bold text-slate-800">
                      Nenhuma factura de venda pendente encontrada no filtro actual
                    </p>
                    <p className="text-xs text-slate-500">
                      Emita facturas a crédito em Vendas, carregue-as no Módulo 1 ou clique em &ldquo;Preencher Manualmente&rdquo; acima para redigir uma cobrança.
                    </p>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto max-h-[260px]">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200 sticky top-0">
                          <tr>
                            <th className="py-2.5 px-4 font-semibold">Cliente</th>
                            <th className="py-2.5 px-3 font-semibold">Factura</th>
                            <th className="py-2.5 px-3 font-semibold">Emissão</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Atraso</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Valor (MZN)</th>
                            <th className="py-2.5 px-4 font-semibold text-right">Acção</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredReceivables.map((v) => {
                            const selected = activeArTarget && 'id' in activeArTarget && activeArTarget.id === v.id;
                            return (
                              <tr
                                key={v.id}
                                onClick={() => {
                                  setSelectedArId(v.id);
                                  setDunningMessage('');
                                }}
                                className={`cursor-pointer ${selected ? 'bg-emerald-50/70' : 'bg-white hover:bg-slate-50'}`}
                              >
                                <td className="py-2.5 px-4 font-semibold text-slate-900">{v.cliente}</td>
                                <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">{v.numero_factura}</td>
                                <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">{v.data}</td>
                                <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                                  v.diasAtraso >= 15 ? 'text-red-700' : v.diasAtraso >= 7 ? 'text-amber-700' : 'text-slate-700'
                                }`}>
                                  {v.diasAtraso}d
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                                  {Number(v.total_com_iva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSettleArInvoice(v.id);
                                    }}
                                    className="px-2.5 py-1 bg-white border border-slate-300 hover:border-emerald-600 text-emerald-800 text-[11px] font-semibold rounded-md cursor-pointer whitespace-nowrap"
                                  >
                                    Liquidar
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {arManualMode && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Nome do Cliente *</label>
                  <input
                    type="text"
                    value={arManualDebt.cliente}
                    onChange={(e) => setArManualDebt({ ...arManualDebt, cliente: e.target.value })}
                    placeholder="Ex: Construtora Rovuma Lda"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Nº Factura *</label>
                  <input
                    type="text"
                    value={arManualDebt.factura}
                    onChange={(e) => setArManualDebt({ ...arManualDebt, factura: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Valor em Dívida (MT)</label>
                  <input
                    type="number"
                    value={arManualDebt.valorMT}
                    onChange={(e) => setArManualDebt({ ...arManualDebt, valorMT: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Dias em Atraso</label>
                  <input
                    type="number"
                    min="0"
                    value={arManualDebt.diasAtraso}
                    onChange={(e) => setArManualDebt({ ...arManualDebt, diasAtraso: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            )}

            {/* Painel de Redação & Contacto */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">WhatsApp / Tel. Cliente (opcional)</label>
                  <input
                    type="text"
                    value={arManualMode ? arManualDebt.telefone : arPhoneInput}
                    onChange={(e) =>
                      arManualMode
                        ? setArManualDebt({ ...arManualDebt, telefone: e.target.value })
                        : setArPhoneInput(e.target.value)
                    }
                    placeholder="+258 84 000 0000"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Email Cliente (opcional)</label>
                  <input
                    type="email"
                    value={arManualMode ? arManualDebt.email : arEmailInput}
                    onChange={(e) =>
                      arManualMode
                        ? setArManualDebt({ ...arManualDebt, email: e.target.value })
                        : setArEmailInput(e.target.value)
                    }
                    placeholder="financeiro@cliente.co.mz"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Observação / Acordo (opcional)</label>
                  <input
                    type="text"
                    value={arNoteExtra}
                    onChange={(e) => setArNoteExtra(e.target.value)}
                    placeholder="Ex: Solicitar envio do TALÃO até sexta"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex rounded-lg bg-white border border-slate-200 p-1">
                    {(['WhatsApp', 'Email', 'SMS'] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setArChannel(c)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                          arChannel === c ? 'bg-emerald-800 text-white' : 'text-slate-600'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>

                  <select
                    value={arTone}
                    onChange={(e) => setArTone(e.target.value as any)}
                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
                  >
                    <option value="auto">Tom Automático (pelos dias de atraso)</option>
                    <option value="cordial">Tom Cordial / Preventivo</option>
                    <option value="assertivo">Tom Comercial Assertivo</option>
                    <option value="formal">Aviso Formal / Pré-Jurídico</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleGenerateDunning}
                  disabled={loadingDunning || !activeArTarget.cliente}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold text-xs rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {loadingDunning ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>A Redigir...</span>
                    </>
                  ) : (
                    <>
                      <Send size={14} />
                      <span>Gerar Aviso de Cobrança</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {dunningMessage && (
              <div className="border border-emerald-200 bg-white rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <Smartphone className="text-emerald-700" size={16} />
                    <span>
                      Mensagem Gerada ({arChannel}) · {activeArTarget.cliente} · {activeArTarget.factura}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(dunningMessage, 'dunning')}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedText === 'dunning' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                      <span>{copiedText === 'dunning' ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                    {arChannel === 'WhatsApp' && (activeArTarget.telefone || '').replace(/\D/g, '').length >= 8 && (
                      <a
                        href={`https://wa.me/${activeArTarget.telefone.replace(/\D/g, '')}?text=${encodeURIComponent(dunningMessage)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                      >
                        <ExternalLink size={13} />
                        <span>Abrir WhatsApp</span>
                      </a>
                    )}
                    {arChannel === 'Email' && (
                      <a
                        href={`mailto:${encodeURIComponent(activeArTarget.email || '')}?subject=${encodeURIComponent(`Regularização Factura ${activeArTarget.factura} — ${company.nome || 'ClickPay'}`)}&body=${encodeURIComponent(dunningMessage)}`}
                        className="px-3.5 py-1.5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                      >
                        <Mail size={13} />
                        <span>Abrir Email</span>
                      </a>
                    )}
                  </div>
                </div>
                <textarea
                  rows={7}
                  value={dunningMessage}
                  onChange={(e) => setDunningMessage(e.target.value)}
                  className="w-full p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 leading-relaxed focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* MÓDULO 3: SENTINELA DE CONTRATOS REAIS */}
        {/* ========================================================= */}
        {activeAssistant === 'contracts' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Sentinela de Contratos, Prazos &amp; Cláusulas Comerciais
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Carregue um contrato real em PDF/imagem ou cole as cláusulas para identificar renovações tácitas, prazos de pré-aviso, indexação ao IPC e cláusulas em falta segundo a lei moçambicana.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingContract}
                onClick={() =>
                  runContractAnalysis({
                    tituloContrato: 'Contrato de Manutenção de Servidores e Suporte TI',
                    origem: 'Exemplo Padrão',
                    base64: 'demo_contract',
                    mimeType: 'application/pdf'
                  })
                }
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                Auditar Contrato Exemplo
              </button>
            </div>

            {contractError && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-800">
                {contractError}
              </div>
            )}

            <input
              ref={contractFileInputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => handleContractFileUpload(e.target.files?.[0] || null)}
              className="hidden"
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 space-y-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Título / Referência do Contrato</label>
                  <input
                    type="text"
                    value={contractTitle}
                    onChange={(e) => setContractTitle(e.target.value)}
                    placeholder="Ex: Contrato Arrendamento Escritório Maputo"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Carregar PDF ou Foto do Contrato</label>
                  <button
                    type="button"
                    disabled={loadingContract}
                    onClick={() => contractFileInputRef.current?.click()}
                    className="w-full py-3 px-4 border border-dashed border-slate-300 hover:border-slate-500 bg-white rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload size={15} />
                    <span>{loadingContract ? 'A Analisar Contrato...' : 'Selecionar PDF / Imagem do Contrato'}</span>
                  </button>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Ou Cole o Texto das Cláusulas</label>
                  <textarea
                    rows={5}
                    value={contractText}
                    onChange={(e) => setContractText(e.target.value)}
                    placeholder="Cole aqui o texto integral ou as cláusulas principais do contrato..."
                    className="w-full p-3 bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-slate-500"
                  />
                </div>

                <button
                  type="button"
                  disabled={loadingContract || !contractText.trim()}
                  onClick={() =>
                    runContractAnalysis({
                      tituloContrato: contractTitle.trim() || 'Contrato Colado',
                      origem: 'Texto Colado',
                      textoContrato: contractText
                    })
                  }
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  {loadingContract ? 'A Auditar Cláusulas...' : 'Auditar Texto do Contrato'}
                </button>
              </div>

              <div className="lg:col-span-7 space-y-4">
                {activeContract ? (
                  <div className="border border-slate-200 rounded-xl p-5 space-y-4 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                      <div>
                        <div className="text-xs text-slate-500">
                          {activeContract.origem} · {activeContract.timestamp}
                          {activeContract.analise.partesEnvolvidas && ` · ${activeContract.analise.partesEnvolvidas}`}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 mt-0.5">{activeContract.titulo}</h3>
                      </div>
                      <span
                        className={`text-xs font-bold ${
                          String(activeContract.analise.nivelRiscoGeral || '').toLowerCase().includes('elev')
                            ? 'text-red-700'
                            : String(activeContract.analise.nivelRiscoGeral || '').toLowerCase().includes('baix')
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        Risco Geral: {activeContract.analise.nivelRiscoGeral || 'Médio'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-[11px] text-slate-500">Vigência &amp; Renovação</div>
                        <div className="text-xs font-bold text-slate-900 mt-0.5 font-mono tabular-nums">
                          {activeContract.analise.vigenciaMeses} meses ·{' '}
                          {activeContract.analise.renovacaoAutomatica ? 'Renovação Tácita' : 'Termo Fixo'}
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-[11px] text-slate-500">Pré-Aviso de Rescisão</div>
                        <div className="text-xs font-bold text-amber-800 mt-0.5 font-mono tabular-nums">
                          {activeContract.analise.prazoPreAvisoDias} dias de antecedência
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-[11px] text-slate-500">Valor / Reajuste</div>
                        <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">
                          {activeContract.analise.valorContrato || activeContract.analise.clausulaReajustePreco}
                        </div>
                      </div>
                    </div>

                    {activeContract.analise.penalidadeAtraso && (
                      <div className="text-xs text-slate-700">
                        <strong className="text-slate-900">Mora / Penalidades:</strong> {activeContract.analise.penalidadeAtraso}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-900">Riscos Financeiros e Jurídicos Identificados</div>
                      <ul className="space-y-1.5 text-xs text-slate-700">
                        {activeContract.analise.riscosIdentificados?.map((risco: string, idx: number) => (
                          <li key={idx} className="flex items-start gap-2">
                            <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                            <span>{risco}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {Array.isArray(activeContract.analise.clausulasRecomendadas) &&
                      activeContract.analise.clausulasRecomendadas.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-slate-100">
                          <div className="text-xs font-bold text-slate-900">Cláusulas Recomendadas a Incluir</div>
                          <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                            {activeContract.analise.clausulasRecomendadas.map((cl: string, idx: number) => (
                              <li key={idx}>{cl}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
                      <strong>Plano de Vigilância ClickPay:</strong> {activeContract.analise.recomendacaoVigilancia}
                    </div>
                  </div>
                ) : (
                  <div className="p-10 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50/50 space-y-2">
                    <ShieldAlert className="text-slate-400 mx-auto" size={28} />
                    <p className="text-xs font-bold text-slate-800">Nenhum contrato auditado nesta sessão</p>
                    <p className="text-xs text-slate-500">
                      Carregue um PDF/imagem à esquerda, cole cláusulas ou clique em &ldquo;Auditar Contrato Exemplo&rdquo;.
                    </p>
                  </div>
                )}

                {contractList.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-500 font-semibold">Auditados:</span>
                    {contractList.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveContractId(c.id)}
                        className={`px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                          activeContract?.id === c.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {c.titulo}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* MÓDULO 4: CONSULTOR FISCAL & POLÍTICAS DA EMPRESA */}
        {/* ========================================================= */}
        {activeAssistant === 'policy' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Consultor Fiscal (AT / INSS) &amp; Políticas Internas
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Esclareça dúvidas de colaboradores e gestores com base nas regras configuradas da sua empresa e na legislação moçambicana.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPolicyConfig((v) => !v)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal size={14} />
                <span>{showPolicyConfig ? 'Fechar Parâmetros' : 'Configurar Tetos da Empresa'}</span>
              </button>
            </div>

            {showPolicyConfig && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Diária Maputo (MT)</label>
                  <input
                    type="number"
                    value={policySettings.diariaMaputo}
                    onChange={(e) => updatePolicyField('diariaMaputo', Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Diária Províncias</label>
                  <input
                    type="number"
                    value={policySettings.diariaProvincias}
                    onChange={(e) => updatePolicyField('diariaProvincias', Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Cabo Delgado (MT)</label>
                  <input
                    type="number"
                    value={policySettings.diariaCaboDelgado}
                    onChange={(e) => updatePolicyField('diariaCaboDelgado', Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Refeição / Pessoa</label>
                  <input
                    type="number"
                    value={policySettings.limiteRefeicao}
                    onChange={(e) => updatePolicyField('limiteRefeicao', Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Viatura Própria / Km</label>
                  <input
                    type="number"
                    value={policySettings.valorKm}
                    onChange={(e) => updatePolicyField('valorKm', Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">Teto Sem NUIT (MT)</label>
                  <input
                    type="number"
                    value={policySettings.tectoSemNuit}
                    onChange={(e) => updatePolicyField('tectoSemNuit', Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {[
                'Posso deduzir IVA de uma factura que não tem o NUIT da nossa empresa?',
                'Qual é a diária configurada para deslocação a Nampula ou Beira?',
                'Quando devo aplicar retenção na fonte de 20% a prestadores?',
                'Qual é o prazo legal de entrega do IVA Modelo A e do INSS em Moçambique?'
              ].map((pergunta, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSendPolicyQuestion(pergunta)}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-amber-50 hover:border-amber-300 text-slate-700 text-xs font-medium rounded-lg border border-slate-200 cursor-pointer text-left"
                >
                  {pergunta}
                </button>
              ))}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3 max-h-[380px] overflow-y-auto">
              {policyResponses.map((msg, i) => (
                <div key={i} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-xl p-3.5 text-xs leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-blue-900 text-white'
                        : 'bg-white text-slate-800 border border-slate-200'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                  </div>
                </div>
              ))}
              {queryLoading && (
                <div className="flex justify-start">
                  <div className="bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-500 flex items-center gap-2">
                    <RefreshCw size={13} className="animate-spin text-amber-600" />
                    <span>A consultar normas fiscais e políticas da empresa...</span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={policyQuestion}
                onChange={(e) => setPolicyQuestion(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendPolicyQuestion()}
                placeholder="Escreva a sua dúvida fiscal (IVA, IRPS, INSS) ou sobre políticas internas..."
                className="flex-1 px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:border-amber-600"
              />
              <button
                type="button"
                onClick={() => handleSendPolicyQuestion()}
                disabled={queryLoading || !policyQuestion.trim()}
                className="px-5 py-2.5 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Send size={14} />
                <span>Consultar</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ClickPayBrain;
