import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  Building2,
  Landmark,
  CalendarCheck,
  TrendingUp,
  Plus,
  Trash2,
  Lock,
  Unlock,
  Check,
  Download,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Scale,
  Calculator,
  Printer,
  Search
} from 'lucide-react';
import {
  CompanyData,
  LancamentoContabilItem,
  LinhaDiarioContabil,
  AtivoImobilizadoItem,
  MovimentoExtratoBancario,
  ObrigacaoFiscalItem,
  PeriodoFechoItem,
  CentroCustoItem,
  RazaoContaMovimento,
  ExtratoMovimentoGeralItem,
  IndicadoresGestao
} from '../types';
import { getAuthHeaders } from '../lib/authSession';
import { useToast, useConfirm } from '../context/ToastContext';
import { getContasMovimentoPGC, PLANO_CONTAS_PGC_MOZAMBIQUE } from '../pgc_mozambique';
import {
  getLancamentosContabeis,
  addLancamentoContabil,
  deleteLancamentoContabil,
  getRazaoGeralConta,
  getExtratoMovimentosGeral,
  getAvailablePeriods,
  getAtivosImobilizados,
  addAtivoImobilizado,
  deleteAtivoImobilizado,
  contabilizarAmortizacoesPeriodo,
  getExtratosBancarios,
  addMovimentoExtratoBancario,
  conciliarMovimentoBancario,
  deleteMovimentoExtratoBancario,
  getObrigacoesFiscais,
  atualizarObrigacaoFiscal,
  getPeriodosFecho,
  alternarFechoPeriodo,
  isPeriodoFechado,
  getOrcamentoComparativo,
  salvarOrcamentoLinha,
  getIndicadoresGestao,
  getCentrosCusto,
  addCentroCusto,
  deleteCentroCusto,
  getCaixa,
  getCurrentDateFormatted,
  getCurrentPeriod,
  syncAccountingStores
} from '../db_tax';
import { SectorKeywordAutocomplete } from './SectorKeywordAutocomplete';
import { BusinessSectorId } from '../data/sectorKeywords';

export type AccountingSubTab =
  | 'diario'
  | 'razao'
  | 'imobilizado'
  | 'reconciliacao'
  | 'dossier_fiscal'
  | 'orcamento';

interface AccountingOfficeHubProps {
  company: CompanyData;
  selectedPeriod: string;
  initialSubTab?: AccountingSubTab;
  onFinancialChange?: () => void;
}

