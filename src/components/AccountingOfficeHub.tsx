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
  Search,
  LayoutGrid,
  FolderUp,
  Smartphone,
  Upload,
  FileText,
  ArrowRightLeft,
  Eye,
  Send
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
import { getAuthHeaders, syncActiveFirebaseToken, isFounderUser } from '../lib/authSession';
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
  | 'cockpit'
  | 'documentos'
  | 'avencas'
  | 'diario'
  | 'razao'
  | 'imobilizado'
  | 'reconciliacao'
  | 'dossier_fiscal'
  | 'orcamento';

interface CockpitClienteResumo {
  companyId: string;
  nome: string;
  nuit: string;
  plano: string;
  regimeFiscal: string;
  employeesCount: number;
  periodoFechado: boolean;
  lancamentosCount: number;
  extratosPendentes: number;
  docsPendentes: number;
  docsTotal: number;
  obrigacoesConcluidas: number;
  obrigacoesTotal: number;
  avenca: {
    pacoteNome: string;
    valorMensalMzn: number;
    msisdnCobranca: string;
    metodoPreferido: string;
    tecnicoResponsavel: string;
    revisorOcam: string;
    ultimoMesPago: string;
    pagoNoPeriodo: boolean;
  };
}

interface ClientDocumentItem {
  id: string;
  companyId: string;
  periodo: string;
  titulo: string;
  categoria: 'Fatura_Compra' | 'Recibo_Despesa' | 'Extrato_Bancario' | 'Guia_AT_INSS' | 'Contrato' | 'Outro';
  valorMzn: number;
  fornecedor: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  hasAttachment?: boolean;
  fileDataUrl?: string;
  status: 'PENDENTE' | 'EM_REVISAO' | 'CONTABILIZADO' | 'REJEITADO';
  notasContabilista: string;
  lancamentoId?: string;
  enviadoPor: string;
  criadoEm: string;
  atualizadoEm: string;
}

interface RetainerBillingState {
  companyId: string;
  pacoteNome: string;
  valorMensalMzn: number;
  diaVencimento: number;
  msisdnCobranca: string;
  metodoPreferido: 'MPESA_C2B' | 'DEBITO_DIRETO' | 'TRANSFERENCIA';
  tecnicoResponsavel: string;
  revisorOcam: string;
  ativo: boolean;
  ultimoMesPago: string;
  atualizadoEm?: string;
  historicoCobrancas: Array<{
    id: string;
    periodo: string;
    data: string;
    valorMzn: number;
    msisdn: string;
    metodo: string;
    status: 'PAGO' | 'PENDENTE' | 'FALHOU';
    referenciaTx: string;
    mensagem: string;
  }>;
}

interface ParsedCsvMovimento {
  data: string;
  referencia_bancaria: string;
  descricao_extrato: string;
  tipo: 'Credito' | 'Debito';
  valor: number;
}

interface AccountingOfficeHubProps {
  company: CompanyData;
  selectedPeriod: string;
  initialSubTab?: AccountingSubTab;
  onFinancialChange?: () => void;
  userRole?: string | null;
  onSwitchCompany?: (companyId: string) => Promise<void> | void;
  onSubTabChange?: (subTab: AccountingSubTab) => void;
}

const fmtMzn = (val: number) =>
  `${(Number(val) || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;

const isSafeClientDocDataUrl = (url: string): boolean => {
  if (!url) return false;
  const lower = url.slice(0, 120).toLowerCase();
  return (
    lower.startsWith('data:application/pdf;base64,') ||
    lower.startsWith('data:image/png;base64,') ||
    lower.startsWith('data:image/jpeg;base64,') ||
    lower.startsWith('data:image/jpg;base64,') ||
    lower.startsWith('data:image/webp;base64,') ||
    lower.startsWith('data:text/csv;base64,') ||
    lower.startsWith('data:text/plain;base64,') ||
    lower.startsWith('data:application/vnd.ms-excel;base64,') ||
    lower.startsWith('data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,')
  );
};

function normalizeCsvDate(raw: string, fallback: string): string {
  const s = String(raw || '').trim().split(/\s+/)[0] || '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${month}-${day}`;
  }
  return fallback;
}

