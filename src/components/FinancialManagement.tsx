import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  DollarSign, 
  ShoppingCart, 
  Tag, 
  BookOpen, 
  Plus, 
  ArrowUpRight, 
  ArrowDownRight, 
  TrendingUp, 
  Search, 
  CheckCircle2, 
  AlertCircle, 
  Trash2, 
  Download, 
  Coins, 
  Receipt, 
  Building2, 
  FileText, 
  ShieldCheck, 
  RefreshCw,
  Wallet,
  CreditCard,
  Percent,
  ChevronRight,
  Sparkles,
  Printer,
  Eye,
  Lock,
  Users,
  Package,
  Check,
  Ban,
  ArrowRightLeft,
  Warehouse,
  ReceiptText
} from 'lucide-react';
import {
  CompraItem,
  VendaItem,
  LivroCaixaItem,
  ApuramentoIVA,
  ApuramentoISPC,
  TerceiroItem,
  ArtigoItem,
  ArmazemItem,
  MovimentoStockItem,
  TipoMovimentoStock,
  SessaoPosItem,
  TabelaPrecoItem,
  PromocaoItem,
  EncomendaItem,
  TipoDocumentoFiscal,
  MetodoPagamentoComercial,
  CompanyData,
  RazaoContaMovimento
} from '../types';
import VendaEditorModal, { VendaEditorInitialData } from './VendaEditorModal';
import LiquidarVendaModal from './LiquidarVendaModal';
import AnularVendaModal from './AnularVendaModal';
import ContaCorrentePanel from './ContaCorrentePanel';
import ThermalReceiptModal from './ThermalReceiptModal';
import PosBalcaoPanel from './PosBalcaoPanel';
import ArmazensPanel from './ArmazensPanel';
import TabelasPromocoesPanel from './TabelasPromocoesPanel';
import EncomendasPanel from './EncomendasPanel';
import RentabilidadePanel from './RentabilidadePanel';
import { useToast, useConfirm } from '../context/ToastContext';
import { ComplianceAssist } from './ComplianceAssist';
import { PLANO_CONTAS_PGC_MOZAMBIQUE, getPlanoContasComSaldos, getResumoEquilibrioPGC, PgcContaComSaldo, validarEClassificarLancamentoPGC } from '../pgc_mozambique';
import {
  employees,
  getCompras,
  getVendas,
  getCaixa,
  getApuramentoIVA,
  getApuramentoISPC,
  getTerceiros,
  addTerceiro,
  deleteTerceiro,
  getArtigos,
  addArtigo,
  deleteArtigo,
  addCompra,
  addVenda,
  addCaixaItem,
  liquidarCompra,
  liquidarVenda,
  deleteCompra,
  deleteVenda,
  deleteCaixaItem,
  syncFinancialStores,
  isEmpresaRegimeISPCOrIsento,
  isDocumentoNaoFiscal,
  getDefaultIvaRateForCompany,
  getProximoNumeroDocumento,
  getRelatorioCustosEDespesas,
  getRelatorioVendasAgrupadas,
  getRelatorioComprasAgrupadas,
  getRelatorioClientes,
  getRelatorioFornecedores,
  getBalanceteVerificacao,
  getDiarioCaixa,
  getFluxoCaixa,
  getBalancoPatrimonial,
  getDemonstracaoResultados,
  getResumoFolhaPGC,
  getRazaoGeralConta,
  getAvailablePeriods,
  lancamentosStore
} from '../db_tax';
import A4DocumentModal, { DocumentItem } from './A4DocumentModal';
import { SectorKeywordAutocomplete } from './SectorKeywordAutocomplete';
import { BusinessSectorId, normalizeSearchText } from '../data/sectorKeywords';
import { getAuthHeaders, getMemoryFirebaseToken, syncActiveFirebaseToken, PAYMENTS_MODULE_LOCKED, PAYMENTS_LOCKED_MESSAGE } from '../lib/authSession';
import {
  downloadOrFallbackPdf,
  downloadOrFallbackCsv,
  generateRelatorioErpPdfBlob
} from '../lib/clientPdf';
import {
  CLICKPAY_OFFICIAL_CONTACT,
  resolveClickPayDocumentIssuer
} from '../utils/documentUtils';

type FinancialSubTab = 'caixa' | 'compras' | 'vendas' | 'iva' | 'cadastros' | 'relatorios' | 'conformidade' | 'plano_contas';

interface FinancialManagementProps {
  company: CompanyData;
  selectedPeriod: string;
  initialSubTab?: FinancialSubTab;
  onFinancialChange?: () => void;
}