const fmtMzn = (val: number) =>
  `${(Number(val) || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;

const PRESETS_IMOBILIZADO: Array<{
  label: string;
  conta: '3.2.1' | '3.2.2' | '3.2.3' | '3.2.4' | '3.2.6' | '3.3.5';
  taxa: number;
}> = [
  { label: 'Mobiliário e Equipamento de Escritório / Informático (33.33%)', conta: '3.2.3', taxa: 33.33 },
  { label: 'Equipamento de Transporte / Viaturas (25%)', conta: '3.2.4', taxa: 25 },
  { label: 'Equipamento Básico / Máquinas (16.67%)', conta: '3.2.2', taxa: 16.67 },
  { label: 'Edifícios e Construções Industriais (4%)', conta: '3.2.1', taxa: 4 },
  { label: 'Ferramentas e Utensílios (25%)', conta: '3.2.6', taxa: 25 },
  { label: 'Software e Ativos Intangíveis (33.33%)', conta: '3.3.5', taxa: 33.33 }
];

const CONTAS_BANCARIAS_OPCOES = [
  'Millennium BIM (Conta Corrente)',
  'BCI - Banco Comercial e de Investimentos',
  'Standard Bank Moçambique',
  'M-Pesa Empresarial',
  'e-Mola Empresarial'
];

export const AccountingOfficeHub: React.FC<AccountingOfficeHubProps> = ({
  company,
  selectedPeriod,
  initialSubTab = 'diario',
  onFinancialChange
}) => {
  const { showSuccess, showError, showInfo } = useToast();
  const confirmAction = useConfirm();

  const [activeSubTab, setActiveSubTab] = useState<AccountingSubTab>(initialSubTab);
  const [loading, setLoading] = useState(false);

  const effectivePeriod = !selectedPeriod || selectedPeriod === 'todos' ? getCurrentPeriod() : selectedPeriod;

  // Domain State
  const [lancamentos, setLancamentos] = useState<LancamentoContabilItem[]>([]);
  const [centrosCusto, setCentrosCusto] = useState<CentroCustoItem[]>([]);
  const [ativos, setAtivos] = useState<AtivoImobilizadoItem[]>([]);
  const [extratos, setExtratos] = useState<MovimentoExtratoBancario[]>([]);
  const [obrigacoes, setObrigacoes] = useState<ObrigacaoFiscalItem[]>([]);
  const [periodosFecho, setPeriodosFecho] = useState<PeriodoFechoItem[]>([]);
  const [indicadores, setIndicadores] = useState<IndicadoresGestao | null>(null);
  const [orcamentoLinhas, setOrcamentoLinhas] = useState<any[]>([]);

  // Razão Geral & Extratos de Movimentos state
  const [selectedSector, setSelectedSector] = useState<BusinessSectorId>(
    (company?.sector_negocio as BusinessSectorId) || 'todos'
  );
  const [extratoViewMode, setExtratoViewMode] = useState<'conta' | 'movimentos'>('conta');
  const [extratoPeriodo, setExtratoPeriodo] = useState<string>(selectedPeriod || 'todos');
  const [extratoDataInicio, setExtratoDataInicio] = useState<string>('');
  const [extratoDataFim, setExtratoDataFim] = useState<string>('');
  const [extratoOrigem, setExtratoOrigem] = useState<string>('Todas');
  const [extratoTipo, setExtratoTipo] = useState<'Todos' | 'Entrada_Debito' | 'Saida_Credito'>('Todos');
  const [extratoPesquisa, setExtratoPesquisa] = useState<string>('');
  const periodosDisponiveis = useMemo(() => getAvailablePeriods(), []);

  const [contaRazao, setContaRazao] = useState<string>('1.2.1');
  const [razaoData, setRazaoData] = useState<{
    contaCodigo: string;
    contaNome: string;
    natureza: string;
    periodo?: string;
    dataInicio?: string;
    dataFim?: string;
    saldoAnterior?: number;
    movimentos: RazaoContaMovimento[];
    totalDebito: number;
    totalCredito: number;
    saldoFinal: number;
  } | null>(null);
  const [extratoGeralData, setExtratoGeralData] = useState<{
    periodo: string;
    dataInicio: string;
    dataFim: string;
    saldoAnterior: number;
    movimentos: ExtratoMovimentoGeralItem[];
    totalEntradas: number;
    totalSaidas: number;
    saldoFinal: number;
  } | null>(null);

  // Diário Geral form state
  const contasMovimento = useMemo(() => getContasMovimentoPGC(), []);
  const [diarioDataLanc, setDiarioDataLanc] = useState<string>(getCurrentDateFormatted());
  const [diarioTipo, setDiarioTipo] = useState<LancamentoContabilItem['diario']>('Operacoes_Diversas');
  const [diarioDocRef, setDiarioDocRef] = useState<string>('');
  const [diarioDesc, setDiarioDesc] = useState<string>('');
  const [diarioCentroCusto, setDiarioCentroCusto] = useState<string>('');
  const [diarioLinhas, setDiarioLinhas] = useState<LinhaDiarioContabil[]>([
    { id: 'l1', conta_codigo: '6.9', conta_nome: 'GASTOS E PERDAS FINANCEIRAS', tipo: 'DEBITO', valor: 0 },
    { id: 'l2', conta_codigo: '1.2.1', conta_nome: 'DEPOSITOS A ORDEM (BANCOS)', tipo: 'CREDITO', valor: 0 }
  ]);

  // Imobilizado form state
  const [imobPresetIdx, setImobPresetIdx] = useState<number>(0);
  const [imobDesc, setImobDesc] = useState<string>('');
  const [imobDataAq, setImobDataAq] = useState<string>(getCurrentDateFormatted());
  const [imobValorAq, setImobValorAq] = useState<string>('');
  const [imobValorRes, setImobValorRes] = useState<string>('0');
  const [imobTaxa, setImobTaxa] = useState<string>('33.33');
  const [imobFornecedor, setImobFornecedor] = useState<string>('');

  // Reconciliação Bancária state
  const [reconContaBanco, setReconContaBanco] = useState<string>(CONTAS_BANCARIAS_OPCOES[0]);
  const [reconData, setReconData] = useState<string>(getCurrentDateFormatted());
  const [reconRef, setReconRef] = useState<string>('');
  const [reconDesc, setReconDesc] = useState<string>('');
  const [reconTipo, setReconTipo] = useState<'Credito' | 'Debito'>('Debito');
  const [reconValor, setReconValor] = useState<string>('');
  const [matchingExtratoId, setMatchingExtratoId] = useState<string | null>(null);

  // Dossier Fiscal & Centro de Custo form state
  const [ccCodigo, setCcCodigo] = useState<string>('');
  const [ccNome, setCcNome] = useState<string>('');
  const [ccResp, setCcResp] = useState<string>('');
  const [ccOrc, setCcOrc] = useState<string>('0');
  const [guiaRefs, setGuiaRefs] = useState<Record<string, string>>({});

  // Orçamento editable values
  const [orcamentoDraft, setOrcamentoDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    setActiveSubTab(initialSubTab);
  }, [initialSubTab]);

  const periodLocked = useMemo(() => {
    const srvLocked = periodosFecho.some(p => p.periodo === effectivePeriod && p.fechado);
    return srvLocked || isPeriodoFechado(effectivePeriod);
  }, [periodosFecho, effectivePeriod]);

  const loadAllAccounting = async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const qPer = encodeURIComponent(selectedPeriod || 'todos');
      const qEff = encodeURIComponent(effectivePeriod);
      const qConta = encodeURIComponent(contaRazao);

      const [diarioRes, razaoRes, ativosRes, reconRes, obgRes, fechoRes, orcRes, indRes, ccRes] =
        await Promise.all([
          fetch(`/api/contabilidade/diario?periodo=${qPer}`, { headers }).catch(() => null),
          fetch(`/api/contabilidade/razao?conta=${qConta}&periodo=${qPer}`, { headers }).catch(() => null),
          fetch('/api/contabilidade/ativos', { headers }).catch(() => null),
          fetch(`/api/contabilidade/reconciliacao?periodo=${qPer}`, { headers }).catch(() => null),
          fetch(`/api/contabilidade/obrigacoes?periodo=${qEff}`, { headers }).catch(() => null),
          fetch('/api/contabilidade/fecho-periodo', { headers }).catch(() => null),
          fetch(`/api/contabilidade/orcamento?periodo=${qEff}`, { headers }).catch(() => null),
          fetch(`/api/contabilidade/indicadores?periodo=${qPer}`, { headers }).catch(() => null),
          fetch('/api/contabilidade/centros-custo', { headers }).catch(() => null)
        ]);

      const isJson = (r: Response | null) =>
        r && r.ok && (r.headers.get('content-type') || '').includes('application/json');

      const dList = isJson(diarioRes) ? await diarioRes!.json() : getLancamentosContabeis(selectedPeriod);
      const rObj = isJson(razaoRes) ? await razaoRes!.json() : getRazaoGeralConta(contaRazao, selectedPeriod);
      const aList = isJson(ativosRes) ? await ativosRes!.json() : getAtivosImobilizados();
      const recList = isJson(reconRes) ? await reconRes!.json() : getExtratosBancarios(selectedPeriod);
      const oList = isJson(obgRes) ? await obgRes!.json() : getObrigacoesFiscais(effectivePeriod);
      const fList = isJson(fechoRes) ? await fechoRes!.json() : getPeriodosFecho();
      const orcObj = isJson(orcRes) ? await orcRes!.json() : getOrcamentoComparativo(effectivePeriod);
      const indObj = isJson(indRes) ? await indRes!.json() : getIndicadoresGestao(selectedPeriod);
      const ccList = isJson(ccRes) ? await ccRes!.json() : getCentrosCusto();

      setLancamentos(Array.isArray(dList) ? dList : []);
      setRazaoData(rObj || null);
      setAtivos(Array.isArray(aList) ? aList : []);
      setExtratos(Array.isArray(recList) ? recList : []);
      setObrigacoes(Array.isArray(oList) ? oList : []);
      setPeriodosFecho(Array.isArray(fList) ? fList : []);
      setIndicadores(indObj || null);
      setCentrosCusto(Array.isArray(ccList) ? ccList : []);

      const lines = Array.isArray(orcObj?.linhas) ? orcObj.linhas : [];
      setOrcamentoLinhas(lines);
      const drafts: Record<string, string> = {};
      lines.forEach((l: any) => {
        drafts[l.rubrica] = String(l.valor_orcado || 0);
      });
      setOrcamentoDraft(drafts);

      // Sync client stores when viewing 'todos' or full arrays so Plano de Contas & Balanço match
      syncAccountingStores({
        lancamentos: Array.isArray(dList) && selectedPeriod === 'todos' ? dList : undefined,
        ativos: Array.isArray(aList) ? aList : undefined,
        periodosFechados: Array.isArray(fList) ? fList : undefined,
        centrosCusto: Array.isArray(ccList) ? ccList : undefined
      });
    } catch {
      setLancamentos(getLancamentosContabeis(selectedPeriod));
      setRazaoData(getRazaoGeralConta(contaRazao, selectedPeriod));
      setAtivos(getAtivosImobilizados());
      setExtratos(getExtratosBancarios(selectedPeriod));
      setObrigacoes(getObrigacoesFiscais(effectivePeriod));
      setPeriodosFecho(getPeriodosFecho());
      setIndicadores(getIndicadoresGestao(selectedPeriod));
      setCentrosCusto(getCentrosCusto());
      setOrcamentoLinhas(getOrcamentoComparativo(effectivePeriod).linhas);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setExtratoPeriodo(selectedPeriod || 'todos');
  }, [selectedPeriod]);

  useEffect(() => {
    loadAllAccounting();
  }, [selectedPeriod, company?.nuit]);

  useEffect(() => {
    const fetchRazao = async () => {
      try {
        const params = new URLSearchParams({
          conta: contaRazao,
          periodo: extratoPeriodo || 'todos'
        });
        if (extratoDataInicio) params.set('dataInicio', extratoDataInicio);
        if (extratoDataFim) params.set('dataFim', extratoDataFim);

        const res = await fetch(`/api/contabilidade/razao?${params.toString()}`, {
          headers: getAuthHeaders()
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          setRazaoData(await res.json());
          return;
        }
      } catch {
        // fallback local
      }
      setRazaoData(
        getRazaoGeralConta(contaRazao, extratoPeriodo, {
          dataInicio: extratoDataInicio,
          dataFim: extratoDataFim
        })
      );
    };
    fetchRazao();
  }, [contaRazao, extratoPeriodo, extratoDataInicio, extratoDataFim, lancamentos]);

  useEffect(() => {
    const fetchExtratoGeral = async () => {
      try {
        const params = new URLSearchParams({
          periodo: extratoPeriodo || 'todos',
          origem: extratoOrigem,
          tipo: extratoTipo
        });
        if (extratoDataInicio) params.set('dataInicio', extratoDataInicio);
        if (extratoDataFim) params.set('dataFim', extratoDataFim);
        if (extratoPesquisa.trim()) params.set('pesquisa', extratoPesquisa.trim());

        const res = await fetch(`/api/contabilidade/extratos-movimentos?${params.toString()}`, {
          headers: getAuthHeaders()
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          setExtratoGeralData(await res.json());
          return;
        }
      } catch {
        // fallback local
      }
      setExtratoGeralData(
        getExtratoMovimentosGeral({
          periodo: extratoPeriodo,
          dataInicio: extratoDataInicio,
          dataFim: extratoDataFim,
          origem: extratoOrigem,
          tipo: extratoTipo,
          pesquisa: extratoPesquisa
        })
      );
    };
    fetchExtratoGeral();
  }, [extratoPeriodo, extratoDataInicio, extratoDataFim, extratoOrigem, extratoTipo, extratoPesquisa, lancamentos]);

  // CSV Download Helper (UTF-8 BOM)
  const exportCsvFile = (filename: string, rows: string[]) => {
    const csv = '\uFEFF' + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Diário Totals
  const totalDebitoVoucher = useMemo(
    () => Number(diarioLinhas.filter(l => l.tipo === 'DEBITO').reduce((s, l) => s + (Number(l.valor) || 0), 0).toFixed(2)),
    [diarioLinhas]
  );
  const totalCreditoVoucher = useMemo(
    () => Number(diarioLinhas.filter(l => l.tipo === 'CREDITO').reduce((s, l) => s + (Number(l.valor) || 0), 0).toFixed(2)),
    [diarioLinhas]
  );
  const diffVoucher = Number((totalDebitoVoucher - totalCreditoVoucher).toFixed(2));
  const isVoucherEquilibrado = totalDebitoVoucher > 0 && Math.abs(diffVoucher) < 0.01;

  const applyDiarioPreset = (preset: 'comissoes' | 'capital' | 'renda' | 'acrescimo') => {
    if (preset === 'comissoes') {
      setDiarioTipo('Bancos_Caixa');
      setDiarioDesc('Comissões e despesas de manutenção bancária do período');
      setDiarioDocRef(`EXT-BCO-${effectivePeriod.slice(0, 3).toUpperCase()}`);
      setDiarioLinhas([
        { id: 'p1', conta_codigo: '6.9', conta_nome: 'GASTOS E PERDAS FINANCEIRAS', tipo: 'DEBITO', valor: 850 },
        { id: 'p2', conta_codigo: '1.2.1', conta_nome: 'DEPOSITOS A ORDEM (BANCOS)', tipo: 'CREDITO', valor: 850 }
      ]);
    } else if (preset === 'capital') {
      setDiarioTipo('Abertura');
      setDiarioDesc('Realização / Reforço de Capital Social pelos sócios');
      setDiarioDocRef('ACTA-CAP-01');
      setDiarioLinhas([
        { id: 'p1', conta_codigo: '1.2.1', conta_nome: 'DEPOSITOS A ORDEM (BANCOS)', tipo: 'DEBITO', valor: 100000 },
        { id: 'p2', conta_codigo: '5.1', conta_nome: 'CAPITAL SOCIAL', tipo: 'CREDITO', valor: 100000 }
      ]);
    } else if (preset === 'renda') {
      setDiarioTipo('Operacoes_Diversas');
      setDiarioDesc('Renda mensal das instalações e escritório');
      setDiarioDocRef(`RND-${effectivePeriod.slice(0, 3).toUpperCase()}`);
      setDiarioLinhas([
        { id: 'p1', conta_codigo: '6.3.2.3.2', conta_nome: 'RENDAS E ALUGUERES', tipo: 'DEBITO', valor: 25000 },
        { id: 'p2', conta_codigo: '4.2.1', conta_nome: 'FORNECEDORES C/C', tipo: 'CREDITO', valor: 25000 }
      ]);
    } else {
      setDiarioTipo('Apuramento_Fecho');
      setDiarioDesc('Juros credores obtidos em depósito a prazo');
      setDiarioDocRef('JUR-01');
      setDiarioLinhas([
        { id: 'p1', conta_codigo: '1.2.1', conta_nome: 'DEPOSITOS A ORDEM (BANCOS)', tipo: 'DEBITO', valor: 1200 },
        { id: 'p2', conta_codigo: '7.8', conta_nome: 'RENDIMENTOS E GANHOS FINANCEIROS', tipo: 'CREDITO', valor: 1200 }
      ]);
    }
  };

  const handleAddLinhaDiario = () => {
    const firstConta = contasMovimento[0];
    setDiarioLinhas(prev => [
      ...prev,
      {
        id: `lin_${Date.now()}_${prev.length}`,
        conta_codigo: firstConta?.codigo || '6.3.2',
        conta_nome: firstConta?.nome || 'FORNECIMENTOS E SERVIÇOS',
        tipo: totalDebitoVoucher > totalCreditoVoucher ? 'CREDITO' : 'DEBITO',
        valor: Math.abs(diffVoucher) > 0 ? Math.abs(diffVoucher) : 0
      }
    ]);
  };

  const handleSubmitDiario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diarioDesc.trim()) {
      showError('Indique o histórico ou descrição do lançamento contabilístico.');
      return;
    }
    if (!isVoucherEquilibrado) {
      showError('Partidas dobradas inválidas: Total Débito tem de ser exatamente igual ao Total Crédito.');
      return;
    }

    const payload = {
      data: diarioDataLanc,
      periodo: effectivePeriod,
      diario: diarioTipo,
      documento_ref: diarioDocRef.trim() || `DOC-${Date.now().toString().slice(-4)}`,
      descricao: diarioDesc.trim(),
      centro_custo: diarioCentroCusto || undefined,
      origem: 'Manual' as const,
      linhas: diarioLinhas
    };

    try {
      const res = await fetch('/api/contabilidade/diario', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (isJson) {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao gravar lançamento.');
      } else {
        const localRes = addLancamentoContabil(payload);
        if (!localRes.ok) throw new Error('erro' in localRes ? localRes.erro : 'Lançamento inválido.');
      }

      showSuccess('Assento contabilístico registado e equilibrado no Diário Geral!');
      setDiarioDesc('');
      setDiarioDocRef('');
      await loadAllAccounting();
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao gravar lançamento no Diário Geral.');
    }
  };

  const handleDeleteDiario = async (id: string) => {
    const ok = await confirmAction({
      title: 'Anular Assento Contabilístico',
      message: 'Deseja remover este lançamento do Diário Geral? O Balancete e o Balanço serão recalculados de imediato.',
      confirmText: 'Eliminar',
      variant: 'danger'
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/contabilidade/diario/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if ((res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao eliminar lançamento.');
      } else {
        const localRes = deleteLancamentoContabil(id);
        if (!localRes.ok) throw new Error(localRes.erro || 'Erro ao eliminar lançamento.');
      }
      showInfo('Assento removido do Diário Geral.');
      await loadAllAccounting();
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Não foi possível eliminar o assento.');
    }
  };

  // Imobilizado Handlers
  const handleSelectImobPreset = (idx: number) => {
    setImobPresetIdx(idx);
    const preset = PRESETS_IMOBILIZADO[idx];
    if (preset) setImobTaxa(String(preset.taxa));
  };

  const handleAddAtivo = async (e: React.FormEvent) => {
    e.preventDefault();
    const preset = PRESETS_IMOBILIZADO[imobPresetIdx] || PRESETS_IMOBILIZADO[0];
    const valorAq = Number(imobValorAq) || 0;
    if (!imobDesc.trim() || valorAq <= 0) {
      showError('Indique a designação do bem e o valor de aquisição.');
      return;
    }

    const payload = {
      descricao: imobDesc.trim(),
      categoria_pgc: preset.conta,
      data_aquisicao: imobDataAq,
      valor_aquisicao: valorAq,
      valor_residual: Number(imobValorRes) || 0,
      taxa_amortizacao_anual: Number(imobTaxa) || preset.taxa,
      amortizacao_acumulada: 0,
      fornecedor: imobFornecedor.trim() || undefined
    };

    try {
      const res = await fetch('/api/contabilidade/ativos', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      if ((res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao registar ativo.');
      } else {
        addAtivoImobilizado(payload);
      }
      showSuccess('Bem registado na ficha do Ativo Imobilizado!');
      setImobDesc('');
      setImobValorAq('');
      setImobValorRes('0');
      setImobFornecedor('');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err.message || 'Erro ao registar ativo imobilizado.');
    }
  };

  const handleContabilizarAmortizacoes = async () => {
    try {
      const res = await fetch('/api/contabilidade/ativos/amortizar', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ periodo: effectivePeriod })
      });
      let result: any;
      if ((res.headers.get('content-type') || '').includes('application/json')) {
        result = await res.json();
        if (!res.ok) throw new Error(result.error || 'Não foi possível contabilizar amortizações.');
      } else {
        result = contabilizarAmortizacoesPeriodo(effectivePeriod);
        if (!result.ok) throw new Error(result.erro || 'Não foi possível contabilizar amortizações.');
      }
      showSuccess(
        `Amortizações contabilizadas (${result.ativosProcessados} bens · ${fmtMzn(result.valorTotalAmortizado)} na conta 6.5 / 3.8).`
      );
      await loadAllAccounting();
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao contabilizar amortizações.');
    }
  };

  const handleDeleteAtivo = async (id: string) => {
    const ok = await confirmAction({
      title: 'Abater / Remover Bem Imobilizado',
      message: 'Confirma a remoção desta ficha do cadastro de imobilizado?',
      confirmText: 'Remover',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/contabilidade/ativos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        deleteAtivoImobilizado(id);
      }
      await loadAllAccounting();
    } catch {
      showError('Erro ao remover bem imobilizado.');
    }
  };

  // Reconciliação Bancária Handlers
  const handleAddExtrato = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(reconValor) || 0;
    if (!reconDesc.trim() || val <= 0) {
      showError('Indique a descrição e o valor do extrato bancário.');
      return;
    }
    const payload = {
      data: reconData,
      periodo: effectivePeriod,
      conta_bancaria: reconContaBanco,
      referencia_bancaria: reconRef.trim() || `REF-${Date.now().toString().slice(-5)}`,
      descricao_extrato: reconDesc.trim(),
      tipo: reconTipo,
      valor: val
    };
    try {
      const res = await fetch('/api/contabilidade/reconciliacao', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      if ((res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao adicionar movimento.');
      } else {
        addMovimentoExtratoBancario(payload);
      }
      showSuccess('Movimento do extrato bancário adicionado para conciliação.');
      setReconDesc('');
      setReconRef('');
      setReconValor('');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err.message || 'Erro ao registar movimento bancário.');
    }
  };

  const handleConciliarExtrato = async (
    id: string,
    opts: { caixaId?: string; gerarLancamentoCaixa?: boolean }
  ) => {
    try {
      const res = await fetch(`/api/contabilidade/reconciliacao/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(opts)
      });
      if ((res.headers.get('content-type') || '').includes('application/json')) {
        if (!res.ok) throw new Error('Erro ao conciliar movimento.');
      } else {
        conciliarMovimentoBancario(id, opts);
      }
      setMatchingExtratoId(null);
      showSuccess(
        opts.gerarLancamentoCaixa
          ? 'Movimento conciliado e lançado automaticamente no Livro de Caixa!'
          : 'Estado de reconciliação atualizado.'
      );
      await loadAllAccounting();
      onFinancialChange?.();
    } catch (err: any) {
      showError(err.message || 'Erro ao conciliar movimento.');
    }
  };

  const handleDeleteExtrato = async (id: string) => {
    try {
      const res = await fetch(`/api/contabilidade/reconciliacao/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        deleteMovimentoExtratoBancario(id);
      }
      await loadAllAccounting();
    } catch {
      showError('Erro ao eliminar movimento do extrato.');
    }
  };

  // Dossier Fiscal & Fecho Handlers
  const handleToggleFechoPeriodo = async () => {
    const nextLocked = !periodLocked;
    const ok = await confirmAction({
      title: nextLocked ? `Fechar Período Contabilístico (${effectivePeriod})` : `Reabrir Período (${effectivePeriod})`,
      message: nextLocked
        ? `Ao fechar "${effectivePeriod}", o sistema bloqueará novas vendas, compras, movimentos de caixa e assentos manuais nesse mês, garantindo integridade para entrega à AT.`
        : `Ao reabrir "${effectivePeriod}", voltará a permitir alterações contabilísticas e fiscais neste mês.`,
      confirmText: nextLocked ? 'Fechar Período' : 'Reabrir Período',
      variant: nextLocked ? 'warning' : 'danger'
    });
    if (!ok) return;

    try {
      const res = await fetch('/api/contabilidade/fecho-periodo', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ periodo: effectivePeriod, fechado: nextLocked })
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        alternarFechoPeriodo(effectivePeriod, nextLocked, company?.email || 'Contabilista');
      }
      showSuccess(
        nextLocked
          ? `Período ${effectivePeriod} fechado e selado para auditoria.`
          : `Período ${effectivePeriod} reaberto com sucesso.`
      );
      await loadAllAccounting();
    } catch {
      showError('Erro ao alterar estado do período contabilístico.');
    }
  };

  const handleUpdateObrigacao = async (obg: ObrigacaoFiscalItem, novoEstado: ObrigacaoFiscalItem['estado']) => {
    const refVal = guiaRefs[obg.id] ?? obg.referencia_guia ?? '';
    const patch = {
      estado: novoEstado,
      referencia_guia: refVal,
      data_entrega: novoEstado === 'Pendente' ? undefined : getCurrentDateFormatted()
    };
    try {
      const res = await fetch(`/api/contabilidade/obrigacoes/${encodeURIComponent(obg.id)}`, {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch)
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        atualizarObrigacaoFiscal(obg.id, patch);
      }
      showSuccess(`Obrigação "${obg.codigo_obrigacao}" atualizada para ${novoEstado}.`);
      await loadAllAccounting();
    } catch {
      showError('Erro ao atualizar obrigação fiscal.');
    }
  };

  const handleAddCentroCusto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ccNome.trim()) {
      showError('Indique o nome do centro de custo.');
      return;
    }
    const payload = {
      codigo: ccCodigo.trim() || `CC-${String(centrosCusto.length + 1).padStart(2, '0')}`,
      nome: ccNome.trim(),
      responsavel: ccResp.trim() || 'Direcção',
      orcamento_mensal: Number(ccOrc) || 0,
      ativo: true
    };
    try {
      const res = await fetch('/api/contabilidade/centros-custo', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        addCentroCusto(payload);
      }
      showSuccess('Centro de custo criado!');
      setCcCodigo('');
      setCcNome('');
      setCcResp('');
      setCcOrc('0');
      await loadAllAccounting();
    } catch {
      showError('Erro ao criar centro de custo.');
    }
  };

  const handleDeleteCentroCusto = async (id: string) => {
    try {
      const res = await fetch(`/api/contabilidade/centros-custo/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        deleteCentroCusto(id);
      }
      await loadAllAccounting();
    } catch {
      showError('Erro ao eliminar centro de custo.');
    }
  };

  // Orçamento Handler
  const handleSalvarOrcamentoLinha = async (linha: any) => {
    const val = Number(orcamentoDraft[linha.rubrica] ?? linha.valor_orcado) || 0;
    const payload = {
      periodo: effectivePeriod,
      rubrica: linha.rubrica,
      rotulo: linha.rotulo,
      tipo: linha.tipo,
      valor_orcado: val
    };
    try {
      const res = await fetch('/api/contabilidade/orcamento', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      if (!(res.headers.get('content-type') || '').includes('application/json')) {
        salvarOrcamentoLinha(payload);
      }
      showSuccess(`Meta orçamental de "${linha.rotulo}" guardada.`);
      await loadAllAccounting();
    } catch {
      showError('Erro ao guardar meta orçamental.');
    }
  };

  // Computed Summaries
  const imobilizadoTotals = useMemo(() => {
    const bruto = ativos.reduce((s, a) => s + a.valor_aquisicao, 0);
    const amort = ativos.reduce((s, a) => s + a.amortizacao_acumulada, 0);
    const liquido = Math.max(0, bruto - amort);
    return { bruto, amort, liquido };
  }, [ativos]);

  const caixaMovsBanco = useMemo(
    () => getCaixa(selectedPeriod).filter(c => c.metodo !== 'Caixa'),
    [selectedPeriod, lancamentos, extratos]
  );

  const reconSummary = useMemo(() => {
    const filtered = extratos.filter(e => e.conta_bancaria === reconContaBanco);
    const saldoBanco = filtered.reduce((s, e) => s + (e.tipo === 'Credito' ? e.valor : -e.valor), 0);
    const saldoLivroCaixaBancos = caixaMovsBanco.reduce(
      (s, c) => s + (c.tipo === 'Entrada' ? c.valor : -c.valor),
      0
    );
    const pendentes = filtered.filter(e => e.estado_reconciliacao === 'Pendente').length;
    return {
      movimentos: filtered,
      saldoBanco: Number(saldoBanco.toFixed(2)),
      saldoLivroCaixaBancos: Number(saldoLivroCaixaBancos.toFixed(2)),
      diferenca: Number((saldoBanco - saldoLivroCaixaBancos).toFixed(2)),
      pendentes
    };
  }, [extratos, reconContaBanco, caixaMovsBanco]);

  const TABS: Array<{ id: AccountingSubTab; label: string; icon: any }> = [
    { id: 'diario', label: 'Diário Geral', icon: BookOpen },
    { id: 'razao', label: 'Razão & Extratos', icon: FileSpreadsheet },
    { id: 'imobilizado', label: 'Imobilizado & Amortizações', icon: Building2 },
    { id: 'reconciliacao', label: 'Reconciliação Bancária', icon: Landmark },
    { id: 'dossier_fiscal', label: 'Dossier Fiscal & Fecho', icon: CalendarCheck },
    { id: 'orcamento', label: 'Orçamento & Rácios', icon: TrendingUp }
  ];

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-blue-900 uppercase tracking-wider text-[11px]">
              Escritório Contabilístico &amp; Gestão Empresarial
            </span>
            <span>·</span>
            <span className="font-mono tabular-nums">{company.nome}</span>
            <span>·</span>
            <span
              className={`font-semibold ${
                periodLocked ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {periodLocked ? `Período Fechado (${effectivePeriod})` : `Período Aberto (${effectivePeriod})`}
            </span>
          </div>
          <h2 className="text-lg font-semibold text-slate-950 tracking-tight">
            Contabilidade Geral PGC-NIRF, Imobilizado, Reconciliação Bancária e Controlo de Gestão
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadAllAccounting}
            disabled={loading}
            className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={handleToggleFechoPeriodo}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              periodLocked
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-slate-900 hover:bg-slate-950 text-white'
            }`}
          >
            {periodLocked ? <Unlock size={14} /> : <Lock size={14} />}
            <span>{periodLocked ? `Reabrir ${effectivePeriod}` : `Fechar ${effectivePeriod}`}</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-900 text-white font-semibold'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100'
              }`}
            >
              <Icon size={14} className="shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. DIÁRIO GERAL & LANÇAMENTOS MANUAIS */}
      {activeSubTab === 'diario' && (
        <div className="space-y-5">
          {periodLocked && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-rose-900">
                <Lock size={16} className="shrink-0 text-rose-700" />
                <span>
                  O período <strong>{effectivePeriod}</strong> está fechado. Reabra o período para lançar ou anular assentos contabilísticos.
                </span>
              </div>
            </div>
          )}

          {/* Multi-Line Journal Voucher Form */}
          <form onSubmit={handleSubmitDiario} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-950">
                  Novo Assento no Diário Geral (Partidas Dobradas PGC)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registe saldos de abertura, despesas bancárias, reforços de capital, rendas ou acréscimos em contas de Movimento.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyDiarioPreset('comissoes')}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap"
                >
                  Modelo: Comissões Bancárias
                </button>
                <button
                  type="button"
                  onClick={() => applyDiarioPreset('capital')}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap"
                >
                  Modelo: Capital Social
                </button>
                <button
                  type="button"
                  onClick={() => applyDiarioPreset('renda')}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap"
                >
                  Modelo: Renda Escritório
                </button>
                <button
                  type="button"
                  onClick={() => applyDiarioPreset('acrescimo')}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap"
                >
                  Modelo: Juros Obtidos
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Data</label>
                <input
                  type="date"
                  value={diarioDataLanc}
                  onChange={e => setDiarioDataLanc(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Diário Auxiliar</label>
                <select
                  value={diarioTipo}
                  onChange={e => setDiarioTipo(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Operacoes_Diversas">Operações Diversas</option>
                  <option value="Abertura">Abertura de Exercício</option>
                  <option value="Bancos_Caixa">Bancos &amp; Caixa</option>
                  <option value="Amortizacoes">Amortizações</option>
                  <option value="Salarios">Folha de Salários</option>
                  <option value="Apuramento_Fecho">Apuramento &amp; Fecho</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Nº Documento</label>
                <input
                  type="text"
                  placeholder="Ex: EXT-001 / ND-12"
                  value={diarioDocRef}
                  onChange={e => setDiarioDocRef(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Centro de Custo</label>
                <select
                  value={diarioCentroCusto}
                  onChange={e => setDiarioCentroCusto(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Sem centro analítico</option>
                  {centrosCusto.map(cc => (
                    <option key={cc.id} value={cc.codigo}>
                      {cc.codigo} — {cc.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Histórico / Descrição (Filtro por Sector)</label>
                <SectorKeywordAutocomplete
                  value={diarioDesc}
                  onChangeText={setDiarioDesc}
                  sector={selectedSector}
                  onChangeSector={setSelectedSector}
                  context="todos"
                  accentColor="blue"
                  required
                  placeholder="Escreva primeiras letras (ex: renda, energia, comissao)..."
                  onSelectSuggestion={sel => {
                    const kw = sel.keyword;
                    if (kw?.contaPgc) {
                      const contaFound = contasMovimento.find(c => c.codigo === kw.contaPgc);
                      if (contaFound) {
                        setDiarioLinhas(prev =>
                          prev.map((lin, idx) =>
                            idx === 0
                              ? { ...lin, conta_codigo: contaFound.codigo, conta_nome: contaFound.nome }
                              : lin
                          )
                        );
                      }
                    }
                  }}
                />
              </div>
            </div>

            {/* Linhas do Lançamento */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-2.5">Conta PGC (Movimento)</th>
                    <th className="p-2.5 w-32">Natureza</th>
                    <th className="p-2.5 w-44">Terceiro / Observação</th>
                    <th className="p-2.5 w-40 text-right">Valor (MZN)</th>
                    <th className="p-2.5 w-14 text-center">Rem.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {diarioLinhas.map((lin, idx) => (
                    <tr key={lin.id}>
                      <td className="p-2">
                        <select
                          value={lin.conta_codigo}
                          onChange={e => {
                            const cod = e.target.value;
                            const found = contasMovimento.find(c => c.codigo === cod);
                            setDiarioLinhas(prev =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, conta_codigo: cod, conta_nome: found?.nome || cod }
                                  : item
                              )
                            );
                          }}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-mono"
                        >
                          {contasMovimento.map(c => (
                            <option key={c.codigo} value={c.codigo}>
                              {c.codigo} — {c.nome}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <select
                          value={lin.tipo}
                          onChange={e =>
                            setDiarioLinhas(prev =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, tipo: e.target.value as 'DEBITO' | 'CREDITO' } : item
                              )
                            )
                          }
                          className={`w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-semibold ${
                            lin.tipo === 'DEBITO' ? 'text-blue-900 bg-blue-50/40' : 'text-indigo-900 bg-indigo-50/40'
                          }`}
                        >
                          <option value="DEBITO">Débito (D)</option>
                          <option value="CREDITO">Crédito (C)</option>
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          placeholder="Opcional..."
                          value={lin.terceiro_nome || ''}
                          onChange={e =>
                            setDiarioLinhas(prev =>
                              prev.map((item, i) => (i === idx ? { ...item, terceiro_nome: e.target.value } : item))
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={lin.valor}
                          onChange={e =>
                            setDiarioLinhas(prev =>
                              prev.map((item, i) => (i === idx ? { ...item, valor: Number(e.target.value) || 0 } : item))
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-right font-mono tabular-nums"
                        />
                      </td>
                      <td className="p-2 text-center">
                        {diarioLinhas.length > 2 && (
                          <button
                            type="button"
                            onClick={() => setDiarioLinhas(prev => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                            title="Remover linha"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={handleAddLinhaDiario}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus size={14} />
                  <span>Adicionar Linha</span>
                </button>
                <span className="text-slate-600">
                  Total Débito: <strong className="font-mono tabular-nums text-slate-900">{fmtMzn(totalDebitoVoucher)}</strong>
                </span>
                <span className="text-slate-600">
                  Total Crédito: <strong className="font-mono tabular-nums text-slate-900">{fmtMzn(totalCreditoVoucher)}</strong>
                </span>
                <span
                  className={`font-semibold inline-flex items-center gap-1 ${
                    isVoucherEquilibrado ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {isVoucherEquilibrado ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  {isVoucherEquilibrado ? 'Equilibrado (D = C)' : `Diferença: ${fmtMzn(diffVoucher)}`}
                </span>
              </div>

              <button
                type="submit"
                disabled={periodLocked || !isVoucherEquilibrado}
                className="px-4 py-2 bg-blue-900 hover:bg-blue-950 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Scale size={14} />
                <span>Lançar no Diário Geral</span>
              </button>
            </div>
          </form>

          {/* Listagem de Lançamentos */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-950">
                  Registo Cronológico de Lançamentos Contabilísticos ({lancamentos.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Assentos integrados automaticamente no Balancete, Razão Geral, Balanço e Demonstração de Resultados.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const rows = ['Numero;Data;Periodo;Diario;Documento;Descricao;Conta;Tipo;Valor_MZN'];
                  lancamentos.forEach(l => {
                    l.linhas.forEach(lin => {
                      rows.push(
                        `"${l.numero_lancamento}";"${l.data}";"${l.periodo}";"${l.diario}";"${l.documento_ref}";"${l.descricao.replace(/"/g, '""')}";"${lin.conta_codigo} - ${lin.conta_nome}";"${lin.tipo}";${lin.valor.toFixed(2)}`
                      );
                    });
                  });
                  exportCsvFile(`diario_geral_${effectivePeriod.replace(/\s+/g, '_')}.csv`, rows);
                }}
                className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download size={14} />
                <span>Exportar Diário CSV</span>
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Nº Lançamento</th>
                    <th className="p-3">Data / Período</th>
                    <th className="p-3">Diário / Doc.</th>
                    <th className="p-3">Descrição &amp; Contas PGC</th>
                    <th className="p-3 text-right">Débito</th>
                    <th className="p-3 text-right">Crédito</th>
                    <th className="p-3 text-center">Acção</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {lancamentos.map(lanc => (
                    <tr key={lanc.id} className="hover:bg-slate-50/70 align-top">
                      <td className="p-3 font-mono font-semibold text-blue-900 whitespace-nowrap">
                        {lanc.numero_lancamento}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className="font-mono text-slate-800 block">{lanc.data}</span>
                        <span className="text-[11px] text-slate-500">{lanc.periodo}</span>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className="font-medium text-slate-800 block">{lanc.diario.replace('_', ' ')}</span>
                        <span className="text-[11px] font-mono text-slate-500">{lanc.documento_ref}</span>
                      </td>
                      <td className="p-3 space-y-1.5">
                        <p className="font-medium text-slate-900">{lanc.descricao}</p>
                        <div className="text-[11px] font-mono space-y-0.5 text-slate-600">
                          {lanc.linhas.map(lin => (
                            <div key={lin.id} className="flex justify-between gap-4">
                              <span>
                                <strong className={lin.tipo === 'DEBITO' ? 'text-blue-900' : 'text-indigo-900'}>
                                  {lin.tipo === 'DEBITO' ? 'D' : 'C'}
                                </strong>{' '}
                                {lin.conta_codigo} {lin.conta_nome}
                              </span>
                              <span className="tabular-nums">{fmtMzn(lin.valor)}</span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {fmtMzn(lanc.total_debito)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {fmtMzn(lanc.total_credito)}
                      </td>
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteDiario(lanc.id)}
                          disabled={periodLocked}
                          className="p-1.5 text-slate-400 hover:text-rose-700 disabled:opacity-40 cursor-pointer"
                          title="Eliminar lançamento"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {lancamentos.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400 text-xs">
                        Nenhum assento manual ou de amortização lançado para o período selecionado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. EXTRATOS DE CONTAS & MOVIMENTOS (COM ESCOLHA DE PERÍODO) */}
      {activeSubTab === 'razao' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {/* Sub-switch & Period Controls */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-950">
                Extratos de Contas (Razão PGC) e Movimentos Consolidados
              </h3>
              <p className="text-xs text-slate-500">
                Consulte o extrato cronológico de qualquer conta PGC ou de todos os movimentos empresariais por período ou intervalo de datas.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex border border-slate-200 rounded-lg p-1 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setExtratoViewMode('conta')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    extratoViewMode === 'conta' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Extrato por Conta PGC
                </button>
                <button
                  type="button"
                  onClick={() => setExtratoViewMode('movimentos')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    extratoViewMode === 'movimentos' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Extrato Geral de Movimentos
                </button>
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={14} />
                <span>Imprimir</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (extratoViewMode === 'conta') {
                    const rows = ['Data;Documento;Origem;Descricao;Debito_MZN;Credito_MZN;Saldo_Acumulado_MZN'];
                    (razaoData?.movimentos || []).forEach(m => {
                      rows.push(
                        `"${m.data}";"${m.documento}";"${m.origem}";"${m.descricao.replace(/"/g, '""')}";${m.debito.toFixed(2)};${m.credito.toFixed(2)};${m.saldo_acumulado.toFixed(2)}`
                      );
                    });
                    exportCsvFile(`extrato_conta_${contaRazao}_${extratoPeriodo.replace(/\s+/g, '_')}.csv`, rows);
                  } else {
                    const rows = ['Data;Documento;Entidade;Origem;Conta_PGC;Descricao;Entrada_Debito_MZN;Saida_Credito_MZN;Saldo_Acumulado_MZN'];
                    (extratoGeralData?.movimentos || []).forEach(m => {
                      rows.push(
                        `"${m.data}";"${m.documento}";"${m.entidade.replace(/"/g, '""')}";"${m.origem}";"${m.conta_pgc}";"${m.descricao.replace(/"/g, '""')}";${m.valor_entrada.toFixed(2)};${m.valor_saida.toFixed(2)};${m.saldo_acumulado.toFixed(2)}`
                      );
                    });
                    exportCsvFile(`extrato_movimentos_${extratoPeriodo.replace(/\s+/g, '_')}.csv`, rows);
                  }
                }}
                className="px-3 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={14} />
                <span>Exportar CSV</span>
              </button>
            </div>
          </div>

          {/* Filter Grid: Periodo + Date Range + Account / Origin */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Período Contabilístico</label>
              <select
                value={extratoDataInicio || extratoDataFim ? 'todos' : extratoPeriodo}
                disabled={Boolean(extratoDataInicio || extratoDataFim)}
                onChange={e => setExtratoPeriodo(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="todos">Todos os Períodos</option>
                {periodosDisponiveis.map(p => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Data Inicial</label>
              <input
                type="date"
                value={extratoDataInicio}
                onChange={e => setExtratoDataInicio(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Data Final</label>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={extratoDataFim}
                  onChange={e => setExtratoDataFim(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                />
                {(extratoDataInicio || extratoDataFim) && (
                  <button
                    type="button"
                    onClick={() => {
                      setExtratoDataInicio('');
                      setExtratoDataFim('');
                    }}
                    className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-950 border border-slate-200 rounded-lg bg-white cursor-pointer"
                    title="Limpar datas"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {extratoViewMode === 'conta' ? (
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Conta PGC para Extrato</label>
                <select
                  value={contaRazao}
                  onChange={e => setContaRazao(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                >
                  {PLANO_CONTAS_PGC_MOZAMBIQUE.filter(c => c.nivel !== 'Integradora' || ['1.2', '6.3'].includes(c.codigo)).map(c => (
                    <option key={c.codigo} value={c.codigo}>
                      {c.codigo} — {c.nome} ({c.natureza})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Módulo de Origem</label>
                  <select
                    value={extratoOrigem}
                    onChange={e => setExtratoOrigem(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Todas">Todas as Origens</option>
                    <option value="Livro de Caixa">Livro de Caixa</option>
                    <option value="Facturação">Facturação / Vendas</option>
                    <option value="Compras">Compras / Fornecedores</option>
                    <option value="Diário Geral">Diário Geral PGC</option>
                    <option value="Folha Salarial">Folha Salarial</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Natureza</label>
                  <select
                    value={extratoTipo}
                    onChange={e => setExtratoTipo(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Todos">Entradas &amp; Saídas</option>
                    <option value="Entrada_Debito">Apenas Entradas / Débitos</option>
                    <option value="Saida_Credito">Apenas Saídas / Créditos</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pesquisar Movimento</label>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 text-slate-400" size={14} />
                    <input
                      type="text"
                      placeholder="Doc, entidade, conta..."
                      value={extratoPesquisa}
                      onChange={e => setExtratoPesquisa(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Summary KPI Bar */}
          {extratoViewMode === 'conta' ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
                <span className="text-[11px] text-slate-500 block">Saldo Anterior (Transportado)</span>
                <span className="font-mono tabular-nums font-bold text-slate-800 text-sm">
                  {fmtMzn(razaoData?.saldoAnterior || 0)}
                </span>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
                <span className="text-[11px] text-slate-500 block">Total Débitos no Período</span>
                <span className="font-mono tabular-nums font-bold text-blue-900 text-sm">
                  {fmtMzn(razaoData?.totalDebito || 0)}
                </span>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
                <span className="text-[11px] text-slate-500 block">Total Créditos no Período</span>
                <span className="font-mono tabular-nums font-bold text-indigo-900 text-sm">
                  {fmtMzn(razaoData?.totalCredito || 0)}
                </span>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-900 text-white">
                <span className="text-[11px] text-slate-300 block">Saldo Final ({razaoData?.natureza || 'Devedora'})</span>
                <span className="font-mono tabular-nums font-bold text-base">
                  {fmtMzn(razaoData?.saldoFinal || 0)}
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
                <span className="text-[11px] text-slate-500 block">Saldo Anterior</span>
                <span className="font-mono tabular-nums font-bold text-slate-800 text-sm">
                  {fmtMzn(extratoGeralData?.saldoAnterior || 0)}
                </span>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
                <span className="text-[11px] text-slate-500 block">Total Entradas / Débitos</span>
                <span className="font-mono tabular-nums font-bold text-emerald-800 text-sm">
                  +{fmtMzn(extratoGeralData?.totalEntradas || 0)}
                </span>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
                <span className="text-[11px] text-slate-500 block">Total Saídas / Créditos</span>
                <span className="font-mono tabular-nums font-bold text-rose-700 text-sm">
                  -{fmtMzn(extratoGeralData?.totalSaidas || 0)}
                </span>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-900 text-white">
                <span className="text-[11px] text-slate-300 block">Saldo Líquido do Extrato</span>
                <span className="font-mono tabular-nums font-bold text-base">
                  {fmtMzn(extratoGeralData?.saldoFinal || 0)}
                </span>
              </div>
            </div>
          )}

          {/* Statement Table */}
          {extratoViewMode === 'conta' ? (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Data</th>
                    <th className="p-3">Documento</th>
                    <th className="p-3">Módulo Origem</th>
                    <th className="p-3">Descrição do Movimento</th>
                    <th className="p-3 text-right">Débito</th>
                    <th className="p-3 text-right">Crédito</th>
                    <th className="p-3 text-right">Saldo Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(razaoData?.saldoAnterior || 0) !== 0 && (
                    <tr className="bg-slate-50/80 font-semibold text-slate-700">
                      <td className="p-3 font-mono">{extratoDataInicio || '—'}</td>
                      <td className="p-3 font-mono">SALDO-ANT</td>
                      <td className="p-3">Transporte</td>
                      <td className="p-3">Saldo transportado de movimentos anteriores</td>
                      <td className="p-3 text-right">—</td>
                      <td className="p-3 text-right">—</td>
                      <td className="p-3 text-right font-mono tabular-nums">{fmtMzn(razaoData?.saldoAnterior || 0)}</td>
                    </tr>
                  )}
                  {(razaoData?.movimentos || []).map(mov => (
                    <tr key={mov.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">{mov.data}</td>
                      <td className="p-3 font-mono font-semibold text-slate-800 whitespace-nowrap">{mov.documento}</td>
                      <td className="p-3 text-slate-600 whitespace-nowrap">{mov.origem}</td>
                      <td className="p-3 text-slate-900">{mov.descricao}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-blue-900">
                        {mov.debito > 0 ? fmtMzn(mov.debito) : '—'}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums text-indigo-900">
                        {mov.credito > 0 ? fmtMzn(mov.credito) : '—'}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-950">
                        {fmtMzn(mov.saldo_acumulado)}
                      </td>
                    </tr>
                  ))}
                  {(razaoData?.movimentos || []).length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400 text-xs">
                        Sem movimentos contabilísticos nesta conta PGC durante o período selecionado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Data</th>
                    <th className="p-3">Documento</th>
                    <th className="p-3">Origem / Conta</th>
                    <th className="p-3">Entidade / Terceiro</th>
                    <th className="p-3">Descrição</th>
                    <th className="p-3 text-right">Entrada / Débito</th>
                    <th className="p-3 text-right">Saída / Crédito</th>
                    <th className="p-3 text-right">Saldo Acumulado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(extratoGeralData?.saldoAnterior || 0) !== 0 && (
                    <tr className="bg-slate-50/80 font-semibold text-slate-700">
                      <td className="p-3 font-mono">{extratoDataInicio || '—'}</td>
                      <td className="p-3 font-mono">SALDO-ANT</td>
                      <td className="p-3">Transporte</td>
                      <td className="p-3">—</td>
                      <td className="p-3">Saldo transportado de movimentos anteriores</td>
                      <td className="p-3 text-right">—</td>
                      <td className="p-3 text-right">—</td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        {fmtMzn(extratoGeralData?.saldoAnterior || 0)}
                      </td>
                    </tr>
                  )}
                  {(extratoGeralData?.movimentos || []).map(mov => (
                    <tr key={mov.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">{mov.data}</td>
                      <td className="p-3 font-mono font-semibold text-slate-800 whitespace-nowrap">{mov.documento}</td>
                      <td className="p-3 whitespace-nowrap">
                        <span className="font-medium text-slate-800 block">{mov.origem}</span>
                        <span className="text-[11px] font-mono text-slate-500">Conta {mov.conta_pgc}</span>
                      </td>
                      <td className="p-3 text-slate-700">{mov.entidade}</td>
                      <td className="p-3 text-slate-900">{mov.descricao}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-emerald-800 font-medium">
                        {mov.valor_entrada > 0 ? `+${fmtMzn(mov.valor_entrada)}` : '—'}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums text-rose-700 font-medium">
                        {mov.valor_saida > 0 ? `-${fmtMzn(mov.valor_saida)}` : '—'}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-950">
                        {fmtMzn(mov.saldo_acumulado)}
                      </td>
                    </tr>
                  ))}
                  {(extratoGeralData?.movimentos || []).length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400 text-xs">
                        Nenhum movimento encontrado para os critérios e período selecionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 3. IMOBILIZADO & AMORTIZAÇÕES */}
      {activeSubTab === 'imobilizado' && (
        <div className="space-y-5">
          {/* KPIs */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Valor Bruto de Aquisição (Classe 3)</span>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-950">{fmtMzn(imobilizadoTotals.bruto)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Amortizações Acumuladas (3.8)</span>
              <p className="text-xl font-bold font-mono tabular-nums text-rose-700">{fmtMzn(imobilizadoTotals.amort)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500">Valor Líquido Contabilístico</span>
                <p className="text-xl font-bold font-mono tabular-nums text-blue-900">{fmtMzn(imobilizadoTotals.liquido)}</p>
              </div>
              <button
                type="button"
                onClick={handleContabilizarAmortizacoes}
                disabled={periodLocked || ativos.length === 0}
                className="px-3.5 py-2 bg-blue-900 hover:bg-blue-950 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Calculator size={14} />
                <span>Amortizar {effectivePeriod}</span>
              </button>
            </div>
          </div>

          {/* Cadastro de Bem */}
          <form onSubmit={handleAddAtivo} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-950">
                Registar Bem do Ativo Imobilizado (Taxas Oficiais Decreto nº 28/2014)
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Categoria Fiscal (PGC)</label>
                <select
                  value={imobPresetIdx}
                  onChange={e => handleSelectImobPreset(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  {PRESETS_IMOBILIZADO.map((p, i) => (
                    <option key={p.conta} value={i}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Designação do Bem (Filtro por Sector)</label>
                <SectorKeywordAutocomplete
                  value={imobDesc}
                  onChangeText={setImobDesc}
                  sector={selectedSector}
                  onChangeSector={setSelectedSector}
                  context="imobilizado"
                  accentColor="slate"
                  required
                  placeholder="Ex: Computadores, terminal POS, mobiliário..."
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Data Aquisição</label>
                <input
                  type="date"
                  value={imobDataAq}
                  onChange={e => setImobDataAq(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Taxa Anual (%)</label>
                <input
                  type="number"
                  step="0.01"
                  value={imobTaxa}
                  onChange={e => setImobTaxa(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono text-right"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Valor Aquisição (MZN)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="0.00"
                  value={imobValorAq}
                  onChange={e => setImobValorAq(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono text-right"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Valor Residual (MZN)</label>
                <input
                  type="number"
                  step="0.01"
                  value={imobValorRes}
                  onChange={e => setImobValorRes(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono text-right"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Fornecedor (Opcional)</label>
                <input
                  type="text"
                  placeholder="Nome do fornecedor"
                  value={imobFornecedor}
                  onChange={e => setImobFornecedor(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div className="lg:col-span-2 flex items-end justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus size={14} />
                  <span>Adicionar ao Imobilizado</span>
                </button>
              </div>
            </div>
          </form>

          {/* Tabela de Ativos */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Código / Conta</th>
                    <th className="p-3">Designação do Bem</th>
                    <th className="p-3">Aquisição</th>
                    <th className="p-3 text-right">Taxa Anual</th>
                    <th className="p-3 text-right">Valor Bruto</th>
                    <th className="p-3 text-right">Amort. Acum.</th>
                    <th className="p-3 text-right">Valor Líquido</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3 text-center">Acção</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {ativos.map(a => {
                    const vLiq = Math.max(0, a.valor_aquisicao - a.amortizacao_acumulada);
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="p-3 font-mono">
                          <span className="font-semibold text-blue-900 block">{a.codigo}</span>
                          <span className="text-[11px] text-slate-500">Conta {a.categoria_pgc}</span>
                        </td>
                        <td className="p-3 font-medium text-slate-900">
                          {a.descricao}
                          {a.fornecedor && <span className="block text-[11px] text-slate-500">{a.fornecedor}</span>}
                        </td>
                        <td className="p-3 font-mono text-slate-600">{a.data_aquisicao}</td>
                        <td className="p-3 text-right font-mono tabular-nums">{a.taxa_amortizacao_anual}%</td>
                        <td className="p-3 text-right font-mono tabular-nums">{fmtMzn(a.valor_aquisicao)}</td>
                        <td className="p-3 text-right font-mono tabular-nums text-rose-700">
                          {fmtMzn(a.amortizacao_acumulada)}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-950">
                          {fmtMzn(vLiq)}
                        </td>
                        <td className="p-3 text-xs">
                          <span className={a.estado === 'Ativo' ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                            {a.estado.replace('_', ' ')}
                          </span>
                          {a.ultimo_periodo_amortizado && (
                            <span className="block text-[10px] text-slate-400">
                              Últ: {a.ultimo_periodo_amortizado}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteAtivo(a.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-700 cursor-pointer"
                            title="Remover bem"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {ativos.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 text-xs">
                        Nenhum bem registado no ativo imobilizado. Registe equipamentos, viaturas ou mobiliário acima.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. RECONCILIAÇÃO BANCÁRIA */}
      {activeSubTab === 'reconciliacao' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Saldo Extrato ({reconContaBanco})</span>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-950">{fmtMzn(reconSummary.saldoBanco)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Saldo Livro de Caixa (Bancos/Carteiras)</span>
              <p className="text-xl font-bold font-mono tabular-nums text-blue-900">
                {fmtMzn(reconSummary.saldoLivroCaixaBancos)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">
                Divergência Bancária ({reconSummary.pendentes} pendentes)
              </span>
              <p
                className={`text-xl font-bold font-mono tabular-nums ${
                  Math.abs(reconSummary.diferenca) < 0.05 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {fmtMzn(reconSummary.diferenca)}
              </p>
            </div>
          </div>

          <form onSubmit={handleAddExtrato} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-950">
                Importar / Registar Movimento do Extrato Bancário
              </h3>
              <select
                value={reconContaBanco}
                onChange={e => setReconContaBanco(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 font-medium"
              >
                {CONTAS_BANCARIAS_OPCOES.map(opt => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Data</label>
                <input
                  type="date"
                  value={reconData}
                  onChange={e => setReconData(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Ref. Extrato</label>
                <input
                  type="text"
                  placeholder="Ex: TRF-9981"
                  value={reconRef}
                  onChange={e => setReconRef(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Descrição no Extrato (Sugestões por Sector)</label>
                <SectorKeywordAutocomplete
                  value={reconDesc}
                  onChangeText={setReconDesc}
                  sector={selectedSector}
                  onChangeSector={setSelectedSector}
                  context="caixa"
                  accentColor="blue"
                  required
                  placeholder="Ex: Comissão bancária, pagamento renda, energia..."
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Movimento</label>
                <select
                  value={reconTipo}
                  onChange={e => setReconTipo(e.target.value as 'Credito' | 'Debito')}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Credito">Crédito (+ Entrada)</option>
                  <option value="Debito">Débito (- Saída)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Valor (MZN)</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={reconValor}
                    onChange={e => setReconValor(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono text-right"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Registar
                  </button>
                </div>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Data</th>
                    <th className="p-3">Referência</th>
                    <th className="p-3">Descrição do Extrato</th>
                    <th className="p-3 text-right">Valor</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3 text-right">Acções de Conciliação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {reconSummary.movimentos.map(m => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap">{m.data}</td>
                      <td className="p-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {m.referencia_bancaria}
                      </td>
                      <td className="p-3 text-slate-900">{m.descricao_extrato}</td>
                      <td
                        className={`p-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          m.tipo === 'Credito' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {m.tipo === 'Credito' ? '+' : '-'}
                        {fmtMzn(m.valor)}
                      </td>
                      <td className="p-3">
                        <span
                          className={`text-xs font-semibold ${
                            m.estado_reconciliacao === 'Conciliado' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {m.estado_reconciliacao}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {m.estado_reconciliacao === 'Pendente' ? (
                            <>
                              {matchingExtratoId === m.id ? (
                                <select
                                  onChange={e => {
                                    if (e.target.value) handleConciliarExtrato(m.id, { caixaId: e.target.value });
                                  }}
                                  defaultValue=""
                                  className="px-2 py-1 text-[11px] border border-slate-200 rounded bg-white max-w-[200px]"
                                >
                                  <option value="">Selecionar registo de Caixa...</option>
                                  {caixaMovsBanco.map(cx => (
                                    <option key={cx.id} value={cx.id}>
                                      {cx.data} · {cx.descricao.slice(0, 28)} ({fmtMzn(cx.valor)})
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setMatchingExtratoId(m.id)}
                                  className="px-2.5 py-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap"
                                >
                                  Cruzar c/ Caixa
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleConciliarExtrato(m.id, { gerarLancamentoCaixa: true })}
                                className="px-2.5 py-1 bg-blue-900 hover:bg-blue-950 text-white rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap"
                              >
                                Conciliar &amp; Gerar Caixa
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleConciliarExtrato(m.id, {})}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap"
                            >
                              Reabrir
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteExtrato(m.id)}
                            className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                            title="Remover movimento"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {reconSummary.movimentos.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400 text-xs">
                        Sem movimentos importados para esta conta bancária no período.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. DOSSIER FISCAL, OBRIGAÇÕES & CENTROS DE CUSTO */}
      {activeSubTab === 'dossier_fiscal' && (
        <div className="space-y-5">
          {/* Obrigações Fiscais e Parafiscais */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-950">
                  Calendário Fiscal &amp; Obrigações Declarativas ({effectivePeriod})
                </h3>
                <p className="text-xs text-slate-500">
                  Controlo do escritório contabilístico para entrega de guias ao INSS (SISSMO) e Autoridade Tributária (M/19, IVA, ISPC, IRPC).
                </p>
              </div>
              <span className="text-xs font-mono text-slate-600">
                {obrigacoes.filter(o => o.estado === 'Paga').length} / {obrigacoes.length} Liquidadas
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Obrigação Fiscal</th>
                    <th className="p-3">Entidade &amp; Prazo Legal</th>
                    <th className="p-3 text-right">Valor Apurado</th>
                    <th className="p-3">Nº Guia / Recibo</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3 text-right">Atualizar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {obrigacoes.map(obg => (
                    <tr key={obg.id} className="hover:bg-slate-50/70">
                      <td className="p-3">
                        <span className="font-semibold text-slate-900 block">{obg.titulo}</span>
                        <span className="text-[11px] font-mono text-slate-500">{obg.codigo_obrigacao}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-slate-800 block">{obg.entidade}</span>
                        <span className="text-[11px] text-slate-500">{obg.data_limite}</span>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-950">
                        {fmtMzn(obg.valor_apurado)}
                      </td>
                      <td className="p-3">
                        <input
                          type="text"
                          placeholder="Ref. guia AT/INSS"
                          value={guiaRefs[obg.id] ?? obg.referencia_guia ?? ''}
                          onChange={e => setGuiaRefs(prev => ({ ...prev, [obg.id]: e.target.value }))}
                          className="w-36 px-2.5 py-1 text-xs border border-slate-200 rounded-md bg-white font-mono"
                        />
                      </td>
                      <td className="p-3">
                        <span
                          className={`font-semibold text-xs ${
                            obg.estado === 'Paga'
                              ? 'text-emerald-700'
                              : obg.estado === 'Submetida'
                              ? 'text-blue-900'
                              : 'text-amber-700'
                          }`}
                        >
                          {obg.estado}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateObrigacao(obg, 'Submetida')}
                            className="px-2.5 py-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            Submetida
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateObrigacao(obg, 'Paga')}
                            className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Check size={12} />
                            <span>Paga</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Centros de Custo */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-950">
                Centros de Custo &amp; Contabilidade Analítica
              </h3>
              <p className="text-xs text-slate-500">
                Estruture departamentos, filiais ou projectos para imputação de lançamentos no Diário Geral.
              </p>
            </div>

            <form onSubmit={handleAddCentroCusto} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                placeholder="Código (ex: CC-04)"
                value={ccCodigo}
                onChange={e => setCcCodigo(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
              />
              <input
                type="text"
                required
                placeholder="Nome do Centro / Filial"
                value={ccNome}
                onChange={e => setCcNome(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white lg:col-span-2"
              />
              <input
                type="text"
                placeholder="Responsável"
                value={ccResp}
                onChange={e => setCcResp(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  placeholder="Orçamento MT"
                  value={ccOrc}
                  onChange={e => setCcOrc(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono text-right"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Adicionar
                </button>
              </div>
            </form>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Código</th>
                    <th className="p-3">Centro de Custo</th>
                    <th className="p-3">Responsável</th>
                    <th className="p-3 text-right">Teto Mensal (MZN)</th>
                    <th className="p-3 text-center">Acção</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {centrosCusto.map(cc => (
                    <tr key={cc.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-semibold text-blue-900">{cc.codigo}</td>
                      <td className="p-3 font-medium text-slate-900">{cc.nome}</td>
                      <td className="p-3 text-slate-600">{cc.responsavel || '—'}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{fmtMzn(cc.orcamento_mensal || 0)}</td>
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteCentroCusto(cc.id)}
                          className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                          title="Eliminar centro"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. ORÇAMENTO EMPRESARIAL & RÁCIOS DE GESTÃO */}
      {activeSubTab === 'orcamento' && (
        <div className="space-y-5">
          {/* Rácios Económico-Financeiros */}
          {indicadores && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="pb-3 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-950">
                    Painel de Rácios Económico-Financeiros de Gestão
                  </h3>
                  <p className="text-xs text-slate-500">
                    Indicadores calculados em tempo real a partir do Balanço Patrimonial e Demonstração de Resultados PGC.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">{effectivePeriod}</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                <div className="p-3.5 bg-slate-50 rounded-lg space-y-1">
                  <span className="text-[11px] text-slate-500 block">Liquidez Geral</span>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-950">
                    {indicadores.liquidezGeral.toFixed(2)}x
                  </p>
                  <span className="text-[11px] text-slate-500">Ideal ≥ 1.20x</span>
                </div>
                <div className="p-3.5 bg-slate-50 rounded-lg space-y-1">
                  <span className="text-[11px] text-slate-500 block">Margem Bruta</span>
                  <p className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                    {indicadores.margemBrutaPct.toFixed(1)}%
                  </p>
                  <span className="text-[11px] text-slate-500">Margem / Vendas</span>
                </div>
                <div className="p-3.5 bg-slate-50 rounded-lg space-y-1">
                  <span className="text-[11px] text-slate-500 block">Margem Operacional (EBIT)</span>
                  <p className="text-lg font-bold font-mono tabular-nums text-blue-900">
                    {indicadores.margemOperacionalPct.toFixed(1)}%
                  </p>
                  <span className="text-[11px] text-slate-500">Eficiência operacional</span>
                </div>
                <div className="p-3.5 bg-slate-50 rounded-lg space-y-1">
                  <span className="text-[11px] text-slate-500 block">Autonomia Financeira</span>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-950">
                    {indicadores.autonomiaFinanceiraPct.toFixed(1)}%
                  </p>
                  <span className="text-[11px] text-slate-500">Endividamento: {indicadores.endividamentoPct.toFixed(1)}%</span>
                </div>
                <div className="p-3.5 bg-slate-50 rounded-lg space-y-1">
                  <span className="text-[11px] text-slate-500 block">Ponto Crítico de Vendas</span>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-950">
                    {fmtMzn(indicadores.pontoCriticoVendas)}
                  </p>
                  <span className="text-[11px] text-slate-500">
                    PMR: {indicadores.prazoMedioRecebimentoDias}d · PMP: {indicadores.prazoMedioPagamentoDias}d
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Comparativo Orçado vs Realizado */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-950">
                Orçamento Empresarial — Controlo Orçado vs Realizado ({effectivePeriod})
              </h3>
              <p className="text-xs text-slate-500">
                Defina o orçamento mensal por rubrica PGC e compare instantaneamente com os valores realizados na contabilidade.
              </p>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Rubrica Orçamental PGC</th>
                    <th className="p-3">Natureza</th>
                    <th className="p-3 text-right">Orçado (MZN)</th>
                    <th className="p-3 text-right">Realizado (MZN)</th>
                    <th className="p-3 text-right">Desvio (MZN / %)</th>
                    <th className="p-3 text-right">Gravar Meta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {orcamentoLinhas.map(lin => (
                    <tr key={lin.rubrica} className="hover:bg-slate-50/70">
                      <td className="p-3 font-medium text-slate-900">{lin.rotulo}</td>
                      <td className="p-3 text-slate-600">{lin.tipo}</td>
                      <td className="p-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={orcamentoDraft[lin.rubrica] ?? String(lin.valor_orcado || 0)}
                          onChange={e =>
                            setOrcamentoDraft(prev => ({ ...prev, [lin.rubrica]: e.target.value }))
                          }
                          className="w-36 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white font-mono text-right tabular-nums"
                        />
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {fmtMzn(lin.valor_realizado)}
                      </td>
                      <td
                        className={`p-3 text-right font-mono tabular-nums font-semibold ${
                          lin.favoravel ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {lin.desvio_valor >= 0 ? '+' : ''}
                        {fmtMzn(lin.desvio_valor)} ({lin.desvio_percentual}%)
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleSalvarOrcamentoLinha(lin)}
                          className="px-3 py-1.5 bg-blue-900 hover:bg-blue-950 text-white rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap"
                        >
                          Guardar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AccountingOfficeHub;