function parseLocalizedNumber(raw: string): number {
  let s = String(raw || '').replace(/[^\d.,-]/g, '').trim();
  if (!s) return 0;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma && lastComma !== -1) {
    s = s.replace(/,/g, '');
  } else if (lastComma !== -1 && lastDot === -1) {
    s = s.replace(',', '.');
  }
  const num = Number(s);
  return Number.isFinite(num) ? num : 0;
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseBankStatementCsvText(rawText: string, fallbackDate: string): ParsedCsvMovimento[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const sample = lines.slice(0, 3).join('\n');
  const counts: Array<[string, number]> = [
    [';', (sample.match(/;/g) || []).length],
    ['\t', (sample.match(/\t/g) || []).length],
    [',', (sample.match(/,/g) || []).length]
  ];
  counts.sort((a, b) => b[1] - a[1]);
  const sep = counts[0][1] > 0 ? counts[0][0] : ';';

  const firstCells = splitCsvLine(lines[0], sep).map(c =>
    c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  );
  const hasHeader = firstCells.some(c =>
    /data|date|desc|details|valor|amount|credito|debito|receipt|ref|paid|withdrawn/.test(c)
  );

  const idxDate = hasHeader ? firstCells.findIndex(c => /data|date|time/.test(c)) : 0;
  const idxRef = hasHeader ? firstCells.findIndex(c => /ref|doc|receipt|numero|id/.test(c)) : 1;
  const idxDesc = hasHeader ? firstCells.findIndex(c => /desc|details|hist|mov|narrat|observ/.test(c)) : 2;
  const idxTipo = hasHeader ? firstCells.findIndex(c => /tipo|type|d\/c|nat/.test(c)) : -1;
  const idxCred = hasHeader ? firstCells.findIndex(c => /cred|entrada|paid in|deposit/.test(c)) : -1;
  const idxDeb = hasHeader ? firstCells.findIndex(c => /deb|saida|withdrawn|levant/.test(c)) : -1;
  const idxVal = hasHeader ? firstCells.findIndex(c => /valor|amount|montante|mzn|mt/.test(c)) : 4;

  const dataRows = hasHeader ? lines.slice(1) : lines;
  const parsed: ParsedCsvMovimento[] = [];

  for (let i = 0; i < dataRows.length; i++) {
    const cols = splitCsvLine(dataRows[i], sep);
    if (cols.length < 2) continue;

    const rawDate = cols[idxDate >= 0 ? idxDate : 0] || fallbackDate;
    const data = normalizeCsvDate(rawDate, fallbackDate);
    const ref = (idxRef >= 0 && cols[idxRef]) ? cols[idxRef] : `CSV-${i + 1}`;
    const desc =
      (idxDesc >= 0 && cols[idxDesc]) ||
      cols.find((c, idx) => idx !== idxDate && idx !== idxVal && idx !== idxCred && idx !== idxDeb && c.length > 3) ||
      `Movimento importado #${i + 1}`;

    let tipo: 'Credito' | 'Debito' = 'Debito';
    let valor = 0;

    if (idxCred >= 0 || idxDeb >= 0) {
      const cVal = idxCred >= 0 ? Math.abs(parseLocalizedNumber(cols[idxCred] || '')) : 0;
      const dVal = idxDeb >= 0 ? Math.abs(parseLocalizedNumber(cols[idxDeb] || '')) : 0;
      if (cVal > 0 && dVal === 0) {
        tipo = 'Credito';
        valor = cVal;
      } else if (dVal > 0) {
        tipo = 'Debito';
        valor = dVal;
      }
    } else {
      const targetIdx = idxVal >= 0 ? idxVal : cols.length - 1;
      const rawNum = parseLocalizedNumber(cols[targetIdx] || '');
      const tipoCell = (idxTipo >= 0 ? cols[idxTipo] : cols[3] || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (tipoCell.startsWith('c') || tipoCell.includes('entrad')) {
        tipo = 'Credito';
      } else if (tipoCell.startsWith('d') || tipoCell.includes('said')) {
        tipo = 'Debito';
      } else {
        tipo = rawNum >= 0 ? 'Credito' : 'Debito';
      }
      valor = Math.abs(rawNum);
    }

    if (valor > 0 && desc) {
      parsed.push({
        data,
        referencia_bancaria: ref.slice(0, 60),
        descricao_extrato: desc.slice(0, 220),
        tipo,
        valor: Number(valor.toFixed(2))
      });
    }
  }
  return parsed;
}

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
  { label: 'Software e Activos Intangíveis (33.33%)', conta: '3.3.5', taxa: 33.33 }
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
  initialSubTab = 'cockpit',
  onFinancialChange,
  userRole,
  onSwitchCompany,
  onSubTabChange
}) => {
  const { showSuccess, showError, showInfo } = useToast();
  const confirmAction = useConfirm();

  const isFounder = isFounderUser(userRole);
  const sanitizeSubTab = (sub: AccountingSubTab): AccountingSubTab =>
    !isFounder && (sub === 'cockpit' || sub === 'avencas') ? 'documentos' : sub;

  const [activeSubTab, setActiveSubTab] = useState<AccountingSubTab>(() => sanitizeSubTab(initialSubTab));
  const [loading, setLoading] = useState(false);

  const switchSubTab = (sub: AccountingSubTab) => {
    const safeSub = sanitizeSubTab(sub);
    setActiveSubTab(safeSub);
    onSubTabChange?.(safeSub);
  };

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

  // Consultoria de Contabilidade state (Cockpit, Documentos, Avenças, CSV Import)
  const [cockpitClientes, setCockpitClientes] = useState<CockpitClienteResumo[]>([]);
  const [cockpitCanSeeAll, setCockpitCanSeeAll] = useState<boolean>(false);
  const [cockpitSearch, setCockpitSearch] = useState<string>('');
  const [cockpitFilter, setCockpitFilter] = useState<'todos' | 'pendencias' | 'abertos' | 'avenca'>('todos');
  const [chargingAvencaId, setChargingAvencaId] = useState<string | null>(null);

  const [clientDocs, setClientDocs] = useState<ClientDocumentItem[]>([]);
  const [docTitulo, setDocTitulo] = useState<string>('');
  const [docFornecedor, setDocFornecedor] = useState<string>('');
  const [docCategoria, setDocCategoria] = useState<ClientDocumentItem['categoria']>('Fatura_Compra');
  const [docValor, setDocValor] = useState<string>('');
  const [docFileName, setDocFileName] = useState<string>('');
  const [docMimeType, setDocMimeType] = useState<string>('');
  const [docFileSize, setDocFileSize] = useState<number>(0);
  const [docDataUrl, setDocDataUrl] = useState<string>('');
  const [docNota, setDocNota] = useState<string>('');
  const [uploadingDoc, setUploadingDoc] = useState<boolean>(false);
  const [docFilterStatus, setDocFilterStatus] = useState<string>('TODOS');

  const [avencaConfig, setAvencaConfig] = useState<RetainerBillingState>({
    companyId: '',
    pacoteNome: 'Avença Contabilidade PME',
    valorMensalMzn: 0,
    diaVencimento: 5,
    msisdnCobranca: '',
    metodoPreferido: 'MPESA_C2B',
    tecnicoResponsavel: 'Equipa Contabilidade',
    revisorOcam: 'Contabilista Certificado OCAM',
    ativo: true,
    ultimoMesPago: '',
    historicoCobrancas: []
  });
  const [savingAvenca, setSavingAvenca] = useState<boolean>(false);
  const [chargingCurrentAvenca, setChargingCurrentAvenca] = useState<boolean>(false);

  const [showCsvImport, setShowCsvImport] = useState<boolean>(false);
  const [csvRawText, setCsvRawText] = useState<string>('');
  const [importingCsv, setImportingCsv] = useState<boolean>(false);

  const parsedCsvPreview = useMemo(
    () => parseBankStatementCsvText(csvRawText, reconData || getCurrentDateFormatted()),
    [csvRawText, reconData]
  );

  useEffect(() => {
    setActiveSubTab(sanitizeSubTab(initialSubTab));
  }, [initialSubTab, isFounder]);

  const periodLocked = useMemo(() => {
    const srvLocked = periodosFecho.some(p => p.periodo === effectivePeriod && p.fechado);
    return srvLocked || isPeriodoFechado(effectivePeriod);
  }, [periodosFecho, effectivePeriod]);

  const loadAllAccounting = async () => {
    setLoading(true);
    try {
      await syncActiveFirebaseToken(false);
      const headers = getAuthHeaders();
      const qPer = encodeURIComponent(selectedPeriod || 'todos');
      const qEff = encodeURIComponent(effectivePeriod);
      const qConta = encodeURIComponent(contaRazao);

      const [diarioRes, razaoRes, ativosRes, reconRes, obgRes, fechoRes, orcRes, indRes, ccRes, cockpitRes, docsRes, avencaRes] =
        await Promise.all([
          fetch(`/api/contabilidade/diario?periodo=${qPer}`, { headers }).catch(() => null),
          fetch(`/api/contabilidade/razao?conta=${qConta}&periodo=${qPer}`, { headers }).catch(() => null),
          fetch('/api/contabilidade/ativos', { headers }).catch(() => null),
          fetch(`/api/contabilidade/reconciliacao?periodo=${qPer}`, { headers }).catch(() => null),
          fetch(`/api/contabilidade/obrigacoes?periodo=${qEff}`, { headers }).catch(() => null),
          fetch('/api/contabilidade/fecho-periodo', { headers }).catch(() => null),
          fetch(`/api/contabilidade/orcamento?periodo=${qEff}`, { headers }).catch(() => null),
          fetch(`/api/contabilidade/indicadores?periodo=${qPer}`, { headers }).catch(() => null),
          fetch('/api/contabilidade/centros-custo', { headers }).catch(() => null),
          isFounder ? fetch(`/api/consultoria/cockpit?periodo=${qEff}`, { headers }).catch(() => null) : Promise.resolve(null),
          fetch(`/api/consultoria/documentos?periodo=${qPer}`, { headers }).catch(() => null),
          isFounder ? fetch('/api/consultoria/avenca', { headers }).catch(() => null) : Promise.resolve(null)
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
      const cockpitObj = isJson(cockpitRes) ? await cockpitRes!.json() : null;
      const docsList = isJson(docsRes) ? await docsRes!.json() : [];
      const avencaObj = isJson(avencaRes) ? await avencaRes!.json() : null;

      setLancamentos(Array.isArray(dList) ? dList : []);
      setRazaoData(rObj || null);
      setAtivos(Array.isArray(aList) ? aList : []);
      setExtratos(Array.isArray(recList) ? recList : []);
      setObrigacoes(Array.isArray(oList) ? oList : []);
      setPeriodosFecho(Array.isArray(fList) ? fList : []);
      setIndicadores(indObj || null);
      setCentrosCusto(Array.isArray(ccList) ? ccList : []);
      if (cockpitObj && Array.isArray(cockpitObj.clientes)) {
        setCockpitClientes(cockpitObj.clientes);
        setCockpitCanSeeAll(Boolean(cockpitObj.canSeeAllClients));
      }
      setClientDocs(Array.isArray(docsList) ? docsList : []);
      if (avencaObj && typeof avencaObj === 'object') {
        setAvencaConfig({
          companyId: avencaObj.companyId || '',
          pacoteNome: avencaObj.pacoteNome || 'Avença Contabilidade PME',
          valorMensalMzn: Number(avencaObj.valorMensalMzn || 0),
          diaVencimento: Number(avencaObj.diaVencimento || 5),
          msisdnCobranca: avencaObj.msisdnCobranca || '',
          metodoPreferido: avencaObj.metodoPreferido || 'MPESA_C2B',
          tecnicoResponsavel: avencaObj.tecnicoResponsavel || 'Equipa Contabilidade',
          revisorOcam: avencaObj.revisorOcam || 'Contabilista Certificado OCAM',
          ativo: avencaObj.ativo !== false,
          ultimoMesPago: avencaObj.ultimoMesPago || '',
          atualizadoEm: avencaObj.atualizadoEm,
          historicoCobrancas: Array.isArray(avencaObj.historicoCobrancas) ? avencaObj.historicoCobrancas : []
        });
      }

      const lines = Array.isArray(orcObj?.linhas) ? orcObj.linhas : [];
      setOrcamentoLinhas(lines);
      const drafts: Record<string, string> = {};
      lines.forEach((l: any) => {
        drafts[l.rubrica] = String(l.valor_orcado || 0);
      });
      setOrcamentoDraft(drafts);

      syncAccountingStores({
        lancamentos: Array.isArray(dList) && selectedPeriod === 'todos' ? dList : undefined,
        ativos: Array.isArray(aList) ? aList : undefined,
        periodosFechados: Array.isArray(fList) ? fList : undefined,
        centrosCusto: Array.isArray(ccList) ? ccList : undefined
      });
    } catch (err: any) {
      showError(err?.message || 'Não foi possível sincronizar os dados contabilísticos com o servidor.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/contabilidade/diario', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao gravar lançamento.');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao gravar lançamento.');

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
      await syncActiveFirebaseToken(false);
      const res = await fetch(`/api/contabilidade/diario/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao eliminar lançamento.');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao eliminar lançamento.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/contabilidade/ativos', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao registar activo.');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao registar activo.');
      showSuccess('Bem registado na ficha do Activo Imobilizado!');
      setImobDesc('');
      setImobValorAq('');
      setImobValorRes('0');
      setImobFornecedor('');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err.message || 'Erro ao registar activo imobilizado.');
    }
  };

  const handleContabilizarAmortizacoes = async () => {
    try {
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/contabilidade/ativos/amortizar', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ periodo: effectivePeriod })
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao contabilizar amortizações.');
      }
      const result = await res.json();
      if (!res.ok) throw new Error(result.erro || result.error || 'Não foi possível contabilizar amortizações.');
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
      message: 'Confirma a remoção desta ficha do registo de imobilizado?',
      confirmText: 'Remover',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      await syncActiveFirebaseToken(false);
      const res = await fetch(`/api/contabilidade/ativos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao remover bem imobilizado.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao remover bem imobilizado.');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao remover bem imobilizado.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/contabilidade/reconciliacao', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao adicionar movimento.');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao adicionar movimento.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch(`/api/contabilidade/reconciliacao/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(opts)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao conciliar movimento.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao conciliar movimento.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch(`/api/contabilidade/reconciliacao/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao eliminar movimento.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao eliminar movimento.');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao eliminar movimento do extrato.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/contabilidade/fecho-periodo', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ periodo: effectivePeriod, fechado: nextLocked })
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao alterar estado do período.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao alterar estado do período.');
      showSuccess(
        nextLocked
          ? `Período ${effectivePeriod} fechado e selado para auditoria.`
          : `Período ${effectivePeriod} reaberto com sucesso.`
      );
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao alterar estado do período contabilístico.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch(`/api/contabilidade/obrigacoes/${encodeURIComponent(obg.id)}`, {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao atualizar obrigação.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao atualizar obrigação fiscal.');
      showSuccess(`Obrigação "${obg.codigo_obrigacao}" atualizada para ${novoEstado}.`);
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao atualizar obrigação fiscal.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/contabilidade/centros-custo', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao criar centro de custo.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao criar centro de custo.');
      showSuccess('Centro de custo criado!');
      setCcCodigo('');
      setCcNome('');
      setCcResp('');
      setCcOrc('0');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao criar centro de custo.');
    }
  };

  const handleDeleteCentroCusto = async (id: string) => {
    try {
      await syncActiveFirebaseToken(false);
      const res = await fetch(`/api/contabilidade/centros-custo/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao eliminar centro de custo.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao eliminar centro de custo.');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao eliminar centro de custo.');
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
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/contabilidade/orcamento', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) {
        throw new Error('Resposta inválida do servidor ao guardar meta orçamental.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao guardar meta orçamental.');
      showSuccess(`Meta orçamental de "${linha.rotulo}" guardada.`);
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao guardar meta orçamental.');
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

  // Consultoria Handlers: Documentos, Avenças M-Pesa, Cockpit & CSV Import
  const handleSelectDocFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2_200_000) {
      showError('O ficheiro selecionado ultrapassa o limite de 2.2 MB. Comprima o PDF ou imagem.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setDocDataUrl(result);
      setDocFileName(file.name);
      setDocMimeType(file.type || 'application/octet-stream');
      setDocFileSize(file.size);
      if (!docTitulo.trim()) {
        setDocTitulo(file.name.replace(/\.[^/.]+$/, ''));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadDocumento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitulo.trim()) {
      showError('Indique o título ou número do documento.');
      return;
    }
    setUploadingDoc(true);
    try {
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/consultoria/documentos', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          periodo: effectivePeriod,
          titulo: docTitulo.trim(),
          fornecedor: docFornecedor.trim(),
          categoria: docCategoria,
          valorMzn: Number(docValor) || 0,
          fileName: docFileName || `${docTitulo.trim().slice(0, 30)}.pdf`,
          mimeType: docMimeType || 'application/pdf',
          fileSizeBytes: docFileSize,
          fileDataUrl: docDataUrl,
          notasContabilista: docNota.trim()
        })
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) throw new Error('Resposta inválida do servidor ao enviar documento.');
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao enviar documento.');
      showSuccess('Documento enviado para a fila do contabilista.');
      setDocTitulo('');
      setDocFornecedor('');
      setDocValor('');
      setDocFileName('');
      setDocMimeType('');
      setDocFileSize(0);
      setDocDataUrl('');
      setDocNota('');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao carregar documento.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDownloadDocAttachment = async (docItem: ClientDocumentItem) => {
    try {
      let dataUrl = docItem.fileDataUrl && isSafeClientDocDataUrl(docItem.fileDataUrl) ? docItem.fileDataUrl : '';
      let fileName = docItem.fileName || 'documento.pdf';
      if (!dataUrl) {
        const res = await fetch(`/api/consultoria/documentos/${encodeURIComponent(docItem.id)}/anexo`, {
          headers: getAuthHeaders()
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Anexo indisponível.');
        }
        if (typeof data.fileDataUrl === 'string' && isSafeClientDocDataUrl(data.fileDataUrl)) {
          dataUrl = data.fileDataUrl;
        }
        if (typeof data.fileName === 'string' && data.fileName.trim()) {
          fileName = data.fileName.trim();
        }
      }
      if (!dataUrl) {
        showError('Este documento não possui ficheiro anexo.');
        return;
      }
      const commaIdx = dataUrl.indexOf(',');
      const meta = commaIdx >= 0 ? dataUrl.slice(5, commaIdx) : '';
      const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
      const mime = meta.split(';')[0] || docItem.mimeType || 'application/octet-stream';
      const binStr = atob(b64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i += 1) {
        bytes[i] = binStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
    } catch (err: any) {
      showError(err?.message || 'Erro ao descarregar anexo do documento.');
    }
  };

  const handleUpdateDocumentoStatus = async (
    docId: string,
    status: ClientDocumentItem['status'],
    notas?: string
  ) => {
    try {
      await syncActiveFirebaseToken(false);
      const res = await fetch(`/api/consultoria/documentos/${encodeURIComponent(docId)}`, {
        method: 'PATCH',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status, ...(notas !== undefined ? { notasContabilista: notas } : {}) })
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) throw new Error('Resposta inválida do servidor ao atualizar documento.');
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao atualizar documento.');
      showSuccess(`Estado do documento atualizado para ${status.replace('_', ' ')}.`);
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao atualizar documento.');
    }
  };

  const handleDeleteDocumento = async (docId: string) => {
    try {
      await syncActiveFirebaseToken(false);
      const res = await fetch(`/api/consultoria/documentos/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) throw new Error('Resposta inválida do servidor ao remover documento.');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao eliminar documento.');
      showSuccess('Documento removido.');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao remover documento.');
    }
  };

  const handleLancarDocumentoNoDiario = (doc: ClientDocumentItem) => {
    setDiarioDocRef(doc.titulo.slice(0, 40));
    setDiarioDesc(`${doc.categoria.replace('_', ' ')}${doc.fornecedor ? ` · ${doc.fornecedor}` : ''} — ${doc.titulo}`);
    setDiarioTipo('Operacoes_Diversas');
    const val = Number(doc.valorMzn || 0);
    setDiarioLinhas([
      { id: 'l1', conta_codigo: '6.3', conta_nome: 'FORNECIMENTOS E SERVICOS DE TERCEIROS', tipo: 'DEBITO', valor: val },
      { id: 'l2', conta_codigo: '1.2.1', conta_nome: 'DEPOSITOS A ORDEM (BANCOS)', tipo: 'CREDITO', valor: val }
    ]);
    switchSubTab('diario');
    showInfo('Assento pré-preenchido no Diário Geral com os dados do documento.');
  };

  const handleSalvarAvenca = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAvenca(true);
    try {
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/consultoria/avenca', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(avencaConfig)
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) throw new Error('Resposta inválida do servidor ao guardar avença.');
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao guardar configuração de avença.');
      setAvencaConfig(data);
      showSuccess('Configuração da avença mensal guardada com sucesso.');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao guardar avença.');
    } finally {
      setSavingAvenca(false);
    }
  };

  const handleCobrarAvenca = async (targetCompanyId?: string, overrideMsisdn?: string, overrideValor?: number) => {
    if (targetCompanyId) setChargingAvencaId(targetCompanyId);
    else setChargingCurrentAvenca(true);
    try {
      const res = await fetch('/api/consultoria/avenca/cobrar', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...(targetCompanyId ? { targetCompanyId } : {}),
          periodo: effectivePeriod,
          ...(overrideMsisdn ? { msisdn: overrideMsisdn } : {}),
          ...(overrideValor !== undefined ? { valorMzn: overrideValor } : {})
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.erro || 'Não foi possível concluir a cobrança da avença.');
      showSuccess(data?.cobranca?.mensagem || 'Solicitação de pagamento de avença enviada via Carteira Móvel.');
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao cobrar avença via M-Pesa.');
    } finally {
      setChargingAvencaId(null);
      setChargingCurrentAvenca(false);
    }
  };

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setCsvRawText(text);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleConfirmCsvImport = async () => {
    if (parsedCsvPreview.length === 0) {
      showError('Nenhum movimento válido detetado no CSV. Verifique as colunas de Data, Descrição e Valor.');
      return;
    }
    setImportingCsv(true);
    try {
      await syncActiveFirebaseToken(false);
      const res = await fetch('/api/contabilidade/reconciliacao/import-csv', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          conta_bancaria: reconContaBanco,
          periodo: effectivePeriod,
          movimentos: parsedCsvPreview
        })
      });
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!isJson) throw new Error('Resposta inválida do servidor ao importar CSV.');
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || data.error || 'Erro ao importar movimentos CSV.');
      showSuccess(`${data.totalImportados} movimentos importados para ${reconContaBanco}.`);
      setCsvRawText('');
      setShowCsvImport(false);
      await loadAllAccounting();
    } catch (err: any) {
      showError(err?.message || 'Erro ao importar extrato CSV.');
    } finally {
      setImportingCsv(false);
    }
  };

  const cockpitFiltered = useMemo(() => {
    const q = cockpitSearch.trim().toLowerCase();
    return cockpitClientes.filter(c => {
      if (q && !c.nome.toLowerCase().includes(q) && !c.nuit.toLowerCase().includes(q)) return false;
      if (cockpitFilter === 'pendencias') return c.docsPendentes > 0 || c.extratosPendentes > 0;
      if (cockpitFilter === 'abertos') return !c.periodoFechado;
      if (cockpitFilter === 'avenca') return c.avenca.valorMensalMzn > 0 && !c.avenca.pagoNoPeriodo;
      return true;
    });
  }, [cockpitClientes, cockpitSearch, cockpitFilter]);

  const ALL_TABS: Array<{ id: AccountingSubTab; label: string; icon: any }> = [
    { id: 'cockpit', label: 'Cockpit Clientes', icon: LayoutGrid },
    { id: 'documentos', label: 'Documentos Cliente', icon: FolderUp },
    { id: 'avencas', label: 'Avenças M-Pesa', icon: Smartphone },
    { id: 'diario', label: 'Diário Geral', icon: BookOpen },
    { id: 'razao', label: 'Razão & Extratos', icon: FileSpreadsheet },
    { id: 'imobilizado', label: 'Imobilizado & Amortizações', icon: Building2 },
    { id: 'reconciliacao', label: 'Reconciliação Bancária', icon: Landmark },
    { id: 'dossier_fiscal', label: 'Dossier Fiscal & Fecho', icon: CalendarCheck },
    { id: 'orcamento', label: 'Orçamento & Rácios', icon: TrendingUp }
  ];
  const TABS = ALL_TABS.filter(t => isFounder || (t.id !== 'cockpit' && t.id !== 'avencas'));

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-blue-900 uppercase tracking-wider text-[11px]">
              Consultoria Contabilística &amp; Gestão Empresarial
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
            {isFounder
              ? 'Carteira Multi-Cliente, Portal de Documentos, Avenças M-Pesa e Contabilidade PGC-NIRF'
              : 'Portal de Documentos & Contabilidade PGC-NIRF'}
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
              onClick={() => switchSubTab(tab.id)}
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

      {/* 0A. COCKPIT MULTI-CLIENTE DO CONTABILISTA (EXCLUSIVO FUNDADOR) */}
      {isFounder && activeSubTab === 'cockpit' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Empresas na Carteira</span>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-950">{cockpitClientes.length}</p>
              <span className="text-[11px] text-slate-500">
                {cockpitCanSeeAll ? 'Visão Global do Escritório' : 'Empresa Selecionada'}
              </span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Fechos Concluídos ({effectivePeriod})</span>
              <p className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                {cockpitClientes.filter(c => c.periodoFechado).length} / {cockpitClientes.length}
              </p>
              <span className="text-[11px] text-slate-500">Selados para auditoria AT/INSS</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Documentos &amp; Extratos Pendentes</span>
              <p className="text-xl font-bold font-mono tabular-nums text-amber-700">
                {cockpitClientes.reduce((s, c) => s + c.docsPendentes + c.extratosPendentes, 0)}
              </p>
              <span className="text-[11px] text-slate-500">Aguardando classificação PGC</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-[11px] font-medium text-slate-500">Avenças Liquidadas ({effectivePeriod})</span>
              <p className="text-xl font-bold font-mono tabular-nums text-blue-900">
                {fmtMzn(cockpitClientes.filter(c => c.avenca.pagoNoPeriodo).reduce((s, c) => s + c.avenca.valorMensalMzn, 0))}
              </p>
              <span className="text-[11px] text-slate-500">
                Previsto: {fmtMzn(cockpitClientes.reduce((s, c) => s + c.avenca.valorMensalMzn, 0))}
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-950">
                  Cockpit Operacional da Consultoria Contabilística ({effectivePeriod})
                </h3>
                <p className="text-xs text-slate-500">
                  Acompanhe entregas fiscais, documentos por lançar, fechos mensais e cobranças de honorários por cliente.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Pesquisar empresa ou NUIT..."
                    value={cockpitSearch}
                    onChange={e => setCockpitSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 w-56"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {[
                    { id: 'todos', label: 'Todos' },
                    { id: 'pendencias', label: 'Com Pendências' },
                    { id: 'abertos', label: 'Fecho Aberto' },
                    { id: 'avenca', label: 'Avença em Falta' }
                  ].map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCockpitFilter(f.id as any)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                        cockpitFilter === f.id ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Empresa Cliente &amp; NUIT</th>
                    <th className="p-3">Responsável / OCAM</th>
                    <th className="p-3">Fecho</th>
                    <th className="p-3">Obrigações AT/INSS</th>
                    <th className="p-3">Docs &amp; Conciliação</th>
                    <th className="p-3 text-right">Avença Mensal</th>
                    <th className="p-3 text-right">Acções</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {cockpitFiltered.map(cli => {
                    const isAtiva = cli.nome === company.nome;
                    return (
                      <tr key={cli.companyId} className={isAtiva ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}>
                        <td className="p-3">
                          <span className="font-semibold text-slate-950 block">{cli.nome}</span>
                          <span className="text-[11px] text-slate-500 font-mono">
                            NUIT {cli.nuit || 'N/D'} · {cli.regimeFiscal} · {cli.employeesCount} trab.
                          </span>
                        </td>
                        <td className="p-3">
                          <span className="text-slate-800 font-medium block">{cli.avenca.tecnicoResponsavel}</span>
                          <span className="text-[11px] text-slate-500">{cli.avenca.revisorOcam}</span>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className={`font-semibold inline-flex items-center gap-1 ${cli.periodoFechado ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {cli.periodoFechado ? <Lock size={12} /> : <Unlock size={12} />}
                            {cli.periodoFechado ? 'Fechado' : 'Aberto'}
                          </span>
                        </td>
                        <td className="p-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {cli.obrigacoesConcluidas} / {cli.obrigacoesTotal} entregas
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className="block text-slate-800 font-mono tabular-nums">
                            {cli.docsPendentes} docs pendentes ({cli.docsTotal} total)
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {cli.extratosPendentes} linhas banco pendentes · {cli.lancamentosCount} assentos
                          </span>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <span className="font-mono tabular-nums font-semibold text-slate-950 block">
                            {fmtMzn(cli.avenca.valorMensalMzn)}
                          </span>
                          <span className={`text-[11px] font-medium ${cli.avenca.pagoNoPeriodo ? 'text-emerald-700' : 'text-slate-500'}`}>
                            {cli.avenca.pagoNoPeriodo ? `Pago (${effectivePeriod})` : cli.avenca.msisdnCobranca || 'Sem M-Pesa'}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {cockpitCanSeeAll && onSwitchCompany && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onSwitchCompany(cli.companyId);
                                  showSuccess(`Empresa activa alterada para "${cli.nome}".`);
                                }}
                                className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <ArrowRightLeft size={12} />
                                <span>{isAtiva ? 'Ativa' : 'Abrir Empresa'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={chargingAvencaId === cli.companyId}
                              onClick={() => {
                                if (!cli.avenca.msisdnCobranca || cli.avenca.valorMensalMzn <= 0) {
                                  if (cockpitCanSeeAll && onSwitchCompany && !isAtiva) {
                                    onSwitchCompany(cli.companyId);
                                  }
                                  switchSubTab('avencas');
                                  showInfo('Configure o valor e o número M-Pesa da avença deste cliente.');
                                  return;
                                }
                                handleCobrarAvenca(cli.companyId, cli.avenca.msisdnCobranca, cli.avenca.valorMensalMzn);
                              }}
                              className="px-2.5 py-1.5 bg-blue-900 hover:bg-blue-950 disabled:bg-slate-300 text-white rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Smartphone size={12} />
                              <span>{chargingAvencaId === cli.companyId ? 'A cobrar...' : 'Cobrar Avença'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {cockpitFiltered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400 text-xs">
                        Nenhuma empresa encontrada com os filtros atuais.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 0B. PORTAL DE DOCUMENTOS DO CLIENTE */}
      {activeSubTab === 'documentos' && (
        <div className="space-y-5">
          <form onSubmit={handleUploadDocumento} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-950">
                  Enviar Documento Contabilístico ({company.nome} · {effectivePeriod})
                </h3>
                <p className="text-xs text-slate-500">
                  Carregue facturas de fornecedores, recibos de despesas, extractos bancários ou guias AT/INSS para revisão e lançamento no Diário.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">{clientDocs.length} documentos no período</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Título / Nº Fatura</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Fatura EDM Energia Março"
                  value={docTitulo}
                  onChange={e => setDocTitulo(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Fornecedor / Entidade</label>
                <input
                  type="text"
                  placeholder="Ex: EDM / Vodacom"
                  value={docFornecedor}
                  onChange={e => setDocFornecedor(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Categoria</label>
                <select
                  value={docCategoria}
                  onChange={e => setDocCategoria(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Fatura_Compra">Fatura de Compra</option>
                  <option value="Recibo_Despesa">Recibo de Despesa</option>
                  <option value="Extrato_Bancario">Extrato Bancário</option>
                  <option value="Guia_AT_INSS">Guia AT / INSS</option>
                  <option value="Contrato">Contrato / Adenda</option>
                  <option value="Outro">Outro Documento</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Valor (MZN)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={docValor}
                  onChange={e => setDocValor(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono text-right"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Ficheiro (PDF/IMG/CSV)</label>
                <label className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer truncate">
                  <Upload size={13} className="shrink-0" />
                  <span className="truncate">{docFileName || 'Selecionar anexo'}</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.xlsx,.xls"
                    onChange={handleSelectDocFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="text"
                placeholder="Notas para o contabilista (ex: Pago via M-Pesa da gerência, incluir centro de custo Maputo)..."
                value={docNota}
                onChange={e => setDocNota(e.target.value)}
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <button
                type="submit"
                disabled={uploadingDoc}
                className="px-4 py-2 bg-blue-900 hover:bg-blue-950 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FolderUp size={14} />
                <span>{uploadingDoc ? 'A enviar...' : 'Enviar para Contabilidade'}</span>
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-950">
                Documentos Recebidos e Fluxo de Classificação Contabilística
              </h3>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {[
                  { id: 'TODOS', label: 'Todos' },
                  { id: 'PENDENTE', label: 'Pendentes' },
                  { id: 'EM_REVISAO', label: 'Em Revisão' },
                  { id: 'CONTABILIZADO', label: 'Contabilizados' },
                  { id: 'REJEITADO', label: 'Rejeitados' }
                ].map(st => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setDocFilterStatus(st.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      docFilterStatus === st.id ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Documento &amp; Anexo</th>
                    <th className="p-3">Categoria / Fornecedor</th>
                    <th className="p-3 text-right">Valor</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3">Notas do Contabilista</th>
                    <th className="p-3 text-right">Acções</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {clientDocs
                    .filter(d => docFilterStatus === 'TODOS' || d.status === docFilterStatus)
                    .map(doc => (
                      <tr key={doc.id} className="hover:bg-slate-50/70">
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <FileText size={14} className="text-slate-400 shrink-0" />
                            <div>
                              <span className="font-semibold text-slate-950 block">{doc.titulo}</span>
                              <span className="text-[11px] text-slate-500 font-mono">
                                {doc.criadoEm.slice(0, 10)} · {doc.fileName}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="p-3">
                          <span className="text-slate-800 block">{doc.categoria.replace(/_/g, ' ')}</span>
                          {doc.fornecedor && <span className="text-[11px] text-slate-500">{doc.fornecedor}</span>}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {fmtMzn(doc.valorMzn)}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              doc.status === 'CONTABILIZADO'
                                ? 'text-emerald-700'
                                : doc.status === 'REJEITADO'
                                ? 'text-rose-700'
                                : doc.status === 'EM_REVISAO'
                                ? 'text-blue-800'
                                : 'text-amber-700'
                            }`}
                          >
                            {doc.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="p-3 text-slate-600 max-w-[220px]">
                          {doc.notasContabilista || <span className="text-slate-400">Sem notas</span>}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {(doc.hasAttachment || isSafeClientDocDataUrl(doc.fileDataUrl || '')) && (
                              <button
                                type="button"
                                onClick={() => handleDownloadDocAttachment(doc)}
                                className="px-2 py-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                title="Descarregar anexo"
                              >
                                <Eye size={12} />
                                <span>Anexo</span>
                              </button>
                            )}
                            {isFounder && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleLancarDocumentoNoDiario(doc)}
                                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap"
                                >
                                  Lançar no Diário
                                </button>
                                {doc.status !== 'CONTABILIZADO' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateDocumentoStatus(doc.id, 'CONTABILIZADO')}
                                    className="px-2 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-[11px] font-medium cursor-pointer whitespace-nowrap"
                                  >
                                    Contabilizar
                                  </button>
                                )}
                                {doc.status === 'PENDENTE' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateDocumentoStatus(doc.id, 'EM_REVISAO')}
                                    className="px-2 py-1 bg-blue-900 hover:bg-blue-950 text-white rounded text-[11px] font-medium cursor-pointer whitespace-nowrap"
                                  >
                                    Em Revisão
                                  </button>
                                )}
                                {doc.status !== 'REJEITADO' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateDocumentoStatus(doc.id, 'REJEITADO', 'Documento ilegível ou duplicado.')}
                                    className="px-2 py-1 bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap"
                                  >
                                    Rejeitar
                                  </button>
                                )}
                              </>
                            )}
                            {(isFounder || doc.status !== 'CONTABILIZADO') && (
                              <button
                                type="button"
                                onClick={() => handleDeleteDocumento(doc.id)}
                                className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                                title="Remover documento"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  {clientDocs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400 text-xs">
                        Nenhum documento submetido neste período. Use o formulário acima para enviar facturas, recibos ou extractos.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 0C. COBRANÇA AUTOMÁTICA DE AVENÇAS M-PESA (EXCLUSIVO FUNDADOR) */}
      {isFounder && activeSubTab === 'avencas' && (
        <div className="space-y-5">
          <form onSubmit={handleSalvarAvenca} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-950">
                  Configuração de Avença Mensal &amp; Cobrança M-Pesa ({company.nome})
                </h3>
                <p className="text-xs text-slate-500">
                  Defina o honorário mensal da consultoria, o técnico/revisor OCAM atribuído e o telemóvel para cobrança automática C2B.
                </p>
              </div>
              <span className={`text-xs font-semibold ${avencaConfig.ultimoMesPago === effectivePeriod ? 'text-emerald-700' : 'text-amber-700'}`}>
                {avencaConfig.ultimoMesPago === effectivePeriod
                  ? `Avença de ${effectivePeriod} Paga`
                  : `Pendente em ${effectivePeriod}`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Pacote de Contabilidade</label>
                <input
                  type="text"
                  value={avencaConfig.pacoteNome}
                  onChange={e => setAvencaConfig(prev => ({ ...prev, pacoteNome: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Valor Mensal (MZN)</label>
                <input
                  type="number"
                  step="0.01"
                  value={avencaConfig.valorMensalMzn}
                  onChange={e => setAvencaConfig(prev => ({ ...prev, valorMensalMzn: Number(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono text-right"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Telemóvel M-Pesa / e-Mola do Cliente</label>
                <input
                  type="text"
                  placeholder="Ex: 84XXXXXXX"
                  value={avencaConfig.msisdnCobranca}
                  onChange={e => setAvencaConfig(prev => ({ ...prev, msisdnCobranca: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Método Preferido</label>
                <select
                  value={avencaConfig.metodoPreferido}
                  onChange={e => setAvencaConfig(prev => ({ ...prev, metodoPreferido: e.target.value as any }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="MPESA_C2B">M-Pesa / Carteira Móvel (C2B Push)</option>
                  <option value="DEBITO_DIRETO">Débito Direto Recorrente</option>
                  <option value="TRANSFERENCIA">Transferência Bancária / NIB</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Dia de Vencimento Mensal</label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={avencaConfig.diaVencimento}
                  onChange={e => setAvencaConfig(prev => ({ ...prev, diaVencimento: Number(e.target.value) || 5 }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Técnico Responsável</label>
                <input
                  type="text"
                  value={avencaConfig.tecnicoResponsavel}
                  onChange={e => setAvencaConfig(prev => ({ ...prev, tecnicoResponsavel: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Contabilista / Revisor OCAM</label>
                <input
                  type="text"
                  value={avencaConfig.revisorOcam}
                  onChange={e => setAvencaConfig(prev => ({ ...prev, revisorOcam: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="submit"
                  disabled={savingAvenca}
                  className="flex-1 px-3 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {savingAvenca ? 'A guardar...' : 'Guardar Config'}
                </button>
                <button
                  type="button"
                  disabled={chargingCurrentAvenca}
                  onClick={() => handleCobrarAvenca(undefined, avencaConfig.msisdnCobranca, avencaConfig.valorMensalMzn)}
                  className="flex-1 px-3 py-2 bg-blue-900 hover:bg-blue-950 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Send size={13} />
                  <span>{chargingCurrentAvenca ? 'A cobrar...' : 'Cobrar M-Pesa'}</span>
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-950">Histórico de Cobranças de Avenças</h3>
                <p className="text-xs text-slate-500">Registo cronológico de cobranças enviadas via M-Pesa, e-Mola ou mKesh.</p>
              </div>
              <span className="text-xs font-mono text-slate-500">{avencaConfig.historicoCobrancas.length} registos</span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="p-3">Período</th>
                    <th className="p-3">Data</th>
                    <th className="p-3">Operadora / Telemóvel</th>
                    <th className="p-3">Referência</th>
                    <th className="p-3 text-right">Valor</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3">Retorno Operadora</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {avencaConfig.historicoCobrancas.map(h => (
                    <tr key={h.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-medium text-slate-900 whitespace-nowrap">{h.periodo}</td>
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap">{h.data}</td>
                      <td className="p-3 font-mono text-slate-700 whitespace-nowrap">{h.metodo} · {h.msisdn}</td>
                      <td className="p-3 font-mono text-slate-600 whitespace-nowrap">{h.referenciaTx}</td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                        {fmtMzn(h.valorMzn)}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className={`font-semibold ${h.status === 'PAGO' ? 'text-emerald-700' : h.status === 'FALHOU' ? 'text-rose-700' : 'text-amber-700'}`}>
                          {h.status}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600">{h.mensagem}</td>
                    </tr>
                  ))}
                  {avencaConfig.historicoCobrancas.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400 text-xs">
                        Nenhuma cobrança de avença efectuada ainda para este cliente. Configure o valor e clique em Cobrar M-Pesa.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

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
                Registar Bem do Activo Imobilizado (Taxas Oficiais Decreto nº 28/2014)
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
                        Nenhum bem registado no activo imobilizado. Registe equipamentos, viaturas ou mobiliário acima.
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
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCsvImport(prev => !prev)}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Upload size={13} />
                  <span>{showCsvImport ? 'Fechar Importador CSV' : 'Importar Extrato CSV (Lote)'}</span>
                </button>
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
            </div>

            {showCsvImport && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      Importação em Lote de Extratos Bancários &amp; Carteiras Móveis (BIM, BCI, Standard Bank, M-Pesa)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Carregue um ficheiro .CSV/.TXT ou cole linhas no formato Data;Referência;Descrição;Tipo (Credito/Debito);Valor.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        exportCsvFile('modelo_extrato_bancario.csv', [
                          'Data;Referencia;Descricao;Tipo;Valor'
                        ])
                      }
                      className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Download size={12} />
                      <span>Modelo CSV</span>
                    </button>
                    <label className="px-3 py-1.5 bg-blue-900 hover:bg-blue-950 text-white rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                      <Upload size={12} />
                      <span>Carregar Ficheiro CSV</span>
                      <input type="file" accept=".csv,.txt" onChange={handleImportCsvFile} className="hidden" />
                    </label>
                  </div>
                </div>

                <textarea
                  rows={4}
                  value={csvRawText}
                  onChange={e => setCsvRawText(e.target.value)}
                  placeholder={'Data;Referencia;Descricao;Tipo;Valor\n2026-03-10;TRF-102;Recebimento Cliente Alfa;Credito;25000.00\n2026-03-11;COM-04;Comissao Bancaria;Debito;350.00'}
                  className="w-full p-2.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                />

                {parsedCsvPreview.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        Pré-visualização: {parsedCsvPreview.length} movimentos válidos para {reconContaBanco}
                      </span>
                      <button
                        type="button"
                        disabled={importingCsv}
                        onClick={handleConfirmCsvImport}
                        className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {importingCsv ? 'A importar...' : `Importar ${parsedCsvPreview.length} Movimentos`}
                      </button>
                    </div>
                    <div className="max-h-40 overflow-y-auto border border-slate-200 rounded bg-white">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="p-2">Data</th>
                            <th className="p-2">Ref.</th>
                            <th className="p-2">Descrição</th>
                            <th className="p-2">Tipo</th>
                            <th className="p-2 text-right">Valor</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {parsedCsvPreview.slice(0, 15).map((r, i) => (
                            <tr key={i}>
                              <td className="p-2 font-mono">{r.data}</td>
                              <td className="p-2 font-mono">{r.referencia_bancaria}</td>
                              <td className="p-2 truncate max-w-[240px]">{r.descricao_extrato}</td>
                              <td className={`p-2 font-semibold ${r.tipo === 'Credito' ? 'text-emerald-700' : 'text-rose-700'}`}>
                                {r.tipo}
                              </td>
                              <td className="p-2 text-right font-mono tabular-nums">{fmtMzn(r.valor)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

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