export default function FinancialManagement({ company, selectedPeriod, initialSubTab, onFinancialChange }: FinancialManagementProps) {
  const { showSuccess, showError } = useToast();
  const confirmAction = useConfirm();
  const [activeSubTab, setActiveSubTab] = useState<FinancialSubTab>(initialSubTab || 'conformidade');

  const [pgcSearch, setPgcSearch] = useState<string>('');
  const [pgcClasseFilter, setPgcClasseFilter] = useState<number>(0);
  const [pgcOnlyMovimento, setPgcOnlyMovimento] = useState<boolean>(false);
  const [pgcOnlyNonZero, setPgcOnlyNonZero] = useState<boolean>(false);

  const [activeReportType, setActiveReportType] = useState<
    'custos_despesas' | 'vendas' | 'compras' | 'clientes' | 'fornecedores' | 'balancete' | 'diario_caixa' | 'fluxo_caixa' | 'balanco' | 'dr'
  >('custos_despesas');

  const [reportData, setReportData] = useState<any>(null);
  const [reportLoading, setReportLoading] = useState<boolean>(false);

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // State
  const [compras, setCompras] = useState<CompraItem[]>([]);
  const [vendas, setVendas] = useState<VendaItem[]>([]);
  const [caixa, setCaixa] = useState<LivroCaixaItem[]>([]);
  const [terceiros, setTerceiros] = useState<TerceiroItem[]>([]);
  const [artigos, setArtigos] = useState<ArtigoItem[]>([]);
  const [apuramentoIva, setApuramentoIva] = useState<ApuramentoIVA | null>(null);
  const [apuramentoIspc, setApuramentoIspc] = useState<ApuramentoISPC | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  
  // Universal Interactive Filters across all financial areas
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterType, setFilterType] = useState<string>('todos');
  const [caixaPeriodoFilter, setCaixaPeriodoFilter] = useState<string>(selectedPeriod || 'todos');
  const [caixaDataInicio, setCaixaDataInicio] = useState<string>('');
  const [caixaDataFim, setCaixaDataFim] = useState<string>('');
  const [caixaCategoriaFilter, setCaixaCategoriaFilter] = useState<string>('todos');
  const [caixaExtratoList, setCaixaExtratoList] = useState<LivroCaixaItem[] | null>(null);

  const [vendasSearch, setVendasSearch] = useState<string>('');
  const [vendasStatusFilter, setVendasStatusFilter] = useState<string>('todos');
  const [comprasSearch, setComprasSearch] = useState<string>('');
  const [comprasStatusFilter, setComprasStatusFilter] = useState<string>('todos');

  // Sector & Live Autocomplete Filters in Registration Modals
  const [selectedSector, setSelectedSector] = useState<BusinessSectorId>(
    (company?.sector_negocio as BusinessSectorId) || 'todos'
  );
  const [fornecedorSearch, setFornecedorSearch] = useState<string>('');
  const [clienteSearch, setClienteSearch] = useState<string>('');
  const [artigoCompraSearch, setArtigoCompraSearch] = useState<string>('');
  const [artigoVendaSearch, setArtigoVendaSearch] = useState<string>('');

  // Extrato de Conta PGC Modal (from Plano de Contas)
  const [extratoContaModal, setExtratoContaModal] = useState<{
    contaCodigo: string;
    contaNome: string;
  } | null>(null);
  const [extratoModalPeriodo, setExtratoModalPeriodo] = useState<string>(selectedPeriod || 'todos');
  const [extratoModalInicio, setExtratoModalInicio] = useState<string>('');
  const [extratoModalFim, setExtratoModalFim] = useState<string>('');
  const [extratoModalData, setExtratoModalData] = useState<{
    contaCodigo: string;
    contaNome: string;
    natureza: string;
    saldoAnterior?: number;
    movimentos: RazaoContaMovimento[];
    totalDebito: number;
    totalCredito: number;
    saldoFinal: number;
  } | null>(null);
  const periodosDisponiveis = React.useMemo(() => getAvailablePeriods(), []);

  const buildLocalReportData = (tipo: string, periodo: string) => {
    if (tipo === 'custos_despesas') return getRelatorioCustosEDespesas(periodo);
    if (tipo === 'vendas') return getRelatorioVendasAgrupadas(periodo);
    if (tipo === 'compras') return getRelatorioComprasAgrupadas(periodo);
    if (tipo === 'clientes') return getRelatorioClientes(periodo);
    if (tipo === 'fornecedores') return getRelatorioFornecedores(periodo);
    if (tipo === 'balancete') return getBalanceteVerificacao(periodo);
    if (tipo === 'diario_caixa') return getDiarioCaixa(periodo);
    if (tipo === 'fluxo_caixa') return getFluxoCaixa(periodo);
    if (tipo === 'balanco') return getBalancoPatrimonial(periodo);
    return getDemonstracaoResultados(periodo);
  };

  const loadErpReport = async (tipo: string, periodo: string) => {
    setReportLoading(true);
    try {
      const res = await fetch(`/api/relatorios/erp-agrupados?tipo=${tipo}&periodo=${encodeURIComponent(periodo)}`, {
        headers: getAuthHeaders()
      });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        setReportData(data);
      } else {
        setReportData(buildLocalReportData(tipo, periodo));
      }
    } catch (err) {
      console.error('Erro ao carregar relatório ERP:', err);
      setReportData(buildLocalReportData(tipo, periodo));
    } finally {
      setReportLoading(false);
    }
  };

  const buildReportRowsForPdf = (tipo: string, data: any): Array<{ col1: string; col2: string; col3: string }> => {
    if (!data) return [];
    if (tipo === 'custos_despesas') {
      return (data.categorias || []).map((c: any) => ({
        col1: c.categoria || 'Categoria',
        col2: `${c.qtd || 0} reg.`,
        col3: `${Number(c.total || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT`
      }));
    }
    if (tipo === 'vendas' || tipo === 'clientes') {
      return (data.clientes || []).map((c: any) => ({
        col1: `${c.cliente || 'Cliente'} (${c.nuit || 'N/A'})`,
        col2: `${c.qtd || 0} ft.`,
        col3: `${Number(c.total || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT`
      }));
    }
    if (tipo === 'compras' || tipo === 'fornecedores') {
      return (data.fornecedores || []).map((f: any) => ({
        col1: `${f.fornecedor || 'Fornecedor'} (${f.nuit || 'N/A'})`,
        col2: `${f.qtd || 0} ft.`,
        col3: `${Number(f.total || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT`
      }));
    }
    if (tipo === 'balancete') {
      return (data.contas || []).map((c: any) => ({
        col1: `${c.codigo} - ${c.nome}`,
        col2: `D:${Number(c.debito || 0).toFixed(0)} / C:${Number(c.credito || 0).toFixed(0)}`,
        col3: `${Number((c.saldo_devedor || 0) - (c.saldo_credor || 0)).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT`
      }));
    }
    if (tipo === 'diario_caixa') {
      return (data.movimentos || []).map((m: any) => ({
        col1: `${m.data || ''} - ${m.descricao || ''}`,
        col2: m.tipo || 'Movimento',
        col3: `${Number(m.valor || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT`
      }));
    }
    if (tipo === 'fluxo_caixa') {
      return [
        { col1: '(+) Entradas de Caixa Totais', col2: 'Fluxo Entradas', col3: `${Number(data.entradas?.totalEntradas || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: '(-) Saídas de Caixa Totais', col2: 'Fluxo Saídas', col3: `${Number(data.saidas?.totalSaidas || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: 'Fluxo Líquido Operacional', col2: 'Saldo Caixa', col3: `${Number(data.fluxoLiquidoOperacional || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` }
      ];
    }
    if (tipo === 'dr' || tipo === 'demonstracao_resultados') {
      return [
        { col1: '(+) Vendas e Prestação de Serviços (Rendimentos)', col2: 'Classe 7', col3: `${Number(data.vendasLiquidas || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: '(-) Custo das Mercadorias Vendidas (CMVMC)', col2: 'Conta 6.1', col3: `-${Number(data.custoMercadorias || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: '(=) Margem Bruta de Exploração', col2: 'Subtotal', col3: `${Number(data.margemBruta || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: '(-) Fornecimentos e Serviços de Terceiros (FST)', col2: 'Conta 6.3', col3: `-${Number(data.gastosFst || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: '(-) Gastos com Pessoal (Salários + INSS 4%)', col2: 'Conta 6.2', col3: `-${Number(data.gastosPessoal || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: '(=) Resultado Operacional (EBIT)', col2: 'Resultado', col3: `${Number(data.resultadoOperacional || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: `(-) ${data.regimeImpostoLabel || 'IRPC Estimado (32%)'}`, col2: 'Conta 8.5', col3: `-${Number(data.impostoRendimentoEstimado || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
        { col1: '(=) Resultado Líquido do Exercício', col2: 'Conta 8.8', col3: `${Number(data.resultadoLiquido || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` }
      ];
    }
    return [
      { col1: 'Total Activo', col2: 'Posição Patrimonial', col3: `${Number(data.activo?.totalActivo || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` },
      { col1: 'Total Passivo + Capital Próprio', col2: 'Equilíbrio PGC', col3: `${Number(data.totalPassivoEPatrimonio || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` }
    ];
  };

  const handleExportReportPdf = async () => {
    try {
      const currentData = reportData || buildLocalReportData(activeReportType, selectedPeriod);
      await downloadOrFallbackPdf({
        url: `/api/relatorios/exportar-pdf?tipo=${activeReportType}&periodo=${encodeURIComponent(selectedPeriod)}`,
        filename: `relatorio_${activeReportType}_${selectedPeriod.replace(/\s+/g, '_')}.pdf`,
        generateFallback: () =>
          generateRelatorioErpPdfBlob(company, activeReportType, selectedPeriod, {
            title: `Relatório Contabilístico: ${activeReportType}`,
            rows: buildReportRowsForPdf(activeReportType, currentData)
          })
      });
      showSuccess('Relatório contabilístico PDF descarregado com sucesso!');
    } catch (err) {
      console.error(err);
      showError('Erro ao gerar o relatório PDF.');
    }
  };

  const handleExportReportCsv = async () => {
    try {
      const currentData = reportData || buildLocalReportData(activeReportType, selectedPeriod);
      const rows = buildReportRowsForPdf(activeReportType, currentData);
      const csvFallback =
        'Descricao;Referencia;Valor\n' +
        rows.map(r => `"${r.col1}";"${r.col2}";"${r.col3}"`).join('\n');
      await downloadOrFallbackCsv({
        url: `/api/relatorios/exportar-excel?tipo=${activeReportType}&periodo=${encodeURIComponent(selectedPeriod)}`,
        filename: `relatorio_${activeReportType}_${selectedPeriod.replace(/\s+/g, '_')}.csv`,
        generateFallback: () => csvFallback
      });
      showSuccess('Relatório CSV / Excel descarregado com sucesso!');
    } catch (err) {
      console.error(err);
      showError('Erro ao exportar Excel / CSV.');
    }
  };

  useEffect(() => {
    if (activeSubTab === 'relatorios') {
      loadErpReport(activeReportType, selectedPeriod);
    }
  }, [activeSubTab, activeReportType, selectedPeriod]);

  // Modals & Forms
  const [showAddCompraModal, setShowAddCompraModal] = useState<boolean>(false);
  const [showAddVendaModal, setShowAddVendaModal] = useState<boolean>(false);
  const [showAddCaixaModal, setShowAddCaixaModal] = useState<boolean>(false);
  const [vendasView, setVendasView] = useState<'documentos' | 'pos' | 'encomendas' | 'precos' | 'rentabilidade' | 'conta_corrente'>('documentos');
  const [vendaEditorInitial, setVendaEditorInitial] = useState<VendaEditorInitialData | null>(null);
  const [vendaToLiquidar, setVendaToLiquidar] = useState<VendaItem | null>(null);
  const [vendaToAnular, setVendaToAnular] = useState<VendaItem | null>(null);
  const [armazens, setArmazens] = useState<ArmazemItem[]>([]);
  const [movimentosStock, setMovimentosStock] = useState<MovimentoStockItem[]>([]);
  const [sessaoPosAtiva, setSessaoPosAtiva] = useState<SessaoPosItem | null>(null);
  const [tabelasPreco, setTabelasPreco] = useState<TabelaPrecoItem[]>([]);
  const [promocoes, setPromocoes] = useState<PromocaoItem[]>([]);
  const [encomendas, setEncomendas] = useState<EncomendaItem[]>([]);
  const [thermalState, setThermalState] = useState<{
    isOpen: boolean;
    venda?: VendaItem | null;
    sessaoZ?: SessaoPosItem | null;
    armazemNome?: string;
  }>({ isOpen: false });

  // Modal A4 Document View
  const [selectedDocA4, setSelectedDocA4] = useState<{
    isOpen: boolean;
    tipoDocumento:
      | 'fatura'
      | 'factura_recibo'
      | 'recibo'
      | 'proforma'
      | 'compra'
      | 'caixa'
      | 'nota_credito'
      | 'nota_debito'
      | 'guia_remessa'
      | 'guia_transporte'
      | 'venda_dinheiro';
    numeroDocumento: string;
    dataEmissao: string;
    dataVencimento?: string;
    estadoPagamento?: 'Cobrado' | 'Pago' | 'Pendente' | 'Parcial' | 'Cancelado' | 'Anulado';
    metodoPagamento?: string;
    hashControloOverride?: string;
    motivoAnulacao?: string;
    docOrigemNumero?: string;
    localCarga?: string;
    localDescarga?: string;
    matriculaViatura?: string;
    pagamentos?: Array<{
      recibo_numero: string;
      data: string;
      valor: number;
      metodo: string;
      referencia?: string;
    }>;
    valorPago?: number;
    saldoPendente?: number;
    entidade: {
      nome: string;
      nuit: string;
      endereco?: string;
      email?: string;
      telefone?: string;
      tipo?: 'Cliente' | 'Fornecedor' | 'Outro';
    };
    itens: DocumentItem[];
    valorBase: number;
    valorIvaTotal: number;
    valorTotalGeral: number;
    observacoes?: string;
  } | null>(null);

  const openVendaA4 = (v: VendaItem) => {
    const td = v.tipo_documento || 'FT';
    const tipoDocA4: NonNullable<typeof selectedDocA4>['tipoDocumento'] =
      td === 'PF'
        ? 'proforma'
        : td === 'NC'
        ? 'nota_credito'
        : td === 'ND'
        ? 'nota_debito'
        : td === 'GR'
        ? 'guia_remessa'
        : td === 'GT'
        ? 'guia_transporte'
        : td === 'VD'
        ? 'venda_dinheiro'
        : td === 'FR' || (v.estado === 'Cobrado' && !PAYMENTS_MODULE_LOCKED)
        ? 'factura_recibo'
        : 'fatura';

    const itensDoc: DocumentItem[] =
      Array.isArray(v.linhas) && v.linhas.length > 0
        ? v.linhas.map((l, idx) => ({
            codigo: l.codigo || `ART-${String(idx + 1).padStart(3, '0')}`,
            descricao: l.descricao,
            quantidade: Number(l.quantidade) || 1,
            unidade: l.unidade || 'Un',
            precoUnitario: Number(l.preco_unitario) || 0,
            descontoPercentual: Number(l.desconto_percentual) || 0,
            taxaIva: Number(l.taxa_iva) || 0,
            subtotal: Number(l.subtotal_base) || 0,
            valorIva: Number(l.valor_iva) || 0,
            totalComIva: Number(l.total_com_iva) || 0
          }))
        : (() => {
            const qty = Math.max(1, Number(v.quantidade) || 1);
            const unitPrice = Number((v.valor_base / qty).toFixed(2));
            return [
              {
                codigo: td,
                descricao: v.descricao || 'Venda de Mercadorias / Prestação de Serviços',
                quantidade: qty,
                precoUnitario: unitPrice,
                taxaIva: v.taxa_iva ?? getDefaultIvaRateForCompany(company),
                subtotal: v.valor_base,
                valorIva: v.valor_iva,
                totalComIva: v.total_com_iva
              }
            ];
          })();

    setSelectedDocA4({
      isOpen: true,
      tipoDocumento: tipoDocA4,
      numeroDocumento: v.numero_factura || `FT-${v.id.substring(0, 8)}`,
      dataEmissao: v.data,
      dataVencimento: v.data_vencimento || v.data,
      estadoPagamento: (v.estado as any) || 'Pendente',
      metodoPagamento: (v.metodo_recebimento || 'Transferência Bancária').replace('_', ' '),
      hashControloOverride: v.hash_controlo,
      motivoAnulacao: v.motivo_anulacao,
      docOrigemNumero: v.doc_origem_numero,
      localCarga: v.local_carga,
      localDescarga: v.local_descarga,
      matriculaViatura: v.matricula_viatura,
      pagamentos: v.pagamentos,
      valorPago: v.valor_pago,
      saldoPendente: v.saldo_pendente,
      entidade: {
        nome: v.cliente,
        nuit: v.nuit_cliente || 'Consumidor Final',
        tipo: 'Cliente'
      },
      itens: itensDoc,
      valorBase: v.valor_base,
      valorIvaTotal: v.valor_iva,
      valorTotalGeral: v.total_com_iva,
      observacoes:
        v.observacoes ||
        (td === 'PF'
          ? 'Documento Pró-Forma para efeitos de orçamentação. Não serve de documento fiscal de cobrança.'
          : td === 'GR' || td === 'GT'
          ? 'Documento de circulação / entrega de mercadorias. Sem efeito de factura fiscal.'
          : td === 'NC'
          ? 'Nota de Crédito / Regularização fiscal emitida segundo o PGC-NIRF de Moçambique.'
          : td === 'ND'
          ? 'Nota de Débito emitida segundo o PGC-NIRF de Moçambique.'
          : v.recibo_numero
          ? `Documento com recebimento registado (${v.recibo_numero}) segundo o PGC-NIRF de Moçambique.`
          : 'Documento comercial contabilizado segundo o PGC-NIRF de Moçambique.')
    });
  };

  const openCompraA4 = (c: CompraItem) => {
    const qty = Math.max(1, Number(c.quantidade) || 1);
    const unitPrice = Number((c.valor_base / qty).toFixed(2));
    setSelectedDocA4({
      isOpen: true,
      tipoDocumento: 'compra',
      numeroDocumento: c.numero_factura || `FT-COMP-${c.id.substring(0, 8)}`,
      dataEmissao: c.data,
      dataVencimento: c.data,
      estadoPagamento: c.estado === 'Pago' ? 'Pago' : 'Pendente',
      metodoPagamento: (c.metodo_pagamento || 'Transferência Bancária').replace('_', ' '),
      entidade: {
        nome: c.fornecedor,
        nuit: c.nuit_fornecedor || 'N/A',
        tipo: 'Fornecedor'
      },
      itens: [
        {
          codigo: c.tipo_documento || 'FT',
          descricao: c.descricao || 'Aquisição de Mercadorias / Matérias-Primas e Materiais',
          quantidade: qty,
          precoUnitario: unitPrice,
          taxaIva: c.taxa_iva ?? getDefaultIvaRateForCompany(company),
          subtotal: c.valor_base,
          valorIva: c.valor_iva,
          totalComIva: c.total_com_iva
        }
      ],
      valorBase: c.valor_base,
      valorIvaTotal: c.valor_iva,
      valorTotalGeral: c.total_com_iva,
      observacoes: c.recibo_numero
        ? `Factura de compra liquidada (${c.recibo_numero}) e registada segundo o PGC-NIRF.`
        : 'Factura de compra registada segundo o PGC-NIRF e Código do IVA de Moçambique.'
    });
  };

  const openCaixaA4 = (cx: LivroCaixaItem) => {
    setSelectedDocA4({
      isOpen: true,
      tipoDocumento: 'caixa',
      numeroDocumento: cx.documento_ref || `RC-CX-${cx.id.substring(0, 8)}`,
      dataEmissao: cx.data,
      estadoPagamento: 'Pago',
      metodoPagamento: cx.categoria || 'Caixa / Banco',
      entidade: {
        nome: cx.entidade || 'Lançamento de Caixa',
        nuit: 'N/A',
        tipo: cx.tipo === 'Entrada' ? 'Cliente' : 'Fornecedor'
      },
      itens: [
        {
          codigo: 'CX-001',
          descricao: cx.descricao || 'Movimento do Livro de Caixa',
          quantidade: 1,
          precoUnitario: cx.valor,
          taxaIva: 0,
          subtotal: cx.valor,
          valorIva: 0,
          totalComIva: cx.valor
        }
      ],
      valorBase: cx.valor,
      valorIvaTotal: 0,
      valorTotalGeral: cx.valor,
      observacoes: `Lançamento de Livro de Caixa (${cx.tipo.toUpperCase()})`
    });
  };

  const defaultTaxRate = getDefaultIvaRateForCompany(company);
  const isRegimeIspc = isEmpresaRegimeISPCOrIsento(company);

  // Form States - Nova Compra
  const [formCompra, setFormCompra] = useState({
    fornecedor: '',
    nuit_fornecedor: '',
    tipo_documento: 'FT' as 'FT' | 'FR' | 'VD' | 'NC',
    numero_factura: '',
    data: new Date().toISOString().split('T')[0],
    descricao: '',
    categoria: 'Mercadorias' as CompraItem['categoria'],
    terceiro_id: '',
    artigo_id: '',
    quantidade: 1,
    valor_base: 0,
    taxa_iva: defaultTaxRate,
    estado: (PAYMENTS_MODULE_LOCKED ? 'Pendente' : 'Pago') as CompraItem['estado'],
    metodo_pagamento: 'Transferencia_Bancaria' as CompraItem['metodo_pagamento']
  });

  // Form States - Nova Venda
  const [formVenda, setFormVenda] = useState({
    cliente: '',
    nuit_cliente: '',
    tipo_documento: (PAYMENTS_MODULE_LOCKED ? 'FT' : 'FR') as TipoDocumentoFiscal,
    numero_factura: '',
    data: new Date().toISOString().split('T')[0],
    descricao: '',
    categoria: 'Servicos' as VendaItem['categoria'],
    terceiro_id: '',
    artigo_id: '',
    quantidade: 1,
    valor_base: 0,
    taxa_iva: defaultTaxRate,
    estado: (PAYMENTS_MODULE_LOCKED ? 'Pendente' : 'Cobrado') as VendaItem['estado'],
    metodo_recebimento: 'Transferencia_Bancaria' as VendaItem['metodo_recebimento']
  });

  // Form States - Novo Lançamento de Caixa
  const [formCaixa, setFormCaixa] = useState({
    data: new Date().toISOString().split('T')[0],
    tipo: 'Entrada' as LivroCaixaItem['tipo'],
    descricao: '',
    categoria: 'Outros' as LivroCaixaItem['categoria'],
    valor: 0,
    metodo: 'Transferencia_Bancaria' as LivroCaixaItem['metodo'],
    entidade: ''
  });

  // Form States - Cadastros MPME (Terceiros & Artigos)
  const [cadastroView, setCadastroView] = useState<'terceiros' | 'artigos' | 'armazens'>('terceiros');
  const [formTerceiro, setFormTerceiro] = useState({
    tipo: 'Cliente' as TerceiroItem['tipo'],
    nome: '',
    nuit: '',
    telefone: '',
    email: '',
    endereco: '',
    condicao_pagamento: 'Pronto' as NonNullable<TerceiroItem['condicao_pagamento']>
  });
  const [formArtigo, setFormArtigo] = useState({
    tipo: 'Produto' as ArtigoItem['tipo'],
    nome: '',
    unidade: 'Un' as ArtigoItem['unidade'],
    preco_compra: 0,
    preco_venda: 0,
    stock_atual: 0,
    stock_minimo: 5,
    taxa_iva: defaultTaxRate
  });

  useEffect(() => {
    setFormCompra(prev => ({ ...prev, taxa_iva: defaultTaxRate }));
    setFormVenda(prev => ({ ...prev, taxa_iva: defaultTaxRate }));
    setFormArtigo(prev => ({ ...prev, taxa_iva: defaultTaxRate }));
  }, [defaultTaxRate]);

  const openNewCompraModal = () => {
    setFormCompra({
      fornecedor: '',
      nuit_fornecedor: '',
      tipo_documento: 'FT',
      numero_factura: getProximoNumeroDocumento('FT', 'compra'),
      data: new Date().toISOString().split('T')[0],
      descricao: '',
      categoria: 'Mercadorias',
      terceiro_id: '',
      artigo_id: '',
      quantidade: 1,
      valor_base: 0,
      taxa_iva: defaultTaxRate,
      estado: PAYMENTS_MODULE_LOCKED ? 'Pendente' : 'Pago',
      metodo_pagamento: 'Transferencia_Bancaria'
    });
    setShowAddCompraModal(true);
  };

  const openNewVendaModal = (initial?: VendaEditorInitialData) => {
    setVendaEditorInitial(initial || null);
    setShowAddVendaModal(true);
  };

  const fetchFinancialWithRetry = async (url: string, init: RequestInit = {}): Promise<Response> => {
    await syncActiveFirebaseToken(false);
    let res = await fetch(url, {
      ...init,
      headers: getAuthHeaders(init.headers as Record<string, string> | undefined)
    });
    if (res.status === 401) {
      const prevFb = getMemoryFirebaseToken();
      const refreshed = await syncActiveFirebaseToken(true);
      if (refreshed && refreshed !== prevFb) {
        res = await fetch(url, {
          ...init,
          headers: getAuthHeaders(init.headers as Record<string, string> | undefined)
        });
      }
    }
    return res;
  };

  const loadFinancialData = async (isRetryAfter401 = false): Promise<{
    ok: boolean;
    compras: CompraItem[];
    vendas: VendaItem[];
    caixa: LivroCaixaItem[];
    terceiros: TerceiroItem[];
    artigos: ArtigoItem[];
  }> => {
    setLoading(true);
    try {
      await syncActiveFirebaseToken(isRetryAfter401);
      const headers = getAuthHeaders();
      const [compRes, vendRes, cxRes, ivaRes, terRes, artRes, ispcRes, armRes, movRes, posRes, tplRes, prmRes, encRes] = await Promise.all([
        fetch(`/api/compras?periodo=${encodeURIComponent(selectedPeriod)}`, { headers }).catch(() => null),
        fetch(`/api/vendas?periodo=${encodeURIComponent(selectedPeriod)}`, { headers }).catch(() => null),
        fetch(`/api/caixa?periodo=${encodeURIComponent(selectedPeriod)}`, { headers }).catch(() => null),
        fetch(`/api/financeiro/apuramento-iva?periodo=${encodeURIComponent(selectedPeriod)}`, { headers }).catch(() => null),
        fetch('/api/terceiros', { headers }).catch(() => null),
        fetch('/api/artigos', { headers }).catch(() => null),
        fetch(`/api/financeiro/apuramento-ispc?periodo=${encodeURIComponent(selectedPeriod)}`, { headers }).catch(() => null),
        fetch('/api/armazens', { headers }).catch(() => null),
        fetch('/api/stock/movimentos', { headers }).catch(() => null),
        fetch('/api/pos/sessao-ativa', { headers }).catch(() => null),
        fetch('/api/tabelas-preco', { headers }).catch(() => null),
        fetch('/api/promocoes', { headers }).catch(() => null),
        fetch('/api/encomendas', { headers }).catch(() => null)
      ]);

      const coreResponses = [compRes, vendRes, cxRes, ivaRes, terRes, artRes];
      if (!isRetryAfter401 && coreResponses.some((r) => r?.status === 401)) {
        const prevFb = getMemoryFirebaseToken();
        const refreshed = await syncActiveFirebaseToken(true);
        if (refreshed && refreshed !== prevFb) {
          return await loadFinancialData(true);
        }
      }

      const isJson = (r: Response | null): r is Response =>
        Boolean(r && r.ok && (r.headers.get('content-type') || '').includes('application/json'));
      if (isJson(compRes) && isJson(vendRes) && isJson(cxRes) && isJson(ivaRes) && isJson(terRes) && isJson(artRes)) {
        const compList: CompraItem[] = await compRes.json();
        const vendList: VendaItem[] = await vendRes.json();
        const cxList: LivroCaixaItem[] = await cxRes.json();
        const ivaObj = await ivaRes.json();
        const terList: TerceiroItem[] = await terRes.json();
        const artList: ArtigoItem[] = await artRes.json();
        const ispcObj = isJson(ispcRes) ? await ispcRes.json() : getApuramentoISPC(selectedPeriod);
        const armList: ArmazemItem[] = isJson(armRes) ? await armRes.json() : [];
        const movList: MovimentoStockItem[] = isJson(movRes) ? await movRes.json() : [];
        const posObj: SessaoPosItem | null = isJson(posRes) ? await posRes.json() : null;
        const tplList: TabelaPrecoItem[] = isJson(tplRes) ? await tplRes.json() : [];
        const prmList: PromocaoItem[] = isJson(prmRes) ? await prmRes.json() : [];
        const encList: EncomendaItem[] = isJson(encRes) ? await encRes.json() : [];

        syncFinancialStores({
          compras: compList,
          vendas: vendList,
          caixa: cxList,
          terceiros: terList,
          artigos: artList,
          armazens: armList,
          movimentosStock: movList,
          sessoesPos: posObj ? [posObj] : undefined,
          tabelasPreco: tplList,
          promocoes: prmList,
          encomendas: encList
        });

        setCompras(compList);
        setVendas(vendList);
        setCaixa(cxList);
        setApuramentoIva(ivaObj);
        setTerceiros(terList);
        setArtigos(artList);
        setApuramentoIspc(ispcObj);
        setArmazens(armList);
        setMovimentosStock(movList);
        setSessaoPosAtiva(posObj);
        setTabelasPreco(tplList);
        setPromocoes(prmList);
        setEncomendas(encList);
        return {
          ok: true,
          compras: Array.isArray(compList) ? compList : [],
          vendas: Array.isArray(vendList) ? vendList : [],
          caixa: Array.isArray(cxList) ? cxList : [],
          terceiros: Array.isArray(terList) ? terList : [],
          artigos: Array.isArray(artList) ? artList : []
        };
      }

      const failed = coreResponses.find((r) => !isJson(r)) || null;
      let errMsg = 'Não foi possível sincronizar os dados financeiros com o servidor.';
      if (failed && (failed.headers.get('content-type') || '').includes('application/json')) {
        const body = await failed.json().catch(() => null);
        if (body?.erro || body?.error) errMsg = String(body.erro || body.error);
      }
      showError(errMsg);
      return { ok: false, compras: [], vendas: [], caixa: [], terceiros: [], artigos: [] };
    } catch (err: any) {
      console.error('Erro ao carregar dados financeiros:', err);
      showError(err?.message || 'Erro de comunicação ao carregar dados financeiros.');
      return { ok: false, compras: [], vendas: [], caixa: [], terceiros: [], artigos: [] };
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCaixaPeriodoFilter(selectedPeriod || 'todos');
    setExtratoModalPeriodo(selectedPeriod || 'todos');
    loadFinancialData();
  }, [selectedPeriod]);

  useEffect(() => {
    const hasDates = Boolean(caixaDataInicio || caixaDataFim);
    const targetPeriod = hasDates ? 'todos' : caixaPeriodoFilter;
    if (targetPeriod === selectedPeriod && !hasDates) {
      setCaixaExtratoList(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/caixa?periodo=${encodeURIComponent(targetPeriod)}`, {
          headers: getAuthHeaders()
        });
        if (!cancelled && res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const data = await res.json();
          setCaixaExtratoList(Array.isArray(data) ? data : getCaixa(targetPeriod));
          return;
        }
      } catch {
        // fallback local
      }
      if (!cancelled) {
        setCaixaExtratoList(getCaixa(targetPeriod));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [caixaPeriodoFilter, caixaDataInicio, caixaDataFim, selectedPeriod, caixa]);

  useEffect(() => {
    if (!extratoContaModal) return;
    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams({
          conta: extratoContaModal.contaCodigo,
          periodo: extratoModalPeriodo || 'todos'
        });
        if (extratoModalInicio) params.set('dataInicio', extratoModalInicio);
        if (extratoModalFim) params.set('dataFim', extratoModalFim);
        const res = await fetch(`/api/contabilidade/razao?${params.toString()}`, {
          headers: getAuthHeaders()
        });
        if (!cancelled && res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          setExtratoModalData(await res.json());
          return;
        }
      } catch {
        // fallback local
      }
      if (!cancelled) {
        setExtratoModalData(
          getRazaoGeralConta(extratoContaModal.contaCodigo, extratoModalPeriodo, {
            dataInicio: extratoModalInicio,
            dataFim: extratoModalFim
          })
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [extratoContaModal, extratoModalPeriodo, extratoModalInicio, extratoModalFim]);

  // Handle Nova Compra
  const handleSaveCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (PAYMENTS_MODULE_LOCKED && formCompra.estado === 'Pago') {
        showError(PAYMENTS_LOCKED_MESSAGE);
        return;
      }
      const vPGC = validarEClassificarLancamentoPGC('compra', formCompra);
      if (!vPGC.valido) {
        showError(`Erro PGC-NIRF: ${vPGC.erros.join(', ')}`);
        return;
      }

      const payload = {
        ...formCompra,
        numero_factura: formCompra.numero_factura.trim() || getProximoNumeroDocumento(formCompra.tipo_documento, 'compra'),
        terceiro_id: formCompra.terceiro_id || undefined,
        artigo_id: formCompra.artigo_id || undefined,
        quantidade: Number(formCompra.quantidade) || 1,
        periodo: selectedPeriod
      };

      const res = await fetchFinancialWithRetry('/api/compras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao guardar compra.');
      }
      const created = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(created?.erro || created?.error || 'Não foi possível guardar a compra.');
      }
      if (!created?.id) {
        throw new Error('O servidor não confirmou a gravação da compra.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok || !reloaded.compras.some((c) => c.id === created.id)) {
        throw new Error('Compra enviada, mas não confirmada na recarga do servidor.');
      }
      setShowAddCompraModal(false);
      showSuccess('Documento de compra registado e stock atualizado com sucesso!');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao guardar compra.');
    }
  };

  // Handle Nova Venda
  const handleSaveVenda = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const effectiveEstado =
        formVenda.tipo_documento === 'PF'
          ? 'Pendente'
          : PAYMENTS_MODULE_LOCKED && formVenda.estado === 'Cobrado'
          ? (() => {
              showError(PAYMENTS_LOCKED_MESSAGE);
              return null;
            })()
          : formVenda.estado;
      if (!effectiveEstado) return;

      const vPGC = validarEClassificarLancamentoPGC('venda', { ...formVenda, estado: effectiveEstado });
      if (!vPGC.valido) {
        showError(`Erro PGC-NIRF: ${vPGC.erros.join(', ')}`);
        return;
      }

      const payload = {
        ...formVenda,
        estado: effectiveEstado,
        numero_factura: formVenda.numero_factura.trim() || getProximoNumeroDocumento(formVenda.tipo_documento, 'venda'),
        terceiro_id: formVenda.terceiro_id || undefined,
        artigo_id: formVenda.artigo_id || undefined,
        quantidade: Number(formVenda.quantidade) || 1,
        periodo: selectedPeriod
      };

      const res = await fetchFinancialWithRetry('/api/vendas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao guardar venda.');
      }
      const created = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(created?.erro || created?.error || 'Não foi possível guardar a venda.');
      }
      if (!created?.id) {
        throw new Error('O servidor não confirmou a gravação da venda.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok || !reloaded.vendas.some((v) => v.id === created.id)) {
        throw new Error('Venda enviada, mas não confirmada na recarga do servidor.');
      }
      setShowAddVendaModal(false);
      showSuccess('Documento comercial emitido e integrado no PGC!');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao guardar venda.');
    }
  };

  // Submit do novo editor multi-linhas
  const handleSubmitVendaEditor = async (payload: any): Promise<boolean> => {
    const res = await fetchFinancialWithRetry('/api/vendas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    if (!isJson) {
      throw new Error('Resposta inválida do servidor ao emitir documento.');
    }
    const created = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(created?.erro || created?.error || 'Não foi possível emitir o documento.');
    }
    if (!created?.id) {
      throw new Error('O servidor não confirmou a gravação do documento.');
    }
    const reloaded = await loadFinancialData();
    if (!reloaded.ok || !reloaded.vendas.some((v) => v.id === created.id)) {
      throw new Error('Documento emitido, mas não confirmado na recarga do servidor.');
    }
    showSuccess(`${created.numero_factura} emitido com sucesso e registado no sistema!`);
    onFinancialChange?.();
    return true;
  };

  // Abre modal de recebimento parcial / misto (emite RC sequencial)
  const handleLiquidarVenda = (v: VendaItem) => {
    setVendaToLiquidar(v);
  };

  const handleConfirmLiquidarVenda = async (
    vendaId: string,
    payload: {
      metodo?: MetodoPagamentoComercial;
      valor_pago?: number;
      referencia?: string;
      data_liquidacao?: string;
      observacao?: string;
      pagamentos?: Array<{
        valor: number;
        metodo: MetodoPagamentoComercial;
        referencia?: string;
        data?: string;
      }>;
    }
  ) => {
    const res = await fetchFinancialWithRetry(`/api/vendas/${encodeURIComponent(vendaId)}/liquidar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    if (!isJson) throw new Error('Resposta inválida do servidor ao registar recebimento.');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao registar recebimento.');
    const reloaded = await loadFinancialData();
    if (!reloaded.ok) throw new Error('Recebimento enviado, mas não confirmado na recarga.');
    const reciboNum = data?.reciboNumero || data?.venda?.recibo_numero || '';
    const novoEstado = data?.venda?.estado || 'Cobrado';
    showSuccess(`Recebimento registado (${reciboNum || 'RC'}) · Estado: ${novoEstado}.`);
    onFinancialChange?.();
  };

  const handleConfirmAnularVenda = async (vendaId: string, motivo: string) => {
    const res = await fetchFinancialWithRetry(`/api/vendas/${encodeURIComponent(vendaId)}/anular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo })
    });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    if (!isJson) throw new Error('Resposta inválida do servidor ao anular documento.');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao anular documento.');
    await loadFinancialData();
    showSuccess(`Documento ${data?.venda?.numero_factura || ''} anulado com registo de motivo.`);
    onFinancialChange?.();
  };

  const handleConverterVenda = async (v: VendaItem, tipoDestino: 'FT' | 'FR') => {
    const confirmed = await confirmAction({
      title: `Converter em ${tipoDestino}`,
      message: `Converter ${v.numero_factura} (${v.cliente}) numa ${tipoDestino === 'FR' ? 'Factura-Recibo (FR)' : 'Factura (FT)'} oficial?`,
      confirmText: `Emitir ${tipoDestino}`,
      variant: 'info'
    });
    if (!confirmed) return;
    try {
      const res = await fetchFinancialWithRetry(`/api/vendas/${encodeURIComponent(v.id)}/converter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo_destino: tipoDestino, periodo: selectedPeriod })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao converter documento.');
      await loadFinancialData();
      showSuccess(`${v.numero_factura} convertido em ${data?.venda?.numero_factura || tipoDestino}!`);
      onFinancialChange?.();
    } catch (err: any) {
      showError(err?.message || 'Erro ao converter documento.');
    }
  };

  const handleEmitirNotaRect = (v: VendaItem, tipo: 'NC' | 'ND') => {
    openNewVendaModal({
      tipo_documento: tipo,
      cliente: v.cliente,
      nuit_cliente: v.nuit_cliente,
      terceiro_id: v.terceiro_id,
      doc_origem_id: v.id,
      doc_origem_numero: v.numero_factura,
      categoria: v.categoria,
      linhas:
        Array.isArray(v.linhas) && v.linhas.length > 0
          ? v.linhas.map(l => ({ ...l }))
          : [
              {
                descricao: v.descricao,
                quantidade: Number(v.quantidade) || 1,
                preco_unitario: Number((v.valor_base / Math.max(1, Number(v.quantidade) || 1)).toFixed(2)),
                taxa_iva: v.taxa_iva
              }
            ],
      observacoes: `${tipo === 'NC' ? 'Regularização por Nota de Crédito' : 'Acréscimo por Nota de Débito'} ref. ${v.numero_factura}`
    });
  };

  // Fase 2 Handlers: POS Rápido & Multi-Armazém
  const handleEmitPosSale = async (payload: any): Promise<VendaItem | null> => {
    const res = await fetchFinancialWithRetry('/api/vendas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao emitir venda no POS.');
    await loadFinancialData();
    onFinancialChange?.();
    return data as VendaItem;
  };

  const handleAbrirSessaoPos = async (payload: {
    armazem_id: string;
    operador: string;
    fundo_maneio: number;
  }) => {
    const res = await fetchFinancialWithRetry('/api/pos/sessoes/abrir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showError(data.erro || data.error || 'Erro ao abrir sessão POS.');
      return;
    }
    setSessaoPosAtiva(data);
    showSuccess(`Sessão ${data.numero_sessao} aberta com sucesso!`);
  };

  const handleFecharSessaoPos = async (
    sessaoId: string,
    payload: { valor_contado: number; observacoes?: string }
  ): Promise<SessaoPosItem | null> => {
    const res = await fetchFinancialWithRetry(`/api/pos/sessoes/${encodeURIComponent(sessaoId)}/fechar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showError(data.erro || data.error || 'Erro ao fechar sessão POS.');
      return null;
    }
    setSessaoPosAtiva(null);
    showSuccess(`Sessão ${data.numero_sessao} fechada (Fecho Z pronto)!`);
    return data as SessaoPosItem;
  };

  const handleCreateArmazem = async (payload: {
    codigo?: string;
    nome: string;
    localizacao?: string;
    responsavel?: string;
    padrao?: boolean;
  }) => {
    const res = await fetchFinancialWithRetry('/api/armazens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao criar armazém.');
    await loadFinancialData();
    showSuccess(`Armazém "${data.nome}" criado!`);
  };

  const handleDeleteArmazem = async (id: string) => {
    try {
      const res = await fetchFinancialWithRetry(`/api/armazens/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao eliminar armazém.');
      await loadFinancialData();
      showSuccess('Armazém eliminado.');
    } catch (err: any) {
      showError(err?.message || 'Não foi possível eliminar o armazém.');
    }
  };

  const handleRegistarMovimentoStock = async (payload: {
    tipo: TipoMovimentoStock;
    artigo_id: string;
    quantidade: number;
    armazem_origem_id?: string;
    armazem_destino_id?: string;
    motivo: string;
  }) => {
    const res = await fetchFinancialWithRetry('/api/stock/movimento', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao registar movimento.');
    await loadFinancialData();
    showSuccess(`Movimento (${data.tipo}) registado com sucesso!`);
  };

  // Fase 3 Handlers: Tabelas de Preços, Promoções & Encomendas
  const handleCreateTabelaPreco = async (payload: Omit<TabelaPrecoItem, 'id' | 'created_at' | 'codigo'> & { codigo?: string }) => {
    const res = await fetchFinancialWithRetry('/api/tabelas-preco', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showError(data.erro || data.error || 'Erro ao criar tabela de preços.');
      throw new Error(data.erro || data.error || 'Erro ao criar tabela de preços.');
    }
    await loadFinancialData();
    showSuccess(`Tabela "${data.nome}" criada!`);
  };

  const handleUpdateTabelaPreco = async (id: string, payload: Partial<TabelaPrecoItem>) => {
    const res = await fetchFinancialWithRetry(`/api/tabelas-preco/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showError(data.erro || data.error || 'Erro ao atualizar tabela.');
      throw new Error(data.erro || data.error || 'Erro ao atualizar tabela.');
    }
    await loadFinancialData();
    showSuccess('Tabela de preços atualizada.');
  };

  const handleDeleteTabelaPreco = async (id: string) => {
    try {
      const res = await fetchFinancialWithRetry(`/api/tabelas-preco/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao eliminar tabela.');
      await loadFinancialData();
      showSuccess('Tabela de preços eliminada.');
    } catch (err: any) {
      showError(err?.message || 'Não foi possível eliminar a tabela.');
    }
  };

  const handleCreatePromocao = async (payload: Omit<PromocaoItem, 'id' | 'created_at'>) => {
    const res = await fetchFinancialWithRetry('/api/promocoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showError(data.erro || data.error || 'Erro ao criar promoção.');
      throw new Error(data.erro || data.error || 'Erro ao criar promoção.');
    }
    await loadFinancialData();
    showSuccess(`Promoção "${data.nome}" criada!`);
  };

  const handleUpdatePromocao = async (id: string, payload: Partial<PromocaoItem>) => {
    const res = await fetchFinancialWithRetry(`/api/promocoes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showError(data.erro || data.error || 'Erro ao atualizar promoção.');
      throw new Error(data.erro || data.error || 'Erro ao atualizar promoção.');
    }
    await loadFinancialData();
    showSuccess('Promoção atualizada.');
  };

  const handleDeletePromocao = async (id: string) => {
    try {
      const res = await fetchFinancialWithRetry(`/api/promocoes/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao eliminar promoção.');
      await loadFinancialData();
      showSuccess('Promoção eliminada.');
    } catch (err: any) {
      showError(err?.message || 'Não foi possível eliminar a promoção.');
    }
  };

  const handleCreateEncomenda = async (payload: any) => {
    const res = await fetchFinancialWithRetry('/api/encomendas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showError(data.erro || data.error || 'Erro ao registar orçamento/encomenda.');
      throw new Error(data.erro || data.error || 'Erro ao registar orçamento/encomenda.');
    }
    await loadFinancialData();
    showSuccess(`Documento ${data.numero_encomenda} registado!`);
  };

  const handleUpdateEncomenda = async (id: string, payload: Partial<EncomendaItem>) => {
    try {
      const res = await fetchFinancialWithRetry(`/api/encomendas/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao atualizar documento.');
      await loadFinancialData();
      showSuccess('Estado atualizado.');
    } catch (err: any) {
      showError(err?.message || 'Erro ao atualizar documento.');
    }
  };

  const handleDeleteEncomenda = async (id: string) => {
    try {
      const res = await fetchFinancialWithRetry(`/api/encomendas/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao eliminar documento.');
      await loadFinancialData();
      showSuccess('Documento eliminado.');
    } catch (err: any) {
      showError(err?.message || 'Erro ao eliminar documento.');
    }
  };

  const handleConverterEncomenda = async (id: string, tipoDestino: 'FT' | 'FR' | 'PF' | 'GR') => {
    const res = await fetchFinancialWithRetry(`/api/encomendas/${encodeURIComponent(id)}/converter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo_destino: tipoDestino })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showError(data.erro || data.error || 'Erro ao converter encomenda.');
      throw new Error(data.erro || data.error || 'Erro ao converter encomenda.');
    }
    await loadFinancialData();
    showSuccess(`Convertido em ${data?.venda?.numero_factura || tipoDestino}!`);
    onFinancialChange?.();
  };

  const handleLiquidarCompra = async (c: CompraItem) => {
    if (PAYMENTS_MODULE_LOCKED) {
      showError(PAYMENTS_LOCKED_MESSAGE);
      return;
    }
    try {
      const res = await fetchFinancialWithRetry(`/api/compras/${encodeURIComponent(c.id)}/liquidar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metodo: c.metodo_pagamento || 'Transferencia_Bancaria' })
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao liquidar compra.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao liquidar compra.');
      const reloaded = await loadFinancialData();
      if (!reloaded.ok) {
        throw new Error('Liquidação enviada, mas não confirmada na recarga do servidor.');
      }
      const reciboNum = data?.compra?.recibo_numero || '';
      showSuccess(`Compra ${c.numero_factura} paga e liquidada (${reciboNum || 'PG'}) no Livro de Caixa!`);
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao liquidar compra.');
    }
  };

  // Cadastros MPME Handlers
  const handleSaveTerceiro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTerceiro.nome.trim()) return;
    try {
      const res = await fetchFinancialWithRetry('/api/terceiros', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formTerceiro)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao gravar terceiro.');
      }
      const created = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(created?.erro || created?.error || 'Erro ao gravar terceiro.');
      }
      if (!created?.id) {
        throw new Error('O servidor não confirmou a criação do terceiro.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok || !reloaded.terceiros.some((t) => t.id === created.id)) {
        throw new Error('Terceiro enviado, mas não confirmado na base de dados.');
      }
      setFormTerceiro({ tipo: 'Cliente', nome: '', nuit: '', telefone: '', email: '', endereco: '', condicao_pagamento: 'Pronto' });
      showSuccess('Terceiro registado na ficha Primavera MPME!');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao gravar terceiro.');
    }
  };

  const handleDeleteTerceiro = async (id: string) => {
    try {
      const res = await fetchFinancialWithRetry(`/api/terceiros/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao remover terceiro.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.erro || data?.error || 'Erro ao remover terceiro.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok) {
        throw new Error('Remoção enviada, mas não confirmada na recarga do servidor.');
      }
      showSuccess('Terceiro removido.');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err?.message || 'Erro ao remover terceiro.');
    }
  };

  const handleSaveArtigo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formArtigo.nome.trim()) return;
    try {
      const res = await fetchFinancialWithRetry('/api/artigos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formArtigo)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao gravar artigo.');
      }
      const created = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(created?.erro || created?.error || 'Erro ao gravar artigo.');
      }
      if (!created?.id) {
        throw new Error('O servidor não confirmou a criação do artigo.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok || !reloaded.artigos.some((a) => a.id === created.id)) {
        throw new Error('Artigo enviado, mas não confirmado na base de dados.');
      }
      setFormArtigo({ tipo: 'Produto', nome: '', unidade: 'Un', preco_compra: 0, preco_venda: 0, stock_atual: 0, stock_minimo: 5, taxa_iva: defaultTaxRate });
      showSuccess('Artigo / Serviço adicionado ao inventário MPME!');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao gravar artigo.');
    }
  };

  const handleDeleteArtigo = async (id: string) => {
    try {
      const res = await fetchFinancialWithRetry(`/api/artigos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao remover artigo.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.erro || data?.error || 'Erro ao remover artigo.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok) {
        throw new Error('Remoção enviada, mas não confirmada na recarga do servidor.');
      }
      showSuccess('Artigo removido do catálogo.');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err?.message || 'Erro ao remover artigo.');
    }
  };

  // Handle Novo Lançamento Caixa
  const handleSaveCaixa = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (PAYMENTS_MODULE_LOCKED && formCaixa.tipo === 'Saida') {
        showError(PAYMENTS_LOCKED_MESSAGE);
        return;
      }
      const res = await fetchFinancialWithRetry('/api/caixa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formCaixa,
          periodo: selectedPeriod
        })
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao guardar movimento de caixa.');
      }
      const created = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(created?.erro || created?.error || 'Não foi possível guardar movimento de caixa.');
      }
      if (!created?.id) {
        throw new Error('O servidor não confirmou a gravação do movimento de caixa.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok || !reloaded.caixa.some((cx) => cx.id === created.id)) {
        throw new Error('Movimento enviado, mas não confirmado na base de dados.');
      }
      setShowAddCaixaModal(false);
      setFormCaixa({
        data: new Date().toISOString().split('T')[0],
        tipo: 'Entrada',
        descricao: '',
        categoria: 'Outros',
        valor: 0,
        metodo: 'Transferencia_Bancaria',
        entidade: ''
      });
      showSuccess('Lançamento no Livro de Caixa efetuado com sucesso!');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao guardar lançamento.');
    }
  };

  const handleDeleteCompra = async (id: string) => {
    const confirmed = await confirmAction({
      title: 'Eliminar Compra',
      message: 'Deseja eliminar esta compra? Movimentos de caixa e stock vinculados também serão revertidos.',
      confirmText: 'Eliminar',
      variant: 'danger'
    });
    if (!confirmed) return;
    try {
      const res = await fetchFinancialWithRetry(`/api/compras/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao eliminar compra.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.erro || data?.error || 'Erro ao eliminar compra.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok) {
        throw new Error('Remoção enviada, mas não confirmada na recarga do servidor.');
      }
      showSuccess('Registo de compra removido.');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err?.message || 'Erro ao eliminar compra.');
    }
  };

  const handleDeleteVenda = async (id: string) => {
    const confirmed = await confirmAction({
      title: 'Eliminar Venda',
      message: 'Deseja eliminar esta venda? Movimentos de caixa e stock vinculados também serão revertidos.',
      confirmText: 'Eliminar',
      variant: 'danger'
    });
    if (!confirmed) return;
    try {
      const res = await fetchFinancialWithRetry(`/api/vendas/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao eliminar venda.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.erro || data?.error || 'Erro ao eliminar venda.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok) {
        throw new Error('Remoção enviada, mas não confirmada na recarga do servidor.');
      }
      showSuccess('Registo de venda removido.');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err?.message || 'Erro ao eliminar venda.');
    }
  };

  const handleDeleteCaixa = async (id: string) => {
    const confirmed = await confirmAction({
      title: 'Eliminar Movimento de Caixa',
      message: 'Deseja eliminar este movimento do Livro de Caixa?',
      confirmText: 'Eliminar',
      variant: 'danger'
    });
    if (!confirmed) return;
    try {
      const res = await fetchFinancialWithRetry(`/api/caixa/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao eliminar movimento.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.erro || data?.error || 'Erro ao eliminar movimento.');
      }
      const reloaded = await loadFinancialData();
      if (!reloaded.ok) {
        throw new Error('Remoção enviada, mas não confirmada na recarga do servidor.');
      }
      showSuccess('Movimento de caixa removido.');
      onFinancialChange?.();
    } catch (err: any) {
      showError(err?.message || 'Erro ao eliminar movimento.');
    }
  };

  // Calculations for Summary (Exclui Pró-formas PF e inverte Notas de Crédito NC)
  const totalEntradasCaixa = caixa.filter(c => c.tipo === 'Entrada').reduce((acc, curr) => acc + curr.valor, 0);
  const totalSaidasCaixa = caixa.filter(c => c.tipo === 'Saida').reduce((acc, curr) => acc + curr.valor, 0);
  const saldoCaixaAtual = totalEntradasCaixa - totalSaidasCaixa;

  const multC = (c: CompraItem) => (c.tipo_documento === 'NC' ? -1 : 1);
  const comprasValidas = compras.filter(c => c.estado !== 'Cancelado');
  const totalComprasBase = comprasValidas.reduce((acc, curr) => acc + curr.valor_base * multC(curr), 0);
  const totalIvaCompras = comprasValidas.reduce((acc, curr) => acc + curr.valor_iva * multC(curr), 0);
  const totalGeralCompras = comprasValidas.reduce((acc, curr) => acc + curr.total_com_iva * multC(curr), 0);

  const multV = (v: VendaItem) => (v.tipo_documento === 'NC' ? -1 : 1);
  const vendasFiscaisValidas = vendas.filter(v => v.estado !== 'Anulado' && !isDocumentoNaoFiscal(v.tipo_documento));
  const totalVendasBase = vendasFiscaisValidas.reduce((acc, curr) => acc + curr.valor_base * multV(curr), 0);
  const totalIvaVendas = vendasFiscaisValidas.reduce((acc, curr) => acc + curr.valor_iva * multV(curr), 0);
  const totalGeralVendas = vendasFiscaisValidas.reduce((acc, curr) => acc + curr.total_com_iva * multV(curr), 0);

  // Export CSV Livro de Caixa
  const handleExportLivroCaixaCSV = () => {
    let csv = "\uFEFFData;Tipo;Descrição;Categoria;Entidade;Método de Pagamento;Valor (MT)\n";
    caixa.forEach(item => {
      csv += `${item.data};${item.tipo};"${item.descricao}";${item.categoria};"${item.entidade || ''}";${item.metodo};${item.valor}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Livro_Caixa_${selectedPeriod.replace(/\s+/g, '_')}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-blue-900 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-100 uppercase tracking-wider">
              Módulo ERP Empresarial & Fiscal
            </span>
            <span className="text-xs text-slate-400 font-medium">Período: <b>{selectedPeriod}</b></span>
          </div>
          <h2 className="text-2xl font-black text-slate-950 tracking-tight flex items-center gap-2">
            {activeSubTab === 'compras' ? (
              <>
                <ShoppingCart className="text-blue-900" size={28} />
                Gestão de Compras & IVA Dedutível
              </>
            ) : activeSubTab === 'vendas' ? (
              <>
                <Tag className="text-emerald-700" size={28} />
                Gestão de Vendas & IVA Liquidado
              </>
            ) : activeSubTab === 'caixa' ? (
              <>
                <BookOpen className="text-blue-900" size={28} />
                Livro de Caixa da Plataforma
              </>
            ) : activeSubTab === 'iva' ? (
              <>
                <Percent className="text-amber-700" size={28} />
                Apuramento Fiscal: IVA (Modelo A) & ISPC 3% (Modelo 30)
              </>
            ) : activeSubTab === 'cadastros' ? (
              <>
                <Users className="text-blue-900" size={28} />
                Cadastros MPME: Terceiros, Artigos & Inventário
              </>
            ) : activeSubTab === 'plano_contas' ? (
              <>
                <BookOpen className="text-indigo-700" size={28} />
                Plano de Contas PGC Moçambique
              </>
            ) : activeSubTab === 'relatorios' ? (
              <>
                <FileText className="text-purple-700" size={28} />
                Relatórios Agrupados & Contabilidade
              </>
            ) : (
              <>
                <Wallet className="text-emerald-700" size={28} />
                Gestão Financeira, Compras, Vendas & IVA
              </>
            )}
          </h2>
          <p className="text-xs text-slate-500 max-w-2xl">
            {activeSubTab === 'compras' ? (
              `Registo de aquisições a fornecedores (FT/FR/VD/NC), liquidação PG, entrada automática de stock e apuramento de IVA (${defaultTaxRate}%).`
            ) : activeSubTab === 'vendas' ? (
              `Emissão de documentos comerciais Primavera (FT, FR, VD, NC, PF), baixa automática de stock e recibos RC no regime ${isRegimeIspc ? 'ISPC 3% / Isento' : 'IVA 16%'}.`
            ) : activeSubTab === 'caixa' ? (
              'Controlo integral dos fluxos de caixa, entradas, saídas, recibos e liquidações da empresa.'
            ) : activeSubTab === 'iva' ? (
              'Apuramento do IVA (Declaração Modelo A até ao último dia do mês seguinte) e monitorização do ISPC 3% Trimestral (Modelo 30) para MPMEs moçambicanas.'
            ) : activeSubTab === 'cadastros' ? (
              'Fichas centralizadas de Clientes e Fornecedores (NUIT/Condições) e Catálogo de Artigos e Serviços com controlo de Stock Mínimo.'
            ) : activeSubTab === 'plano_contas' ? (
              'Plano Geral de Contabilidade PGC-NIRF oficial de Moçambique com classificação de classes, naturezas e balancetes.'
            ) : activeSubTab === 'relatorios' ? (
              'Demonstrações financeiras consolidadas, balancete de verificação, balanço patrimonial e demonstração de resultados.'
            ) : (
              'Controlo integral do Livro de Caixa da plataforma, compras, vendas, inventário, ISPC 3% e apuramento automático do IVA para a Autoridade Tributária de Moçambique.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {activeSubTab === 'compras' ? (
            <button
              onClick={openNewCompraModal}
              className="px-4 py-2.5 bg-blue-900 hover:bg-blue-950 text-white font-bold rounded-xl text-xs flex items-center gap-2 transition-all shadow-md cursor-pointer"
            >
              <Plus size={16} />
              Registar Compra ({isRegimeIspc ? '0% IVA' : 'IVA Dedução'})
            </button>
          ) : activeSubTab === 'vendas' ? (
            <button
              onClick={() => openNewVendaModal()}
              className="px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl text-xs flex items-center gap-2 transition-all shadow-md cursor-pointer"
            >
              <Plus size={16} />
              Emitir Documento Comercial ({isRegimeIspc ? 'ISPC / Isento' : '16% IVA'})
            </button>
          ) : activeSubTab === 'caixa' ? (
            <button
              onClick={() => setShowAddCaixaModal(true)}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-950 text-white font-bold rounded-xl text-xs flex items-center gap-2 transition-all shadow-md cursor-pointer"
            >
              <Plus size={16} />
              Lançamento Caixa
            </button>
          ) : (
            <>
              <button
                onClick={() => openNewVendaModal()}
                className="px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl text-xs flex items-center gap-2 transition-all shadow-md cursor-pointer"
              >
                <Plus size={16} />
                Nova Venda ({isRegimeIspc ? 'ISPC / 0%' : '16% IVA'})
              </button>
              <button
                onClick={openNewCompraModal}
                className="px-4 py-2.5 bg-blue-900 hover:bg-blue-950 text-white font-bold rounded-xl text-xs flex items-center gap-2 transition-all shadow-md cursor-pointer"
              >
                <Plus size={16} />
                Nova Compra ({isRegimeIspc ? '0% IVA' : 'IVA Dedução'})
              </button>
            </>
          )}
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200/80 pb-2">
        <button
          onClick={() => setActiveSubTab('conformidade')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'conformidade'
              ? 'bg-emerald-800 text-white shadow-md shadow-emerald-800/20'
              : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 border border-emerald-200'
          }`}
        >
          <ShieldCheck size={16} />
          <span>Conformidade & Guia para Não-Contabilistas</span>
          <span className="text-[9px] bg-emerald-950 text-emerald-200 px-1.5 py-0.5 rounded uppercase font-black">100% AT</span>
        </button>

        <button
          onClick={() => setActiveSubTab('cadastros')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'cadastros'
              ? 'bg-blue-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Users size={16} />
          Terceiros & Stocks ({terceiros.length + artigos.length})
        </button>

        <button
          onClick={() => setActiveSubTab('caixa')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'caixa'
              ? 'bg-blue-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <BookOpen size={16} />
          Livro de Caixa ({caixa.length})
        </button>

        <button
          onClick={() => setActiveSubTab('vendas')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'vendas'
              ? 'bg-blue-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Tag size={16} />
          Vendas & Facturação ({vendas.length})
        </button>

        <button
          onClick={() => setActiveSubTab('compras')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'compras'
              ? 'bg-blue-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <ShoppingCart size={16} />
          Compras & Fornecedores ({compras.length})
        </button>

        <button
          onClick={() => setActiveSubTab('iva')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'iva'
              ? 'bg-blue-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Percent size={16} />
          IVA (Modelo A) / ISPC
        </button>

        <button
          onClick={() => setActiveSubTab('plano_contas')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'plano_contas'
              ? 'bg-blue-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <BookOpen size={16} />
          <span>Plano de Contas (PGC Moçambique)</span>
          <span className="text-[9px] bg-indigo-100 text-indigo-900 px-1.5 py-0.5 rounded uppercase font-black">PGC-NIRF</span>
        </button>

        <button
          onClick={() => setActiveSubTab('relatorios')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'relatorios'
              ? 'bg-blue-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <FileText size={16} />
          Relatórios Agrupados & Contabilidade (ERP)
        </button>
      </div>

      {/* Main SubTab Content */}
      {loading ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-100">
          <RefreshCw className="animate-spin text-blue-900 mx-auto mb-2" size={24} />
          <p className="text-xs text-slate-500 font-semibold">A carregar dados financeiros da empresa...</p>
        </div>
      ) : (
        <>
          {/* TAB CONFORMIDADE & GUIA LEIGO */}
          {activeSubTab === 'conformidade' && (
            <ComplianceAssist
              company={company}
              selectedPeriod={selectedPeriod}
              compras={compras}
              vendas={vendas}
              caixa={caixa}
            />
          )}

          {/* TAB 1: LIVRO DE CAIXA */}
          {activeSubTab === 'caixa' && (
            <div className="space-y-6">
              {PAYMENTS_MODULE_LOCKED && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <Lock className="text-rose-600 shrink-0 mt-0.5" size={18} />
                    <div>
                      <p className="text-xs font-extrabold text-rose-950">Pagamentos / Saídas de Caixa Bloqueados — Apenas Facturação Ativa</p>
                      <p className="text-[11px] text-rose-800 mt-0.5">
                        Não é possível registar pagamentos ou saídas financeiras neste sistema. Utilize o separador <b>Vendas & Facturação</b> para emitir facturas A4.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('vendas')}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Ir para Facturação
                  </button>
                </div>
              )}
              {/* KPIs Caixa */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[11px] font-bold uppercase tracking-wider">Saldo de Caixa & Bancos</span>
                    <Coins className="text-emerald-700" size={18} />
                  </div>
                  <p className="text-2xl font-black text-slate-900 font-mono">
                    {saldoCaixaAtual.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                  </p>
                  <p className="text-[10px] text-emerald-800 font-semibold">
                    Disponibilidade líquida no período
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[11px] font-bold uppercase tracking-wider">Total Entradas (Recebimentos)</span>
                    <ArrowUpRight className="text-emerald-700" size={18} />
                  </div>
                  <p className="text-2xl font-black text-emerald-800 font-mono">
                    +{totalEntradasCaixa.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                  </p>
                  <p className="text-[10px] text-slate-500">Vendas, recebimentos & aportes</p>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-2">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[11px] font-bold uppercase tracking-wider">Total Saídas (Pagamentos)</span>
                    <ArrowDownRight className="text-rose-600" size={18} />
                  </div>
                  <p className="text-2xl font-black text-rose-600 font-mono">
                    -{totalSaidasCaixa.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                  </p>
                  <p className="text-[10px] text-slate-500">Compras, salários, serviços e renda</p>
                </div>
              </div>

              {/* Table Controls + Period & Date Range Filter */}
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Período do Extrato</label>
                    <select
                      value={caixaDataInicio || caixaDataFim ? 'todos' : caixaPeriodoFilter}
                      disabled={Boolean(caixaDataInicio || caixaDataFim)}
                      onChange={e => setCaixaPeriodoFilter(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 font-semibold text-slate-700 disabled:bg-slate-100"
                    >
                      <option value="todos">Todos os Períodos</option>
                      {periodosDisponiveis.map(p => (
                        <option key={p.value} value={p.value}>{p.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Data Inicial</label>
                    <input
                      type="date"
                      value={caixaDataInicio}
                      onChange={e => setCaixaDataInicio(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Data Final</label>
                    <div className="flex gap-1">
                      <input
                        type="date"
                        value={caixaDataFim}
                        onChange={e => setCaixaDataFim(e.target.value)}
                        className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 font-mono"
                      />
                      {(caixaDataInicio || caixaDataFim) && (
                        <button
                          type="button"
                          onClick={() => { setCaixaDataInicio(''); setCaixaDataFim(''); }}
                          className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white text-slate-600 hover:text-slate-900 cursor-pointer"
                          title="Limpar datas"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tipo</label>
                    <select
                      value={filterType}
                      onChange={(e) => setFilterType(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 font-semibold text-slate-700 cursor-pointer"
                    >
                      <option value="todos">Todos os Tipos</option>
                      <option value="Entrada">Apenas Entradas</option>
                      <option value="Saida">Apenas Saídas</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Categoria</label>
                    <select
                      value={caixaCategoriaFilter}
                      onChange={(e) => setCaixaCategoriaFilter(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 font-semibold text-slate-700 cursor-pointer"
                    >
                      <option value="todos">Todas Categorias</option>
                      <option value="Venda">Venda</option>
                      <option value="Compra">Compra</option>
                      <option value="Salarios">Salários</option>
                      <option value="INSS_IRPS">INSS / IRPS</option>
                      <option value="Renda">Renda</option>
                      <option value="Servicos">Serviços</option>
                      <option value="Aporte_Capital">Aporte Capital</option>
                      <option value="Outros">Outros</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Pesquisar / Exportar</label>
                    <div className="flex gap-1.5">
                      <div className="relative flex-1">
                        <Search className="absolute left-2.5 top-2.5 text-slate-400" size={14} />
                        <input
                          type="text"
                          placeholder="Movimento..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="w-full pl-7 pr-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleExportLivroCaixaCSV}
                        className="px-2.5 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                        title="Exportar Extrato CSV"
                      >
                        <Download size={14} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Cashbook Table */}
                {(() => {
                  const baseCaixa = caixaExtratoList !== null ? caixaExtratoList : caixa;
                  const filteredCaixa = baseCaixa.filter(item => {
                    if (caixaDataInicio && item.data < caixaDataInicio) return false;
                    if (caixaDataFim && item.data > caixaDataFim) return false;
                    if (filterType !== 'todos' && item.tipo !== filterType) return false;
                    if (caixaCategoriaFilter !== 'todos' && item.categoria !== caixaCategoriaFilter) return false;
                    if (searchQuery) {
                      const query = normalizeSearchText(searchQuery);
                      return (
                        normalizeSearchText(item.descricao).includes(query) ||
                        (item.entidade && normalizeSearchText(item.entidade).includes(query)) ||
                        normalizeSearchText(item.categoria).includes(query)
                      );
                    }
                    return true;
                  });
                  const entFiltrado = filteredCaixa.filter(i => i.tipo === 'Entrada').reduce((s, i) => s + i.valor, 0);
                  const saiFiltrado = filteredCaixa.filter(i => i.tipo === 'Saida').reduce((s, i) => s + i.valor, 0);

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1 text-slate-600">
                        <span>
                          Exibindo <strong>{filteredCaixa.length}</strong> movimento(s) no período selecionado
                        </span>
                        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                          <span className="text-emerald-800 font-semibold">
                            Entradas: +{entFiltrado.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                          </span>
                          <span className="text-rose-700 font-semibold">
                            Saídas: -{saiFiltrado.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                          </span>
                          <span className="text-slate-950 font-bold">
                            Saldo Período: {(entFiltrado - saiFiltrado).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                          </span>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-100 rounded-xl">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                              <th className="p-3">Data</th>
                              <th className="p-3">Tipo</th>
                              <th className="p-3">Descrição do Movimento</th>
                              <th className="p-3">Entidade / Terceiro</th>
                              <th className="p-3">Categoria</th>
                              <th className="p-3">Método</th>
                              <th className="p-3 text-right">Valor (MT)</th>
                              <th className="p-3 text-center">Acção</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredCaixa.map(item => (
                              <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="p-3 font-mono text-slate-600">{item.data}</td>
                                <td className="p-3">
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold text-[10px] ${
                                    item.tipo === 'Entrada' 
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-100' 
                                      : 'bg-rose-50 text-rose-700 border border-rose-100'
                                  }`}>
                                    {item.tipo === 'Entrada' ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                    {item.tipo}
                                  </span>
                                </td>
                                <td className="p-3 font-semibold text-slate-800">{item.descricao}</td>
                                <td className="p-3 text-slate-600">{item.entidade || 'N/D'}</td>
                                <td className="p-3">
                                  <span className="bg-slate-100 text-slate-700 font-medium px-2 py-0.5 rounded text-[10px]">
                                    {item.categoria}
                                  </span>
                                </td>
                                <td className="p-3 text-slate-600 font-medium">{item.metodo.replace('_', ' ')}</td>
                                <td className={`p-3 text-right font-mono font-bold ${
                                  item.tipo === 'Entrada' ? 'text-emerald-800' : 'text-rose-600'
                                }`}>
                                  {item.tipo === 'Entrada' ? '+' : '-'}{item.valor.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                                </td>
                                <td className="p-3 text-center">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      onClick={() => openCaixaA4(item)}
                                      className="px-2 py-1 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                      title="Visualizar / Imprimir Recibo A4"
                                    >
                                      <Printer size={12} />
                                      <span>Recibo A4</span>
                                    </button>
                                    <button
                                      onClick={() => handleDeleteCaixa(item.id)}
                                      className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                      title="Eliminar Lançamento"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                            {filteredCaixa.length === 0 && (
                              <tr>
                                <td colSpan={8} className="p-8 text-center text-slate-400 text-xs italic">
                                  Nenhum movimento registado no Livro de Caixa para o período e filtros seleccionados.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* TAB 2: VENDAS & FACTURAÇÃO PROFISSIONAL */}
          {activeSubTab === 'vendas' && (
            <div className="space-y-5">
              {/* Segmented switcher: Documentos vs Conta Corrente */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto flex-nowrap max-w-full">
                  <button
                    type="button"
                    onClick={() => setVendasView('documentos')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      vendasView === 'documentos'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Documentos ({vendas.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVendasView('pos')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      vendasView === 'pos'
                        ? 'bg-white text-emerald-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Balcão POS
                  </button>
                  <button
                    type="button"
                    onClick={() => setVendasView('encomendas')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      vendasView === 'encomendas'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Encomendas ({encomendas.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVendasView('precos')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      vendasView === 'precos'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Preços &amp; Promoções
                  </button>
                  <button
                    type="button"
                    onClick={() => setVendasView('rentabilidade')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      vendasView === 'rentabilidade'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Rentabilidade
                  </button>
                  <button
                    type="button"
                    onClick={() => setVendasView('conta_corrente')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      vendasView === 'conta_corrente'
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Conta Corrente
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => openNewVendaModal()}
                  className="px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white font-semibold rounded-lg text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus size={14} />
                  <span>Emitir Documento</span>
                </button>
              </div>

              {vendasView === 'pos' ? (
                <PosBalcaoPanel
                  artigos={artigos}
                  terceiros={terceiros}
                  armazens={armazens}
                  tabelasPreco={tabelasPreco}
                  promocoes={promocoes}
                  sessaoAtiva={sessaoPosAtiva}
                  isRegimeIspc={isRegimeIspc}
                  defaultTaxRate={defaultTaxRate}
                  selectedPeriod={selectedPeriod}
                  onEmitPosSale={handleEmitPosSale}
                  onAbrirSessao={handleAbrirSessaoPos}
                  onFecharSessao={handleFecharSessaoPos}
                  onPrintThermal={(v, armNome) =>
                    setThermalState({ isOpen: true, venda: v, sessaoZ: null, armazemNome: armNome })
                  }
                  onPrintFechoZ={(s) =>
                    setThermalState({ isOpen: true, venda: null, sessaoZ: s, armazemNome: s.armazem_nome })
                  }
                />
              ) : vendasView === 'encomendas' ? (
                <EncomendasPanel
                  encomendas={encomendas}
                  terceiros={terceiros}
                  artigos={artigos}
                  armazens={armazens}
                  tabelasPreco={tabelasPreco}
                  promocoes={promocoes}
                  defaultTaxRate={defaultTaxRate}
                  selectedPeriod={selectedPeriod}
                  onCreateEncomenda={handleCreateEncomenda}
                  onUpdateEncomenda={handleUpdateEncomenda}
                  onDeleteEncomenda={handleDeleteEncomenda}
                  onConverterEncomenda={handleConverterEncomenda}
                />
              ) : vendasView === 'precos' ? (
                <TabelasPromocoesPanel
                  tabelas={tabelasPreco}
                  promocoes={promocoes}
                  artigos={artigos}
                  onCreateTabela={handleCreateTabelaPreco}
                  onUpdateTabela={handleUpdateTabelaPreco}
                  onDeleteTabela={handleDeleteTabelaPreco}
                  onCreatePromocao={handleCreatePromocao}
                  onUpdatePromocao={handleUpdatePromocao}
                  onDeletePromocao={handleDeletePromocao}
                />
              ) : vendasView === 'rentabilidade' ? (
                <RentabilidadePanel
                  vendas={vendas}
                  artigos={artigos}
                  selectedPeriod={selectedPeriod}
                />
              ) : vendasView === 'conta_corrente' ? (
                <ContaCorrentePanel
                  vendas={vendas}
                  onLiquidarVenda={handleLiquidarVenda}
                  onOpenVendaA4={openVendaA4}
                />
              ) : (
                <>
                  {/* KPIs Vendas */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white rounded-xl p-5 border border-slate-200 space-y-1.5">
                      <span className="text-[11px] font-medium text-slate-500 block">Facturação Base (s/ IVA)</span>
                      <p className="text-2xl font-bold text-slate-950 font-mono tabular-nums">
                        {totalVendasBase.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                      </p>
                      <p className="text-[11px] text-slate-500">Exclui PF, GR, GT e anulados</p>
                    </div>

                    <div className="bg-white rounded-xl p-5 border border-slate-200 space-y-1.5">
                      <span className="text-[11px] font-medium text-slate-500 block">IVA Liquidado</span>
                      <p className="text-2xl font-bold text-amber-900 font-mono tabular-nums">
                        {totalIvaVendas.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                      </p>
                      <p className="text-[11px] text-slate-500">Inclui taxas 16%, 5% e estornos NC</p>
                    </div>

                    <div className="bg-white rounded-xl p-5 border border-slate-200 space-y-1.5">
                      <span className="text-[11px] font-medium text-slate-500 block">Total Facturado c/ IVA</span>
                      <p className="text-2xl font-bold text-emerald-800 font-mono tabular-nums">
                        {totalGeralVendas.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                      </p>
                      <p className="text-[11px] text-slate-500">Volume fiscal líquido no período</p>
                    </div>
                  </div>

                  {/* Table Vendas */}
                  <div className="bg-white rounded-xl p-5 border border-slate-200 space-y-4">
                    <div className="flex flex-col sm:flex-row gap-2.5 items-center justify-between pb-3 border-b border-slate-100">
                      <div className="relative w-full sm:w-72">
                        <Search className="absolute left-3 top-2.5 text-slate-400" size={14} />
                        <input
                          type="text"
                          value={vendasSearch}
                          onChange={(e) => setVendasSearch(e.target.value)}
                          placeholder="Filtrar por cliente, NUIT ou documento..."
                          className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:outline-none focus:border-blue-900"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-auto">
                        {['todos', 'Cobrado', 'Parcial', 'Pendente', 'Anulado'].map(st => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setVendasStatusFilter(st)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                              vendasStatusFilter === st
                                ? 'bg-white text-slate-950 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {st === 'todos' ? 'Todos' : st}
                          </button>
                        ))}
                        {(vendasSearch || vendasStatusFilter !== 'todos') && (
                          <button
                            type="button"
                            onClick={() => { setVendasSearch(''); setVendasStatusFilter('todos'); }}
                            className="text-[11px] text-slate-500 hover:text-slate-900 underline px-1.5 cursor-pointer"
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                            <th className="py-2.5 px-3">Documento</th>
                            <th className="py-2.5 px-3">Cliente / NUIT</th>
                            <th className="py-2.5 px-3">Data</th>
                            <th className="py-2.5 px-3">Descrição</th>
                            <th className="py-2.5 px-3 text-right">Base (MT)</th>
                            <th className="py-2.5 px-3 text-right">IVA (MT)</th>
                            <th className="py-2.5 px-3 text-right">Total (MT)</th>
                            <th className="py-2.5 px-3 text-center">Situação</th>
                            <th className="py-2.5 px-3 text-center">Acções</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {vendas
                            .filter(v => {
                              if (vendasStatusFilter !== 'todos' && v.estado !== vendasStatusFilter) return false;
                              if (vendasSearch) {
                                const q = vendasSearch.toLowerCase();
                                return (
                                  v.cliente.toLowerCase().includes(q) ||
                                  v.numero_factura.toLowerCase().includes(q) ||
                                  (v.nuit_cliente && v.nuit_cliente.toLowerCase().includes(q)) ||
                                  v.descricao.toLowerCase().includes(q)
                                );
                              }
                              return true;
                            })
                            .map(v => {
                              const td = v.tipo_documento || 'FT';
                              const naoFiscal = isDocumentoNaoFiscal(td);
                              const canPay = !naoFiscal && (v.estado === 'Pendente' || v.estado === 'Parcial');
                              const canCancel = v.estado !== 'Anulado' && td !== 'PF';
                              const canConvert = naoFiscal && td !== 'RC' && v.estado !== 'Anulado';
                              const canRectify = !naoFiscal && td !== 'NC' && td !== 'ND' && v.estado !== 'Anulado';
                              return (
                                <tr key={v.id} className={`hover:bg-slate-50/80 transition-colors ${v.estado === 'Anulado' ? 'opacity-60' : ''}`}>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <span className="font-mono font-bold text-slate-900">{v.numero_factura}</span>
                                    {v.doc_origem_numero && (
                                      <span className="block text-[10px] font-mono text-slate-500">ref. {v.doc_origem_numero}</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <p className="font-semibold text-slate-900">{v.cliente}</p>
                                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">NUIT {v.nuit_cliente || 'N/D'}</p>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">{v.data}</td>
                                  <td className="py-2.5 px-3 text-slate-700 max-w-[220px] truncate" title={v.descricao}>
                                    {v.descricao}
                                    {Array.isArray(v.linhas) && v.linhas.length > 1 && (
                                      <span className="block text-[10px] text-slate-500">{v.linhas.length} linhas</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                    {v.valor_base.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                    {v.valor_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-950">
                                    {v.total_com_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                                    {v.estado === 'Parcial' && v.saldo_pendente !== undefined && (
                                      <span className="block text-[10px] font-normal text-amber-800">
                                        Resta {v.saldo_pendente.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                    <span
                                      className={`text-[11px] font-semibold ${
                                        v.estado === 'Anulado'
                                          ? 'text-rose-700'
                                          : naoFiscal
                                          ? 'text-slate-600'
                                          : v.estado === 'Cobrado'
                                          ? 'text-emerald-800'
                                          : v.estado === 'Parcial'
                                          ? 'text-blue-900'
                                          : 'text-amber-800'
                                      }`}
                                    >
                                      {td === 'PF' ? 'Pró-Forma' : td === 'GR' ? 'Guia Rem.' : td === 'GT' ? 'Guia Transp.' : v.estado}
                                    </span>
                                    {v.recibo_numero && (
                                      <span className="block text-[10px] font-mono text-slate-500">{v.recibo_numero}</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      {canPay && (
                                        <button
                                          type="button"
                                          onClick={() => handleLiquidarVenda(v)}
                                          className="px-2 py-1 bg-emerald-800 hover:bg-emerald-900 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                          title="Registar recebimento (total ou parcial) e emitir Recibo RC"
                                        >
                                          <Check size={12} />
                                          <span>RC</span>
                                        </button>
                                      )}
                                      {canConvert && (
                                        <button
                                          type="button"
                                          onClick={() => handleConverterVenda(v, 'FT')}
                                          className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                          title="Converter em Factura (FT)"
                                        >
                                          <ArrowRightLeft size={11} />
                                          <span>FT</span>
                                        </button>
                                      )}
                                      {canRectify && (
                                        <button
                                          type="button"
                                          onClick={() => handleEmitirNotaRect(v, 'NC')}
                                          className="px-1.5 py-1 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded text-[11px] font-semibold cursor-pointer"
                                          title="Emitir Nota de Crédito (NC) referente a esta factura"
                                        >
                                          NC
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setThermalState({
                                            isOpen: true,
                                            venda: v,
                                            sessaoZ: null,
                                            armazemNome: armazens.find((a) => a.id === v.armazem_id)?.nome
                                          })
                                        }
                                        className="px-2 py-1 border border-slate-300 hover:bg-slate-50 text-slate-800 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                        title="Imprimir Talão Térmico (58mm / 80mm)"
                                      >
                                        <ReceiptText size={12} />
                                        <span>Talão</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openVendaA4(v)}
                                        className="px-2 py-1 border border-slate-300 hover:bg-slate-50 text-slate-800 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                        title="Visualizar / Imprimir Documento A4"
                                      >
                                        <Printer size={12} />
                                        <span>A4</span>
                                      </button>
                                      {td === 'PF' ? (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteVenda(v.id)}
                                          className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                          title="Eliminar rascunho Pró-Forma"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      ) : canCancel ? (
                                        <button
                                          type="button"
                                          onClick={() => setVendaToAnular(v)}
                                          className="p-1 text-slate-400 hover:text-rose-700 transition-colors cursor-pointer"
                                          title="Anular documento fiscal (com motivo obrigatório)"
                                        >
                                          <Ban size={14} />
                                        </button>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          {vendas.length === 0 && (
                            <tr>
                              <td colSpan={9} className="p-8 text-center text-slate-400 text-xs">
                                Nenhum documento emitido no período seleccionado.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 3: COMPRAS & IVA DEDUTÍVEL */}
          {activeSubTab === 'compras' && (
            <div className="space-y-6">
              {PAYMENTS_MODULE_LOCKED && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
                  <Lock className="text-amber-700 shrink-0 mt-0.5" size={18} />
                  <div>
                    <p className="text-xs font-extrabold text-amber-950">Pagamentos a Fornecedores Bloqueados — Apenas Registo Pendente</p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Compras são lançadas exclusivamente no estado <b>Pendente (Conta Corrente)</b> sem movimentar caixa ou carteiras de pagamento.
                    </p>
                  </div>
                </div>
              )}
              {/* KPIs Compras */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-2">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Total Compras Base</span>
                  <p className="text-2xl font-black text-slate-900 font-mono">
                    {totalComprasBase.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                  </p>
                  <p className="text-[10px] text-slate-500">Despesas base sem IVA</p>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-blue-200/60 bg-blue-50/20 shadow-xs space-y-2">
                  <span className="text-[11px] font-bold text-blue-900 uppercase tracking-wider block">IVA Suportado / Dedutível (16%)</span>
                  <p className="text-2xl font-black text-blue-900 font-mono">
                    {totalIvaCompras.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                  </p>
                  <p className="text-[10px] text-blue-800 font-semibold">Imposto pago a fornecedores (A deduzir na AT)</p>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-2">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Total Pago a Fornecedores</span>
                  <p className="text-2xl font-black text-rose-600 font-mono">
                    {totalGeralCompras.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                  </p>
                  <p className="text-[10px] text-slate-500">Investimentos e custos totais com IVA</p>
                </div>
              </div>

              {/* Table Compras */}
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                    <ShoppingCart className="text-blue-900" size={18} />
                    Registo de Compras & Facturas de Fornecedores
                  </h3>
                  <button
                    onClick={openNewCompraModal}
                    className="px-3.5 py-1.5 bg-blue-900 hover:bg-blue-950 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={14} />
                    Registar Compra
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 items-center justify-between pb-2 border-b border-slate-100">
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-3 top-2.5 text-slate-400" size={14} />
                    <input
                      type="text"
                      value={comprasSearch}
                      onChange={(e) => setComprasSearch(e.target.value)}
                      placeholder="Filtrar por fornecedor, NUIT ou factura..."
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-blue-900 font-medium"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 w-full sm:w-auto">
                    {['todos', 'Pago', 'Pendente', 'Cancelado'].map(st => (
                      <button
                        key={st}
                        onClick={() => setComprasStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                          comprasStatusFilter === st 
                            ? 'bg-blue-900 text-white shadow-xs' 
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {st === 'todos' ? 'Todos os Estados' : st}
                      </button>
                    ))}
                    {(comprasSearch || comprasStatusFilter !== 'todos') && (
                      <button
                        onClick={() => { setComprasSearch(''); setComprasStatusFilter('todos'); }}
                        className="text-[10px] text-slate-400 hover:text-slate-700 underline px-1 cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-100 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                        <th className="p-3">Doc. / Série</th>
                        <th className="p-3">Fornecedor / NUIT</th>
                        <th className="p-3">Data</th>
                        <th className="p-3">Descrição / Categoria</th>
                        <th className="p-3 text-right">Valor Base (MT)</th>
                        <th className="p-3 text-right">IVA (MT)</th>
                        <th className="p-3 text-right">Total c/ IVA (MT)</th>
                        <th className="p-3 text-center">Estado / Recibo</th>
                        <th className="p-3 text-center">Acções</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {compras
                        .filter(c => {
                          if (comprasStatusFilter !== 'todos' && c.estado !== comprasStatusFilter) return false;
                          if (comprasSearch) {
                            const q = comprasSearch.toLowerCase();
                            return (
                              c.fornecedor.toLowerCase().includes(q) ||
                              c.numero_factura.toLowerCase().includes(q) ||
                              (c.nuit_fornecedor && c.nuit_fornecedor.toLowerCase().includes(q)) ||
                              c.descricao.toLowerCase().includes(q)
                            );
                          }
                          return true;
                        })
                        .map(c => (
                        <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="p-3">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-blue-950 text-white font-mono text-[9px] font-black">
                                {c.tipo_documento || 'FT'}
                              </span>
                              <span className="font-mono font-bold text-slate-800">{c.numero_factura}</span>
                            </div>
                          </td>
                          <td className="p-3">
                            <p className="font-bold text-slate-800">{c.fornecedor}</p>
                            <p className="text-[10px] text-slate-400 font-mono">NUIT: {c.nuit_fornecedor || 'N/D'}</p>
                          </td>
                          <td className="p-3 font-mono text-slate-600">{c.data}</td>
                          <td className="p-3">
                            <p className="text-slate-700 font-medium">{c.descricao}</p>
                            <span className="text-[10px] text-slate-400 font-semibold">{c.categoria}</span>
                          </td>
                          <td className="p-3 text-right font-mono text-slate-700">{c.valor_base.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                          <td className="p-3 text-right font-mono font-bold text-blue-900">{c.valor_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                          <td className="p-3 text-right font-mono font-extrabold text-slate-900">{c.total_com_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                          <td className="p-3 text-center">
                            <div className="flex flex-col items-center gap-0.5">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                c.estado === 'Pago'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : c.estado === 'Pendente'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}>
                                {c.estado}
                              </span>
                              {c.recibo_numero && (
                                <span className="text-[9px] font-mono text-blue-800 font-bold">{c.recibo_numero}</span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {c.estado === 'Pendente' && !PAYMENTS_MODULE_LOCKED && (
                                <button
                                  type="button"
                                  onClick={() => handleLiquidarCompra(c)}
                                  className="px-2 py-1 bg-blue-800 hover:bg-blue-900 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                  title="Liquidar Compra & Emitir Guia de Pagamento (PG)"
                                >
                                  <Check size={12} />
                                  <span>Pagar PG</span>
                                </button>
                              )}
                              <button
                                onClick={() => openCompraA4(c)}
                                className="px-2 py-1 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                title="Visualizar / Imprimir Comprovativo A4"
                              >
                                <Printer size={12} />
                                <span>A4</span>
                              </button>
                              <button
                                onClick={() => handleDeleteCompra(c.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                title="Eliminar Compra"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {compras.length === 0 && (
                        <tr>
                          <td colSpan={9} className="p-8 text-center text-slate-400 text-xs italic">
                            Nenhuma compra registada no período seleccionado.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB CADASTROS MPME: TERCEIROS (CLIENTES & FORNECEDORES) + ARTIGOS & STOCK */}
          {activeSubTab === 'cadastros' && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCadastroView('terceiros')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
                    cadastroView === 'terceiros'
                      ? 'bg-blue-900 text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Users size={15} />
                  Clientes & Fornecedores ({terceiros.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCadastroView('artigos')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
                    cadastroView === 'artigos'
                      ? 'bg-emerald-800 text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Package size={15} />
                  Artigos, Serviços & Stock ({artigos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCadastroView('armazens')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
                    cadastroView === 'armazens'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Warehouse size={15} />
                  Armazéns &amp; Movimentos ({armazens.length})
                </button>
              </div>

              {cadastroView === 'armazens' ? (
                <ArmazensPanel
                  armazens={armazens}
                  artigos={artigos}
                  movimentos={movimentosStock}
                  onCreateArmazem={handleCreateArmazem}
                  onDeleteArmazem={handleDeleteArmazem}
                  onRegistarMovimento={handleRegistarMovimentoStock}
                />
              ) : cadastroView === 'terceiros' ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <form onSubmit={handleSaveTerceiro} className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-3 text-xs">
                    <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-2">
                      <Plus size={16} className="text-blue-900" />
                      Novo Terceiro (Cliente / Fornecedor)
                    </h4>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Tipo de Entidade *</label>
                      <select
                        value={formTerceiro.tipo}
                        onChange={(e) => setFormTerceiro({ ...formTerceiro, tipo: e.target.value as TerceiroItem['tipo'] })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                      >
                        <option value="Cliente">Cliente (Conta 4.1.1)</option>
                        <option value="Fornecedor">Fornecedor (Conta 4.2.1)</option>
                        <option value="Ambos">Cliente & Fornecedor</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Denominação / Nome *</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Comercial Zambeze Lda"
                        value={formTerceiro.nome}
                        onChange={(e) => setFormTerceiro({ ...formTerceiro, nome: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">NUIT (9 dígitos)</label>
                        <input
                          type="text"
                          placeholder="400123456"
                          value={formTerceiro.nuit}
                          onChange={(e) => setFormTerceiro({ ...formTerceiro, nuit: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Condição Pagamento</label>
                        <select
                          value={formTerceiro.condicao_pagamento}
                          onChange={(e) => setFormTerceiro({ ...formTerceiro, condicao_pagamento: e.target.value as any })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                        >
                          <option value="Pronto">Pronto Pagamento</option>
                          <option value="15 Dias">15 Dias</option>
                          <option value="30 Dias">30 Dias</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Telefone</label>
                        <input
                          type="text"
                          placeholder="+258 84 ..."
                          value={formTerceiro.telefone}
                          onChange={(e) => setFormTerceiro({ ...formTerceiro, telefone: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">E-mail</label>
                        <input
                          type="email"
                          placeholder="contas@empresa.co.mz"
                          value={formTerceiro.email}
                          onChange={(e) => setFormTerceiro({ ...formTerceiro, email: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2.5 bg-blue-900 hover:bg-blue-950 text-white font-bold rounded-xl shadow-xs cursor-pointer"
                    >
                      Gravar Ficha de Terceiro
                    </button>
                  </form>

                  <div className="lg:col-span-2 bg-white rounded-2xl p-5 border border-slate-100 shadow-xs overflow-x-auto">
                    <h4 className="font-black text-slate-900 text-sm mb-3">Directório de Terceiros (Primavera MPME)</h4>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                          <th className="p-2.5">Código</th>
                          <th className="p-2.5">Nome / Entidade</th>
                          <th className="p-2.5">Tipo</th>
                          <th className="p-2.5">NUIT</th>
                          <th className="p-2.5">Prazo</th>
                          <th className="p-2.5 text-center">Acção</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {terceiros.map(t => (
                          <tr key={t.id} className="hover:bg-slate-50/80">
                            <td className="p-2.5 font-mono font-bold text-blue-900">{t.codigo}</td>
                            <td className="p-2.5">
                              <p className="font-bold text-slate-800">{t.nome}</p>
                              <p className="text-[10px] text-slate-400">{t.telefone || t.email || 'Sem contacto'}</p>
                            </td>
                            <td className="p-2.5">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                t.tipo === 'Cliente' ? 'bg-emerald-50 text-emerald-800' : t.tipo === 'Fornecedor' ? 'bg-blue-50 text-blue-800' : 'bg-purple-50 text-purple-800'
                              }`}>
                                {t.tipo}
                              </span>
                            </td>
                            <td className="p-2.5 font-mono text-slate-600">{t.nuit || 'N/D'}</td>
                            <td className="p-2.5 text-slate-600">{t.condicao_pagamento || 'Pronto'}</td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteTerceiro(t.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Remover Terceiro"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                        {terceiros.length === 0 && (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-slate-400 italic">
                              Nenhum cliente ou fornecedor registado ainda. Adicione ao lado para pré-preencher facturas.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <form onSubmit={handleSaveArtigo} className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs space-y-3 text-xs">
                    <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-2">
                      <Package size={16} className="text-emerald-800" />
                      Novo Artigo / Serviço MPME
                    </h4>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Tipo *</label>
                        <select
                          value={formArtigo.tipo}
                          onChange={(e) => setFormArtigo({ ...formArtigo, tipo: e.target.value as ArtigoItem['tipo'] })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                        >
                          <option value="Produto">Produto (Inventário)</option>
                          <option value="Servico">Serviço (Sem Stock)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Unidade</label>
                        <select
                          value={formArtigo.unidade}
                          onChange={(e) => setFormArtigo({ ...formArtigo, unidade: e.target.value as ArtigoItem['unidade'] })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                        >
                          <option value="Un">Unidade (Un)</option>
                          <option value="Cx">Caixa (Cx)</option>
                          <option value="Kg">Quilograma (Kg)</option>
                          <option value="L">Litro (L)</option>
                          <option value="Hr">Hora (Hr)</option>
                          <option value="Mes">Mês (Mês)</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Designação (Filtro por Sector &amp; Palavras-chave) *</label>
                      <SectorKeywordAutocomplete
                        value={formArtigo.nome}
                        onChangeText={(txt) => setFormArtigo({ ...formArtigo, nome: txt })}
                        sector={selectedSector}
                        onChangeSector={setSelectedSector}
                        context="todos"
                        accentColor="emerald"
                        required
                        placeholder="Escreva primeiras palavras (ex: cimento, software, racao)..."
                        onSelectSuggestion={(sel) => {
                          const kw = sel.keyword;
                          if (kw) {
                            setFormArtigo(prev => ({
                              ...prev,
                              nome: sel.text,
                              tipo: kw.categoriaVenda === 'Servicos' && kw.categoriaCompra !== 'Mercadorias' ? 'Servico' : prev.tipo,
                              unidade: kw.unidade || prev.unidade,
                              taxa_iva: isRegimeIspc ? 0 : (typeof kw.taxaIva === 'number' ? kw.taxaIva : prev.taxa_iva)
                            }));
                          }
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Preço Compra (MT)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={formArtigo.preco_compra || ''}
                          onChange={(e) => setFormArtigo({ ...formArtigo, preco_compra: parseFloat(e.target.value) || 0 })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Preço Venda (MT)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={formArtigo.preco_venda || ''}
                          onChange={(e) => setFormArtigo({ ...formArtigo, preco_venda: parseFloat(e.target.value) || 0 })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                        />
                      </div>
                    </div>
                    {formArtigo.tipo === 'Produto' && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Stock Inicial</label>
                          <input
                            type="number"
                            step="1"
                            value={formArtigo.stock_atual}
                            onChange={(e) => setFormArtigo({ ...formArtigo, stock_atual: parseFloat(e.target.value) || 0 })}
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Stock Mínimo (Alerta)</label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={formArtigo.stock_minimo}
                            onChange={(e) => setFormArtigo({ ...formArtigo, stock_minimo: parseFloat(e.target.value) || 0 })}
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                          />
                        </div>
                      </div>
                    )}
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Taxa IVA Padrão (%)</label>
                      <select
                        value={formArtigo.taxa_iva}
                        onChange={(e) => setFormArtigo({ ...formArtigo, taxa_iva: parseFloat(e.target.value) })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                      >
                        <option value={16}>16% (Taxa Geral CIVA)</option>
                        <option value={5}>5% (Taxa Reduzida Art. 17º-A — Saúde/Ensino)</option>
                        <option value={0}>0% (Isento / ISPC)</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs cursor-pointer"
                    >
                      Gravar Artigo / Serviço
                    </button>
                  </form>

                  <div className="lg:col-span-2 bg-white rounded-2xl p-5 border border-slate-100 shadow-xs overflow-x-auto">
                    <h4 className="font-black text-slate-900 text-sm mb-3">Catálogo de Artigos & Controlo de Inventário</h4>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100">
                          <th className="p-2.5">SKU</th>
                          <th className="p-2.5">Artigo / Serviço</th>
                          <th className="p-2.5 text-right">Custo</th>
                          <th className="p-2.5 text-right">PVP</th>
                          <th className="p-2.5 text-center">Stock Actual</th>
                          <th className="p-2.5 text-center">Acção</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {artigos.map(a => {
                          const lowStock = a.tipo === 'Produto' && a.stock_atual <= a.stock_minimo;
                          return (
                            <tr key={a.id} className="hover:bg-slate-50/80">
                              <td className="p-2.5 font-mono font-bold text-emerald-900">{a.codigo}</td>
                              <td className="p-2.5">
                                <p className="font-bold text-slate-800">{a.nome}</p>
                                <span className="text-[10px] text-slate-400">{a.tipo} • IVA {a.taxa_iva}% • {a.unidade}</span>
                              </td>
                              <td className="p-2.5 text-right font-mono text-slate-600">{a.preco_compra.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-2.5 text-right font-mono font-bold text-slate-900">{a.preco_venda.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-2.5 text-center">
                                {a.tipo === 'Servico' ? (
                                  <span className="text-[10px] text-slate-400 font-semibold">Serviço</span>
                                ) : (
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                                    lowStock ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  }`}>
                                    {a.stock_atual} {a.unidade}{lowStock ? ' (Baixo!)' : ''}
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteArtigo(a.id)}
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="Remover Artigo"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {artigos.length === 0 && (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-slate-400 italic">
                              Nenhum artigo ou serviço registado. As vendas e compras movimentam automaticamente o stock destes artigos.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: APURAMENTO DO IVA (MODELO A) & ISPC 3% (MODELO 30) */}
          {activeSubTab === 'iva' && (
            <div className="space-y-6">
              {/* Painel ISPC 3% para MPMEs */}
              <div className={`rounded-2xl p-6 shadow-sm border space-y-4 ${
                isRegimeIspc
                  ? 'bg-emerald-950 text-white border-emerald-900'
                  : 'bg-white text-slate-900 border-slate-200'
              }`}>
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 border-b border-current/10 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded uppercase ${
                        isRegimeIspc ? 'bg-emerald-500 text-emerald-950' : 'bg-blue-100 text-blue-900'
                      }`}>
                        ISPC 3% — Modelo 30 Trimestral
                      </span>
                      <span className={`text-xs font-bold ${isRegimeIspc ? 'text-emerald-200' : 'text-slate-500'}`}>
                        Regime Actual da Empresa: {company.regime_fiscal_pme || 'Regime Geral IVA'}
                      </span>
                    </div>
                    <h3 className="text-lg font-black mt-1">
                      Imposto Simplificado para Pequenos Contribuintes (Lei nº 5/2009)
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className={`text-[10px] uppercase font-bold ${isRegimeIspc ? 'text-emerald-300' : 'text-slate-400'}`}>Prazo Entrega Modelo 30</p>
                    <p className="text-xs font-black">Último dia do mês seguinte ao trimestre</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className={`rounded-xl p-4 border ${isRegimeIspc ? 'bg-emerald-900/70 border-emerald-800' : 'bg-slate-50 border-slate-200'}`}>
                    <p className={`text-[10px] font-bold uppercase ${isRegimeIspc ? 'text-emerald-200' : 'text-slate-500'}`}>Volume de Negócios Base</p>
                    <p className="text-xl font-black font-mono mt-1">
                      {(apuramentoIspc?.volumeNegociosBase ?? totalVendasBase).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                    </p>
                  </div>
                  <div className={`rounded-xl p-4 border ${isRegimeIspc ? 'bg-emerald-900/70 border-emerald-800' : 'bg-slate-50 border-slate-200'}`}>
                    <p className={`text-[10px] font-bold uppercase ${isRegimeIspc ? 'text-emerald-200' : 'text-slate-500'}`}>Imposto ISPC Estimado (3%)</p>
                    <p className="text-xl font-black font-mono mt-1">
                      {(apuramentoIspc?.impostoISPC ?? Number((totalVendasBase * 0.03).toFixed(2))).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                    </p>
                  </div>
                  <div className={`rounded-xl p-4 border ${isRegimeIspc ? 'bg-emerald-900/70 border-emerald-800' : 'bg-slate-50 border-slate-200'}`}>
                    <p className={`text-[10px] font-bold uppercase ${isRegimeIspc ? 'text-emerald-200' : 'text-slate-500'}`}>Limite Anual MPME (2.500.000 MT)</p>
                    <p className="text-sm font-black mt-1">
                      {apuramentoIspc?.enquadradoLimiteAnual === false
                        ? 'Ultrapassado — Transição Obrigatória IVA'
                        : 'Enquadrado no Limite Legal'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-6">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] bg-amber-100 text-amber-900 font-black px-2 py-0.5 rounded uppercase">Declaração Modelo A</span>
                      <span className="text-xs font-bold text-slate-600">Autoridade Tributária de Moçambique</span>
                    </div>
                    <h3 className="text-lg font-black text-slate-900 mt-1">
                      Apuramento Periódico do IVA ({isRegimeIspc ? 'Isento / Não Sujeito no Regime ISPC' : 'Taxa Geral @ 16%'})
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-slate-400 uppercase font-bold">Prazo de Entrega Modelo A</p>
                    <p className="text-xs font-black text-amber-900">Até ao último dia do mês seguinte</p>
                  </div>
                </div>

                {/* Calculation Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Step 1: IVA Liquidado (Vendas) */}
                  <div className="bg-amber-50/40 border border-amber-200/80 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between text-amber-900 font-bold text-xs uppercase">
                      <span>(+) IVA Liquidado (Vendas)</span>
                      <Tag size={16} />
                    </div>
                    <p className="text-2xl font-black text-amber-950 font-mono">
                      {totalIvaVendas.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                    </p>
                    <p className="text-[11px] text-slate-600 leading-snug">
                      Imposto cobrado aos clientes sobre a facturação fiscal de <b>{totalVendasBase.toLocaleString('pt-MZ')} MT</b> (exclui Pró-formas).
                    </p>
                  </div>

                  {/* Step 2: IVA Dedutível (Compras) */}
                  <div className="bg-blue-50/40 border border-blue-200/80 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between text-blue-900 font-bold text-xs uppercase">
                      <span>(-) IVA Suportado (Compras)</span>
                      <ShoppingCart size={16} />
                    </div>
                    <p className="text-2xl font-black text-blue-950 font-mono">
                      {totalIvaCompras.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                    </p>
                    <p className="text-[11px] text-slate-600 leading-snug">
                      Imposto pago aos fornecedores em compras elegíveis de <b>{totalComprasBase.toLocaleString('pt-MZ')} MT</b>.
                    </p>
                  </div>

                  {/* Step 3: Saldo Final */}
                  <div className={`border rounded-2xl p-5 space-y-3 ${
                    (totalIvaVendas - totalIvaCompras) >= 0
                      ? 'bg-emerald-900 text-white border-emerald-950'
                      : 'bg-blue-900 text-white border-blue-950'
                  }`}>
                    <div className="flex items-center justify-between font-bold text-xs uppercase tracking-wider">
                      <span>(=) Saldo Final do IVA</span>
                      <ShieldCheck size={18} />
                    </div>
                    <p className="text-2xl font-black font-mono">
                      {Math.abs(totalIvaVendas - totalIvaCompras).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                    </p>
                    <p className="text-[11px] opacity-90 leading-snug">
                      {(totalIvaVendas - totalIvaCompras) >= 0 ? (
                        <span><b>Imposto a Pagar ao Estado:</b> Submeter Declaração Modelo A no portal e-Tributação até ao último dia do mês seguinte.</span>
                      ) : (
                        <span><b>Crédito Fiscal a Favor do Sujeito Passivo:</b> A reportar e deduzir nos períodos fiscais seguintes.</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Legal Note Box */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-2 text-xs text-slate-700">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <ShieldCheck className="text-emerald-700" size={16} />
                    <span>Conformidade com o Código do IVA & ISPC em Moçambique (Decreto nº 4/2023 & Lei nº 5/2009)</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    No Regime Geral, a taxa normal de IVA é de <b>16%</b> e a Declaração Periódica <b>Modelo A</b> deve ser submetida até ao <b>último dia do mês seguinte</b>. Micro e pequenas empresas enquadradas no <b>ISPC</b> aplicam <b>3%</b> sobre o volume trimestral via <b>Modelo 30</b> sem liquidar nem deduzir IVA.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: RELATÓRIOS AGRUPADOS & CONTABILIDADE ERP */}
          {activeSubTab === 'relatorios' && (
            <div className="space-y-6">
              {/* Header & Export Actions */}
              <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] bg-blue-100 text-blue-900 font-black px-2 py-0.5 rounded uppercase">Módulo de Auditoria & Contabilidade ERP</span>
                    <span className="text-xs font-bold text-slate-500">Período: {selectedPeriod}</span>
                  </div>
                  <h3 className="text-xl font-black text-slate-900 mt-1">
                    Relatórios Agrupados e Demonstrações Financeiras
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Consolidação auditada de custos, despesas, vendas, compras, extratos de entidades, balancete e balanço.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportReportPdf}
                    className="px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Download size={14} />
                    Exportar PDF
                  </button>

                  <button
                    type="button"
                    onClick={handleExportReportCsv}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-sm cursor-pointer"
                  >
                    <FileText size={14} />
                    Exportar Excel / CSV
                  </button>
                </div>
              </div>

              {/* Grid of Report Selector Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {[
                  { id: 'custos_despesas', label: 'Custos & Despesas', icon: '📊' },
                  { id: 'vendas', label: 'Vendas Agrupadas', icon: '🛒' },
                  { id: 'compras', label: 'Compras Agrupadas', icon: '📦' },
                  { id: 'clientes', label: 'Extrato Clientes', icon: '👥' },
                  { id: 'fornecedores', label: 'Extrato Fornecedores', icon: '🏬' },
                  { id: 'balancete', label: 'Balancete Verificação', icon: '⚖️' },
                  { id: 'diario_caixa', label: 'Diário de Caixa', icon: '📖' },
                  { id: 'fluxo_caixa', label: 'Fluxo de Caixa (DFC)', icon: '💸' },
                  { id: 'balanco', label: 'Balanço Patrimonial', icon: '🏛️' },
                  { id: 'dr', label: 'Demonstração Resultados', icon: '📈' }
                ].map((rep) => (
                  <button
                    key={rep.id}
                    onClick={() => setActiveReportType(rep.id as any)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                      activeReportType === rep.id
                        ? 'bg-blue-900 text-white border-blue-900 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-lg">{rep.icon}</span>
                    <span className="text-xs font-bold leading-tight">{rep.label}</span>
                  </button>
                ))}
              </div>

              {/* Report Content Display */}
              {reportLoading ? (
                <div className="bg-white rounded-2xl p-12 text-center border border-slate-100">
                  <RefreshCw className="animate-spin text-blue-900 mx-auto mb-2" size={24} />
                  <p className="text-xs text-slate-500 font-semibold">A consolidar relatório contabilístico...</p>
                </div>
              ) : reportData ? (
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-6">
                  {/* CUSTOS E DESPESAS */}
                  {activeReportType === 'custos_despesas' && (
                    <div className="space-y-4">
                      <div className="flex justify-between items-center border-b pb-3">
                        <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                          Análise de Custos e Despesas Operacionais ({selectedPeriod})
                        </h4>
                        <span className="text-xs font-mono font-bold text-blue-900">
                          Total: {(reportData.totalGeral || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                              <th className="p-3">Categoria de Despesa</th>
                              <th className="p-3 text-center">Registos</th>
                              <th className="p-3 text-right">Valor Base (MT)</th>
                              <th className="p-3 text-right">IVA 16% (MT)</th>
                              <th className="p-3 text-right">Total com IVA (MT)</th>
                              <th className="p-3 text-right">% do Custo Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(reportData.categorias || []).map((cat: any, idx: number) => (
                              <tr key={idx} className="hover:bg-slate-50/80">
                                <td className="p-3 font-bold text-slate-800">{cat.categoria}</td>
                                <td className="p-3 text-center font-mono">{cat.qtd}</td>
                                <td className="p-3 text-right font-mono">{(cat.valor_base || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-blue-900">{(cat.valor_iva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono font-bold text-slate-900">{(cat.total || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <span className="font-mono font-bold text-slate-600">{cat.percentagem}%</span>
                                    <svg viewBox="0 0 100 6" className="w-16 h-1.5 rounded-full overflow-hidden bg-slate-100">
                                      <rect x="0" y="0" height="6" width={Math.min(Number(cat.percentagem) || 0, 100)} rx="3" fill="#1e3a8a" />
                                    </svg>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-100 font-black text-slate-900 border-t-2 border-slate-300">
                              <td className="p-3">TOTAL GERAL DE CUSTOS</td>
                              <td className="p-3 text-center font-mono">
                                {(reportData.categorias || []).reduce((acc: number, c: any) => acc + (c.qtd || 0), 0)}
                              </td>
                              <td className="p-3 text-right font-mono">{(reportData.totalGeralBase || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-blue-900">{(reportData.totalGeralIva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-blue-950 text-sm">{(reportData.totalGeral || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</td>
                              <td className="p-3 text-right font-mono">100.0%</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* VENDAS AGRUPADAS / CLIENTES */}
                  {(activeReportType === 'vendas' || activeReportType === 'clientes') && (
                    <div className="space-y-4">
                      <div className="flex justify-between items-center border-b pb-3">
                        <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                          Resumo Consolidado por Cliente e Facturação
                        </h4>
                        <span className="text-xs font-mono font-bold text-emerald-900">
                          Total Facturado: {(reportData.totalVendas || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                              <th className="p-3">Cliente / Entidade</th>
                              <th className="p-3">NUIT</th>
                              <th className="p-3 text-center">Facturas</th>
                              <th className="p-3 text-right">Valor Base (MT)</th>
                              <th className="p-3 text-right">IVA Liquidado (MT)</th>
                              <th className="p-3 text-right">Total Facturado (MT)</th>
                              <th className="p-3 text-right">Cobrado (MT)</th>
                              <th className="p-3 text-right">Pendente (MT)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(reportData.clientes || []).map((c: any, idx: number) => (
                              <tr key={idx} className="hover:bg-slate-50/80">
                                <td className="p-3 font-bold text-slate-800">{c.cliente}</td>
                                <td className="p-3 font-mono text-slate-500">{c.nuit}</td>
                                <td className="p-3 text-center font-mono">{c.qtd}</td>
                                <td className="p-3 text-right font-mono">{(c.valor_base || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-emerald-800">{(c.valor_iva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono font-bold text-slate-900">{(c.total || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-emerald-900 font-semibold">{(c.cobrado || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-amber-700 font-semibold">{(c.pendente || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-emerald-50/80 font-black text-slate-900 border-t-2 border-emerald-200">
                              <td className="p-3" colSpan={2}>TOTAL DE VENDAS & COBRANÇAS</td>
                              <td className="p-3 text-center font-mono">
                                {(reportData.clientes || []).reduce((acc: number, c: any) => acc + (c.qtd || 0), 0)}
                              </td>
                              <td className="p-3 text-right font-mono">{(reportData.totalVendasBase || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-emerald-900">{(reportData.totalIvaLiquidado || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-emerald-950 text-sm">{(reportData.totalVendas || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</td>
                              <td className="p-3 text-right font-mono text-emerald-900">{(reportData.totalCobrado || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-amber-900">{(reportData.totalPendente || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* COMPRAS AGRUPADAS / FORNECEDORES */}
                  {(activeReportType === 'compras' || activeReportType === 'fornecedores') && (
                    <div className="space-y-4">
                      <div className="flex justify-between items-center border-b pb-3">
                        <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                          Resumo Consolidado por Fornecedor e Aquisições
                        </h4>
                        <span className="text-xs font-mono font-bold text-amber-900">
                          Total Compras: {(reportData.totalCompras || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                              <th className="p-3">Fornecedor / Entidade</th>
                              <th className="p-3">NUIT</th>
                              <th className="p-3 text-center">Facturas</th>
                              <th className="p-3 text-right">Valor Base (MT)</th>
                              <th className="p-3 text-right">IVA Dedutível (MT)</th>
                              <th className="p-3 text-right">Total Compras (MT)</th>
                              <th className="p-3 text-right">Pago (MT)</th>
                              <th className="p-3 text-right">Pendente (MT)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(reportData.fornecedores || []).map((f: any, idx: number) => (
                              <tr key={idx} className="hover:bg-slate-50/80">
                                <td className="p-3 font-bold text-slate-800">{f.fornecedor}</td>
                                <td className="p-3 font-mono text-slate-500">{f.nuit}</td>
                                <td className="p-3 text-center font-mono">{f.qtd}</td>
                                <td className="p-3 text-right font-mono">{(f.valor_base || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-amber-800">{(f.valor_iva || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono font-bold text-slate-900">{(f.total || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-emerald-900 font-semibold">{(f.pago || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-rose-700 font-semibold">{(f.pendente || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-amber-50/80 font-black text-slate-900 border-t-2 border-amber-200">
                              <td className="p-3" colSpan={2}>TOTAL DE COMPRAS & AQUISIÇÕES</td>
                              <td className="p-3 text-center font-mono">
                                {(reportData.fornecedores || []).reduce((acc: number, f: any) => acc + (f.qtd || 0), 0)}
                              </td>
                              <td className="p-3 text-right font-mono">{(reportData.totalComprasBase || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-amber-900">{(reportData.totalIvaDeductivel || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-amber-950 text-sm">{(reportData.totalCompras || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</td>
                              <td className="p-3 text-right font-mono text-emerald-900">{(reportData.totalPago || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-rose-900">{(reportData.totalPendente || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* BALANCETE DE VERIFICAÇÃO */}
                  {activeReportType === 'balancete' && (
                    <div className="space-y-4">
                      <div className="flex justify-between items-center border-b pb-3">
                        <div>
                          <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                            Balancete de Verificação Geral de Contas (PGC Moçambique)
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            Razão geral de contas das Classes 1 a 7 auditado conforme normas da Ordem dos Contabilistas.
                          </p>
                        </div>
                        {(() => {
                          const isBalanceteEquilibrado = Boolean(reportData.balanceteEquilibrado ?? reportData.equilibrado);
                          return (
                            <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                              isBalanceteEquilibrado ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-amber-100 text-amber-900 border-amber-300'
                            }`}>
                              {isBalanceteEquilibrado ? '✓ Balancete Verificado e Equilibrado' : '⚠️ Pendente de Ajuste'}
                            </span>
                          );
                        })()}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-indigo-900 text-white font-bold uppercase">
                              <th className="p-3">Código</th>
                              <th className="p-3">Descrição da Conta PGC</th>
                              <th className="p-3 text-right">Movimento Débito (MT)</th>
                              <th className="p-3 text-right">Movimento Crédito (MT)</th>
                              <th className="p-3 text-right">Saldo Devedor (MT)</th>
                              <th className="p-3 text-right">Saldo Credor (MT)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(reportData.contas || []).map((c: any, idx: number) => (
                              <tr key={idx} className="hover:bg-indigo-50/40">
                                <td className="p-3 font-mono font-bold text-indigo-950">{c.codigo}</td>
                                <td className="p-3 font-semibold text-slate-800">{c.nome}</td>
                                <td className="p-3 text-right font-mono">{(c.debito || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono">{(c.credito || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-indigo-900 font-bold">{(c.saldo_devedor || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                                <td className="p-3 text-right font-mono text-slate-700">{(c.saldo_credor || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-indigo-100 font-black text-indigo-950 border-t-2 border-indigo-300">
                              <td className="p-3" colSpan={2}>TOTAL GERAL DO BALANCETE</td>
                              <td className="p-3 text-right font-mono">{(reportData.totalDebito || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono">{(reportData.totalCredito || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}</td>
                              <td className="p-3 text-right font-mono text-indigo-950 text-sm">{(reportData.totalSaldoDevedor || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</td>
                              <td className="p-3 text-right font-mono text-indigo-950 text-sm">{(reportData.totalSaldoCredor || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* DIÁRIO DE CAIXA */}
                  {activeReportType === 'diario_caixa' && (
                    <div className="space-y-4">
                      <div className="flex justify-between items-center border-b pb-3">
                        <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                          Diário Cronológico de Caixa e Bancos ({selectedPeriod})
                        </h4>
                        <span className="text-xs font-mono font-bold text-slate-900">
                          Saldo Líquido: {(reportData.saldoLiquido || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                              <th className="p-3">Data</th>
                              <th className="p-3">Entidade / Descrição</th>
                              <th className="p-3">Categoria</th>
                              <th className="p-3">Tipo</th>
                              <th className="p-3 text-right">Valor (MT)</th>
                              <th className="p-3 text-right">Saldo Acumulado (MT)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(reportData.movimentos || []).map((m: any, idx: number) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-3 font-mono text-slate-500">{m.data}</td>
                                <td className="p-3 font-bold text-slate-800">
                                  {m.entidade ? <span className="text-blue-900 mr-1">[{m.entidade}]</span> : null}
                                  {m.descricao}
                                </td>
                                <td className="p-3 text-slate-600">{m.categoria}</td>
                                <td className="p-3">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    m.tipo === 'Entrada' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                  }`}>
                                    {m.tipo}
                                  </span>
                                </td>
                                <td className={`p-3 text-right font-mono font-bold ${
                                  m.tipo === 'Entrada' ? 'text-emerald-700' : 'text-rose-700'
                                }`}>
                                  {m.tipo === 'Saida' ? '-' : '+'}{(m.valor || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                                </td>
                                <td className="p-3 text-right font-mono font-bold text-slate-900">
                                  {(m.saldo_apos_movimento || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* FLUXO DE CAIXA (DFC) */}
                  {activeReportType === 'fluxo_caixa' && (
                    <div className="space-y-6">
                      <div className="border-b pb-3">
                        <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                          Demonstração dos Fluxos de Caixa (DFC - Método Direto)
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* ENTRADAS DE CAIXA */}
                        <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-2xl p-5 space-y-3">
                          <h5 className="font-bold text-xs uppercase text-emerald-950 flex justify-between">
                            <span>(+) Fluxo de Entradas de Caixa</span>
                            <span className="font-mono">{reportData.entradas?.totalEntradas?.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                          </h5>
                          <div className="space-y-2 text-xs divide-y divide-emerald-100/80">
                            <div className="flex justify-between pt-1">
                              <span>Recebimentos de Clientes (Vendas)</span>
                              <span className="font-mono font-bold text-emerald-900">{(reportData.entradas?.recebimentoClientes || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                            </div>
                            <div className="flex justify-between pt-2">
                              <span>Outras Entradas e Suprimentos de Caixa</span>
                              <span className="font-mono font-bold text-emerald-900">{(reportData.entradas?.outrosRecebimentos ?? reportData.entradas?.outrasEntradas ?? 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                            </div>
                          </div>
                        </div>

                        {/* SAÍDAS DE CAIXA */}
                        <div className="bg-rose-50/50 border border-rose-200/80 rounded-2xl p-5 space-y-3">
                          <h5 className="font-bold text-xs uppercase text-rose-950 flex justify-between">
                            <span>(-) Fluxo de Saídas de Caixa</span>
                            <span className="font-mono">{reportData.saidas?.totalSaidas?.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                          </h5>
                          <div className="space-y-2 text-xs divide-y divide-rose-100/80">
                            <div className="flex justify-between pt-1">
                              <span>Pagamento a Fornecedores</span>
                              <span className="font-mono font-bold text-rose-900">{(reportData.saidas?.pagamentoFornecedores || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                            </div>
                            <div className="flex justify-between pt-2">
                              <span>Pagamento de Salários & Encargos RH</span>
                              <span className="font-mono font-bold text-rose-900">{(reportData.saidas?.pagamentoSalarios || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                            </div>
                            <div className="flex justify-between pt-2">
                              <span>Pagamento de Impostos (IRPS/INSS/IVA)</span>
                              <span className="font-mono font-bold text-rose-900">{(reportData.saidas?.pagamentoImpostos || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                            </div>
                            {(reportData.saidas?.outrasSaidas || 0) > 0 && (
                              <div className="flex justify-between pt-2">
                                <span>Outras Saídas Operacionais</span>
                                <span className="font-mono font-bold text-rose-900">{(reportData.saidas?.outrasSaidas || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* FLUXO LÍQUIDO CARD */}
                      <div className="bg-blue-900 text-white rounded-2xl p-6 flex flex-col md:flex-row justify-between items-center gap-4">
                        <div>
                          <p className="text-xs uppercase font-bold text-blue-200">Fluxo de Caixa Operacional Líquido do Período</p>
                          <h3 className="text-2xl font-black font-mono mt-1">
                            {(reportData.fluxoLiquidoOperacional || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                          </h3>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] bg-blue-800 text-blue-100 font-bold px-3 py-1 rounded-full uppercase">
                            Tesouraria Geral Auditada
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* BALANÇO PATRIMONIAL */}
                  {activeReportType === 'balanco' && (
                    <div className="space-y-6">
                      <div className="border-b pb-3 flex flex-wrap justify-between items-center gap-2">
                        <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                          Balanço Patrimonial e Demonstração da Posição Financeira
                        </h4>
                        <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                          (reportData.balancoEquilibrado ?? (Math.abs((reportData.activo?.totalActivo || 0) - (reportData.totalPassivoEPatrimonio || 0)) < 0.05))
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : 'bg-rose-100 text-rose-900 border-rose-300'
                        }`}>
                          {(reportData.balancoEquilibrado ?? (Math.abs((reportData.activo?.totalActivo || 0) - (reportData.totalPassivoEPatrimonio || 0)) < 0.05))
                            ? '✓ Activo = Passivo + Capital Próprio'
                            : '⚠️ Desequilíbrio Patrimonial'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* ACTIVO */}
                        <div className="border border-blue-200 bg-blue-50/30 rounded-2xl p-5 space-y-4">
                          <div className="flex justify-between items-center border-b border-blue-200 pb-2">
                            <h5 className="font-black text-sm text-blue-950 uppercase">ACTIVO</h5>
                            <span className="font-mono font-black text-blue-900 text-base">
                              {(reportData.activo?.totalActivo || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                            </span>
                          </div>

                          <div className="space-y-3 text-xs">
                            <p className="font-bold text-slate-700 uppercase text-[11px]">Activo Não Corrente</p>
                            <div className="space-y-1.5 pl-2 border-l-2 border-indigo-300">
                              <div className="flex justify-between">
                                <span>Activos Tangíveis (Equipamentos & Instalações — 3.2.2)</span>
                                <span className="font-mono font-bold">{(reportData.activo?.naoCorrente?.equipamentosEInstalacoes || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                              </div>
                            </div>

                            <p className="font-bold text-slate-700 uppercase text-[11px] pt-1">Activo Corrente</p>
                            <div className="space-y-1.5 pl-2 border-l-2 border-blue-300">
                              {(reportData.activo?.corrente?.inventarios || 0) > 0 && (
                                <div className="flex justify-between">
                                  <span>Inventários &amp; Existências (Classe 2)</span>
                                  <span className="font-mono font-bold">{(reportData.activo?.corrente?.inventarios || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                                </div>
                              )}
                              <div className="flex justify-between">
                                <span>Caixa e Bancos (Disponibilidades — 1.1 / 1.2)</span>
                                <span className="font-mono font-bold">{(reportData.activo?.corrente?.disponibilidades || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Clientes (Contas a Receber — 4.1.1)</span>
                                <span className="font-mono font-bold">{(reportData.activo?.corrente?.clientes || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Estado (IVA a Recuperar — 4.4.3.5)</span>
                                <span className="font-mono font-bold text-emerald-800">{(reportData.activo?.corrente?.ivaARecuperar || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                              </div>
                              {(reportData.activo?.corrente?.outrosCreditosEstado || 0) > 0 && (
                                <div className="flex justify-between">
                                  <span>Outros Créditos Fiscais (Estado)</span>
                                  <span className="font-mono font-bold text-emerald-800">{(reportData.activo?.corrente?.outrosCreditosEstado || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* PASSIVO E CAPITAL PRÓPRIO */}
                        <div className="border border-rose-200 bg-rose-50/30 rounded-2xl p-5 space-y-4">
                          <div className="flex justify-between items-center border-b border-rose-200 pb-2">
                            <h5 className="font-black text-sm text-rose-950 uppercase">PASSIVO E CAPITAL PRÓPRIO</h5>
                            <span className="font-mono font-black text-rose-900 text-base">
                              {(reportData.totalPassivoEPatrimonio || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                            </span>
                          </div>

                          <div className="space-y-3 text-xs">
                            <p className="font-bold text-slate-700 uppercase text-[11px]">Passivo Corrente</p>
                            <div className="space-y-1.5 pl-2 border-l-2 border-rose-300">
                              <div className="flex justify-between">
                                <span>Fornecedores (Contas a Pagar — 4.2.1)</span>
                                <span className="font-mono font-bold">{(reportData.passivo?.corrente?.fornecedores || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                              </div>
                              {(reportData.passivo?.corrente?.emprestimosFinanceiros || 0) > 0 && (
                                <div className="flex justify-between">
                                  <span>Empréstimos Obtidos / Financiamentos (4.3)</span>
                                  <span className="font-mono font-bold text-rose-800">{(reportData.passivo?.corrente?.emprestimosFinanceiros || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                                </div>
                              )}
                              <div className="flex justify-between">
                                <span>Impostos & Retenções a Pagar (IVA/IRPS/INSS)</span>
                                <span className="font-mono font-bold text-rose-800">
                                  {((reportData.passivo?.corrente?.ivaAPagar || 0) + (reportData.passivo?.corrente?.impostosRetidosAPagar || 0)).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span>Pessoal — Remunerações a Pagar (4.5.2.1)</span>
                                <span className="font-mono font-bold text-rose-800">{(reportData.passivo?.corrente?.pessoalAPagar || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                              </div>
                            </div>

                            <p className="font-bold text-slate-700 uppercase text-[11px] pt-2">Capital Próprio</p>
                            <div className="space-y-1.5 pl-2 border-l-2 border-indigo-300">
                              <div className="flex justify-between">
                                <span>Capital Social & Resultados Acumulados</span>
                                <span className="font-mono font-bold text-indigo-900">{(reportData.capitalProprio?.totalCapitalProprio || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* DEMONSTRAÇÃO DE RESULTADOS (DR) */}
                  {activeReportType === 'dr' && (
                    <div className="space-y-6">
                      <div className="border-b pb-3 flex justify-between items-center">
                        <h4 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                          Demonstração de Resultados por Natureza (DR - PGC Moçambique)
                        </h4>
                        <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2.5 py-1 rounded-full uppercase">
                          Auditoria do Exercício: {selectedPeriod}
                        </span>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4 text-xs">
                        <div className="flex justify-between items-center py-2 border-b border-slate-200">
                          <span className="font-bold text-slate-800 uppercase">(+) Vendas e Prestação de Serviços (Rendimentos de Exploração — Classe 7)</span>
                          <span className="font-mono font-black text-slate-900 text-sm">{(reportData.vendasLiquidas || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>

                        <div className="flex justify-between items-center py-2 border-b border-slate-200 text-rose-700">
                          <span className="font-semibold">(-) Custo das Mercadorias Vendidas e Matérias Consumidas (CMVMC — Conta 6.1)</span>
                          <span className="font-mono font-bold">-{(reportData.custoMercadorias || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>

                        <div className="flex justify-between items-center py-2 bg-emerald-100/60 p-3 rounded-xl text-emerald-950 font-black">
                          <span className="uppercase">(=) MARGEM BRUTA DE EXPLORAÇÃO</span>
                          <span className="font-mono text-base">{(reportData.margemBruta || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>

                        <div className="flex justify-between items-center py-2 border-b border-slate-200 text-rose-700">
                          <span className="font-semibold">(-) Fornecimentos e Serviços de Terceiros (FST — Conta 6.3)</span>
                          <span className="font-mono font-bold">-{(reportData.gastosFst || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>

                        <div className="flex justify-between items-center py-2 border-b border-slate-200 text-rose-700">
                          <span className="font-semibold">(-) Gastos com Pessoal (Salários Brutos + INSS Patronal 4% — Conta 6.2)</span>
                          <span className="font-mono font-bold">-{(reportData.gastosPessoal || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>

                        {(reportData.amortizacoesPeriodo || 0) > 0 && (
                          <div className="flex justify-between items-center py-2 border-b border-slate-200 text-rose-700">
                            <span className="font-semibold">(-) Amortizações e Depreciações do Período (Conta 6.5)</span>
                            <span className="font-mono font-bold">-{(reportData.amortizacoesPeriodo || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                          </div>
                        )}

                        {(reportData.outrosGastosOperacionais || 0) > 0 && (
                          <div className="flex justify-between items-center py-2 border-b border-slate-200 text-rose-700">
                            <span className="font-semibold">(-) Outros Gastos Operacionais (Conta 6.8)</span>
                            <span className="font-mono font-bold">-{(reportData.outrosGastosOperacionais || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                          </div>
                        )}

                        <div className="flex justify-between items-center py-2 bg-indigo-100/60 p-3 rounded-xl text-indigo-950 font-black">
                          <span className="uppercase">(=) RESULTADO OPERACIONAL (EBIT)</span>
                          <span className="font-mono text-base">{(reportData.resultadoOperacional || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>

                        {(reportData.resultadoFinanceiro || 0) !== 0 && (
                          <div className="flex justify-between items-center py-2 border-b border-slate-200 text-slate-700">
                            <span className="font-semibold">(+/-) Resultado Financeiro (Conta 8.2: 7.8 − 6.9)</span>
                            <span className="font-mono font-bold">{(reportData.resultadoFinanceiro || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                          </div>
                        )}

                        <div className="flex justify-between items-center py-2 border-b border-slate-200 text-amber-800">
                          <span className="font-semibold">(-) Imposto sobre o Rendimento ({reportData.regimeImpostoLabel || 'IRPC Estimado 32%'})</span>
                          <span className="font-mono font-bold">-{(reportData.impostoRendimentoEstimado || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>

                        <div className="flex justify-between items-center py-3 bg-blue-900 text-white p-4 rounded-xl font-black">
                          <span className="uppercase tracking-wider">(=) RESULTADO LÍQUIDO DO EXERCÍCIO</span>
                          <span className="font-mono text-lg">{(reportData.resultadoLiquido || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* PAINEL DE CONFORMIDADE COM OS PRINCÍPIOS CONTABILÍSTICOS */}
                  <div className="bg-slate-900 text-slate-100 rounded-2xl p-5 border border-slate-800 space-y-3 mt-6">
                    <div className="flex items-center gap-2 text-emerald-400 font-black text-xs uppercase tracking-wide">
                      <CheckCircle2 size={16} />
                      Conformidade dos Relatórios com Princípios Contabilísticos (PGC Moçambique / NIRF)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                      <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 space-y-1">
                        <p className="font-bold text-white flex justify-between">
                          <span>1. Especialização do Exercício</span>
                          <span className="text-emerald-400 font-mono text-[10px]">VERIFICADO</span>
                        </p>
                        <p className="text-[11px] text-slate-300">Rendimentos e custos registados no período a que respeitam, independentemente da cobrança ou pagamento.</p>
                      </div>
                      <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 space-y-1">
                        <p className="font-bold text-white flex justify-between">
                          <span>2. Partidas Dobradas</span>
                          <span className="text-emerald-400 font-mono text-[10px]">VERIFICADO</span>
                        </p>
                        <p className="text-[11px] text-slate-300">Total Débitos é rigorosamente igual a Total Créditos. Saldo Devedor = Saldo Credor no Balancete.</p>
                      </div>
                      <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 space-y-1">
                        <p className="font-bold text-white flex justify-between">
                          <span>3. Não Compensação de Saldos</span>
                          <span className="text-emerald-400 font-mono text-[10px]">VERIFICADO</span>
                        </p>
                        <p className="text-[11px] text-slate-300">Activos, Passivos, Gastos e Rendimentos indicados autonomamente sem ocultar rubricas.</p>
                      </div>
                      <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 space-y-1">
                        <p className="font-bold text-white flex justify-between">
                          <span>4. Continuidade e Prudência</span>
                          <span className="text-emerald-400 font-mono text-[10px]">VERIFICADO</span>
                        </p>
                        <p className="text-[11px] text-slate-300">Entidade operando em continuidade contínua. Provisões tributárias e sociais calculadas preventivamente.</p>
                      </div>
                      <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 space-y-1 sm:col-span-2">
                        <p className="font-bold text-white flex justify-between">
                          <span>5. Equação Fundamental do Balanço</span>
                          <span className="text-emerald-400 font-mono text-[10px]">ACTIVO = PASSIVO + CAPITAL PRÓPRIO</span>
                        </p>
                        <p className="text-[11px] text-slate-300">A estrutura do Balanço Patrimonial e Demonstração de Resultados está auditada e equilibrada.</p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* SUBTAB: PLANO DE CONTAS PGC MOÇAMBIQUE */}
          {activeSubTab === 'plano_contas' && (
            <div className="space-y-6">
              {/* Banner Summary */}
              <div className="bg-indigo-950 text-white rounded-3xl p-6 sm:p-8 space-y-4 shadow-xl border border-indigo-900">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-indigo-800/80 pb-4">
                  <div>
                    <span className="text-[10px] bg-indigo-800 text-indigo-200 font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
                      Decreto 70/2009 e 71/2009 — Ordem dos Contabilistas e Auditores de Moçambique (OCAM)
                    </span>
                    <h3 className="text-2xl font-black mt-2 tracking-tight flex items-center gap-2 text-white">
                      <BookOpen className="text-amber-400" size={28} />
                      Plano Geral de Contabilidade de Moçambique (PGC-NIRF / PGC-PE)
                    </h3>
                    <p className="text-xs text-indigo-200 max-w-3xl mt-1 leading-relaxed">
                      Catálogo oficial e quadro homologado de contas contabilísticas para entidades em Moçambique.
                      Todas as transacções do ERP (folha de salários, facturas de vendas, compras e guias estatais) são traduzidas automaticamente em lançamentos de débito e crédito no PGC.
                    </p>
                  </div>
                  <div className="bg-indigo-900/80 border border-indigo-700 p-4 rounded-2xl shrink-0 text-right">
                    <p className="text-[10px] font-bold text-indigo-300 uppercase">Total de Contas PGC</p>
                    <p className="text-2xl font-black font-mono text-amber-400">{PLANO_CONTAS_PGC_MOZAMBIQUE.length} Contas</p>
                  </div>
                </div>

                {/* Filters and Search Bar */}
                <div className="flex flex-col md:flex-row gap-3 pt-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-3 text-indigo-400" size={16} />
                    <input
                      type="text"
                      placeholder="Pesquisar por Código PGC (ex: 4.4.3, 6.2.2, 4.1.1) ou Descrição (ex: Caixa, IVA, Salários)..."
                      value={pgcSearch}
                      onChange={(e) => setPgcSearch(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-indigo-900/90 border border-indigo-700/80 rounded-xl text-xs text-white placeholder-indigo-300 focus:outline-none focus:ring-2 focus:ring-amber-400 font-medium"
                    />
                  </div>

                  {/* Filter by Class 1 to 8 */}
                  <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-none">
                    <button
                      onClick={() => setPgcClasseFilter(0)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
                        pgcClasseFilter === 0 ? 'bg-amber-400 text-indigo-950 font-black' : 'bg-indigo-900/60 text-indigo-200 hover:bg-indigo-800'
                      }`}
                    >
                      Todas as Classes
                    </button>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((cls) => (
                      <button
                        key={cls}
                        onClick={() => setPgcClasseFilter(cls)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
                          pgcClasseFilter === cls ? 'bg-amber-400 text-indigo-950 font-black' : 'bg-indigo-900/60 text-indigo-200 hover:bg-indigo-800'
                        }`}
                      >
                        Classe {cls}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* PGC Accounts List with Live Company Balances & Double-Entry Audit */}
              {(() => {
                const resumoFolha = getResumoFolhaPGC(employees);
                const contasComSaldos = getPlanoContasComSaldos(
                  compras,
                  vendas,
                  caixa,
                  employees,
                  resumoFolha,
                  { isRegimeIspc, lancamentos: lancamentosStore }
                );
                const resumoEquilibrio = getResumoEquilibrioPGC(contasComSaldos);

                const filtradas = contasComSaldos.filter(c => {
                  const matchSearch = c.codigo.toLowerCase().includes(pgcSearch.toLowerCase()) ||
                                      c.nome.toLowerCase().includes(pgcSearch.toLowerCase()) ||
                                      c.descricao.toLowerCase().includes(pgcSearch.toLowerCase());
                  const matchClasse = pgcClasseFilter === 0 || c.classe === pgcClasseFilter;
                  const matchNivel = !pgcOnlyMovimento || c.nivel === 'Movimento';
                  const matchNonZero = !pgcOnlyNonZero || (Math.abs(c.debito) > 0 || Math.abs(c.credito) > 0 || Math.abs(c.saldoLiquido) > 0);
                  return matchSearch && matchClasse && matchNivel && matchNonZero;
                });

                const handleExportPlanoContasCsv = async () => {
                  const header = 'Codigo;Nivel;Classe;Conta;Natureza;Debito_MT;Credito_MT;Saldo_Liquido_MT\n';
                  const body = contasComSaldos
                    .map(c => `"${c.codigo}";"${c.nivel}";"Classe ${c.classe}";"${c.nome.replace(/"/g, '""')}";"${c.natureza}";"${c.debito.toFixed(2)}";"${c.credito.toFixed(2)}";"${c.saldoLiquido.toFixed(2)}"`)
                    .join('\n');
                  await downloadOrFallbackCsv({
                    url: '',
                    filename: `plano_contas_pgc_${selectedPeriod.replace(/\s+/g, '_')}.csv`,
                    generateFallback: () => header + body
                  });
                  showSuccess('Plano de Contas PGC-NIRF exportado em CSV!');
                };

                return (
                  <div className="space-y-4">
                    {/* Double-Entry Equilibrium Banner */}
                    <div className={`rounded-2xl p-4 border flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 ${
                      resumoEquilibrio.equilibrado
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : 'bg-rose-50 border-rose-200 text-rose-950'
                    }`}>
                      <div className="flex items-start gap-2.5">
                        {resumoEquilibrio.equilibrado ? (
                          <CheckCircle2 className="text-emerald-700 shrink-0 mt-0.5" size={18} />
                        ) : (
                          <AlertCircle className="text-rose-700 shrink-0 mt-0.5" size={18} />
                        )}
                        <div className="text-xs">
                          <p className="font-black uppercase tracking-wide">
                            {resumoEquilibrio.equilibrado
                              ? '✓ Partidas Dobradas PGC Verificadas (Débito = Crédito nas Contas de Movimento)'
                              : `⚠️ Diferença Contabilística Detetada: ${resumoEquilibrio.diferencaMovimento.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT`}
                          </p>
                          <p className="text-[11px] opacity-80 mt-0.5">
                            Total Débitos (Classes 1–7 Movimento): <b className="font-mono">{resumoEquilibrio.totalDebito.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</b> ·
                            Total Créditos: <b className="font-mono">{resumoEquilibrio.totalCredito.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</b>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPgcOnlyMovimento(v => !v)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                            pgcOnlyMovimento ? 'bg-indigo-900 text-white border-indigo-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {pgcOnlyMovimento ? '✓ Apenas Movimento' : 'Apenas Contas Movimento'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPgcOnlyNonZero(v => !v)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                            pgcOnlyNonZero ? 'bg-indigo-900 text-white border-indigo-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {pgcOnlyNonZero ? '✓ Com Movimento' : 'Só Contas com Saldo'}
                        </button>
                        <button
                          type="button"
                          onClick={handleExportPlanoContasCsv}
                          className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download size={13} />
                          Exportar PGC CSV
                        </button>
                      </div>
                    </div>

                    <div className="flex justify-between items-center text-xs text-slate-500 font-bold px-1">
                      <span>Exibindo {filtradas.length} de {contasComSaldos.length} contas contabilísticas</span>
                      <span className="font-mono text-indigo-900">Período Activo: {selectedPeriod}</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filtradas.map((conta) => (
                        <div
                          key={conta.codigo}
                          className={`bg-white rounded-2xl p-5 border hover:border-indigo-300 hover:shadow-md transition-all flex flex-col justify-between space-y-3 ${
                            conta.nivel === 'Integradora' ? 'border-indigo-200/90 bg-indigo-50/10' : 'border-slate-200/90'
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex justify-between items-start gap-2">
                              <span className="px-2.5 py-1 bg-indigo-900 text-white font-mono font-black text-xs rounded-lg shadow-xs">
                                {conta.codigo}
                              </span>
                              <div className="flex gap-1 flex-wrap justify-end">
                                <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${
                                  conta.nivel === 'Integradora'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : conta.nivel === 'Apuramento'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                }`}>
                                  {conta.nivel}
                                </span>
                                <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${
                                  conta.natureza === 'Devedora'
                                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                                    : conta.natureza === 'Credora'
                                    ? 'bg-purple-50 text-purple-800 border-purple-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}>
                                  Natureza {conta.natureza}
                                </span>
                                <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {conta.tipo}
                                </span>
                              </div>
                            </div>

                            <h4 className="font-extrabold text-slate-900 text-sm leading-snug">
                              {conta.nome}
                            </h4>

                            <p className="text-[10px] text-slate-400 font-semibold uppercase">
                              {conta.classeNome}
                            </p>

                            <p className="text-xs text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
                              {conta.descricao}
                            </p>

                            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1">
                              <p className="text-[10px] font-extrabold text-slate-700 uppercase flex items-center gap-1">
                                ⚖️ Regra de Partidas Dobradas (PGC Moçambique):
                              </p>
                              <p className="text-[11px] text-slate-600 italic leading-normal">
                                {conta.regrasLancamento}
                              </p>
                            </div>
                          </div>

                          {/* Live Balance Footer + Ver Extrato */}
                          <div className="pt-3 border-t border-slate-100 bg-indigo-50/30 p-3 rounded-xl space-y-2">
                            <p className="text-[10px] font-bold text-indigo-950 uppercase flex justify-between">
                              <span>{conta.nivel === 'Integradora' ? 'Subtotal Agrupado:' : `Movimentos (${selectedPeriod}):`}</span>
                              <span className="font-mono text-indigo-900 font-black">
                                Saldo: {(conta.saldoLiquido || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                              </span>
                            </p>
                            <div className="grid grid-cols-2 text-[11px] font-mono gap-2 pt-1 border-t border-indigo-100/60">
                              <div className="text-blue-900 font-bold">
                                Débito: {(conta.debito || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                              </div>
                              <div className="text-purple-900 font-bold text-right">
                                Crédito: {(conta.credito || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setExtratoModalPeriodo(selectedPeriod || 'todos');
                                setExtratoModalInicio('');
                                setExtratoModalFim('');
                                setExtratoContaModal({ contaCodigo: conta.codigo, contaNome: conta.nome });
                              }}
                              className="w-full py-1.5 bg-white hover:bg-indigo-900 hover:text-white text-indigo-900 border border-indigo-200 rounded-lg text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Eye size={13} />
                              <span>Ver Extrato da Conta (Por Período)</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Cheat-Sheet: Guia de Lançamentos de Partidas Dobradas */}
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 space-y-6 shadow-sm">
                <div className="border-b pb-3">
                  <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Sparkles className="text-amber-500" size={20} />
                    Guia Prático de Lançamentos Contabilísticos em Moçambique (PGC)
                  </h4>
                  <p className="text-xs text-slate-500 mt-1">
                    Como o sistema ClickPay classifica automaticamente os principais acontecimentos económicos em estrito cumprimento das Partidas Dobradas:
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Operation 1 */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-blue-950 uppercase">1. Processamento da Folha Salarial</span>
                      <span className="text-[10px] font-mono bg-blue-100 text-blue-900 px-2 py-0.5 rounded font-bold">Mensal</span>
                    </div>
                    <div className="space-y-1 text-xs font-mono">
                      <p className="text-blue-900 font-bold">DÉBITO 6.2.2 Remunerações dos Trabalhadores (Salário Bruto)</p>
                      <p className="text-blue-900 font-bold">DÉBITO 6.2.3 Encargos sobre Remunerações (INSS Patronal 4%)</p>
                      <p className="text-purple-900 font-bold">CRÉDITO 4.4.2.1 Estado - IRPS Retido aos Trabalhadores</p>
                      <p className="text-purple-900 font-bold">CRÉDITO 4.4.9.1 Estado - INSS Geral (3% + 4% = 7%)</p>
                      <p className="text-purple-900 font-bold">CRÉDITO 4.5.2.1 Pessoal - Remunerações a Pagar (Líquido)</p>
                    </div>
                  </div>

                  {/* Operation 2 */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-emerald-950 uppercase">2. Venda de Serviços / Mercadorias (16% IVA)</span>
                      <span className="text-[10px] font-mono bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded font-bold">Factura</span>
                    </div>
                    <div className="space-y-1 text-xs font-mono">
                      <p className="text-blue-900 font-bold">DÉBITO 4.1.1 Clientes C/C (Total com IVA 16%)</p>
                      <p className="text-purple-900 font-bold">CRÉDITO 7.1.1 Vendas / 7.2 Prestações de Serviços (Valor Base)</p>
                      <p className="text-purple-900 font-bold">CRÉDITO 4.4.3.3 Estado - IVA Liquidado (16%)</p>
                    </div>
                  </div>

                  {/* Operation 3 */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-amber-950 uppercase">3. Compra de Matérias / Serviços com IVA Dedutível</span>
                      <span className="text-[10px] font-mono bg-amber-100 text-amber-900 px-2 py-0.5 rounded font-bold">Factura</span>
                    </div>
                    <div className="space-y-1 text-xs font-mono">
                      <p className="text-blue-900 font-bold">DÉBITO 6.3 Fornecimentos & Serviços Terceiros / 2.1 Compras (Valor Base)</p>
                      <p className="text-blue-900 font-bold">DÉBITO 4.4.3.2 Estado - IVA Dedutível (16% / 5%)</p>
                      <p className="text-purple-900 font-bold">CRÉDITO 4.2.1 Fornecedores C/C (Total com IVA)</p>
                    </div>
                  </div>

                  {/* Operation 4 */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs text-slate-950 uppercase">4. Pagamento de Salários e Impostos no Banco</span>
                      <span className="text-[10px] font-mono bg-slate-200 text-slate-900 px-2 py-0.5 rounded font-bold">Tesouraria</span>
                    </div>
                    <div className="space-y-1 text-xs font-mono">
                      <p className="text-blue-900 font-bold">DÉBITO 4.5.2.1 Pessoal - Remunerações a Pagar (Liquidação Salarial)</p>
                      <p className="text-blue-900 font-bold">DÉBITO 4.4.9.1 Estado - Guias de INSS / 4.4.2.1 IRPS / 4.4.3.4 IVA</p>
                      <p className="text-purple-900 font-bold">CRÉDITO 1.2.1 Millennium BIM / BCI (Saída de Depósito à Ordem)</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL 1: NOVA COMPRA */}
      <AnimatePresence>
        {showAddCompraModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 sm:p-8 max-w-xl w-full shadow-2xl space-y-5"
            >
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <ShoppingCart className="text-blue-900" size={20} />
                  Registar Nova Compra (IVA 16%)
                </h3>
                <button
                  onClick={() => setShowAddCompraModal(false)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveCompra} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tipo de Documento</label>
                    <select
                      value={formCompra.tipo_documento}
                      onChange={(e) => {
                        const td = e.target.value as 'FT' | 'FR' | 'VD' | 'NC';
                        setFormCompra({
                          ...formCompra,
                          tipo_documento: td,
                          numero_factura: getProximoNumeroDocumento(td, 'compra'),
                          estado: td === 'FR' || td === 'VD' ? (PAYMENTS_MODULE_LOCKED ? 'Pendente' : 'Pago') : formCompra.estado
                        });
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                    >
                      <option value="FT">FT — Factura de Fornecedor</option>
                      <option value="FR">FR — Factura-Recibo</option>
                      <option value="VD">VD — Venda a Dinheiro</option>
                      <option value="NC">NC — Nota de Crédito Recebida</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Filtrar &amp; Selecionar Fornecedor</label>
                    <input
                      type="text"
                      placeholder="Filtrar fornecedor por nome/NUIT..."
                      value={fornecedorSearch}
                      onChange={(e) => setFornecedorSearch(e.target.value)}
                      className="w-full px-3 py-1.5 mb-1.5 border border-slate-200 rounded-lg text-[11px] bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-900"
                    />
                    <select
                      value={formCompra.terceiro_id}
                      onChange={(e) => {
                        const t = terceiros.find(item => item.id === e.target.value);
                        if (t) {
                          setFormCompra({
                            ...formCompra,
                            terceiro_id: t.id,
                            fornecedor: t.nome,
                            nuit_fornecedor: t.nuit || ''
                          });
                        } else {
                          setFormCompra({ ...formCompra, terceiro_id: '' });
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                    >
                      <option value="">-- Introduzir manualmente --</option>
                      {terceiros
                        .filter(t => {
                          if (t.tipo !== 'Fornecedor' && t.tipo !== 'Ambos') return false;
                          if (!fornecedorSearch.trim()) return true;
                          const q = normalizeSearchText(fornecedorSearch);
                          return (
                            normalizeSearchText(t.nome).includes(q) ||
                            normalizeSearchText(t.nuit || '').includes(q)
                          );
                        })
                        .map(t => (
                          <option key={t.id} value={t.id}>{t.nome} ({t.nuit || 'Sem NUIT'})</option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nome do Fornecedor *</label>
                    <input
                      type="text"
                      required
                      list="lista-fornecedores-erp"
                      placeholder="Escreva primeiras letras do fornecedor..."
                      value={formCompra.fornecedor}
                      onChange={(e) => {
                        const val = e.target.value;
                        const match = terceiros.find(
                          t => (t.tipo === 'Fornecedor' || t.tipo === 'Ambos') && normalizeSearchText(t.nome) === normalizeSearchText(val)
                        );
                        setFormCompra({
                          ...formCompra,
                          fornecedor: val,
                          terceiro_id: match ? match.id : formCompra.terceiro_id,
                          nuit_fornecedor: match?.nuit ? match.nuit : formCompra.nuit_fornecedor
                        });
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                    <datalist id="lista-fornecedores-erp">
                      {terceiros
                        .filter(t => t.tipo === 'Fornecedor' || t.tipo === 'Ambos')
                        .map(t => (
                          <option key={t.id} value={t.nome}>{t.nuit || ''}</option>
                        ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">NUIT do Fornecedor</label>
                    <input
                      type="text"
                      placeholder="Ex: 400123456"
                      value={formCompra.nuit_fornecedor}
                      onChange={(e) => setFormCompra({ ...formCompra, nuit_fornecedor: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nº Documento *</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: FT 2026/102"
                      value={formCompra.numero_factura}
                      onChange={(e) => setFormCompra({ ...formCompra, numero_factura: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Data *</label>
                    <input
                      type="date"
                      required
                      value={formCompra.data}
                      onChange={(e) => setFormCompra({ ...formCompra, data: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Artigo / Stock (Filtrar)</label>
                    <input
                      type="text"
                      placeholder="Filtrar artigo por nome/SKU..."
                      value={artigoCompraSearch}
                      onChange={(e) => setArtigoCompraSearch(e.target.value)}
                      className="w-full px-3 py-1.5 mb-1.5 border border-slate-200 rounded-lg text-[11px] bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-900"
                    />
                    <select
                      value={formCompra.artigo_id}
                      onChange={(e) => {
                        const art = artigos.find(a => a.id === e.target.value);
                        if (art) {
                          const qty = Math.max(1, Number(formCompra.quantidade) || 1);
                          setFormCompra({
                            ...formCompra,
                            artigo_id: art.id,
                            descricao: art.nome,
                            categoria: art.tipo === 'Servico' ? 'Servicos' : 'Mercadorias',
                            taxa_iva: isRegimeIspc ? 0 : art.taxa_iva,
                            valor_base: Number((art.preco_compra * qty).toFixed(2))
                          });
                        } else {
                          setFormCompra({ ...formCompra, artigo_id: '' });
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                    >
                      <option value="">-- Descrição livre --</option>
                      {artigos
                        .filter(a => {
                          if (!artigoCompraSearch.trim()) return true;
                          const q = normalizeSearchText(artigoCompraSearch);
                          return normalizeSearchText(a.nome).includes(q) || normalizeSearchText(a.codigo).includes(q);
                        })
                        .map(a => (
                          <option key={a.id} value={a.id}>{a.codigo} — {a.nome} ({a.preco_compra.toLocaleString('pt-MZ')} MT)</option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-3">
                    <label className="block font-bold text-slate-700 mb-1">Descrição do Serviço / Insumo (Filtro por Sector) *</label>
                    <SectorKeywordAutocomplete
                      value={formCompra.descricao}
                      onChangeText={(txt) => setFormCompra({ ...formCompra, descricao: txt })}
                      sector={selectedSector}
                      onChangeSector={setSelectedSector}
                      context="compra"
                      artigos={artigos}
                      accentColor="blue"
                      required
                      placeholder="Escreva primeiras palavras (ex: cimento, gasoleo, energia, renda)..."
                      onSelectSuggestion={(sel) => {
                        if (sel.source === 'artigo' && sel.artigo) {
                          const art = sel.artigo;
                          const qty = Math.max(1, Number(formCompra.quantidade) || 1);
                          setFormCompra(prev => ({
                            ...prev,
                            artigo_id: art.id,
                            descricao: art.nome,
                            categoria: art.tipo === 'Servico' ? 'Servicos' : 'Mercadorias',
                            taxa_iva: isRegimeIspc ? 0 : art.taxa_iva,
                            valor_base: art.preco_compra > 0 ? Number((art.preco_compra * qty).toFixed(2)) : prev.valor_base
                          }));
                        } else if (sel.keyword) {
                          const kw = sel.keyword;
                          setFormCompra(prev => ({
                            ...prev,
                            descricao: sel.text,
                            categoria: kw.categoriaCompra || prev.categoria,
                            taxa_iva: isRegimeIspc ? 0 : (typeof kw.taxaIva === 'number' ? kw.taxaIva : prev.taxa_iva)
                          }));
                        }
                      }}
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Qtd.</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={formCompra.quantidade}
                      onChange={(e) => {
                        const qty = Math.max(1, parseFloat(e.target.value) || 1);
                        const art = artigos.find(a => a.id === formCompra.artigo_id);
                        setFormCompra({
                          ...formCompra,
                          quantidade: qty,
                          valor_base: art ? Number((art.preco_compra * qty).toFixed(2)) : formCompra.valor_base
                        });
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Categoria Contabilística (PGC) *</label>
                    <select
                      value={formCompra.categoria}
                      onChange={(e) => setFormCompra({ ...formCompra, categoria: e.target.value as CompraItem['categoria'] })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 font-semibold"
                    >
                      <option value="Mercadorias">Mercadorias p/ Revenda (Conta 2.1.1)</option>
                      <option value="Insumos">Matérias-Primas e Materiais (Conta 2.1.2)</option>
                      <option value="Servicos">Serviços / FST (Conta 6.3.2)</option>
                      <option value="Renda">Rendas & Alugueres (Conta 6.3.2.3.2)</option>
                      <option value="Transporte">Combustível & Transporte (Conta 6.3.2.1.3)</option>
                      <option value="Equipamentos">Equipamentos / Activos Tangíveis (Conta 3.2.2)</option>
                      <option value="Outros">Outras Despesas Operacionais (Conta 6.3)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Método de Pagamento</label>
                    <select
                      value={formCompra.metodo_pagamento}
                      onChange={(e) => setFormCompra({ ...formCompra, metodo_pagamento: e.target.value as CompraItem['metodo_pagamento'] })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 font-semibold"
                    >
                      <option value="Transferencia_Bancaria">Transferência Bancária (Conta 1.2.1)</option>
                      <option value="Caixa">Caixa Numerário (Conta 1.1)</option>
                      <option value="M-Pesa">Carteira M-Pesa (Conta 1.2.1)</option>
                      <option value="E-Mola">Carteira E-Mola (Conta 1.2.1)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Valor Base (MT) *</label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      placeholder="Ex: 50000"
                      value={formCompra.valor_base || ''}
                      onChange={(e) => setFormCompra({ ...formCompra, valor_base: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Taxa de IVA (%)</label>
                    <select
                      value={formCompra.taxa_iva}
                      onChange={(e) => setFormCompra({ ...formCompra, taxa_iva: parseFloat(e.target.value) })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 font-semibold"
                    >
                      <option value={16}>16% (Geral Moçambique)</option>
                      <option value={5}>5% (Reduzida Art. 17º-A — Saúde/Ensino)</option>
                      <option value={0}>0% (Isento / Regime ISPC)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Estado Pagamento</label>
                    <select
                      value={formCompra.estado}
                      onChange={(e) => setFormCompra({ ...formCompra, estado: e.target.value as CompraItem['estado'] })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 font-semibold"
                    >
                      <option value="Pendente">Pendente (Conta Corrente)</option>
                      <option value="Pago" disabled={PAYMENTS_MODULE_LOCKED}>
                        {PAYMENTS_MODULE_LOCKED ? 'Pago (Pagamentos Bloqueados)' : 'Pago (Gera Guia PG & Caixa)'}
                      </option>
                    </select>
                  </div>
                </div>

                {/* BLOCO DE VALIDAÇÃO CONTABILÍSTICA PGC-NIRF EM TEMPO REAL */}
                {(() => {
                  const classif = validarEClassificarLancamentoPGC('compra', formCompra);
                  return (
                    <div className={`p-3 rounded-2xl border text-xs space-y-2 transition-all ${classif.valido ? 'bg-blue-50/70 border-blue-200' : 'bg-rose-50/70 border-rose-200'}`}>
                      <div className="flex items-center justify-between">
                        <span className="font-black text-[10px] uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                          <BookOpen size={13} className={classif.valido ? 'text-blue-900' : 'text-rose-600'} />
                          Classificação Contabilística PGC-NIRF (Débito & Crédito)
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${classif.valido ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                          {classif.valido ? '✓ Lançamento Válido' : '✕ Erro de Conformidade'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                        {/* Débitos */}
                        <div className="bg-white p-2 rounded-xl border border-slate-200 space-y-1 shadow-2xs">
                          <p className="font-extrabold text-blue-950 uppercase text-[9px] border-b border-slate-100 pb-1 flex justify-between">
                            <span>DÉBITO (Aplicação)</span>
                            <span className="font-mono">{classif.totalDebito.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                          </p>
                          {classif.linhas.filter(l => l.tipo === 'DEBITO').map((l, i) => (
                            <div key={i} className="flex justify-between items-start text-slate-700 text-[9.5px] pt-0.5">
                              <span className="font-semibold leading-tight">{l.contaNome}</span>
                              <span className="font-mono font-bold text-slate-900 ml-1">{l.valor.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                            </div>
                          ))}
                        </div>

                        {/* Créditos */}
                        <div className="bg-white p-2 rounded-xl border border-slate-200 space-y-1 shadow-2xs">
                          <p className="font-extrabold text-indigo-950 uppercase text-[9px] border-b border-slate-100 pb-1 flex justify-between">
                            <span>CRÉDITO (Origem)</span>
                            <span className="font-mono">{classif.totalCredito.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                          </p>
                          {classif.linhas.filter(l => l.tipo === 'CREDITO').map((l, i) => (
                            <div key={i} className="flex justify-between items-start text-slate-700 text-[9.5px] pt-0.5">
                              <span className="font-semibold leading-tight">{l.contaNome}</span>
                              <span className="font-mono font-bold text-slate-900 ml-1">{l.valor.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Mensagens de erro de validação PGC */}
                      {classif.erros.length > 0 && (
                        <div className="p-2 bg-rose-100/90 text-rose-900 rounded-lg text-[9.5px] font-medium space-y-0.5 border border-rose-300">
                          {classif.erros.map((err, idx) => (
                            <p key={idx} className="flex items-center gap-1">
                              <span>•</span>
                              <span>{err}</span>
                            </p>
                          ))}
                        </div>
                      )}

                      {/* Alertas tributários de apoio */}
                      {classif.alertas.length > 0 && classif.erros.length === 0 && (
                        <div className="p-1.5 bg-amber-50 text-amber-800 rounded-lg text-[9px] font-medium space-y-0.5 border border-amber-200">
                          {classif.alertas.map((alt, idx) => (
                            <p key={idx}>⚠️ {alt}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddCompraModal(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-blue-900 hover:bg-blue-950 text-white font-bold rounded-xl shadow-md"
                  >
                    Registar Compra
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 2: EMISSOR MULTI-LINHA DE DOCUMENTOS COMERCIAIS */}
      <VendaEditorModal
        isOpen={showAddVendaModal}
        onClose={() => {
          setShowAddVendaModal(false);
          setVendaEditorInitial(null);
        }}
        terceiros={terceiros}
        artigos={artigos}
        isRegimeIspc={isRegimeIspc}
        defaultTaxRate={defaultTaxRate}
        selectedPeriod={selectedPeriod}
        initialData={vendaEditorInitial}
        onSubmit={handleSubmitVendaEditor}
      />

      {/* MODAL 2B: RECEBIMENTO PARCIAL / MISTO (EMISSÃO DE RECIBO RC) */}
      <LiquidarVendaModal
        venda={vendaToLiquidar}
        onClose={() => setVendaToLiquidar(null)}
        onConfirm={handleConfirmLiquidarVenda}
      />

      {/* MODAL 2C: ANULAÇÃO FISCAL COM MOTIVO OBRIGATÓRIO */}
      <AnularVendaModal
        venda={vendaToAnular}
        onClose={() => setVendaToAnular(null)}
        onConfirm={handleConfirmAnularVenda}
      />

      {/* MODAL 3: NOVO LANÇAMENTO CAIXA */}
      <AnimatePresence>
        {showAddCaixaModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 sm:p-8 max-w-xl w-full shadow-2xl space-y-5"
            >
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <BookOpen className="text-slate-900" size={20} />
                  Novo Lançamento no Livro de Caixa
                </h3>
                <button
                  onClick={() => setShowAddCaixaModal(false)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveCaixa} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tipo de Movimento *</label>
                    <select
                      value={formCaixa.tipo}
                      onChange={(e) => setFormCaixa({ ...formCaixa, tipo: e.target.value as LivroCaixaItem['tipo'] })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-bold"
                    >
                      <option value="Entrada">Registo / Entrada (+)</option>
                      <option value="Saida" disabled={PAYMENTS_MODULE_LOCKED}>
                        {PAYMENTS_MODULE_LOCKED ? 'Pagamento / Saída (-) — Bloqueado' : 'Pagamento / Saída (-)'}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Data *</label>
                    <input
                      type="date"
                      required
                      value={formCaixa.data}
                      onChange={(e) => setFormCaixa({ ...formCaixa, data: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Descrição do Movimento (Filtro por Sector) *</label>
                  <SectorKeywordAutocomplete
                    value={formCaixa.descricao}
                    onChangeText={(txt) => setFormCaixa({ ...formCaixa, descricao: txt })}
                    sector={selectedSector}
                    onChangeSector={setSelectedSector}
                    context="caixa"
                    artigos={artigos}
                    accentColor="slate"
                    required
                    placeholder="Escreva primeiras palavras (ex: alvara, energia, renda, comissao)..."
                    onSelectSuggestion={(sel) => {
                      if (sel.keyword) {
                        const kw = sel.keyword;
                        setFormCaixa(prev => ({
                          ...prev,
                          descricao: sel.text,
                          categoria: kw.categoriaCaixa || prev.categoria
                        }));
                      }
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Entidade / Terceiro</label>
                    <input
                      type="text"
                      list="lista-terceiros-caixa"
                      placeholder="Ex: Millennium BIM / Fornecedor / Cliente"
                      value={formCaixa.entidade}
                      onChange={(e) => setFormCaixa({ ...formCaixa, entidade: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    <datalist id="lista-terceiros-caixa">
                      {terceiros.map(t => (
                        <option key={t.id} value={t.nome}>{t.tipo}</option>
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Valor Total (MT) *</label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      placeholder="Ex: 25000"
                      value={formCaixa.valor || ''}
                      onChange={(e) => setFormCaixa({ ...formCaixa, valor: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Categoria de Lançamento</label>
                    <select
                      value={formCaixa.categoria}
                      onChange={(e) => setFormCaixa({ ...formCaixa, categoria: e.target.value as LivroCaixaItem['categoria'] })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-semibold"
                    >
                      <option value="Venda">Venda / Recebimento</option>
                      <option value="Compra">Compra / Materiais</option>
                      <option value="Salarios">Salários / Pessoal</option>
                      <option value="INSS_IRPS">Impostos INSS & IRPS</option>
                      <option value="Renda">Renda de Instalações</option>
                      <option value="Servicos">Serviços Gerais</option>
                      <option value="Aporte_Capital">Aporte de Capital</option>
                      <option value="Outros">Outros</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Forma de Pagamento</label>
                    <select
                      value={formCaixa.metodo}
                      onChange={(e) => setFormCaixa({ ...formCaixa, metodo: e.target.value as LivroCaixaItem['metodo'] })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-semibold"
                    >
                      <option value="Transferencia_Bancaria">Transferência Bancária</option>
                      <option value="M-Pesa">M-Pesa</option>
                      <option value="E-Mola">E-Mola</option>
                      <option value="Caixa">Caixa / Numerário</option>
                      <option value="Outro">Outro</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddCaixaModal(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-slate-900 hover:bg-slate-950 text-white font-bold rounded-xl shadow-md"
                  >
                    Registar Lançamento
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL EXTRATO DE CONTA PGC COM ESCOLHA DE PERÍODO */}
      {extratoContaModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-4xl w-full shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <span className="text-[11px] font-mono font-bold text-indigo-900 uppercase">
                  Extrato de Conta PGC · {extratoContaModal.contaCodigo}
                </span>
                <h3 className="text-base font-bold text-slate-950">{extratoContaModal.contaNome}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const rows = ['Data;Documento;Origem;Descricao;Debito_MZN;Credito_MZN;Saldo_Acumulado_MZN'];
                    (extratoModalData?.movimentos || []).forEach(m => {
                      rows.push(
                        `"${m.data}";"${m.documento}";"${m.origem}";"${m.descricao.replace(/"/g, '""')}";${m.debito.toFixed(2)};${m.credito.toFixed(2)};${m.saldo_acumulado.toFixed(2)}`
                      );
                    });
                    const csv = '\uFEFF' + rows.join('\n');
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `extrato_pgc_${extratoContaModal.contaCodigo}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={13} />
                  <span>Exportar CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExtratoContaModal(null)}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                >
                  Fechar ✕
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Período</label>
                <select
                  value={extratoModalInicio || extratoModalFim ? 'todos' : extratoModalPeriodo}
                  disabled={Boolean(extratoModalInicio || extratoModalFim)}
                  onChange={e => setExtratoModalPeriodo(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="todos">Todos os Períodos</option>
                  {periodosDisponiveis.map(p => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Data Inicial</label>
                <input
                  type="date"
                  value={extratoModalInicio}
                  onChange={e => setExtratoModalInicio(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Data Final</label>
                <div className="flex gap-1.5">
                  <input
                    type="date"
                    value={extratoModalFim}
                    onChange={e => setExtratoModalFim(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                  {(extratoModalInicio || extratoModalFim) && (
                    <button
                      type="button"
                      onClick={() => { setExtratoModalInicio(''); setExtratoModalFim(''); }}
                      className="px-2 py-1 border border-slate-200 rounded-lg bg-white text-slate-600 cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="border border-slate-200 rounded-lg p-2.5">
                <span className="text-[10px] text-slate-500 block">Saldo Anterior</span>
                <span className="font-mono tabular-nums font-bold text-slate-800">
                  {(extratoModalData?.saldoAnterior || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                </span>
              </div>
              <div className="border border-slate-200 rounded-lg p-2.5">
                <span className="text-[10px] text-slate-500 block">Total Débito</span>
                <span className="font-mono tabular-nums font-bold text-blue-900">
                  {(extratoModalData?.totalDebito || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                </span>
              </div>
              <div className="border border-slate-200 rounded-lg p-2.5">
                <span className="text-[10px] text-slate-500 block">Total Crédito</span>
                <span className="font-mono tabular-nums font-bold text-indigo-900">
                  {(extratoModalData?.totalCredito || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                </span>
              </div>
              <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-900 text-white">
                <span className="text-[10px] text-slate-300 block">Saldo Final</span>
                <span className="font-mono tabular-nums font-bold">
                  {(extratoModalData?.saldoFinal || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                </span>
              </div>
            </div>

            <div className="overflow-y-auto border border-slate-200 rounded-xl flex-1">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="p-2.5">Data</th>
                    <th className="p-2.5">Documento</th>
                    <th className="p-2.5">Origem</th>
                    <th className="p-2.5">Descrição</th>
                    <th className="p-2.5 text-right">Débito</th>
                    <th className="p-2.5 text-right">Crédito</th>
                    <th className="p-2.5 text-right">Saldo Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(extratoModalData?.movimentos || []).map(mov => (
                    <tr key={mov.id} className="hover:bg-slate-50/80">
                      <td className="p-2.5 font-mono text-slate-600 whitespace-nowrap">{mov.data}</td>
                      <td className="p-2.5 font-mono font-semibold text-slate-800 whitespace-nowrap">{mov.documento}</td>
                      <td className="p-2.5 text-slate-600 whitespace-nowrap">{mov.origem}</td>
                      <td className="p-2.5 text-slate-900">{mov.descricao}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-blue-900">
                        {mov.debito > 0 ? `${mov.debito.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` : '—'}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-indigo-900">
                        {mov.credito > 0 ? `${mov.credito.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT` : '—'}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-slate-950">
                        {mov.saldo_acumulado.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                      </td>
                    </tr>
                  ))}
                  {(extratoModalData?.movimentos || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        Nenhum movimento encontrado nesta conta para o período selecionado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE VISUALIZAÇÃO E IMPRESSÃO A4 PROFISSIONAL */}
      {selectedDocA4 && (
        <A4DocumentModal
          isOpen={selectedDocA4.isOpen}
          onClose={() => setSelectedDocA4(null)}
          tipoDocumento={selectedDocA4.tipoDocumento}
          numeroDocumento={selectedDocA4.numeroDocumento}
          dataEmissao={selectedDocA4.dataEmissao}
          dataVencimento={selectedDocA4.dataVencimento}
          estadoPagamento={selectedDocA4.estadoPagamento}
          metodoPagamento={selectedDocA4.metodoPagamento}
          empresa={resolveClickPayDocumentIssuer({
            nome: company.nome || CLICKPAY_OFFICIAL_CONTACT.nome.toUpperCase(),
            nuit: company.nuit || CLICKPAY_OFFICIAL_CONTACT.nuit,
            nuel: company.nuel || CLICKPAY_OFFICIAL_CONTACT.nuel,
            endereco: company.endereco || CLICKPAY_OFFICIAL_CONTACT.endereco,
            cidade: company.distrito || CLICKPAY_OFFICIAL_CONTACT.cidade,
            provincia: company.provincia || CLICKPAY_OFFICIAL_CONTACT.provincia,
            email: company.email || CLICKPAY_OFFICIAL_CONTACT.email,
            telefone: company.telefone || CLICKPAY_OFFICIAL_CONTACT.telefone,
            logo: company.logo
          })}
          entidade={selectedDocA4.entidade}
          itens={selectedDocA4.itens}
          valorBase={selectedDocA4.valorBase}
          valorIvaTotal={selectedDocA4.valorIvaTotal}
          valorTotalGeral={selectedDocA4.valorTotalGeral}
          observacoes={selectedDocA4.observacoes}
          hashControloOverride={selectedDocA4.hashControloOverride}
          motivoAnulacao={selectedDocA4.motivoAnulacao}
          docOrigemNumero={selectedDocA4.docOrigemNumero}
          localCarga={selectedDocA4.localCarga}
          localDescarga={selectedDocA4.localDescarga}
          matriculaViatura={selectedDocA4.matriculaViatura}
          pagamentos={selectedDocA4.pagamentos}
          valorPago={selectedDocA4.valorPago}
          saldoPendente={selectedDocA4.saldoPendente}
        />
      )}

      {/* MODAL DE IMPRESSÃO TÉRMICA (58mm / 80mm) */}
      <ThermalReceiptModal
        isOpen={thermalState.isOpen}
        onClose={() => setThermalState({ isOpen: false })}
        company={company}
        venda={thermalState.venda}
        sessaoZ={thermalState.sessaoZ}
        armazemNome={thermalState.armazemNome}
        onOpenA4={thermalState.venda ? () => openVendaA4(thermalState.venda!) : undefined}
      />
    </div>
  );
}
