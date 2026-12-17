import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Brain,
  FileCheck2,
  Send,
  ShieldAlert,
  HelpCircle,
  Sparkles,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  MessageSquare,
  DollarSign,
  ArrowRight,
  RefreshCw,
  Building,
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
  XCircle
} from 'lucide-react';
import { CompanyData } from '../types';
import { getAuthHeaders } from '../lib/authSession';

interface ClickPayBrainProps {
  company: CompanyData;
  onNavigateToTab?: (tab: string, subTab?: string) => void;
}

export const ClickPayBrain: React.FC<ClickPayBrainProps> = ({ company, onNavigateToTab }) => {
  const [activeAssistant, setActiveAssistant] = useState<'ap' | 'ar' | 'contracts' | 'policy'>('ap');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Módulo 1: Estado Leitor Multimodal & Lançamento Automático (Compras & Vendas)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [processingMode, setProcessingMode] = useState<'preview' | 'auto'>('preview');
  const [loadingInvoice, setLoadingInvoice] = useState<boolean>(false);
  const [committingInvoice, setCommittingInvoice] = useState<boolean>(false);
  const [uploadProgressLabel, setUploadProgressLabel] = useState<string | null>(null);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [invoiceResult, setInvoiceResult] = useState<any>(null);
  const [invoiceVerification, setInvoiceVerification] = useState<any>(null);
  const [invoiceSuccessMsg, setInvoiceSuccessMsg] = useState<string | null>(null);
  const [lastCommittedNature, setLastCommittedNature] = useState<'COMPRA' | 'VENDA' | null>(null);
  const [lastWarningMsg, setLastWarningMsg] = useState<string | null>(null);
  const [showRiskInfo, setShowRiskInfo] = useState<boolean>(false);
  const [selectedFileMeta, setSelectedFileMeta] = useState<{
    name: string;
    sizeKb: number;
    mimeType: string;
    previewUrl?: string;
  } | null>(null);

  const [editForm, setEditForm] = useState<{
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
    valorTotalMzn: string;
    estado: 'Pago' | 'Cobrado' | 'Pendente';
    metodoPagamento: 'Transferencia_Bancaria' | 'M-Pesa' | 'E-Mola' | 'Caixa' | 'Outro';
    forcarDuplicado: boolean;
  }>({
    naturezaOperacao: 'COMPRA',
    tipoDocumentoCodigo: 'FT',
    contraparteNome: '',
    contraparteNuit: '',
    numeroDocumento: '',
    dataEmissao: new Date().toISOString().split('T')[0],
    descricao: '',
    categoria: 'Servicos',
    subtotalMzn: '0',
    taxaIva: 16,
    valorIvaMzn: '0',
    valorTotalMzn: '0',
    estado: 'Pendente',
    metodoPagamento: 'Transferencia_Bancaria',
    forcarDuplicado: false
  });

  const [sessionHistory, setSessionHistory] = useState<
    Array<{
      id: string;
      fileName: string;
      natureza: 'COMPRA' | 'VENDA';
      tipo: string;
      entidade: string;
      numero: string;
      total: number;
      status: 'lançado' | 'liquidado' | 'duplicado' | 'pendente_revisao' | 'erro';
      timestamp: string;
    }>
  >([]);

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

  const populateEditFormFromOcr = (dados: any) => {
    const natureza: 'COMPRA' | 'VENDA' = dados?.naturezaOperacao === 'VENDA' ? 'VENDA' : 'COMPRA';
    const tipo = (['FT', 'FR', 'VD', 'RC', 'NC', 'PF'].includes(String(dados?.tipoDocumentoCodigo || '').toUpperCase())
      ? String(dados.tipoDocumentoCodigo).toUpperCase()
      : 'FT') as 'FT' | 'FR' | 'VD' | 'RC' | 'NC' | 'PF';
    const liquidado = Boolean(dados?.documentoLiquidado ?? ['FR', 'VD', 'RC'].includes(tipo));
    const estado: 'Pago' | 'Cobrado' | 'Pendente' =
      tipo === 'PF' ? 'Pendente' : liquidado ? (natureza === 'VENDA' ? 'Cobrado' : 'Pago') : 'Pendente';

    setEditForm({
      naturezaOperacao: natureza,
      tipoDocumentoCodigo: tipo,
      contraparteNome: String(dados?.contraparteNome || dados?.fornecedor || '').trim(),
      contraparteNuit: String(dados?.contraparteNuit || dados?.nuit || '').trim(),
      numeroDocumento: String(dados?.numeroFactura || '').trim(),
      dataEmissao: String(dados?.dataEmissao || new Date().toISOString().split('T')[0]).slice(0, 10),
      descricao: String(dados?.descricaoResumo || '').trim(),
      categoria: String(dados?.categoria || (natureza === 'VENDA' ? 'Servicos' : 'Servicos')),
      subtotalMzn: String(Number(dados?.subtotalMzn || 0).toFixed(2)),
      taxaIva: Number.isFinite(Number(dados?.taxaIva)) ? Number(dados.taxaIva) : 16,
      valorIvaMzn: String(Number(dados?.valorIvaMzn || 0).toFixed(2)),
      valorTotalMzn: String(Number(dados?.valorTotalMzn || 0).toFixed(2)),
      estado,
      metodoPagamento: (['Transferencia_Bancaria', 'M-Pesa', 'E-Mola', 'Caixa', 'Outro'].includes(dados?.metodoPagamento)
        ? dados.metodoPagamento
        : 'Transferencia_Bancaria') as any,
      forcarDuplicado: false
    });
  };

  const handleNaturezaToggle = (newNatureza: 'COMPRA' | 'VENDA') => {
    setEditForm(prev => {
      const validCats = (newNatureza === 'VENDA' ? VENDA_CATEGORIAS : COMPRA_CATEGORIAS).map(c => c.value);
      const nextCat = validCats.includes(prev.categoria)
        ? prev.categoria
        : newNatureza === 'VENDA'
        ? 'Servicos'
        : 'Servicos';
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

  const handleSubtotalOrTaxChange = (newSubtotalStr: string, newTax: number) => {
    const sub = Math.max(0, Number(newSubtotalStr) || 0);
    const iva = Number(((sub * newTax) / 100).toFixed(2));
    const total = Number((sub + iva).toFixed(2));
    setEditForm(prev => ({
      ...prev,
      subtotalMzn: newSubtotalStr,
      taxaIva: newTax,
      valorIvaMzn: iva.toFixed(2),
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

  const appendSessionHistory = (entry: {
    fileName: string;
    natureza: 'COMPRA' | 'VENDA';
    tipo: string;
    entidade: string;
    numero: string;
    total: number;
    status: 'lançado' | 'liquidado' | 'duplicado' | 'pendente_revisao' | 'erro';
  }) => {
    setSessionHistory(prev => [
      {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString('pt-MZ', { hour: '2-digit', minute: '2-digit' }),
        ...entry
      },
      ...prev
    ].slice(0, 10));
  };

  const processSingleDocumentPayload = async (payload: {
    base64: string;
    mimeType: string;
    fileName: string;
    sizeKb: number;
    previewUrl?: string;
    autoSave: boolean;
  }) => {
    setInvoiceError(null);
    setInvoiceSuccessMsg(null);
    setLastWarningMsg(null);
    setLastCommittedNature(null);
    setSelectedFileMeta({
      name: payload.fileName,
      sizeKb: payload.sizeKb,
      mimeType: payload.mimeType,
      previewUrl: payload.previewUrl
    });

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
      throw new Error('Resposta inesperada do servidor ao ler o documento.');
    }
    const data = await res.json();

    if (!res.ok) {
      if (data?.dados) {
        setInvoiceResult(data.dados);
        setInvoiceVerification(data.verificacao || null);
        populateEditFormFromOcr(data.dados);
      }
      throw new Error(data?.error || 'Não foi possível ler o documento.');
    }

    if (data.sucesso && data.dados) {
      setInvoiceResult(data.dados);
      setInvoiceVerification(data.verificacao || null);
      populateEditFormFromOcr(data.dados);

      const natureza: 'COMPRA' | 'VENDA' = data.dados.naturezaOperacao === 'VENDA' ? 'VENDA' : 'COMPRA';
      if (data.avisoEstado) {
        setLastWarningMsg(data.avisoEstado);
      }

      if (payload.autoSave) {
        if (data.duplicadoIgnorado) {
          setInvoiceError(
            `Documento "${data.dados.numeroFactura}" bloqueado: já existe registo idêntico para "${data.duplicadoIgnorado.entidade}". Pode rever e marcar "Forçar Lançamento" se necessário.`
          );
          appendSessionHistory({
            fileName: payload.fileName,
            natureza,
            tipo: data.dados.tipoDocumentoCodigo || 'FT',
            entidade: data.dados.contraparteNome || '—',
            numero: data.dados.numeroFactura || '—',
            total: Number(data.dados.valorTotalMzn || 0),
            status: 'duplicado'
          });
        } else if (data.liquidadoExistente) {
          setLastCommittedNature(natureza);
          setInvoiceSuccessMsg(
            `Recibo processado e aplicado! A factura pendente em ${natureza === 'VENDA' ? 'Vendas' : 'Compras'} foi liquidada automaticamente.`
          );
          appendSessionHistory({
            fileName: payload.fileName,
            natureza,
            tipo: data.dados.tipoDocumentoCodigo || 'RC',
            entidade: data.dados.contraparteNome || '—',
            numero: data.dados.numeroFactura || '—',
            total: Number(data.dados.valorTotalMzn || 0),
            status: 'liquidado'
          });
        } else if (data.compraAdicionada || data.vendaAdicionada) {
          setLastCommittedNature(natureza);
          setInvoiceSuccessMsg(
            natureza === 'VENDA'
              ? `Venda (${data.dados.tipoDocumentoCodigo}) lançada automaticamente em Vendas & Facturação com IVA e PGC actualizados!`
              : `Compra (${data.dados.tipoDocumentoCodigo}) lançada automaticamente em Compras & Despesas com IVA dedutível e PGC actualizados!`
          );
          appendSessionHistory({
            fileName: payload.fileName,
            natureza,
            tipo: data.dados.tipoDocumentoCodigo || 'FT',
            entidade: data.dados.contraparteNome || '—',
            numero: data.dados.numeroFactura || '—',
            total: Number(data.dados.valorTotalMzn || 0),
            status: 'lançado'
          });
        }
      } else {
        appendSessionHistory({
          fileName: payload.fileName,
          natureza,
          tipo: data.dados.tipoDocumentoCodigo || 'FT',
          entidade: data.dados.contraparteNome || '—',
          numero: data.dados.numeroFactura || '—',
          total: Number(data.dados.valorTotalMzn || 0),
          status: 'pendente_revisao'
        });
      }
    }
  };

  // 1A. Processar Ficheiros Reais (PDF, JPG, PNG, WebP)
  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

    setLoadingInvoice(true);
    setInvoiceError(null);
    setInvoiceSuccessMsg(null);

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const mime = (file.type || '').toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : (file.type || '').toLowerCase() || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

        if (!allowedTypes.has(mime)) {
          setInvoiceError(`Formato não suportado em "${file.name}". Envie apenas PDF, JPG, PNG ou WebP.`);
          continue;
        }
        if (file.size > 10 * 1024 * 1024) {
          setInvoiceError(`O ficheiro "${file.name}" excede o limite de 10 MB.`);
          continue;
        }

        setUploadProgressLabel(
          files.length > 1
            ? `A analisar documento ${i + 1} de ${files.length}: ${file.name}...`
            : `A ler e classificar "${file.name}"...`
        );

        const dataUrl = await readFileAsDataUrl(file);
        const previewUrl = mime.startsWith('image/') ? dataUrl : undefined;
        await processSingleDocumentPayload({
          base64: dataUrl,
          mimeType: mime,
          fileName: file.name,
          sizeKb: Math.max(1, Math.round(file.size / 1024)),
          previewUrl,
          autoSave: processingMode === 'auto'
        });
      }
    } catch (err: any) {
      setInvoiceError(err?.message || 'Erro ao processar o documento enviado.');
    } finally {
      setLoadingInvoice(false);
      setUploadProgressLabel(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // 1B. Confirmar & Lançar Manualmente após Pré-visualização / Edição (ou Liquidar Pendente)
  const handleCommitEntry = async (liquidarMatchId?: string) => {
    setCommittingInvoice(true);
    setInvoiceError(null);
    setInvoiceSuccessMsg(null);
    setLastWarningMsg(null);

    try {
      const res = await fetch('/api/brain/commit-document-entry', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          naturezaOperacao: editForm.naturezaOperacao,
          tipoDocumentoCodigo: editForm.tipoDocumentoCodigo,
          contraparteNome: editForm.contraparteNome,
          contraparteNuit: editForm.contraparteNuit,
          numeroDocumento: editForm.numeroDocumento,
          dataEmissao: editForm.dataEmissao,
          descricao: editForm.descricao,
          categoria: editForm.categoria,
          subtotalMzn: Number(editForm.subtotalMzn) || 0,
          taxaIva: Number(editForm.taxaIva) || 0,
          valorIvaMzn: Number(editForm.valorIvaMzn) || 0,
          valorTotalMzn: Number(editForm.valorTotalMzn) || 0,
          estado: editForm.estado,
          metodoPagamento: editForm.metodoPagamento,
          forcarDuplicado: editForm.forcarDuplicado,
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
          setInvoiceVerification((prev: any) => ({ ...(prev || {}), duplicado: data.duplicado }));
        }
        throw new Error(data.error || 'Erro ao lançar o documento no ERP.');
      }

      setLastCommittedNature(editForm.naturezaOperacao);
      setInvoiceSuccessMsg(data.mensagem || 'Documento lançado com sucesso no ERP!');
      if (data.avisoEstado) setLastWarningMsg(data.avisoEstado);
      setInvoiceVerification((prev: any) =>
        prev ? { ...prev, duplicado: null, pendenteParaLiquidar: liquidarMatchId ? null : prev.pendenteParaLiquidar } : null
      );

      appendSessionHistory({
        fileName: selectedFileMeta?.name || editForm.numeroDocumento || 'Documento',
        natureza: editForm.naturezaOperacao,
        tipo: editForm.tipoDocumentoCodigo,
        entidade: editForm.contraparteNome || '—',
        numero: editForm.numeroDocumento || '—',
        total: Number(editForm.valorTotalMzn) || 0,
        status: liquidarMatchId ? 'liquidado' : 'lançado'
      });
    } catch (err: any) {
      setInvoiceError(err?.message || 'Erro ao confirmar o lançamento.');
    } finally {
      setCommittingInvoice(false);
    }
  };

  // 1C. Exemplo Demonstração (TotalEnergies)
  const handleProcessInvoiceDemo = async () => {
    setLoadingInvoice(true);
    setUploadProgressLabel('A carregar factura de exemplo TotalEnergies...');
    try {
      await processSingleDocumentPayload({
        base64: 'demo_base64_invoice',
        mimeType: 'application/pdf',
        fileName: 'Exemplo_TotalEnergies_FR.pdf',
        sizeKb: 142,
        autoSave: processingMode === 'auto'
      });
    } catch (err: any) {
      setInvoiceError(err?.message || 'Erro ao simular leitura da factura de exemplo.');
    } finally {
      setLoadingInvoice(false);
      setUploadProgressLabel(null);
    }
  };

  // Módulo 2: Estado Cobrança Ativa (AR)
  const [selectedDebt, setSelectedDebt] = useState<any>({
    cliente: 'Construtora do Rovuma Lda',
    telefone: '+258843339988',
    factura: 'FT-2026/0412',
    valorMT: 45000.0,
    diasAtraso: 12,
    canal: 'WhatsApp'
  });
  const [loadingDunning, setLoadingDunning] = useState<boolean>(false);
  const [dunningMessage, setDunningMessage] = useState<string>('');

  // Módulo 3: Estado Sentinela de Contratos
  const [loadingContract, setLoadingContract] = useState<boolean>(false);
  const [contractAnalysis, setContractAnalysis] = useState<any>(null);

  // Módulo 4: Consulta de Normas & Políticas de Despesas
  const [policyQuestion, setPolicyQuestion] = useState<string>('');
  const [queryLoading, setQueryLoading] = useState<boolean>(false);
  const [policyResponses, setPolicyResponses] = useState<Array<{ sender: 'user' | 'engine'; text: string }>>([
    {
      sender: 'engine',
      text: 'Consultor de Políticas de Despesas da ClickPay activo. Seleccione ou escreva uma questão sobre diárias provinciais, limites de refeições, quilometragem ou prazos de reembolso.'
    }
  ]);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2500);
  };

  // 2. Gerar Aviso de Cobrança Automático
  const handleGenerateDunning = async () => {
    setLoadingDunning(true);
    try {
      const res = await fetch('/api/brain/dunning-message', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          clienteNome: selectedDebt.cliente,
          numeroFactura: selectedDebt.factura,
          valorMzn: selectedDebt.valorMT,
          diasAtraso: selectedDebt.diasAtraso,
          canal: selectedDebt.canal,
          mpesaNumero: company.telefone || '+258 84 990 0112',
          emolaNumero: '+258 86 990 0112',
          ibanSimo: '000100000033141505157'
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

  // 3. Auditar Cláusulas Contratuais
  const handleAnalyzeContractDemo = async () => {
    setLoadingContract(true);
    try {
      const res = await fetch('/api/brain/analyze-contract', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          tituloContrato: 'Contrato de Manutenção de Servidores e Suporte de TI',
          textoContrato: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE TECNOLOGIA
Primeiro Outorgante: Tech Solutions Moçambique SA, NUIT 400112233
Segundo Outorgante: ${company.nome || 'ClickPay ERP'}, NUIT ${company.nuit || '400999888'}
Cláusula 1: O presente contrato tem a vigência de 12 meses com renovação automática, caso não seja denunciado com pré-aviso mínimo de 30 dias por carta registada.
Cláusula 2: O valor mensal é de 48.000,00 MT, indexado à variação do IPC apurado pelo INE de Moçambique no mês de renovação.
Cláusula 3: Em caso de atraso superior a 15 dias no pagamento da mensalidade, a prestadora reserva-se o direito de suspender os serviços e aplicar juros de mora à taxa de referência MIMO acrescida de 2%.`
        })
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) return;
      const data = await res.json();
      if (data.sucesso) {
        setContractAnalysis(data.analise);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingContract(false);
    }
  };

  // 4. Consulta sobre Políticas e Normas Internas
  const handleSendPolicyQuestion = async (perguntaTexto?: string) => {
    const q = perguntaTexto || policyQuestion;
    if (!q.trim()) return;

    const newHistory = [...policyResponses, { sender: 'user' as const, text: q }];
    setPolicyResponses(newHistory);
    setPolicyQuestion('');
    setQueryLoading(true);

    try {
      const res = await fetch('/api/brain/policy-query', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ pergunta: q })
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        setPolicyResponses([...newHistory, { sender: 'engine', text: 'As regras de despesas aplicadas seguem o decreto fiscal moçambicano (diárias até 4.500 MT/dia e comprovação com NUIT válido).' }]);
        return;
      }
      const data = await res.json();
      if (data.sucesso) {
        setPolicyResponses([...newHistory, { sender: 'engine', text: data.resposta }]);
      }
    } catch (err) {
      setPolicyResponses([
        ...newHistory,
        { sender: 'engine', text: 'Ocorreu uma instabilidade temporária ao consultar as normas. Tente novamente.' }
      ]);
    } finally {
      setQueryLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Hero Header */}
      <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden border border-blue-900/40">
        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-blue-500/20 border border-blue-400/30 rounded-full text-blue-300 text-xs font-black uppercase tracking-wider">
              <Sparkles size={14} className="text-blue-400 animate-spin-slow" />
              <span>ClickPay Automação · Controlo &amp; Auditoria Financeira</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-3">
              <Brain className="text-blue-400 w-8 h-8" />
              4 Módulos de Automação Financeira
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Motor financeiro 100% calibrado para a legislação tributária de Moçambique: 
              Recolha e leitura OCR de facturas com IVA (16%), gestão documental de facturação, vigilância de contratos, políticas de despesas e pagamentos integrados.
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-4 shrink-0 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              Motor Activo: Auditoria &amp; Regras Fiscais v2.6
            </div>
            <div className="text-[11px] text-slate-300">
              Empresa: <strong className="text-white">{company.nome || 'ClickPay ERP'}</strong>
            </div>
            <div className="text-[10px] text-blue-300 font-mono">
              Regime: {company.regime_fiscal_pme || 'Geral (IVA 16%)'}
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs for the 4 Assistants */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button
          onClick={() => setActiveAssistant('ap')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2 ${
            activeAssistant === 'ap'
              ? 'bg-blue-900 text-white border-blue-900 shadow-lg shadow-blue-900/20 scale-[1.02]'
              : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:bg-blue-50/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className={`p-2 rounded-xl ${activeAssistant === 'ap' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-900'}`}>
              <FileCheck2 size={20} />
            </div>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
              activeAssistant === 'ap' ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-900 border border-blue-200'
            }`}>
              MÓDULO 1
            </span>
          </div>
          <div>
            <h3 className="text-sm font-black leading-tight">Leitor PDF/JPG IA</h3>
            <p className={`text-[11px] mt-0.5 leading-tight ${activeAssistant === 'ap' ? 'text-blue-100' : 'text-slate-500'}`}>
              Lançar Compras &amp; Vendas
            </p>
          </div>
        </button>

        <button
          onClick={() => setActiveAssistant('ar')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2 ${
            activeAssistant === 'ar'
              ? 'bg-emerald-900 text-white border-emerald-900 shadow-lg shadow-emerald-900/20 scale-[1.02]'
              : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className={`p-2 rounded-xl ${activeAssistant === 'ar' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-900'}`}>
              <Send size={20} />
            </div>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
              activeAssistant === 'ar' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
            }`}>
              MÓDULO 2
            </span>
          </div>
          <div>
            <h3 className="text-sm font-black leading-tight">Gestão de Facturas AR</h3>
            <p className={`text-[11px] mt-0.5 leading-tight ${activeAssistant === 'ar' ? 'text-emerald-100' : 'text-slate-500'}`}>
              Lembrete WhatsApp &amp; Facturação
            </p>
          </div>
        </button>

        <button
          onClick={() => setActiveAssistant('contracts')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2 ${
            activeAssistant === 'contracts'
              ? 'bg-purple-900 text-white border-purple-900 shadow-lg shadow-purple-900/20 scale-[1.02]'
              : 'bg-white text-slate-700 border-slate-200 hover:border-purple-300 hover:bg-purple-50/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className={`p-2 rounded-xl ${activeAssistant === 'contracts' ? 'bg-white/20 text-white' : 'bg-purple-100 text-purple-900'}`}>
              <ShieldAlert size={20} />
            </div>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
              activeAssistant === 'contracts' ? 'bg-white/20 text-white' : 'bg-purple-50 text-purple-900 border border-purple-200'
            }`}>
              MÓDULO 3
            </span>
          </div>
          <div>
            <h3 className="text-sm font-black leading-tight">Sentinela Contratos</h3>
            <p className={`text-[11px] mt-0.5 leading-tight ${activeAssistant === 'contracts' ? 'text-purple-100' : 'text-slate-500'}`}>
              Vigiar SLAs, IPC e Caducidade
            </p>
          </div>
        </button>

        <button
          onClick={() => setActiveAssistant('policy')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2 ${
            activeAssistant === 'policy'
              ? 'bg-amber-900 text-white border-amber-900 shadow-lg shadow-amber-900/20 scale-[1.02]'
              : 'bg-white text-slate-700 border-slate-200 hover:border-amber-300 hover:bg-amber-50/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className={`p-2 rounded-xl ${activeAssistant === 'policy' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'}`}>
              <HelpCircle size={20} />
            </div>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
              activeAssistant === 'policy' ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-900 border border-amber-200'
            }`}>
              MÓDULO 4
            </span>
          </div>
          <div>
            <h3 className="text-sm font-black leading-tight">Políticas &amp; Diárias</h3>
            <p className={`text-[11px] mt-0.5 leading-tight ${activeAssistant === 'policy' ? 'text-amber-100' : 'text-slate-500'}`}>
              Dúvidas de despesas dos funcionários
            </p>
          </div>
        </button>
      </div>

      {/* Main Content Area based on Active Assistant */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
        {/* ========================================================= */}
        {/* MÓDULO 1: LEITOR INTELIGENTE PDF/JPG (COMPRAS & VENDAS) */}
        {/* ========================================================= */}
        {activeAssistant === 'ap' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <FileCheck2 className="text-blue-600" size={22} />
                  Leitor Automático de Facturas &amp; Recibos (PDF / JPG)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Carregue facturas ou recibos em PDF ou foto: a IA distingue automaticamente <strong>Compra</strong> vs <strong>Venda</strong> pelo NUIT/Emitente, extrai o IVA e prepara o lançamento directo no ERP.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRiskInfo(v => !v)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Info size={14} className="text-blue-600" />
                  <span>Vantagens &amp; Cuidados</span>
                  {showRiskInfo ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                <button
                  type="button"
                  onClick={handleProcessInvoiceDemo}
                  disabled={loadingInvoice || committingInvoice}
                  className="px-4 py-2 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer whitespace-nowrap"
                >
                  {loadingInvoice ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>A Analisar...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} />
                      <span>Testar Exemplo (TotalEnergies)</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Painel Explicativo: Vantagens vs Desvantagens & Salvaguardas */}
            <AnimatePresence>
              {showRiskInfo && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs">
                    <div className="space-y-1.5">
                      <div className="font-black text-emerald-800 flex items-center gap-1.5">
                        <ShieldCheck size={15} />
                        <span>Vantagens no Dia-a-Dia</span>
                      </div>
                      <ul className="space-y-1 text-slate-600 list-disc pl-4">
                        <li>Elimina digitação manual de NUIT, número da factura, data, subtotal e IVA (16%/5%/0%).</li>
                        <li>Distingue Compra vs Venda cruzando o Emitente e Adquirente com o NUIT de <strong>{company.nome || 'sua empresa'}</strong>.</li>
                        <li>Detecta facturas já registadas (anti-duplicação) e sugere liquidação automática quando envia um Recibo (RC).</li>
                        <li>Alimenta de imediato os livros de Compras, Vendas, IVA e Balancete PGC.</li>
                      </ul>
                    </div>
                    <div className="space-y-1.5">
                      <div className="font-black text-amber-800 flex items-center gap-1.5">
                        <AlertTriangle size={15} />
                        <span>Limitações &amp; Protecções Activas</span>
                      </div>
                      <ul className="space-y-1 text-slate-600 list-disc pl-4">
                        <li>Fotos tremidas, recibos térmicos apagados ou layouts mistos podem exigir revisão humana nos dígitos.</li>
                        <li>Lançamento cego pode gravar Pró-formas (PF) como receita real — por padrão usamos <strong>Pré-visualizar &amp; Confirmar</strong> antes de lançar.</li>
                        <li>Períodos fiscais fechados são bloqueados automaticamente contra lançamentos retroactivos acidentais.</li>
                      </ul>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Modo de Processamento */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <Zap size={16} className="text-blue-700 shrink-0" />
                <div>
                  <span className="font-black text-slate-900">Modo de Lançamento:</span>{' '}
                  <span className="text-slate-500">
                    {processingMode === 'preview'
                      ? 'Lê o documento e abre para conferência/edição antes de gravar no ERP.'
                      : 'Lê e grava directamente em Compras ou Vendas (salvo duplicados ou período fechado).'}
                  </span>
                </div>
              </div>
              <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setProcessingMode('preview')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    processingMode === 'preview'
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Pré-visualizar &amp; Confirmar (Recomendado)
                </button>
                <button
                  type="button"
                  onClick={() => setProcessingMode('auto')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    processingMode === 'auto'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Automático Directo
                </button>
              </div>
            </div>

            {/* Alertas de Erro / Aviso / Sucesso */}
            {invoiceError && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 text-red-800 text-xs font-semibold">
                <XCircle size={18} className="text-red-600 shrink-0 mt-0.5" />
                <span>{invoiceError}</span>
              </div>
            )}

            {lastWarningMsg && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-2.5 text-amber-900 text-xs font-semibold">
                <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                <span>{lastWarningMsg}</span>
              </div>
            )}

            {invoiceSuccessMsg && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-emerald-900 text-xs font-bold">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                  <span>{invoiceSuccessMsg}</span>
                </div>
                {onNavigateToTab && lastCommittedNature && (
                  <button
                    type="button"
                    onClick={() => onNavigateToTab('financeiro', lastCommittedNature === 'VENDA' ? 'vendas' : 'compras')}
                    className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer transition-all"
                  >
                    <span>Abrir em {lastCommittedNature === 'VENDA' ? 'Vendas' : 'Compras'}</span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>
            )}

            {/* Input escondido + Zona de Upload Drag & Drop */}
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
              className={`border-2 border-dashed rounded-2xl p-7 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-3 ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/70 scale-[1.01]'
                  : 'border-slate-300 hover:border-blue-500 bg-slate-50/50'
              }`}
            >
              <div className="w-12 h-12 bg-blue-100 text-blue-800 rounded-2xl flex items-center justify-center">
                {loadingInvoice ? <RefreshCw size={22} className="animate-spin" /> : <Upload size={22} />}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800">
                  {loadingInvoice && uploadProgressLabel
                    ? uploadProgressLabel
                    : 'Arraste e solte aqui Facturas ou Recibos (PDF, JPG, PNG, WebP)'}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Pode enviar 1 ou vários documentos de uma só vez (máx. 10 MB por ficheiro) — compras de fornecedores ou vendas emitidas.
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!loadingInvoice) fileInputRef.current?.click();
                }}
                disabled={loadingInvoice}
                className="px-4 py-2 bg-white border border-slate-300 hover:border-blue-500 text-slate-800 text-xs font-bold rounded-xl shadow-2xs transition-all cursor-pointer disabled:opacity-60"
              >
                {loadingInvoice ? 'A Processar Documento...' : 'Selecionar Ficheiro(s) do Dispositivo'}
              </button>
            </div>

            {/* Resultado da Leitura IA + Formulário Editável de Conferência */}
            {invoiceResult && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
              >
                {/* Cabeçalho do Documento Analisado */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    {selectedFileMeta?.previewUrl ? (
                      <img
                        src={selectedFileMeta.previewUrl}
                        alt={selectedFileMeta.name}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-300 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">
                        {selectedFileMeta?.mimeType?.includes('pdf') ? <FileText size={20} /> : <ImageIcon size={20} />}
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black text-slate-900 uppercase">
                          Conferência &amp; Classificação Automática
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-900 text-[10px] font-black">
                          Confiança IA: {invoiceResult.confiancaLeitura || 0}%
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                            invoiceResult.validoAutoridadeTributaria
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {invoiceResult.validoAutoridadeTributaria ? 'Conforme AT Moçambique' : 'Rever NUIT / Dados'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {selectedFileMeta?.name || 'Documento'} {selectedFileMeta?.sizeKb ? `· ${selectedFileMeta.sizeKb} KB` : ''} · Período contábil:{' '}
                        <strong>{invoiceVerification?.periodo || 'Actual'}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Seletor Rápido COMPRA vs VENDA */}
                  <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleNaturezaToggle('COMPRA')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                        editForm.naturezaOperacao === 'COMPRA'
                          ? 'bg-blue-900 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <ShoppingCart size={14} />
                      <span>COMPRA (Despesa)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNaturezaToggle('VENDA')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                        editForm.naturezaOperacao === 'VENDA'
                          ? 'bg-emerald-700 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <TrendingUp size={14} />
                      <span>VENDA (Receita)</span>
                    </button>
                  </div>
                </div>

                {/* Justificação da IA + Alertas de Duplicado / Liquidação / Período Fechado */}
                <div className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-xl text-xs text-blue-950 space-y-1">
                  <div>
                    <strong>Critério da Classificação IA:</strong> {invoiceResult.motivoClassificacao}
                  </div>
                  {invoiceResult.observacoesFiscais && (
                    <div className="text-[11px] text-blue-900/80">
                      <strong>Auditoria Fiscal:</strong> {invoiceResult.observacoesFiscais}
                    </div>
                  )}
                </div>

                {invoiceVerification?.periodoFechado && (
                  <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 font-semibold flex items-center gap-2">
                    <ShieldAlert size={16} className="shrink-0 text-red-600" />
                    <span>
                      O período <strong>{invoiceVerification.periodo}</strong> está fechado no Dossier Fiscal. Reabra o período ou ajuste a data antes de lançar.
                    </span>
                  </div>
                )}

                {invoiceVerification?.duplicado && (
                  <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 space-y-2">
                    <div className="flex items-center gap-2 font-black text-amber-900">
                      <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                      <span>Possível Documento Duplicado Detectado!</span>
                    </div>
                    <p>
                      Já existe o documento <strong>{invoiceVerification.duplicado.numero_factura}</strong> de{' '}
                      <strong>{invoiceVerification.duplicado.entidade}</strong> no valor de{' '}
                      <strong>{Number(invoiceVerification.duplicado.total_com_iva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</strong> (
                      {invoiceVerification.duplicado.data}).
                    </p>
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editForm.forcarDuplicado}
                        onChange={(e) => setEditForm({ ...editForm, forcarDuplicado: e.target.checked })}
                        className="rounded border-amber-400 text-amber-700"
                      />
                      <span>Confirmar que não é duplicado e forçar lançamento</span>
                    </label>
                  </div>
                )}

                {invoiceVerification?.pendenteParaLiquidar && !invoiceVerification?.duplicado && (
                  <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-950">
                    <div className="space-y-0.5">
                      <div className="font-black text-emerald-900 flex items-center gap-1.5">
                        <CheckCircle2 size={15} className="text-emerald-600" />
                        <span>Factura Pendente Correspondente Encontrada!</span>
                      </div>
                      <p>
                        Factura <strong>{invoiceVerification.pendenteParaLiquidar.numero_factura}</strong> ({invoiceVerification.pendenteParaLiquidar.entidade}) —{' '}
                        <strong>
                          {Number(invoiceVerification.pendenteParaLiquidar.total_com_iva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                        </strong>
                        . Pode liquidar esta factura directamente em vez de criar uma nova.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={committingInvoice || invoiceVerification?.periodoFechado}
                      onClick={() => handleCommitEntry(invoiceVerification.pendenteParaLiquidar.id)}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold rounded-xl whitespace-nowrap cursor-pointer transition-all"
                    >
                      {committingInvoice ? 'A Liquidar...' : 'Liquidar Factura Pendente'}
                    </button>
                  </div>
                )}

                {/* Grelha Editável de Conferência */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Tipo de Documento
                    </label>
                    <select
                      value={editForm.tipoDocumentoCodigo}
                      onChange={(e) => {
                        const code = e.target.value as any;
                        const autoPaid = ['FR', 'VD', 'RC'].includes(code);
                        setEditForm({
                          ...editForm,
                          tipoDocumentoCodigo: code,
                          estado:
                            code === 'PF'
                              ? 'Pendente'
                              : autoPaid
                              ? editForm.naturezaOperacao === 'VENDA'
                                ? 'Cobrado'
                                : 'Pago'
                              : 'Pendente'
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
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
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      {editForm.naturezaOperacao === 'VENDA' ? 'Cliente / Adquirente *' : 'Fornecedor / Emitente *'}
                    </label>
                    <input
                      type="text"
                      value={editForm.contraparteNome}
                      onChange={(e) => setEditForm({ ...editForm, contraparteNome: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      NUIT (9 dígitos)
                    </label>
                    <input
                      type="text"
                      value={editForm.contraparteNuit}
                      onChange={(e) => setEditForm({ ...editForm, contraparteNuit: e.target.value })}
                      placeholder="Ex: 400112233"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Nº do Documento *
                    </label>
                    <input
                      type="text"
                      value={editForm.numeroDocumento}
                      onChange={(e) => setEditForm({ ...editForm, numeroDocumento: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Data de Emissão
                    </label>
                    <input
                      type="date"
                      value={editForm.dataEmissao}
                      onChange={(e) => setEditForm({ ...editForm, dataEmissao: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Categoria Contábil
                    </label>
                    <select
                      value={editForm.categoria}
                      onChange={(e) => setEditForm({ ...editForm, categoria: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                    >
                      {(editForm.naturezaOperacao === 'VENDA' ? VENDA_CATEGORIAS : COMPRA_CATEGORIAS).map(cat => (
                        <option key={cat.value} value={cat.value}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Estado Financeiro
                    </label>
                    <select
                      value={editForm.estado}
                      onChange={(e) => setEditForm({ ...editForm, estado: e.target.value as any })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                    >
                      <option value="Pendente">Pendente (A Prazo)</option>
                      <option value={editForm.naturezaOperacao === 'VENDA' ? 'Cobrado' : 'Pago'}>
                        {editForm.naturezaOperacao === 'VENDA' ? 'Cobrado (Liquidado)' : 'Pago (Liquidado)'}
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Meio de Pagamento
                    </label>
                    <select
                      value={editForm.metodoPagamento}
                      onChange={(e) => setEditForm({ ...editForm, metodoPagamento: e.target.value as any })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                    >
                      <option value="Transferencia_Bancaria">Transferência Bancária</option>
                      <option value="M-Pesa">M-Pesa</option>
                      <option value="E-Mola">e-Mola</option>
                      <option value="Caixa">Caixa / Numerário</option>
                      <option value="Outro">Outro</option>
                    </select>
                  </div>
                </div>

                {/* Valores Financeiros & Descrição */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 pt-3 border-t border-slate-200">
                  <div className="lg:col-span-2">
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Descrição do Lançamento
                    </label>
                    <input
                      type="text"
                      value={editForm.descricao}
                      onChange={(e) => setEditForm({ ...editForm, descricao: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Base Tributável (MT)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editForm.subtotalMzn}
                      onChange={(e) => handleSubtotalOrTaxChange(e.target.value, editForm.taxaIva)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      IVA (%) · Valor: {Number(editForm.valorIvaMzn || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                    </label>
                    <select
                      value={editForm.taxaIva}
                      onChange={(e) => handleSubtotalOrTaxChange(editForm.subtotalMzn, Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-blue-800 focus:outline-none focus:border-blue-500"
                    >
                      <option value={16}>16% (Taxa Geral)</option>
                      <option value={5}>5% (Taxa Reduzida)</option>
                      <option value={0}>0% (Isento / N/ Sujeito)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      Total Documento (MT)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editForm.valorTotalMzn}
                      onChange={(e) => setEditForm({ ...editForm, valorTotalMzn: e.target.value })}
                      className="w-full px-3 py-2 bg-emerald-50 border border-emerald-300 rounded-xl text-xs font-mono font-black text-emerald-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Botões de Ação Final */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
                  <span className="text-[11px] text-slate-500">
                    Ao confirmar, o registo é gravado na base da empresa e reflectido no apuramento do IVA e Balancete PGC.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setInvoiceResult(null);
                        setInvoiceVerification(null);
                        setSelectedFileMeta(null);
                        setInvoiceError(null);
                      }}
                      className="px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-xl cursor-pointer transition-all"
                    >
                      Limpar
                    </button>
                    <button
                      type="button"
                      disabled={committingInvoice || invoiceVerification?.periodoFechado}
                      onClick={() => handleCommitEntry()}
                      className={`px-5 py-2.5 text-white text-xs font-black rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50 ${
                        editForm.naturezaOperacao === 'VENDA'
                          ? 'bg-emerald-700 hover:bg-emerald-800'
                          : 'bg-blue-900 hover:bg-blue-950'
                      }`}
                    >
                      {committingInvoice ? (
                        <>
                          <RefreshCw size={14} className="animate-spin" />
                          <span>A Lançar no ERP...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={15} />
                          <span>
                            Confirmar &amp; Lançar em {editForm.naturezaOperacao === 'VENDA' ? 'Vendas' : 'Compras'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Histórico de Documentos Processados nesta Sessão */}
            {sessionHistory.length > 0 && (
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800 uppercase tracking-wide">
                    Documentos Lidos Nesta Sessão ({sessionHistory.length})
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {sessionHistory.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-white hover:bg-slate-50/70"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                            item.natureza === 'VENDA'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-900'
                          }`}
                        >
                          {item.natureza} · {item.tipo}
                        </span>
                        <span className="font-bold text-slate-900 truncate">{item.entidade}</span>
                        <span className="font-mono text-slate-500 text-[11px]">{item.numero}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold text-slate-800">
                          {item.total.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.status === 'lançado' || item.status === 'liquidado'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'duplicado'
                              ? 'bg-amber-100 text-amber-800'
                              : item.status === 'erro'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {item.status === 'lançado'
                            ? 'Lançado'
                            : item.status === 'liquidado'
                            ? 'Liquidado'
                            : item.status === 'duplicado'
                            ? 'Duplicado'
                            : 'Em Revisão'}
                        </span>
                        <span className="text-[10px] text-slate-400">{item.timestamp}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* MÓDULO 2: COBRANÇA ATIVA (AR) */}
        {/* ========================================================= */}
        {activeAssistant === 'ar' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <Send className="text-emerald-600" size={22} />
                  Gestor de Cobrança Automática (Accounts Receivable)
                </h2>
                <p className="text-xs text-slate-500">
                  Vigia facturas vencidas a clientes e redige lembretes de facturação calibrados (links de pagamento móvel desativados no modo actual).
                </p>
              </div>
            </div>

            {/* Simulação de Dívida */}
            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
              <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                Seleccione a Fatura em Atraso para Cobrança
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { cliente: 'Construtora do Rovuma Lda', factura: 'FT-2026/0412', valorMT: 45000, diasAtraso: 4, telefone: '+258843339988' },
                  { cliente: 'Logística & Transportes Beira Lda', factura: 'FT-2026/0398', valorMT: 120000, diasAtraso: 14, telefone: '+258825551122' },
                  { cliente: 'Comercial Matola Distribuidora', factura: 'FT-2026/0355', valorMT: 85000, diasAtraso: 28, telefone: '+258871114455' }
                ].map((item, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setSelectedDebt({ ...item, canal: selectedDebt.canal });
                      setDunningMessage('');
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      selectedDebt.factura === item.factura
                        ? 'bg-emerald-50 border-emerald-500 shadow-xs ring-2 ring-emerald-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <span className="text-[11px] font-bold text-slate-900 truncate">{item.cliente}</span>
                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                        item.diasAtraso <= 5 ? 'bg-amber-100 text-amber-900' : item.diasAtraso <= 15 ? 'bg-orange-100 text-orange-900' : 'bg-red-100 text-red-900'
                      }`}>
                        {item.diasAtraso} dias
                      </span>
                    </div>
                    <div className="mt-2 flex justify-between items-baseline">
                      <span className="text-xs font-mono text-slate-500">{item.factura}</span>
                      <span className="text-xs font-black text-emerald-800">{item.valorMT.toLocaleString('pt-MZ')} MT</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">Canal:</span>
                  {(['WhatsApp', 'SMS', 'Email'] as const).map(canal => (
                    <button
                      key={canal}
                      onClick={() => setSelectedDebt({ ...selectedDebt, canal })}
                      className={`px-3 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                        selectedDebt.canal === canal
                          ? 'bg-emerald-900 text-white border-emerald-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {canal}
                    </button>
                  ))}
                </div>

                <button
                  onClick={handleGenerateDunning}
                  disabled={loadingDunning}
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  {loadingDunning ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Gerando Mensagem Calibrada...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} />
                      <span>Gerar Aviso de Cobrança</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Generated Dunning Box */}
            {dunningMessage && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white border-2 border-emerald-500/40 rounded-2xl p-6 space-y-4 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Smartphone className="text-emerald-600" size={18} />
                    <span className="text-xs font-black text-slate-900">
                      Mensagem Pronta para Disparo ({selectedDebt.canal})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => copyToClipboard(dunningMessage, 'dunning')}
                      className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      {copiedText === 'dunning' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                      <span>{copiedText === 'dunning' ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                    {selectedDebt.canal === 'WhatsApp' && (
                      <a
                        href={`https://wa.me/${selectedDebt.telefone.replace(/\+/g, '')}?text=${encodeURIComponent(dunningMessage)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition-all"
                      >
                        <ExternalLink size={14} />
                        <span>Abrir no WhatsApp</span>
                      </a>
                    )}
                  </div>
                </div>

                <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl font-sans text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {dunningMessage}
                </div>
              </motion.div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* MÓDULO 3: SENTINELA DE CONTRATOS */}
        {/* ========================================================= */}
        {activeAssistant === 'contracts' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <ShieldAlert className="text-purple-600" size={22} />
                  Sentinela de Contratos, Prazos &amp; SLAs
                </h2>
                <p className="text-xs text-slate-500">
                  Audita contratos de prestadores e clientes, vigiando prazos de rescisão (Lei do Trabalho / Código Comercial) e indexações ao IPC/Câmbio.
                </p>
              </div>
              <button
                onClick={handleAnalyzeContractDemo}
                disabled={loadingContract}
                className="px-4 py-2.5 bg-purple-900 hover:bg-purple-950 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                {loadingContract ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Auditando Cláusulas Contratuais...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} />
                    <span>Auditar Contrato de Exemplo</span>
                  </>
                )}
              </button>
            </div>

            {contractAnalysis && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 bg-purple-50 border border-purple-100 rounded-2xl">
                    <span className="text-[10px] font-bold text-purple-700 uppercase block">Vigência & Renovação</span>
                    <span className="text-sm font-black text-purple-950 mt-1 block">
                      {contractAnalysis.vigenciaMeses} Meses · {contractAnalysis.renovacaoAutomatica ? 'Renovação Automática' : 'Termo Fixo'}
                    </span>
                  </div>

                  <div className="p-4 bg-amber-50 border border-amber-100 rounded-2xl">
                    <span className="text-[10px] font-bold text-amber-700 uppercase block">Prazo de Pré-Aviso de Rescisão</span>
                    <span className="text-sm font-black text-amber-950 mt-1 block">
                      {contractAnalysis.prazoPreAvisoDias} Dias de Antecedência
                    </span>
                  </div>

                  <div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl">
                    <span className="text-[10px] font-bold text-blue-700 uppercase block">Reajuste de Preço</span>
                    <span className="text-xs font-bold text-blue-950 mt-1 block">
                      {contractAnalysis.clausulaReajustePreco}
                    </span>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-3">
                  <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                    Alertas Críticos Identificados pelo Sentinela
                  </span>
                  <div className="space-y-2">
                    {contractAnalysis.riscosIdentificados?.map((risco: string, i: number) => (
                      <div key={i} className="flex items-start gap-2.5 text-xs text-slate-800">
                        <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                        <span>{risco}</span>
                      </div>
                    ))}
                  </div>

                  <div className="p-3 bg-purple-100/60 border border-purple-200 rounded-xl text-xs text-purple-950 font-medium mt-3">
                    <strong>Recomendação ClickPay:</strong> {contractAnalysis.recomendacaoVigilancia}
                  </div>
                </div>
              </motion.div>
            )}

            {!contractAnalysis && (
              <div className="p-12 text-center border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50 space-y-2">
                <ShieldAlert className="text-slate-400 mx-auto" size={32} />
                <p className="text-xs font-bold text-slate-700">Nenhum contrato em auditoria no momento</p>
                <p className="text-[11px] text-slate-400">Clique em "Auditar Contrato de Exemplo" para ver a extração de riscos em tempo real.</p>
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* MÓDULO 4: POLÍTICAS DE DESPESAS & DIÁRIAS */}
        {/* ========================================================= */}
        {activeAssistant === 'policy' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <HelpCircle className="text-amber-600" size={22} />
                  Consulta de Normas, Políticas de Despesas &amp; Diárias
                </h2>
                <p className="text-xs text-slate-500">
                  Verifique regras sobre limites de alimentação, viagens às províncias, quilometragem e requisitos fiscais.
                </p>
              </div>
            </div>

            {/* Quick Questions Badges */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase">Consultas Frequentes:</span>
              <div className="flex flex-wrap gap-2">
                {[
                  'Qual é a diária para viagem a Nampula ou Beira?',
                  'Posso reembolsar almoço com cliente sem NUIT na factura?',
                  'Quanto é o reembolso por quilómetro em viatura própria?',
                  'Qual é o prazo para submeter comprovativos de despesas para facturação?'
                ].map((pergunta, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSendPolicyQuestion(pergunta)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-amber-100/70 hover:text-amber-950 text-slate-700 text-xs font-medium rounded-xl border border-slate-200 transition-all cursor-pointer text-left"
                  >
                    💡 {pergunta}
                  </button>
                ))}
              </div>
            </div>

            {/* Policy Responses Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4 max-h-[380px] overflow-y-auto">
              {policyResponses.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl p-4 text-xs leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-blue-900 text-white rounded-tr-none'
                        : 'bg-white text-slate-800 border border-slate-200 rounded-tl-none shadow-2xs'
                    }`}
                  >
                    {msg.sender === 'engine' && (
                      <div className="flex items-center gap-1.5 text-[10px] font-black text-amber-700 uppercase mb-1.5">
                        <Brain size={12} />
                        <span>ClickPay Compliance · Base Normativa</span>
                      </div>
                    )}
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                  </div>
                </div>
              ))}

              {queryLoading && (
                <div className="flex justify-start">
                  <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-none p-3 text-xs text-slate-500 flex items-center gap-2">
                    <RefreshCw size={14} className="animate-spin text-amber-600" />
                    <span>Consultando as normas corporativas...</span>
                  </div>
                </div>
              )}
            </div>

            {/* Policy Query Input */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={policyQuestion}
                onChange={e => setPolicyQuestion(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSendPolicyQuestion()}
                placeholder="Pesquise sobre uma despesa, subsídio ou diária..."
                className="flex-1 px-4 py-3 bg-white border border-slate-300 rounded-2xl text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
              />
              <button
                onClick={() => handleSendPolicyQuestion()}
                disabled={queryLoading || !policyQuestion.trim()}
                className="px-5 py-3 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs rounded-2xl flex items-center gap-2 transition-all cursor-pointer shadow-sm"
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
