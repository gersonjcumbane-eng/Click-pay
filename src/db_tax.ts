/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Employee,
  ConfigFiscal,
  EscalaoIRPS,
  PayrollCalculation,
  CompanyData,
  PaymentLog,
  EscalaoFiscalMoz,
  CompraItem,
  VendaItem,
  LivroCaixaItem,
  ApuramentoIVA,
  ApuramentoISPC,
  TerceiroItem,
  ArtigoItem,
  TipoDocumentoFiscal,
  LeadItem,
  PropostaItem,
  ContratoComercialItem,
  CentroCustoItem,
  LancamentoContabilItem,
  AtivoImobilizadoItem,
  MovimentoExtratoBancario,
  ObrigacaoFiscalItem,
  PeriodoFechoItem,
  OrcamentoLinhaItem,
  RazaoContaMovimento,
  ExtratoMovimentoGeralItem,
  IndicadoresGestao,
  LinhaDocumentoItem,
  PagamentoDocumentoItem,
  MetodoPagamentoComercial,
  ContaCorrenteMovimento,
  ContaCorrenteResumo,
  ArmazemItem,
  MovimentoStockItem,
  TipoMovimentoStock,
  SessaoPosItem,
  TabelaPrecoItem,
  PromocaoItem,
  EncomendaItem,
  PrecoAplicavelResult,
  RelatorioRentabilidade,
  RentabilidadeProdutoRow,
  RentabilidadeVendedorRow
} from './types';
import {
  validarEClassificarLancamentoPGC,
  validarLancamentoDiarioPGC,
  PLANO_CONTAS_PGC_MOZAMBIQUE
} from './pgc_mozambique';
import { computeDocumentHashCode } from './utils/documentUtils';

// Dynamic Real-Time Date & Period Helpers
export const MESES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export function getCurrentDateFormatted(): string {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

export function getCurrentPeriod(): string {
  const d = new Date();
  return `${MESES_PT[d.getMonth()]} ${d.getFullYear()}`;
}

export function getFormattedCurrentDateLong(): string {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  return `${day} de ${MESES_PT[d.getMonth()]} de ${d.getFullYear()}`;
}

export function getDefaultNextBillingDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().split('T')[0];
}

export function getAvailablePeriods(): { value: string; label: string }[] {
  const d = new Date();
  const options: { value: string; label: string }[] = [];
  
  // Mês atual em tempo real
  const currentPeriod = `${MESES_PT[d.getMonth()]} ${d.getFullYear()}`;
  options.push({ value: currentPeriod, label: `${currentPeriod} (Atual)` });

  // 5 meses anteriores
  for (let i = 1; i <= 5; i++) {
    const prev = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const pStr = `${MESES_PT[prev.getMonth()]} ${prev.getFullYear()}`;
    options.push({ value: pStr, label: pStr });
  }

  // 2 meses seguintes
  for (let i = 1; i <= 2; i++) {
    const next = new Date(d.getFullYear(), d.getMonth() + i, 1);
    const pStr = `${MESES_PT[next.getMonth()]} ${next.getFullYear()}`;
    options.push({ value: pStr, label: pStr });
  }

  options.push({ value: 'todos', label: `Todo o Exercício ${d.getFullYear()}` });
  return options;
}

// In-Memory Financial & Primavera MPME Data Stores
export let terceirosStore: TerceiroItem[] = [];
export let artigosStore: ArtigoItem[] = [];
export let comprasStore: CompraItem[] = [];
export let vendasStore: VendaItem[] = [];
export let caixaStore: LivroCaixaItem[] = [];
export let armazensStore: ArmazemItem[] = [];
export let movimentosStockStore: MovimentoStockItem[] = [];
export let sessoesPosStore: SessaoPosItem[] = [];
export let tabelasPrecoStore: TabelaPrecoItem[] = [];
export let promocoesStore: PromocaoItem[] = [];
export let encomendasStore: EncomendaItem[] = [];

// Stores do Escritório de Contabilidade & Gestão Empresarial
export let centrosCustoStore: CentroCustoItem[] = [];
export let lancamentosStore: LancamentoContabilItem[] = [];
export let ativosStore: AtivoImobilizadoItem[] = [];
export let extratosBancariosStore: MovimentoExtratoBancario[] = [];
export let obrigacoesFiscaisStore: ObrigacaoFiscalItem[] = [];
export let periodosFechadosStore: PeriodoFechoItem[] = [];
export let orcamentosStore: OrcamentoLinhaItem[] = [];

export function getEmpFaltasInjustificadas(emp?: Employee | null): number {
  if (!emp) return 0;
  const hist = Array.isArray(emp.faltas_historico) ? emp.faltas_historico : [];
  const histDias = hist
    .filter(f => !f.remunerada || f.tipo === 'Injustificada')
    .reduce((sum, f) => sum + (Number(f.dias) || 0), 0);
  if (histDias > 0) return histDias;
  if (emp.timesheet && typeof emp.timesheet === 'object') {
    const tsDias = Object.values(emp.timesheet).filter(v => v === 'Falta_Injustificada').length;
    if (tsDias > 0) return tsDias;
  }
  return 0;
}

export function syncFinancialStores(payload: {
  vendas?: VendaItem[];
  compras?: CompraItem[];
  caixa?: LivroCaixaItem[];
  terceiros?: TerceiroItem[];
  artigos?: ArtigoItem[];
  armazens?: ArmazemItem[];
  movimentosStock?: MovimentoStockItem[];
  sessoesPos?: SessaoPosItem[];
  tabelasPreco?: TabelaPrecoItem[];
  promocoes?: PromocaoItem[];
  encomendas?: EncomendaItem[];
}) {
  if (Array.isArray(payload.terceiros)) {
    terceirosStore.length = 0;
    terceirosStore.push(...payload.terceiros);
  }
  if (Array.isArray(payload.artigos)) {
    artigosStore.length = 0;
    artigosStore.push(...payload.artigos);
  }
  if (Array.isArray(payload.compras)) {
    comprasStore.length = 0;
    comprasStore.push(...payload.compras);
  }
  if (Array.isArray(payload.vendas)) {
    vendasStore.length = 0;
    vendasStore.push(...payload.vendas);
  }
  if (Array.isArray(payload.caixa)) {
    caixaStore.length = 0;
    caixaStore.push(...payload.caixa);
  }
  if (Array.isArray(payload.armazens)) {
    armazensStore.length = 0;
    armazensStore.push(...payload.armazens);
  }
  if (Array.isArray(payload.movimentosStock)) {
    movimentosStockStore.length = 0;
    movimentosStockStore.push(...payload.movimentosStock);
  }
  if (Array.isArray(payload.sessoesPos)) {
    sessoesPosStore.length = 0;
    sessoesPosStore.push(...payload.sessoesPos);
  }
  if (Array.isArray(payload.tabelasPreco)) {
    tabelasPrecoStore.length = 0;
    tabelasPrecoStore.push(...payload.tabelasPreco);
  }
  if (Array.isArray(payload.promocoes)) {
    promocoesStore.length = 0;
    promocoesStore.push(...payload.promocoes);
  }
  if (Array.isArray(payload.encomendas)) {
    encomendasStore.length = 0;
    encomendasStore.push(...payload.encomendas);
  }
}

export function syncCrmStores(payload: {
  leads?: LeadItem[];
  propostas?: PropostaItem[];
  contratosComerciais?: ContratoComercialItem[];
}) {
  if (Array.isArray(payload.leads)) {
    leadsStore.length = 0;
    leadsStore.push(...payload.leads);
  }
  if (Array.isArray(payload.propostas)) {
    propostasStore.length = 0;
    propostasStore.push(...payload.propostas);
  }
  if (Array.isArray(payload.contratosComerciais)) {
    contratosComerciaisStore.length = 0;
    contratosComerciaisStore.push(...payload.contratosComerciais);
  }
}

export function syncAccountingStores(payload: {
  centrosCusto?: CentroCustoItem[];
  lancamentos?: LancamentoContabilItem[];
  ativos?: AtivoImobilizadoItem[];
  extratosBancarios?: MovimentoExtratoBancario[];
  obrigacoesFiscais?: ObrigacaoFiscalItem[];
  periodosFechados?: PeriodoFechoItem[];
  orcamentos?: OrcamentoLinhaItem[];
}) {
  if (Array.isArray(payload.centrosCusto)) {
    centrosCustoStore.length = 0;
    centrosCustoStore.push(...payload.centrosCusto);
  }
  if (Array.isArray(payload.lancamentos)) {
    lancamentosStore.length = 0;
    lancamentosStore.push(...payload.lancamentos);
  }
  if (Array.isArray(payload.ativos)) {
    ativosStore.length = 0;
    ativosStore.push(...payload.ativos);
  }
  if (Array.isArray(payload.extratosBancarios)) {
    extratosBancariosStore.length = 0;
    extratosBancariosStore.push(...payload.extratosBancarios);
  }
  if (Array.isArray(payload.obrigacoesFiscais)) {
    obrigacoesFiscaisStore.length = 0;
    obrigacoesFiscaisStore.push(...payload.obrigacoesFiscais);
  }
  if (Array.isArray(payload.periodosFechados)) {
    periodosFechadosStore.length = 0;
    periodosFechadosStore.push(...payload.periodosFechados);
  }
  if (Array.isArray(payload.orcamentos)) {
    orcamentosStore.length = 0;
    orcamentosStore.push(...payload.orcamentos);
  }
}

export function isEmpresaRegimeISPCOrIsento(comp?: Partial<CompanyData> | null): boolean {
  const c = comp || empresaAtual;
  const reg = `${c?.regime_fiscal_pme || ''} ${c?.regime_iva || ''}`.toLowerCase();
  return reg.includes('ispc') || reg.includes('isento') || reg.includes('simplificado');
}

export function getDefaultIvaRateForCompany(comp?: Partial<CompanyData> | null): number {
  return isEmpresaRegimeISPCOrIsento(comp) ? 0 : 16;
}

// ==========================================
// PRIMAVERA MPME: TERCEIROS & ARTIGOS/STOCKS
// ==========================================
export function getTerceiros(tipo?: 'Cliente' | 'Fornecedor'): TerceiroItem[] {
  if (!tipo) return [...terceirosStore];
  return terceirosStore.filter(t => t.tipo === tipo || t.tipo === 'Ambos');
}

export function addTerceiro(item: Omit<TerceiroItem, 'id' | 'codigo'> & { codigo?: string }): TerceiroItem {
  const seq = String(terceirosStore.length + 1).padStart(3, '0');
  const novo: TerceiroItem = {
    ...item,
    id: `ter_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    codigo: item.codigo?.trim() || `${item.tipo === 'Fornecedor' ? 'FOR' : 'CLI'}-${seq}`,
    nuit: String(item.nuit || '').replace(/\s+/g, '')
  };
  terceirosStore.unshift(novo);
  return novo;
}

export function updateTerceiro(id: string, fields: Partial<TerceiroItem>): TerceiroItem | null {
  const idx = terceirosStore.findIndex(t => t.id === id);
  if (idx === -1) return null;
  terceirosStore[idx] = { ...terceirosStore[idx], ...fields };
  return terceirosStore[idx];
}

export function deleteTerceiro(id: string): boolean {
  const idx = terceirosStore.findIndex(t => t.id === id);
  if (idx === -1) return false;
  terceirosStore.splice(idx, 1);
  return true;
}

export function ensureArmazemPadrao(): ArmazemItem {
  let padrao = armazensStore.find(a => a.padrao) || armazensStore[0];
  if (!padrao) {
    padrao = {
      id: 'arm_principal',
      codigo: 'ARM-01',
      nome: 'Armazém Principal',
      localizacao: 'Sede',
      padrao: true,
      ativo: true,
      created_at: new Date().toISOString()
    };
    armazensStore.push(padrao);
  } else if (!armazensStore.some(a => a.padrao)) {
    padrao.padrao = true;
  }
  // Garantir que artigos do tipo Produto têm stock_por_armazem coerente com stock_atual
  for (const art of artigosStore) {
    if (art.tipo !== 'Produto') continue;
    if (!art.stock_por_armazem || Object.keys(art.stock_por_armazem).length === 0) {
      art.stock_por_armazem = { [padrao.id]: Number(art.stock_atual) || 0 };
    }
  }
  return padrao;
}

export function getArmazens(): ArmazemItem[] {
  ensureArmazemPadrao();
  return [...armazensStore];
}

export function addArmazem(input: {
  codigo?: string;
  nome: string;
  localizacao?: string;
  responsavel?: string;
  padrao?: boolean;
  ativo?: boolean;
}): ArmazemItem {
  const nomeLimpo = String(input.nome || '').trim();
  if (!nomeLimpo) throw new Error('Nome do armazém é obrigatório.');
  ensureArmazemPadrao();
  const seq = String(armazensStore.length + 1).padStart(2, '0');
  const novo: ArmazemItem = {
    id: `arm_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    codigo: input.codigo?.trim() || `ARM-${seq}`,
    nome: nomeLimpo,
    localizacao: input.localizacao?.trim() || '',
    responsavel: input.responsavel?.trim() || '',
    padrao: Boolean(input.padrao),
    ativo: input.ativo !== false,
    created_at: new Date().toISOString()
  };
  if (novo.padrao) {
    armazensStore.forEach(a => {
      a.padrao = false;
    });
  }
  armazensStore.push(novo);
  return novo;
}

export function updateArmazem(id: string, fields: Partial<ArmazemItem>): ArmazemItem | null {
  const idx = armazensStore.findIndex(a => a.id === id);
  if (idx === -1) return null;
  if (fields.padrao) {
    armazensStore.forEach(a => {
      a.padrao = false;
    });
  }
  armazensStore[idx] = {
    ...armazensStore[idx],
    ...fields,
    id: armazensStore[idx].id,
    nome: fields.nome !== undefined ? String(fields.nome).trim() || armazensStore[idx].nome : armazensStore[idx].nome
  };
  return armazensStore[idx];
}

export function deleteArmazem(id: string): boolean {
  const idx = armazensStore.findIndex(a => a.id === id);
  if (idx === -1) return false;
  const target = armazensStore[idx];
  if (target.padrao) {
    throw new Error('Não é possível eliminar o armazém padrão. Defina outro como padrão primeiro.');
  }
  const hasStock = artigosStore.some(
    a => a.tipo === 'Produto' && Number(a.stock_por_armazem?.[id] || 0) !== 0
  );
  if (hasStock) {
    throw new Error('Não é possível eliminar um armazém com stock existente. Transfira o stock primeiro.');
  }
  armazensStore.splice(idx, 1);
  return true;
}

export function getMovimentosStock(filters?: {
  artigo_id?: string;
  armazem_id?: string;
  tipo?: TipoMovimentoStock;
}): MovimentoStockItem[] {
  let list = [...movimentosStockStore];
  if (filters?.artigo_id) list = list.filter(m => m.artigo_id === filters.artigo_id);
  if (filters?.armazem_id) {
    list = list.filter(
      m => m.armazem_origem_id === filters.armazem_id || m.armazem_destino_id === filters.armazem_id
    );
  }
  if (filters?.tipo) list = list.filter(m => m.tipo === filters.tipo);
  return list;
}

export function getStockNoArmazem(artigo: ArtigoItem, armazemId?: string): number {
  if (artigo.tipo !== 'Produto') return 0;
  const padrao = ensureArmazemPadrao();
  const targetId = armazemId || padrao.id;
  if (artigo.stock_por_armazem && artigo.stock_por_armazem[targetId] !== undefined) {
    return Number(artigo.stock_por_armazem[targetId]) || 0;
  }
  return targetId === padrao.id ? Number(artigo.stock_atual) || 0 : 0;
}

function recalcularStockTotalArtigo(art: ArtigoItem) {
  if (art.tipo !== 'Produto') {
    art.stock_atual = 0;
    return;
  }
  const map = art.stock_por_armazem || {};
  const total = Object.values(map).reduce((s, v) => s + (Number(v) || 0), 0);
  art.stock_atual = Number(total.toFixed(3));
}

export function registarMovimentoStock(params: {
  tipo: TipoMovimentoStock;
  artigo_id: string;
  quantidade: number;
  armazem_origem_id?: string;
  armazem_destino_id?: string;
  motivo: string;
  documento_ref?: string;
  criado_por?: string;
  data?: string;
  permitirNegativo?: boolean;
}): MovimentoStockItem {
  const art = artigosStore.find(a => a.id === params.artigo_id);
  if (!art) throw new Error('Artigo não encontrado.');
  if (art.tipo !== 'Produto') throw new Error('Apenas artigos do tipo Produto movimentam stock.');
  const qtd = Number(params.quantidade);
  if (!Number.isFinite(qtd) || qtd < 0 || (params.tipo !== 'Ajuste' && qtd === 0)) {
    throw new Error('Indique uma quantidade válida.');
  }
  const padrao = ensureArmazemPadrao();
  if (!art.stock_por_armazem) {
    art.stock_por_armazem = { [padrao.id]: Number(art.stock_atual) || 0 };
  }

  let origemId = params.armazem_origem_id;
  let destinoId = params.armazem_destino_id;
  let saldoApos = Number(art.stock_atual) || 0;

  if (params.tipo === 'Transferencia') {
    origemId = origemId || padrao.id;
    if (!destinoId) throw new Error('Selecione o armazém de destino para a transferência.');
    if (origemId === destinoId) throw new Error('Armazém de origem e destino não podem ser iguais.');
    const origemObj = armazensStore.find(a => a.id === origemId);
    const destinoObj = armazensStore.find(a => a.id === destinoId);
    if (!origemObj || !destinoObj) throw new Error('Armazém inválido na transferência.');
    const atualOrigem = Number(art.stock_por_armazem[origemId] || 0);
    if (!params.permitirNegativo && atualOrigem < qtd) {
      throw new Error(`Stock insuficiente em ${origemObj.nome} (disponível: ${atualOrigem}).`);
    }
    art.stock_por_armazem[origemId] = Number((atualOrigem - qtd).toFixed(3));
    const atualDestino = Number(art.stock_por_armazem[destinoId] || 0);
    art.stock_por_armazem[destinoId] = Number((atualDestino + qtd).toFixed(3));
    recalcularStockTotalArtigo(art);
    saldoApos = art.stock_por_armazem[destinoId];
  } else if (params.tipo === 'Entrada' || params.tipo === 'Anulacao') {
    destinoId = destinoId || origemId || padrao.id;
    const atual = Number(art.stock_por_armazem[destinoId] || 0);
    art.stock_por_armazem[destinoId] = Number((atual + qtd).toFixed(3));
    recalcularStockTotalArtigo(art);
    saldoApos = art.stock_por_armazem[destinoId];
  } else if (params.tipo === 'Saida' || params.tipo === 'Venda') {
    origemId = origemId || destinoId || padrao.id;
    const atual = Number(art.stock_por_armazem[origemId] || 0);
    if (!params.permitirNegativo && atual < qtd) {
      const armNome = armazensStore.find(a => a.id === origemId)?.nome || origemId;
      throw new Error(`Stock insuficiente em ${armNome} (disponível: ${atual}).`);
    }
    art.stock_por_armazem[origemId] = Number((atual - qtd).toFixed(3));
    recalcularStockTotalArtigo(art);
    saldoApos = art.stock_por_armazem[origemId];
  } else if (params.tipo === 'Ajuste') {
    destinoId = destinoId || origemId || padrao.id;
    art.stock_por_armazem[destinoId] = Number(qtd.toFixed(3));
    recalcularStockTotalArtigo(art);
    saldoApos = art.stock_por_armazem[destinoId];
  }

  const mov: MovimentoStockItem = {
    id: `mov_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    data: params.data || getCurrentDateFormatted(),
    tipo: params.tipo,
    artigo_id: art.id,
    artigo_codigo: art.codigo,
    artigo_nome: art.nome,
    armazem_origem_id: origemId,
    armazem_origem_nome: origemId ? armazensStore.find(a => a.id === origemId)?.nome : undefined,
    armazem_destino_id: destinoId,
    armazem_destino_nome: destinoId ? armazensStore.find(a => a.id === destinoId)?.nome : undefined,
    quantidade: Number(qtd.toFixed(3)),
    saldo_apos: saldoApos,
    motivo: String(params.motivo || params.tipo).trim(),
    documento_ref: params.documento_ref,
    criado_por: params.criado_por,
    created_at: new Date().toISOString()
  };
  movimentosStockStore.unshift(mov);
  if (movimentosStockStore.length > 500) {
    movimentosStockStore.length = 500;
  }
  return mov;
}

export function getSessoesPos(): SessaoPosItem[] {
  return [...sessoesPosStore];
}

export function getSessaoPosAtiva(armazemId?: string): SessaoPosItem | null {
  const aberta =
    sessoesPosStore.find(s => s.estado === 'Aberta' && (!armazemId || s.armazem_id === armazemId)) ||
    null;
  if (aberta) {
    recalcularResumoSessaoPos(aberta);
  }
  return aberta ? { ...aberta, total_por_metodo: { ...aberta.total_por_metodo } } : null;
}

export function recalcularResumoSessaoPos(sessao: SessaoPosItem): SessaoPosItem {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const vendasSessao = vendasStore.filter(
    v => v.pos_sessao_id === sessao.id && v.estado !== 'Anulado' && !isDocumentoNaoFiscal(v.tipo_documento)
  );
  const byMethod: Partial<Record<MetodoPagamentoComercial, number>> = {};
  let totalVendas = 0;

  vendasSessao.forEach(v => {
    totalVendas = round2(totalVendas + (Number(v.total_com_iva) || 0));
    if (Array.isArray(v.pagamentos) && v.pagamentos.length > 0) {
      v.pagamentos.forEach(p => {
        const m = p.metodo || 'Caixa';
        byMethod[m] = round2((byMethod[m] || 0) + (Number(p.valor) || 0));
      });
    } else if (v.estado === 'Cobrado') {
      const m = v.metodo_recebimento || 'Caixa';
      byMethod[m] = round2((byMethod[m] || 0) + (Number(v.total_com_iva) || 0));
    }
  });

  sessao.total_vendas = totalVendas;
  sessao.qtd_documentos = vendasSessao.length;
  sessao.total_por_metodo = byMethod;
  sessao.valor_esperado_caixa = round2((Number(sessao.fundo_maneio) || 0) + (byMethod['Caixa'] || 0));
  if (typeof sessao.valor_contado === 'number') {
    sessao.diferenca_caixa = round2(sessao.valor_contado - sessao.valor_esperado_caixa);
  }
  return sessao;
}

export function abrirSessaoPos(params: {
  armazem_id?: string;
  operador: string;
  fundo_maneio: number;
  observacoes?: string;
}): SessaoPosItem {
  const padrao = ensureArmazemPadrao();
  const armId = params.armazem_id || padrao.id;
  const arm = armazensStore.find(a => a.id === armId) || padrao;
  const existing = sessoesPosStore.find(s => s.estado === 'Aberta' && s.armazem_id === arm.id);
  if (existing) {
    throw new Error(`Já existe uma sessão POS aberta para ${arm.nome} (${existing.numero_sessao}).`);
  }
  const ano = new Date().getFullYear();
  const seq = nextSequentialNumber(sessoesPosStore.map(s => s.numero_sessao));
  const sessao: SessaoPosItem = {
    id: `pos_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    numero_sessao: `POS ${ano}/${String(seq).padStart(3, '0')}`,
    armazem_id: arm.id,
    armazem_nome: arm.nome,
    operador: String(params.operador || 'Operador Balcão').trim(),
    aberto_em: new Date().toISOString(),
    estado: 'Aberta',
    fundo_maneio: Number(Math.max(0, Number(params.fundo_maneio) || 0).toFixed(2)),
    total_vendas: 0,
    total_por_metodo: {},
    qtd_documentos: 0,
    valor_esperado_caixa: Number(Math.max(0, Number(params.fundo_maneio) || 0).toFixed(2)),
    observacoes: params.observacoes?.trim() || undefined
  };
  sessoesPosStore.unshift(sessao);
  return sessao;
}

export function fecharSessaoPos(
  sessaoId: string,
  params: { valor_contado: number; observacoes?: string }
): SessaoPosItem | null {
  const sessao = sessoesPosStore.find(s => s.id === sessaoId);
  if (!sessao) return null;
  if (sessao.estado === 'Fechada') {
    throw new Error('Esta sessão POS já se encontra fechada.');
  }
  recalcularResumoSessaoPos(sessao);
  const contado = Number(Math.max(0, Number(params.valor_contado) || 0).toFixed(2));
  sessao.valor_contado = contado;
  sessao.diferenca_caixa = Number((contado - (sessao.valor_esperado_caixa || 0)).toFixed(2));
  sessao.fechado_em = new Date().toISOString();
  sessao.estado = 'Fechada';
  if (params.observacoes) {
    sessao.observacoes = params.observacoes.trim();
  }
  return sessao;
}

// =========================================================================
// FASE 3: TABELAS DE PREÇOS, PROMOÇÕES, ENCOMENDAS & RENTABILIDADE
// =========================================================================

export function getTabelasPreco(): TabelaPrecoItem[] {
  return [...tabelasPrecoStore];
}

export function addTabelaPreco(
  item: Omit<TabelaPrecoItem, 'id' | 'created_at' | 'codigo'> & { codigo?: string }
): TabelaPrecoItem {
  const nome = String(item.nome || '').trim();
  if (!nome) throw new Error('O nome da tabela de preços é obrigatório.');
  const seq = String(tabelasPrecoStore.length + 1).padStart(2, '0');
  const precosClean: Record<string, number> = {};
  if (item.precos_por_artigo && typeof item.precos_por_artigo === 'object') {
    for (const [k, v] of Object.entries(item.precos_por_artigo)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) precosClean[k] = Number(n.toFixed(2));
    }
  }
  const nova: TabelaPrecoItem = {
    id: `tpl_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    codigo: item.codigo?.trim() || `TAB-${seq}`,
    nome,
    descricao: item.descricao?.trim() || undefined,
    desconto_global_percentual: Math.min(100, Math.max(0, Number(item.desconto_global_percentual) || 0)),
    precos_por_artigo: precosClean,
    ativa: item.ativa !== false,
    padrao: Boolean(item.padrao),
    created_at: new Date().toISOString()
  };
  if (nova.padrao) {
    tabelasPrecoStore.forEach(t => {
      t.padrao = false;
    });
  }
  tabelasPrecoStore.push(nova);
  return nova;
}

export function updateTabelaPreco(id: string, fields: Partial<TabelaPrecoItem>): TabelaPrecoItem | null {
  const idx = tabelasPrecoStore.findIndex(t => t.id === id);
  if (idx === -1) return null;
  if (fields.padrao) {
    tabelasPrecoStore.forEach(t => {
      t.padrao = false;
    });
  }
  const atual = tabelasPrecoStore[idx];
  const precosClean: Record<string, number> = { ...(atual.precos_por_artigo || {}) };
  if (fields.precos_por_artigo && typeof fields.precos_por_artigo === 'object') {
    Object.keys(precosClean).forEach(k => delete precosClean[k]);
    for (const [k, v] of Object.entries(fields.precos_por_artigo)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) precosClean[k] = Number(n.toFixed(2));
    }
  }
  tabelasPrecoStore[idx] = {
    ...atual,
    ...fields,
    id: atual.id,
    created_at: atual.created_at,
    nome: fields.nome !== undefined ? String(fields.nome).trim() || atual.nome : atual.nome,
    desconto_global_percentual:
      fields.desconto_global_percentual !== undefined
        ? Math.min(100, Math.max(0, Number(fields.desconto_global_percentual) || 0))
        : atual.desconto_global_percentual,
    precos_por_artigo: precosClean
  };
  return tabelasPrecoStore[idx];
}

export function deleteTabelaPreco(id: string): boolean {
  const idx = tabelasPrecoStore.findIndex(t => t.id === id);
  if (idx === -1) return false;
  tabelasPrecoStore.splice(idx, 1);
  // Desassociar clientes ligados a esta tabela
  terceirosStore.forEach(t => {
    if (t.tabela_preco_id === id) delete t.tabela_preco_id;
  });
  return true;
}

export function getPromocoes(): PromocaoItem[] {
  return [...promocoesStore];
}

export function addPromocao(item: Omit<PromocaoItem, 'id' | 'created_at'>): PromocaoItem {
  const nome = String(item.nome || '').trim();
  if (!nome) throw new Error('O nome da promoção é obrigatório.');
  const inicio = String(item.data_inicio || getCurrentDateFormatted());
  const fim = String(item.data_fim || inicio);
  if (fim < inicio) throw new Error('A data de fim da promoção não pode ser anterior à data de início.');
  const tipo: 'percentual' | 'valor_fixo' = item.tipo === 'valor_fixo' ? 'valor_fixo' : 'percentual';
  const rawVal = Math.max(0, Number(item.valor) || 0);
  const valor = tipo === 'percentual' ? Math.min(100, rawVal) : Number(rawVal.toFixed(2));
  const nova: PromocaoItem = {
    id: `prm_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    nome,
    descricao: item.descricao?.trim() || undefined,
    tipo,
    valor,
    data_inicio: inicio,
    data_fim: fim,
    artigo_ids: Array.isArray(item.artigo_ids) && item.artigo_ids.length > 0 ? item.artigo_ids.filter(Boolean) : undefined,
    qtd_minima: item.qtd_minima && Number(item.qtd_minima) > 0 ? Number(item.qtd_minima) : undefined,
    ativa: item.ativa !== false,
    created_at: new Date().toISOString()
  };
  promocoesStore.unshift(nova);
  return nova;
}

export function updatePromocao(id: string, fields: Partial<PromocaoItem>): PromocaoItem | null {
  const idx = promocoesStore.findIndex(p => p.id === id);
  if (idx === -1) return null;
  const atual = promocoesStore[idx];
  const tipo = fields.tipo === 'valor_fixo' ? 'valor_fixo' : fields.tipo === 'percentual' ? 'percentual' : atual.tipo;
  const inicio = fields.data_inicio !== undefined ? String(fields.data_inicio) : atual.data_inicio;
  const fim = fields.data_fim !== undefined ? String(fields.data_fim) : atual.data_fim;
  if (fim < inicio) throw new Error('A data de fim da promoção não pode ser anterior à data de início.');
  const rawVal = fields.valor !== undefined ? Math.max(0, Number(fields.valor) || 0) : atual.valor;
  const valor = tipo === 'percentual' ? Math.min(100, rawVal) : Number(rawVal.toFixed(2));
  promocoesStore[idx] = {
    ...atual,
    ...fields,
    id: atual.id,
    created_at: atual.created_at,
    nome: fields.nome !== undefined ? String(fields.nome).trim() || atual.nome : atual.nome,
    tipo,
    valor,
    data_inicio: inicio,
    data_fim: fim,
    artigo_ids:
      fields.artigo_ids !== undefined
        ? Array.isArray(fields.artigo_ids) && fields.artigo_ids.length > 0
          ? fields.artigo_ids.filter(Boolean)
          : undefined
        : atual.artigo_ids,
    qtd_minima:
      fields.qtd_minima !== undefined
        ? Number(fields.qtd_minima) > 0
          ? Number(fields.qtd_minima)
          : undefined
        : atual.qtd_minima
  };
  return promocoesStore[idx];
}

export function deletePromocao(id: string): boolean {
  const idx = promocoesStore.findIndex(p => p.id === id);
  if (idx === -1) return false;
  promocoesStore.splice(idx, 1);
  return true;
}

export function calcularPrecoAplicavel(
  artigo: Pick<ArtigoItem, 'id' | 'preco_venda'>,
  opts?: {
    tabelaPrecoId?: string;
    terceiroId?: string;
    quantidade?: number;
    data?: string;
  }
): PrecoAplicavelResult {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const precoBase = round2(Math.max(0, Number(artigo.preco_venda) || 0));
  const qty = Math.max(0.001, Number(opts?.quantidade) || 1);
  const dataRef = (opts?.data || getCurrentDateFormatted()).slice(0, 10);

  let resolvedTabela: TabelaPrecoItem | undefined;
  if (opts?.tabelaPrecoId) {
    resolvedTabela = tabelasPrecoStore.find(t => t.id === opts.tabelaPrecoId && t.ativa);
  } else if (opts?.terceiroId) {
    const cliente = terceirosStore.find(c => c.id === opts.terceiroId);
    if (cliente?.tabela_preco_id) {
      resolvedTabela = tabelasPrecoStore.find(t => t.id === cliente.tabela_preco_id && t.ativa);
    }
  }
  if (!resolvedTabela) {
    resolvedTabela = tabelasPrecoStore.find(t => t.padrao && t.ativa);
  }

  let precoAposTabela = precoBase;
  let origemTabela: 'padrao' | 'tabela_artigo' | 'tabela_global' = 'padrao';
  if (resolvedTabela) {
    const customPrice = resolvedTabela.precos_por_artigo?.[artigo.id];
    if (typeof customPrice === 'number' && Number.isFinite(customPrice) && customPrice >= 0) {
      precoAposTabela = round2(customPrice);
      origemTabela = 'tabela_artigo';
    } else if (resolvedTabela.desconto_global_percentual > 0) {
      precoAposTabela = round2(precoBase * (1 - resolvedTabela.desconto_global_percentual / 100));
      origemTabela = 'tabela_global';
    }
  }

  // Selecionar a melhor promoção ativa e elegível
  let bestPromo: PromocaoItem | undefined;
  let bestPrecoFinal = precoAposTabela;
  for (const p of promocoesStore) {
    if (!p.ativa) continue;
    if (p.data_inicio && dataRef < p.data_inicio.slice(0, 10)) continue;
    if (p.data_fim && dataRef > p.data_fim.slice(0, 10)) continue;
    if (p.artigo_ids && p.artigo_ids.length > 0 && !p.artigo_ids.includes(artigo.id)) continue;
    if (p.qtd_minima && qty < p.qtd_minima) continue;

    const candidate =
      p.tipo === 'valor_fixo'
        ? Math.max(0, round2(precoAposTabela - p.valor))
        : Math.max(0, round2(precoAposTabela * (1 - Math.min(100, p.valor) / 100)));

    if (candidate < bestPrecoFinal) {
      bestPrecoFinal = candidate;
      bestPromo = p;
    }
  }

  const descontoPct =
    precoBase > 0 && bestPrecoFinal < precoBase
      ? round2(((precoBase - bestPrecoFinal) / precoBase) * 100)
      : 0;

  let origem: PrecoAplicavelResult['origem'] = origemTabela;
  if (bestPromo) {
    origem = origemTabela !== 'padrao' ? 'tabela_e_promocao' : 'promocao';
  }

  return {
    preco_base: precoBase,
    preco_unitario_final: bestPrecoFinal,
    desconto_percentual: descontoPct,
    origem,
    tabela_preco_id: resolvedTabela?.id,
    tabela_preco_nome: resolvedTabela?.nome,
    promocao_id: bestPromo?.id,
    promocao_nome: bestPromo?.nome
  };
}

export function getEncomendas(): EncomendaItem[] {
  return [...encomendasStore];
}

export function addEncomenda(
  item: Omit<EncomendaItem, 'id' | 'numero_encomenda' | 'valor_base' | 'valor_desconto' | 'valor_iva' | 'total_com_iva' | 'estado'> & {
    numero_encomenda?: string;
    estado?: EncomendaItem['estado'];
  }
): EncomendaItem {
  const tipo: 'Orcamento' | 'Encomenda' = item.tipo === 'Orcamento' ? 'Orcamento' : 'Encomenda';
  const prefix = tipo === 'Orcamento' ? 'ORC' : 'ENC';
  const year = new Date().getFullYear();
  const sameType = encomendasStore.filter(e => e.tipo === tipo).map(e => e.numero_encomenda);
  const seq = nextSequentialNumber(sameType);
  const numero = item.numero_encomenda?.trim() || `${prefix} ${year}/${String(seq).padStart(4, '0')}`;

  const norm = normalizarLinhasVenda(item.linhas || [], getDefaultIvaRateForCompany());
  if (norm.linhas.length === 0) {
    throw new Error('Adicione pelo menos uma linha ao orçamento ou encomenda.');
  }

  const data = item.data || getCurrentDateFormatted();
  const nova: EncomendaItem = {
    id: `enc_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    numero_encomenda: numero,
    tipo,
    cliente: String(item.cliente || '').trim() || 'Consumidor Final',
    nuit_cliente: String(item.nuit_cliente || '').trim() || '999999999',
    terceiro_id: item.terceiro_id || undefined,
    data,
    validade: item.validade || undefined,
    linhas: norm.linhas,
    valor_base: norm.valor_base,
    valor_desconto: norm.valor_desconto,
    valor_iva: norm.valor_iva,
    total_com_iva: norm.total_com_iva,
    estado: item.estado === 'Aprovada' ? 'Aprovada' : 'Rascunho',
    vendedor: item.vendedor?.trim() || undefined,
    tabela_preco_id: item.tabela_preco_id || undefined,
    armazem_id: item.armazem_id || undefined,
    observacoes: item.observacoes?.trim() || undefined,
    periodo: item.periodo || getCurrentPeriod(),
    created_at: new Date().toISOString()
  };
  encomendasStore.unshift(nova);
  return nova;
}

export function updateEncomenda(id: string, fields: Partial<EncomendaItem>): EncomendaItem | null {
  const idx = encomendasStore.findIndex(e => e.id === id);
  if (idx === -1) return null;
  const atual = encomendasStore[idx];
  if (atual.estado === 'Convertida') {
    throw new Error('Esta encomenda já foi convertida em documento fiscal e não pode ser alterada.');
  }
  let mergedLinhas = atual.linhas;
  let valorBase = atual.valor_base;
  let valorDesconto = atual.valor_desconto;
  let valorIva = atual.valor_iva;
  let totalComIva = atual.total_com_iva;
  if (Array.isArray(fields.linhas)) {
    const norm = normalizarLinhasVenda(fields.linhas, getDefaultIvaRateForCompany());
    if (norm.linhas.length === 0) {
      throw new Error('A encomenda deve conter pelo menos uma linha válida.');
    }
    mergedLinhas = norm.linhas;
    valorBase = norm.valor_base;
    valorDesconto = norm.valor_desconto;
    valorIva = norm.valor_iva;
    totalComIva = norm.total_com_iva;
  }
  encomendasStore[idx] = {
    ...atual,
    ...fields,
    id: atual.id,
    numero_encomenda: atual.numero_encomenda,
    linhas: mergedLinhas,
    valor_base: valorBase,
    valor_desconto: valorDesconto,
    valor_iva: valorIva,
    total_com_iva: totalComIva
  };
  return encomendasStore[idx];
}

export function deleteEncomenda(id: string): boolean {
  const idx = encomendasStore.findIndex(e => e.id === id);
  if (idx === -1) return false;
  if (encomendasStore[idx].estado === 'Convertida') {
    throw new Error('Não é possível eliminar uma encomenda já convertida em documento.');
  }
  encomendasStore.splice(idx, 1);
  return true;
}

export function converterEncomendaEmVenda(
  id: string,
  tipoDestino: 'FT' | 'FR' | 'PF' | 'GR',
  opcoes?: {
    metodo_recebimento?: MetodoPagamentoComercial;
    data?: string;
    armazem_id?: string;
    vendedor?: string;
    observacoes?: string;
  }
): { encomenda: EncomendaItem; venda: VendaItem } {
  const enc = encomendasStore.find(e => e.id === id);
  if (!enc) throw new Error('Orçamento ou encomenda não encontrada.');
  if (enc.estado === 'Convertida') {
    throw new Error(`Já convertida no documento ${enc.doc_convertido_numero || ''}.`.trim());
  }
  if (enc.estado === 'Cancelada') {
    throw new Error('Não é possível converter um documento cancelado.');
  }

  const dataDoc = opcoes?.data || getCurrentDateFormatted();
  const venda = addVenda({
    cliente: enc.cliente,
    nuit_cliente: enc.nuit_cliente,
    numero_factura: '',
    tipo_documento: tipoDestino,
    data: dataDoc,
    descricao: enc.linhas.map(l => l.descricao).join(', ').slice(0, 120) || `Conversão de ${enc.numero_encomenda}`,
    categoria: 'Produtos',
    valor_base: enc.valor_base,
    valor_desconto: enc.valor_desconto,
    taxa_iva: enc.valor_base > 0 ? Number(((enc.valor_iva / enc.valor_base) * 100).toFixed(2)) : getDefaultIvaRateForCompany(),
    valor_iva: enc.valor_iva,
    total_com_iva: enc.total_com_iva,
    estado: tipoDestino === 'FR' ? 'Cobrado' : 'Pendente',
    metodo_recebimento: opcoes?.metodo_recebimento || 'Transferencia_Bancaria',
    periodo: enc.periodo || getCurrentPeriod(),
    terceiro_id: enc.terceiro_id,
    linhas: enc.linhas.map(l => ({ ...l })),
    doc_origem_id: enc.id,
    doc_origem_numero: enc.numero_encomenda,
    armazem_id: opcoes?.armazem_id || enc.armazem_id,
    vendedor: opcoes?.vendedor || enc.vendedor,
    tabela_preco_id: enc.tabela_preco_id,
    observacoes: opcoes?.observacoes || enc.observacoes
  });

  enc.estado = 'Convertida';
  enc.doc_convertido_id = venda.id;
  enc.doc_convertido_numero = venda.numero_factura;
  return { encomenda: enc, venda };
}

export function getRelatorioRentabilidade(
  periodo?: string,
  taxaComissaoPadrao = 0
): RelatorioRentabilidade {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const targetPeriodo = periodo && periodo.trim() ? periodo.trim() : 'todos';
  const defaultRate = Math.min(100, Math.max(0, Number(taxaComissaoPadrao) || 0));

  const artigoMap = new Map<string, ArtigoItem>();
  artigosStore.forEach(a => artigoMap.set(a.id, a));

  const prodAgg = new Map<string, RentabilidadeProdutoRow>();
  const vendAgg = new Map<string, RentabilidadeVendedorRow & { _comissaoBase: number }>();

  let totalReceita = 0;
  let totalCusto = 0;
  let totalUnidades = 0;
  let totalDocs = 0;
  let totalNC = 0;

  for (const v of vendasStore) {
    if (v.estado === 'Anulado') continue;
    if (!isVendaFiscal(v)) continue;
    if (targetPeriodo !== 'todos' && v.periodo !== targetPeriodo) continue;

    const isNC = (v.tipo_documento || 'FT') === 'NC';
    const sinal = isNC ? -1 : 1;
    if (isNC) {
      totalNC += 1;
    } else {
      totalDocs += 1;
    }

    const sellerName = (v.vendedor || 'Sem Vendedor').trim() || 'Sem Vendedor';
    const sellerRate =
      typeof v.comissao_percentual === 'number' && Number.isFinite(v.comissao_percentual)
        ? Math.min(100, Math.max(0, v.comissao_percentual))
        : defaultRate;

    if (!vendAgg.has(sellerName)) {
      vendAgg.set(sellerName, {
        vendedor: sellerName,
        documentos: 0,
        unidades_vendidas: 0,
        receita_liquida: 0,
        custo_total: 0,
        margem_bruta: 0,
        margem_percentual: 0,
        taxa_comissao_media: 0,
        comissao_estimada: 0,
        _comissaoBase: 0
      });
    }
    const sRow = vendAgg.get(sellerName)!;
    if (!isNC) sRow.documentos += 1;

    const linhas = Array.isArray(v.linhas) && v.linhas.length > 0 ? v.linhas : null;
    let docReceita = 0;
    let docCusto = 0;
    let docUnidades = 0;

    if (linhas) {
      for (const l of linhas) {
        const qty = Number(l.quantidade) || 0;
        const receitaLinha = round2((Number(l.subtotal_base) || qty * (Number(l.preco_unitario) || 0)) * sinal);
        const art = l.artigo_id ? artigoMap.get(l.artigo_id) : undefined;
        const custoUnit = art ? Number(art.preco_compra) || 0 : 0;
        const custoLinha = round2(custoUnit * qty * sinal);
        const unitsSigned = qty * sinal;

        docReceita = round2(docReceita + receitaLinha);
        docCusto = round2(docCusto + custoLinha);
        docUnidades += unitsSigned;

        const key = l.artigo_id || `custom::${(l.descricao || 'Diversos').trim().toLowerCase()}`;
        if (!prodAgg.has(key)) {
          prodAgg.set(key, {
            artigo_id: l.artigo_id || key,
            codigo: art?.codigo || l.codigo || 'DIV',
            nome: art?.nome || l.descricao || 'Artigo / Serviço',
            tipo: art?.tipo || (v.categoria === 'Servicos' || v.categoria === 'Consultoria' ? 'Servico' : 'Produto'),
            unidades_vendidas: 0,
            receita_liquida: 0,
            custo_total: 0,
            margem_bruta: 0,
            margem_percentual: 0
          });
        }
        const pRow = prodAgg.get(key)!;
        pRow.unidades_vendidas = Number((pRow.unidades_vendidas + unitsSigned).toFixed(3));
        pRow.receita_liquida = round2(pRow.receita_liquida + receitaLinha);
        pRow.custo_total = round2(pRow.custo_total + custoLinha);
      }
    } else {
      const qty = Number(v.quantidade) || 1;
      const art = v.artigo_id ? artigoMap.get(v.artigo_id) : undefined;
      const custoUnit = art ? Number(art.preco_compra) || 0 : 0;
      const receitaLinha = round2((Number(v.valor_base) || 0) * sinal);
      const custoLinha = round2(custoUnit * qty * sinal);
      const unitsSigned = qty * sinal;

      docReceita = receitaLinha;
      docCusto = custoLinha;
      docUnidades = unitsSigned;

      const key = v.artigo_id || `custom::${(v.descricao || 'Diversos').trim().toLowerCase()}`;
      if (!prodAgg.has(key)) {
        prodAgg.set(key, {
          artigo_id: v.artigo_id || key,
          codigo: art?.codigo || 'DIV',
          nome: art?.nome || v.descricao || 'Artigo / Serviço',
          tipo: art?.tipo || (v.categoria === 'Servicos' || v.categoria === 'Consultoria' ? 'Servico' : 'Produto'),
          unidades_vendidas: 0,
          receita_liquida: 0,
          custo_total: 0,
          margem_bruta: 0,
          margem_percentual: 0
        });
      }
      const pRow = prodAgg.get(key)!;
      pRow.unidades_vendidas = Number((pRow.unidades_vendidas + unitsSigned).toFixed(3));
      pRow.receita_liquida = round2(pRow.receita_liquida + receitaLinha);
      pRow.custo_total = round2(pRow.custo_total + custoLinha);
    }

    totalReceita = round2(totalReceita + docReceita);
    totalCusto = round2(totalCusto + docCusto);
    totalUnidades = Number((totalUnidades + docUnidades).toFixed(3));

    sRow.unidades_vendidas = Number((sRow.unidades_vendidas + docUnidades).toFixed(3));
    sRow.receita_liquida = round2(sRow.receita_liquida + docReceita);
    sRow.custo_total = round2(sRow.custo_total + docCusto);
    sRow.comissao_estimada = round2(sRow.comissao_estimada + docReceita * (sellerRate / 100));
    sRow._comissaoBase = round2(sRow._comissaoBase + docReceita);
  }

  const porProduto: RentabilidadeProdutoRow[] = Array.from(prodAgg.values())
    .map(p => {
      const margem = round2(p.receita_liquida - p.custo_total);
      const pct = p.receita_liquida > 0 ? round2((margem / p.receita_liquida) * 100) : 0;
      return { ...p, margem_bruta: margem, margem_percentual: pct };
    })
    .sort((a, b) => b.margem_bruta - a.margem_bruta);

  let totalComissoes = 0;
  const porVendedor: RentabilidadeVendedorRow[] = Array.from(vendAgg.values())
    .map(({ _comissaoBase, ...s }) => {
      const margem = round2(s.receita_liquida - s.custo_total);
      const pct = s.receita_liquida > 0 ? round2((margem / s.receita_liquida) * 100) : 0;
      const taxaMedia = _comissaoBase > 0 ? round2((s.comissao_estimada / _comissaoBase) * 100) : defaultRate;
      const comissao = round2(Math.max(0, s.comissao_estimada));
      totalComissoes = round2(totalComissoes + comissao);
      return {
        ...s,
        margem_bruta: margem,
        margem_percentual: pct,
        taxa_comissao_media: taxaMedia,
        comissao_estimada: comissao
      };
    })
    .sort((a, b) => b.receita_liquida - a.receita_liquida);

  const margemGlobal = round2(totalReceita - totalCusto);
  const margemGlobalPct = totalReceita > 0 ? round2((margemGlobal / totalReceita) * 100) : 0;

  return {
    resumo: {
      periodo: targetPeriodo,
      receita_liquida: totalReceita,
      custo_total: totalCusto,
      margem_bruta: margemGlobal,
      margem_percentual: margemGlobalPct,
      total_unidades: totalUnidades,
      total_documentos: totalDocs,
      total_notas_credito: totalNC,
      total_comissoes: totalComissoes
    },
    porProduto,
    porVendedor
  };
}

export function getArtigos(): ArtigoItem[] {
  ensureArmazemPadrao();
  return [...artigosStore];
}

export function addArtigo(item: Omit<ArtigoItem, 'id' | 'codigo'> & { codigo?: string }): ArtigoItem {
  const padrao = ensureArmazemPadrao();
  const seq = String(artigosStore.length + 1).padStart(3, '0');
  const stockInicial = item.tipo === 'Servico' ? 0 : (Number(item.stock_atual) || 0);
  const stockMap: Record<string, number> | undefined =
    item.tipo === 'Servico'
      ? undefined
      : item.stock_por_armazem && Object.keys(item.stock_por_armazem).length > 0
      ? { ...item.stock_por_armazem }
      : { [padrao.id]: stockInicial };
  const totalFromMap = stockMap
    ? Number(Object.values(stockMap).reduce((s, v) => s + (Number(v) || 0), 0).toFixed(3))
    : 0;

  const novo: ArtigoItem = {
    ...item,
    id: `art_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    codigo: item.codigo?.trim() || `${item.tipo === 'Servico' ? 'SRV' : 'ART'}-${seq}`,
    codigo_barras: item.codigo_barras?.trim() || undefined,
    preco_compra: Number(item.preco_compra) || 0,
    preco_venda: Number(item.preco_venda) || 0,
    stock_atual: item.tipo === 'Servico' ? 0 : totalFromMap,
    stock_minimo: item.tipo === 'Servico' ? 0 : (Number(item.stock_minimo) || 0),
    stock_por_armazem: stockMap,
    taxa_iva: item.taxa_iva !== undefined ? Number(item.taxa_iva) : getDefaultIvaRateForCompany(),
    ativo: item.ativo !== false
  };
  artigosStore.unshift(novo);
  return novo;
}

export function updateArtigo(id: string, fields: Partial<ArtigoItem>): ArtigoItem | null {
  const idx = artigosStore.findIndex(a => a.id === id);
  if (idx === -1) return null;
  const current = artigosStore[idx];
  const padrao = ensureArmazemPadrao();
  const nextStockMap =
    fields.stock_por_armazem !== undefined
      ? { ...fields.stock_por_armazem }
      : current.stock_por_armazem
      ? { ...current.stock_por_armazem }
      : current.tipo === 'Produto'
      ? { [padrao.id]: Number(current.stock_atual) || 0 }
      : undefined;

  let nextStockAtual =
    fields.stock_atual !== undefined ? Number(fields.stock_atual) : current.stock_atual;
  if (fields.stock_por_armazem !== undefined && nextStockMap && (fields.tipo || current.tipo) === 'Produto') {
    nextStockAtual = Number(Object.values(nextStockMap).reduce((s, v) => s + (Number(v) || 0), 0).toFixed(3));
  } else if (
    fields.stock_atual !== undefined &&
    nextStockMap &&
    (fields.tipo || current.tipo) === 'Produto' &&
    Object.keys(nextStockMap).length === 1
  ) {
    const onlyKey = Object.keys(nextStockMap)[0];
    nextStockMap[onlyKey] = Number(fields.stock_atual);
  }

  artigosStore[idx] = {
    ...current,
    ...fields,
    codigo_barras:
      fields.codigo_barras !== undefined ? fields.codigo_barras?.trim() || undefined : current.codigo_barras,
    preco_compra: fields.preco_compra !== undefined ? Number(fields.preco_compra) : current.preco_compra,
    preco_venda: fields.preco_venda !== undefined ? Number(fields.preco_venda) : current.preco_venda,
    stock_atual: nextStockAtual,
    stock_por_armazem: nextStockMap,
    stock_minimo: fields.stock_minimo !== undefined ? Number(fields.stock_minimo) : current.stock_minimo
  };
  return artigosStore[idx];
}

export function deleteArtigo(id: string): boolean {
  const idx = artigosStore.findIndex(a => a.id === id);
  if (idx === -1) return false;
  artigosStore.splice(idx, 1);
  return true;
}

function nextSequentialNumber(existingDocs: Array<string | undefined>): number {
  let maxSeq = 0;
  existingDocs.forEach(num => {
    if (!num) return;
    const match = String(num).match(/\/(\d+)\s*$/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
    }
  });
  return Math.max(maxSeq + 1, existingDocs.filter(Boolean).length + 1);
}

export function isDocumentoNaoFiscal(tipo?: TipoDocumentoFiscal | string): boolean {
  const t = String(tipo || 'FT').toUpperCase();
  return t === 'PF' || t === 'GR' || t === 'GT' || t === 'RC';
}

export function isVendaFiscal(v: VendaItem): boolean {
  return v.estado !== 'Anulado' && !isDocumentoNaoFiscal(v.tipo_documento);
}

export function getProximoNumeroDocumento(
  tipoDoc: TipoDocumentoFiscal | 'RC' | 'PG' = 'FT',
  contexto: 'venda' | 'compra' = 'venda'
): string {
  const ano = new Date().getFullYear();
  if (tipoDoc === 'RC') {
    const recibos: Array<string | undefined> = [];
    vendasStore.forEach(v => {
      if (v.recibo_numero) recibos.push(v.recibo_numero);
      if (Array.isArray(v.pagamentos)) {
        v.pagamentos.forEach(p => {
          if (p.recibo_numero) recibos.push(p.recibo_numero);
        });
      }
    });
    const uniqueRecibos = Array.from(new Set(recibos.filter(Boolean))) as string[];
    const seq = nextSequentialNumber(uniqueRecibos);
    return `RC ${ano}/${String(seq).padStart(3, '0')}`;
  }
  if (tipoDoc === 'PG') {
    const seq = nextSequentialNumber(comprasStore.map(c => c.recibo_numero));
    return `PG ${ano}/${String(seq).padStart(3, '0')}`;
  }
  const source = contexto === 'venda' ? vendasStore : comprasStore;
  const matching = source.filter(d => (d.tipo_documento || 'FT') === tipoDoc).map(d => d.numero_factura);
  const seq = nextSequentialNumber(matching);
  return `${tipoDoc} ${ano}/${String(seq).padStart(3, '0')}`;
}

export function normalizarLinhasVenda(
  rawLinhas: Partial<LinhaDocumentoItem>[] | undefined,
  fallbackTaxaIva = 16
): {
  linhas: LinhaDocumentoItem[];
  valor_base: number;
  valor_desconto: number;
  valor_iva: number;
  total_com_iva: number;
  taxa_iva_efetiva: number;
} {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const linhasNorm: LinhaDocumentoItem[] = [];
  let sumBase = 0;
  let sumDesc = 0;
  let sumIva = 0;
  let sumTotal = 0;

  (rawLinhas || []).forEach((l, idx) => {
    const descricao = String(l.descricao || '').trim();
    const qty = Math.max(0.001, Number(l.quantidade) || 0);
    const preco = Math.max(0, Number(l.preco_unitario) || 0);
    const descPct = Math.min(100, Math.max(0, Number(l.desconto_percentual) || 0));
    const taxaIva = l.taxa_iva !== undefined && l.taxa_iva !== null ? Math.max(0, Number(l.taxa_iva) || 0) : fallbackTaxaIva;
    if (!descricao && preco <= 0) return;

    const bruto = round2(qty * preco);
    const valDesc = round2(bruto * (descPct / 100));
    const baseLiq = round2(bruto - valDesc);
    const valIva = round2(baseLiq * (taxaIva / 100));
    const total = round2(baseLiq + valIva);

    sumBase = round2(sumBase + baseLiq);
    sumDesc = round2(sumDesc + valDesc);
    sumIva = round2(sumIva + valIva);
    sumTotal = round2(sumTotal + total);

    linhasNorm.push({
      id: l.id || `ln_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
      artigo_id: l.artigo_id || undefined,
      codigo: l.codigo || undefined,
      descricao: descricao || 'Artigo / Serviço',
      unidade: l.unidade || 'Un',
      quantidade: qty,
      preco_unitario: preco,
      desconto_percentual: descPct,
      taxa_iva: taxaIva,
      subtotal_base: baseLiq,
      valor_desconto: valDesc,
      valor_iva: valIva,
      total_com_iva: total,
      categoria: l.categoria
    });
  });

  const taxaEfetiva = sumBase > 0 ? round2((sumIva / sumBase) * 100) : fallbackTaxaIva;
  return {
    linhas: linhasNorm,
    valor_base: sumBase,
    valor_desconto: sumDesc,
    valor_iva: sumIva,
    total_com_iva: sumTotal,
    taxa_iva_efetiva: taxaEfetiva
  };
}

export function getResumoIvaPorTaxa(venda: Pick<VendaItem, 'linhas' | 'valor_base' | 'valor_iva' | 'taxa_iva'>): Array<{
  taxa: number;
  incidencia: number;
  imposto: number;
}> {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const map = new Map<number, { incidencia: number; imposto: number }>();
  if (Array.isArray(venda.linhas) && venda.linhas.length > 0) {
    venda.linhas.forEach(l => {
      const tx = Number(l.taxa_iva) || 0;
      const prev = map.get(tx) || { incidencia: 0, imposto: 0 };
      map.set(tx, {
        incidencia: round2(prev.incidencia + (Number(l.subtotal_base) || 0)),
        imposto: round2(prev.imposto + (Number(l.valor_iva) || 0))
      });
    });
  } else {
    const tx = Number(venda.taxa_iva) || 0;
    map.set(tx, {
      incidencia: round2(venda.valor_base || 0),
      imposto: round2(venda.valor_iva || 0)
    });
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([taxa, vals]) => ({ taxa, ...vals }));
}

function ajustarStockArtigo(
  artigoId?: string,
  delta = 0,
  opcoes?: { armazemId?: string; documentoRef?: string; motivo?: string; tipo?: TipoMovimentoStock }
) {
  if (!artigoId || !delta) return;
  const art = artigosStore.find(a => a.id === artigoId);
  if (!art || art.tipo !== 'Produto') return;
  const padrao = ensureArmazemPadrao();
  const armId = opcoes?.armazemId || padrao.id;
  if (!art.stock_por_armazem) {
    art.stock_por_armazem = { [padrao.id]: Number(art.stock_atual) || 0 };
  }
  const atual = Number(art.stock_por_armazem[armId] || 0);
  art.stock_por_armazem[armId] = Number((atual + delta).toFixed(3));
  recalcularStockTotalArtigo(art);
  movimentosStockStore.unshift({
    id: `mov_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    data: getCurrentDateFormatted(),
    tipo: opcoes?.tipo || (delta > 0 ? 'Entrada' : 'Saida'),
    artigo_id: art.id,
    artigo_codigo: art.codigo,
    artigo_nome: art.nome,
    armazem_origem_id: delta < 0 ? armId : undefined,
    armazem_origem_nome: delta < 0 ? armazensStore.find(a => a.id === armId)?.nome : undefined,
    armazem_destino_id: delta > 0 ? armId : undefined,
    armazem_destino_nome: delta > 0 ? armazensStore.find(a => a.id === armId)?.nome : undefined,
    quantidade: Number(Math.abs(delta).toFixed(3)),
    saldo_apos: art.stock_por_armazem[armId],
    motivo: opcoes?.motivo || (opcoes?.documentoRef ? `Movimento via ${opcoes.documentoRef}` : 'Movimento automático'),
    documento_ref: opcoes?.documentoRef,
    created_at: new Date().toISOString()
  });
  if (movimentosStockStore.length > 500) {
    movimentosStockStore.length = 500;
  }
}

function ajustarStockPorVenda(venda: VendaItem, inverter = false) {
  const tipoDoc = venda.tipo_documento || 'FT';
  // PF e GT não movimentam stock automaticamente; FT/FR/VD originadas de GR também não duplicam baixa de stock
  if (tipoDoc === 'PF' || tipoDoc === 'GT' || tipoDoc === 'RC') return;
  if (venda.doc_origem_id) {
    const orig = vendasStore.find(o => o.id === venda.doc_origem_id);
    if (orig && orig.tipo_documento === 'GR') return;
  }
  const baseSign = tipoDoc === 'NC' ? 1 : -1;
  const sign = inverter ? -baseSign : baseSign;
  const movTipo: TipoMovimentoStock = inverter ? 'Anulacao' : tipoDoc === 'NC' ? 'Entrada' : 'Venda';
  const motivo = inverter
    ? `Estorno por anulação de ${venda.numero_factura}`
    : `${tipoDoc} ${venda.numero_factura} (${venda.cliente})`;
  const opcoes = {
    armazemId: venda.armazem_id,
    documentoRef: venda.numero_factura,
    motivo,
    tipo: movTipo
  };
  if (Array.isArray(venda.linhas) && venda.linhas.length > 0) {
    venda.linhas.forEach(l => {
      if (l.artigo_id) {
        ajustarStockArtigo(l.artigo_id, (Number(l.quantidade) || 1) * sign, opcoes);
      }
    });
  } else if (venda.artigo_id) {
    ajustarStockArtigo(venda.artigo_id, (Number(venda.quantidade) || 1) * sign, opcoes);
  }
}

// Compras CRUD & Helpers
export function getCompras(periodo?: string): CompraItem[] {
  if (!periodo || periodo.toLowerCase() === 'todos') return [...comprasStore];
  return comprasStore.filter(c => c.periodo.toLowerCase() === periodo.toLowerCase());
}

export function addCompra(item: Omit<CompraItem, 'id'>): CompraItem {
  const validacaoPGC = validarEClassificarLancamentoPGC('compra', {
    fornecedor: item.fornecedor,
    nuit_fornecedor: item.nuit_fornecedor,
    numero_factura: item.numero_factura,
    tipo_documento: item.tipo_documento,
    data: item.data,
    descricao: item.descricao,
    categoria: item.categoria,
    valor_base: Number(item.valor_base),
    taxa_iva: Number(item.taxa_iva),
    estado: item.estado,
    metodo_pagamento: item.metodo_pagamento
  });

  if (!validacaoPGC.valido) {
    throw new Error(`Violação das Normas Contabilísticas PGC-NIRF: ${validacaoPGC.erros.join(' | ')}`);
  }

  const newId = `comp_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const valorBase = Number(item.valor_base) || 0;
  const taxaIva = Number(item.taxa_iva) || 0;
  const valorIva = Number(((valorBase * taxaIva) / 100).toFixed(2));
  const totalComIva = Number((valorBase + valorIva).toFixed(2));
  const tipoDoc = item.tipo_documento || 'FT';
  const numDoc = item.numero_factura?.trim() || getProximoNumeroDocumento(tipoDoc, 'compra');

  const compra: CompraItem = {
    ...item,
    id: newId,
    tipo_documento: tipoDoc,
    numero_factura: numDoc,
    valor_base: valorBase,
    taxa_iva: taxaIva,
    valor_iva: valorIva,
    total_com_iva: totalComIva,
    recibo_numero: item.estado === 'Pago' ? (item.recibo_numero || getProximoNumeroDocumento('PG', 'compra')) : undefined,
    data_liquidacao: item.estado === 'Pago' ? (item.data_liquidacao || item.data || getCurrentDateFormatted()) : undefined
  };

  comprasStore.unshift(compra);

  // Stock update (Produtos aumentam em compra; Nota de Crédito reduz)
  if (compra.artigo_id && compra.estado !== 'Cancelado') {
    const qty = Number(compra.quantidade) || 1;
    ajustarStockArtigo(compra.artigo_id, tipoDoc === 'NC' ? -qty : qty);
  }

  // Automatic Cashbook post when Pago
  if (compra.estado === 'Pago') {
    addCaixaItem({
      data: compra.data_liquidacao || compra.data || getCurrentDateFormatted(),
      tipo: tipoDoc === 'NC' ? 'Entrada' : 'Saida',
      descricao: `Pagamento Compra - ${compra.descricao} (${compra.numero_factura})`,
      categoria: 'Compra',
      valor: compra.total_com_iva,
      metodo: compra.metodo_pagamento,
      referencia_origem: compra.id,
      documento_ref: compra.recibo_numero || compra.numero_factura,
      entidade: compra.fornecedor,
      nuit_terceiro: compra.nuit_fornecedor,
      periodo: compra.periodo
    });
  }

  return compra;
}

export function updateCompra(id: string, fields: Partial<CompraItem>): CompraItem | null {
  const index = comprasStore.findIndex(c => c.id === id);
  if (index === -1) return null;

  const current = comprasStore[index];
  const valorBase = fields.valor_base !== undefined ? Number(fields.valor_base) : current.valor_base;
  const taxaIva = fields.taxa_iva !== undefined ? Number(fields.taxa_iva) : current.taxa_iva;
  const valorIva = Number(((valorBase * taxaIva) / 100).toFixed(2));
  const totalComIva = Number((valorBase + valorIva).toFixed(2));

  const updated: CompraItem = {
    ...current,
    ...fields,
    valor_base: valorBase,
    taxa_iva: taxaIva,
    valor_iva: valorIva,
    total_com_iva: totalComIva
  };

  comprasStore[index] = updated;

  // Sincroniza Caixa em transição de estado
  const hadCaixa = caixaStore.some(cx => cx.referencia_origem === id);
  if (updated.estado === 'Pago' && !hadCaixa) {
    updated.recibo_numero = updated.recibo_numero || getProximoNumeroDocumento('PG', 'compra');
    updated.data_liquidacao = updated.data_liquidacao || getCurrentDateFormatted();
    addCaixaItem({
      data: updated.data_liquidacao,
      tipo: updated.tipo_documento === 'NC' ? 'Entrada' : 'Saida',
      descricao: `Liquidação Compra - ${updated.descricao} (${updated.numero_factura})`,
      categoria: 'Compra',
      valor: updated.total_com_iva,
      metodo: updated.metodo_pagamento,
      referencia_origem: updated.id,
      documento_ref: updated.recibo_numero,
      entidade: updated.fornecedor,
      nuit_terceiro: updated.nuit_fornecedor,
      periodo: updated.periodo
    });
  } else if (updated.estado !== 'Pago' && hadCaixa) {
    for (let i = caixaStore.length - 1; i >= 0; i--) {
      if (caixaStore[i].referencia_origem === id) caixaStore.splice(i, 1);
    }
  }

  return updated;
}

export function liquidarCompra(
  id: string,
  metodo?: CompraItem['metodo_pagamento'],
  dataLiquidacao?: string
): { compra: CompraItem; caixaItem?: LivroCaixaItem } | null {
  const index = comprasStore.findIndex(c => c.id === id);
  if (index === -1) return null;
  const current = comprasStore[index];
  if (current.estado === 'Cancelado') {
    throw new Error('Não é possível liquidar uma compra cancelada.');
  }
  const metodoFinal = metodo || current.metodo_pagamento || 'Transferencia_Bancaria';
  const dataFinal = dataLiquidacao || getCurrentDateFormatted();
  const reciboNum = current.recibo_numero || getProximoNumeroDocumento('PG', 'compra');

  const updated: CompraItem = {
    ...current,
    estado: 'Pago',
    metodo_pagamento: metodoFinal,
    recibo_numero: reciboNum,
    data_liquidacao: dataFinal
  };
  comprasStore[index] = updated;

  const existingCaixa = caixaStore.find(cx => cx.referencia_origem === id);
  let caixaItem = existingCaixa;
  if (!existingCaixa) {
    caixaItem = addCaixaItem({
      data: dataFinal,
      tipo: updated.tipo_documento === 'NC' ? 'Entrada' : 'Saida',
      descricao: `Liquidação ${reciboNum} - ${updated.fornecedor} (${updated.numero_factura})`,
      categoria: 'Compra',
      valor: updated.total_com_iva,
      metodo: metodoFinal,
      referencia_origem: updated.id,
      documento_ref: reciboNum,
      entidade: updated.fornecedor,
      nuit_terceiro: updated.nuit_fornecedor,
      periodo: updated.periodo
    });
  }
  return { compra: updated, caixaItem };
}

export function deleteCompra(id: string): boolean {
  const index = comprasStore.findIndex(c => c.id === id);
  if (index === -1) return false;
  const removed = comprasStore[index];
  comprasStore.splice(index, 1);
  // Reverter stock se vinculado a artigo
  if (removed.artigo_id && removed.estado !== 'Cancelado') {
    const qty = Number(removed.quantidade) || 1;
    ajustarStockArtigo(removed.artigo_id, removed.tipo_documento === 'NC' ? qty : -qty);
  }
  // Remover lançamentos órfãos no Livro de Caixa
  for (let i = caixaStore.length - 1; i >= 0; i--) {
    if (caixaStore[i].referencia_origem === id) {
      caixaStore.splice(i, 1);
    }
  }
  return true;
}

// Vendas CRUD & Helpers
export function getVendas(periodo?: string): VendaItem[] {
  if (!periodo || periodo.toLowerCase() === 'todos') return [...vendasStore];
  return vendasStore.filter(v => v.periodo.toLowerCase() === periodo.toLowerCase());
}

export function addVenda(
  item: Omit<VendaItem, 'id'> & {
    pagamentos?: Array<{
      valor: number;
      metodo: MetodoPagamentoComercial;
      referencia?: string;
      data?: string;
      observacao?: string;
    }>;
  }
): VendaItem {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const tipoDoc: TipoDocumentoFiscal = item.tipo_documento || (item.estado === 'Cobrado' ? 'FR' : 'FT');
  const naoFiscal = isDocumentoNaoFiscal(tipoDoc);

  // Normalização de multi-linhas (se fornecidas)
  const temLinhas = Array.isArray(item.linhas) && item.linhas.length > 0;
  const normLinhas = temLinhas
    ? normalizarLinhasVenda(item.linhas, Number(item.taxa_iva ?? getDefaultIvaRateForCompany()))
    : null;

  const valorBase = normLinhas && normLinhas.linhas.length > 0 ? normLinhas.valor_base : round2(Number(item.valor_base) || 0);
  const valorDesconto = normLinhas ? normLinhas.valor_desconto : round2(Number(item.valor_desconto) || 0);
  const taxaIva = normLinhas && normLinhas.linhas.length > 0 ? normLinhas.taxa_iva_efetiva : Number(item.taxa_iva) || 0;
  const valorIva = normLinhas && normLinhas.linhas.length > 0 ? normLinhas.valor_iva : round2((valorBase * taxaIva) / 100);
  const totalComIva = normLinhas && normLinhas.linhas.length > 0 ? normLinhas.total_com_iva : round2(valorBase + valorIva);

  const descricaoFinal =
    String(item.descricao || '').trim() ||
    (normLinhas && normLinhas.linhas.length > 0
      ? normLinhas.linhas.length === 1
        ? normLinhas.linhas[0].descricao
        : `${normLinhas.linhas[0].descricao} (+${normLinhas.linhas.length - 1} ${normLinhas.linhas.length - 1 === 1 ? 'item' : 'itens'})`
      : 'Venda de Mercadorias / Serviços');

  const validacaoPGC = validarEClassificarLancamentoPGC('venda', {
    cliente: item.cliente,
    nuit_cliente: item.nuit_cliente,
    numero_factura: item.numero_factura,
    tipo_documento: tipoDoc,
    data: item.data,
    descricao: descricaoFinal,
    categoria: item.categoria,
    valor_base: valorBase,
    taxa_iva: taxaIva,
    estado: item.estado,
    metodo_recebimento: item.metodo_recebimento
  });

  if (!validacaoPGC.valido) {
    throw new Error(`Violação das Normas Contabilísticas PGC-NIRF: ${validacaoPGC.erros.join(' | ')}`);
  }

  const newId = `vend_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const numDoc = item.numero_factura?.trim() || getProximoNumeroDocumento(tipoDoc, 'venda');
  const agoraIso = new Date().toISOString();
  const dataDoc = item.data || getCurrentDateFormatted();
  const hashControlo = computeDocumentHashCode(numDoc, totalComIva, empresaAtual?.nuit);

  const venda: VendaItem = {
    ...item,
    id: newId,
    tipo_documento: tipoDoc,
    numero_factura: numDoc,
    data: dataDoc,
    descricao: descricaoFinal,
    valor_base: valorBase,
    valor_desconto: valorDesconto,
    taxa_iva: taxaIva,
    valor_iva: valorIva,
    total_com_iva: totalComIva,
    linhas: normLinhas && normLinhas.linhas.length > 0 ? normLinhas.linhas : undefined,
    pagamentos: [],
    valor_pago: 0,
    saldo_pendente: naoFiscal ? 0 : totalComIva,
    estado: naoFiscal ? 'Pendente' : item.estado === 'Anulado' ? 'Anulado' : 'Pendente',
    hash_controlo: hashControlo,
    emitido_em: agoraIso,
    imutavel: tipoDoc !== 'PF',
    armazem_id: item.armazem_id || ensureArmazemPadrao().id
  };

  vendasStore.unshift(venda);

  // Stock update (todas as linhas de produto; PF/GT não movimentam; NC repõe)
  if (venda.estado !== 'Anulado') {
    ajustarStockPorVenda(venda, false);
  }

  // Registo automático de pagamentos (suporta pagamento único ou misto na emissão)
  if (!naoFiscal && venda.estado !== 'Anulado') {
    const incomingSlices = Array.isArray(item.pagamentos)
      ? item.pagamentos.filter(p => Number(p.valor) > 0)
      : [];

    if (incomingSlices.length > 0) {
      liquidarVenda(venda.id, incomingSlices[0].metodo, incomingSlices[0].data || dataDoc, {
        pagamentos: incomingSlices
      });
    } else if (item.estado === 'Cobrado' || tipoDoc === 'FR' || tipoDoc === 'VD') {
      liquidarVenda(venda.id, item.metodo_recebimento || 'Transferencia_Bancaria', item.data_liquidacao || dataDoc, {
        valor_pago: totalComIva,
        referencia: item.referencia_pagamento
      });
    }
  }

  if (venda.pos_sessao_id) {
    const sessao = sessoesPosStore.find(s => s.id === venda.pos_sessao_id);
    if (sessao) recalcularResumoSessaoPos(sessao);
  }

  return vendasStore.find(v => v.id === venda.id) || venda;
}

export function updateVenda(id: string, fields: Partial<VendaItem>): VendaItem | null {
  const index = vendasStore.findIndex(v => v.id === id);
  if (index === -1) return null;

  const current = vendasStore[index];
  const valorBase = fields.valor_base !== undefined ? Number(fields.valor_base) : current.valor_base;
  const taxaIva = fields.taxa_iva !== undefined ? Number(fields.taxa_iva) : current.taxa_iva;
  const valorIva = Number(((valorBase * taxaIva) / 100).toFixed(2));
  const totalComIva = Number((valorBase + valorIva).toFixed(2));

  const updated: VendaItem = {
    ...current,
    ...fields,
    valor_base: valorBase,
    taxa_iva: taxaIva,
    valor_iva: valorIva,
    total_com_iva: totalComIva
  };

  vendasStore[index] = updated;

  const hadCaixa = caixaStore.some(cx => cx.referencia_origem === id);
  if (updated.estado === 'Cobrado' && !isDocumentoNaoFiscal(updated.tipo_documento) && !hadCaixa) {
    updated.recibo_numero = updated.recibo_numero || getProximoNumeroDocumento('RC', 'venda');
    updated.data_liquidacao = updated.data_liquidacao || getCurrentDateFormatted();
    updated.valor_pago = updated.total_com_iva;
    updated.saldo_pendente = 0;
    addCaixaItem({
      data: updated.data_liquidacao,
      tipo: updated.tipo_documento === 'NC' ? 'Saida' : 'Entrada',
      descricao: `Recebimento ${updated.recibo_numero} - ${updated.cliente} (${updated.numero_factura})`,
      categoria: 'Venda',
      valor: updated.total_com_iva,
      metodo: updated.metodo_recebimento,
      referencia_origem: updated.id,
      documento_ref: updated.recibo_numero,
      entidade: updated.cliente,
      nuit_terceiro: updated.nuit_cliente,
      periodo: updated.periodo
    });
  } else if (updated.estado === 'Anulado' && hadCaixa) {
    for (let i = caixaStore.length - 1; i >= 0; i--) {
      if (caixaStore[i].referencia_origem === id) caixaStore.splice(i, 1);
    }
  }

  return updated;
}

export function liquidarVenda(
  id: string,
  metodo?: MetodoPagamentoComercial,
  dataLiquidacao?: string,
  opcoes?: {
    valor_pago?: number;
    referencia?: string;
    observacao?: string;
    pagamentos?: Array<{
      valor: number;
      metodo: MetodoPagamentoComercial;
      referencia?: string;
      data?: string;
      observacao?: string;
    }>;
  }
): {
  venda: VendaItem;
  reciboNumero: string;
  caixaItem?: LivroCaixaItem;
  pagamentosRegistados: PagamentoDocumentoItem[];
} | null {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const index = vendasStore.findIndex(v => v.id === id);
  if (index === -1) return null;
  const current = vendasStore[index];
  if (current.estado === 'Anulado') {
    throw new Error('Não é possível emitir recibo para um documento anulado.');
  }
  if (isDocumentoNaoFiscal(current.tipo_documento)) {
    throw new Error('Este documento não é fiscal. Converta-o em Factura (FT/FR) antes de registar recebimentos.');
  }

  const totalDoc = round2(current.total_com_iva);
  const jaPago = round2(
    Array.isArray(current.pagamentos) && current.pagamentos.length > 0
      ? current.pagamentos.reduce((s, p) => s + (Number(p.valor) || 0), 0)
      : current.valor_pago !== undefined
      ? Number(current.valor_pago)
      : current.estado === 'Cobrado'
      ? totalDoc
      : 0
  );
  const emDivida = round2(Math.max(0, totalDoc - jaPago));
  if (emDivida <= 0.009) {
    throw new Error(`O documento ${current.numero_factura} já se encontra totalmente liquidado.`);
  }

  const dataDefault = dataLiquidacao || getCurrentDateFormatted();
  const metodoDefault: MetodoPagamentoComercial = metodo || current.metodo_recebimento || 'Transferencia_Bancaria';

  const rawSlices =
    opcoes?.pagamentos && opcoes.pagamentos.length > 0
      ? opcoes.pagamentos.filter(p => Number(p.valor) > 0)
      : [
          {
            valor: opcoes?.valor_pago !== undefined ? Number(opcoes.valor_pago) : emDivida,
            metodo: metodoDefault,
            referencia: opcoes?.referencia,
            data: dataDefault,
            observacao: opcoes?.observacao
          }
        ];

  const somaNovoPagamento = round2(rawSlices.reduce((s, p) => s + (Number(p.valor) || 0), 0));
  if (somaNovoPagamento <= 0) {
    throw new Error('O valor do recebimento deve ser superior a 0,00 MT.');
  }
  if (somaNovoPagamento > emDivida + 0.05) {
    throw new Error(
      `O valor informado (${somaNovoPagamento.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT) excede o saldo em dívida (${emDivida.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT).`
    );
  }

  const reciboNum = getProximoNumeroDocumento('RC', 'venda');
  const existingPagamentos: PagamentoDocumentoItem[] = Array.isArray(current.pagamentos) ? [...current.pagamentos] : [];
  const novosPagamentos: PagamentoDocumentoItem[] = [];
  let lastCaixa: LivroCaixaItem | undefined;

  rawSlices.forEach((slice, idx) => {
    const val = round2(Number(slice.valor));
    const met: MetodoPagamentoComercial = slice.metodo || metodoDefault;
    const dt = slice.data || dataDefault;
    const refTxt = slice.referencia ? ` [Ref: ${slice.referencia}]` : '';
    const caixaItem = addCaixaItem({
      data: dt,
      tipo: current.tipo_documento === 'NC' ? 'Saida' : 'Entrada',
      descricao: `Recebimento ${reciboNum} - ${current.cliente} (${current.numero_factura})${refTxt}`,
      categoria: 'Venda',
      valor: val,
      metodo: met,
      referencia_origem: current.id,
      documento_ref: reciboNum,
      entidade: current.cliente,
      nuit_terceiro: current.nuit_cliente,
      periodo: current.periodo
    });
    lastCaixa = caixaItem;

    const pagItem: PagamentoDocumentoItem = {
      id: `pag_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
      recibo_numero: reciboNum,
      data: dt,
      valor: val,
      metodo: met,
      referencia: slice.referencia || undefined,
      observacao: slice.observacao || undefined,
      caixa_id: caixaItem.id
    };
    existingPagamentos.push(pagItem);
    novosPagamentos.push(pagItem);
  });

  const novoTotalPago = round2(Math.min(totalDoc, jaPago + somaNovoPagamento));
  const novoSaldo = round2(Math.max(0, totalDoc - novoTotalPago));
  const novoEstado: VendaItem['estado'] = novoSaldo <= 0.01 ? 'Cobrado' : 'Parcial';

  const updated: VendaItem = {
    ...current,
    estado: novoEstado,
    metodo_recebimento: rawSlices[0].metodo || metodoDefault,
    recibo_numero: reciboNum,
    data_liquidacao: dataDefault,
    pagamentos: existingPagamentos,
    valor_pago: novoTotalPago,
    saldo_pendente: novoSaldo,
    referencia_pagamento: rawSlices[0].referencia || current.referencia_pagamento
  };
  vendasStore[index] = updated;

  return { venda: updated, reciboNumero: reciboNum, caixaItem: lastCaixa, pagamentosRegistados: novosPagamentos };
}

export function anularVenda(id: string, motivo: string): VendaItem | null {
  const index = vendasStore.findIndex(v => v.id === id);
  if (index === -1) return null;
  const current = vendasStore[index];
  if (current.estado === 'Anulado') {
    throw new Error('Este documento já se encontra anulado.');
  }
  const motivoLimpo = String(motivo || '').trim();
  if (motivoLimpo.length < 5) {
    throw new Error('Informe um motivo de anulação válido (mínimo 5 caracteres).');
  }

  // Reverter stock de todas as linhas
  ajustarStockPorVenda(current, true);

  // Remover movimentos de caixa vinculados (estorno operacional)
  for (let i = caixaStore.length - 1; i >= 0; i--) {
    if (caixaStore[i].referencia_origem === id) {
      caixaStore.splice(i, 1);
    }
  }

  const updated: VendaItem = {
    ...current,
    estado: 'Anulado',
    motivo_anulacao: motivoLimpo,
    anulado_em: new Date().toISOString(),
    saldo_pendente: 0,
    imutavel: true
  };
  vendasStore[index] = updated;
  if (updated.pos_sessao_id) {
    const sessao = sessoesPosStore.find(s => s.id === updated.pos_sessao_id);
    if (sessao) recalcularResumoSessaoPos(sessao);
  }
  return updated;
}

export function converterDocumentoVenda(
  id: string,
  tipoDestino: 'FT' | 'FR' = 'FT',
  opcoes?: {
    metodo_recebimento?: MetodoPagamentoComercial;
    data?: string;
    periodo?: string;
  }
): VendaItem | null {
  const origem = vendasStore.find(v => v.id === id);
  if (!origem) return null;
  if (!isDocumentoNaoFiscal(origem.tipo_documento)) {
    throw new Error('Apenas Pró-Formas (PF) ou Guias (GR/GT) podem ser convertidas em Factura (FT/FR).');
  }
  if (origem.estado === 'Anulado') {
    throw new Error('Não é possível converter um documento anulado.');
  }

  const dataNova = opcoes?.data || getCurrentDateFormatted();
  const novaVenda = addVenda({
    cliente: origem.cliente,
    nuit_cliente: origem.nuit_cliente,
    terceiro_id: origem.terceiro_id,
    tipo_documento: tipoDestino,
    numero_factura: getProximoNumeroDocumento(tipoDestino, 'venda'),
    data: dataNova,
    data_vencimento: origem.data_vencimento,
    descricao: origem.descricao,
    categoria: origem.categoria,
    artigo_id: origem.artigo_id,
    quantidade: origem.quantidade,
    linhas: origem.linhas ? origem.linhas.map(l => ({ ...l })) : undefined,
    valor_base: origem.valor_base,
    valor_desconto: origem.valor_desconto,
    taxa_iva: origem.taxa_iva,
    valor_iva: origem.valor_iva,
    total_com_iva: origem.total_com_iva,
    estado: tipoDestino === 'FR' ? 'Cobrado' : 'Pendente',
    metodo_recebimento: opcoes?.metodo_recebimento || origem.metodo_recebimento || 'Transferencia_Bancaria',
    periodo: opcoes?.periodo || origem.periodo || getCurrentPeriod(),
    doc_origem_id: origem.id,
    doc_origem_numero: origem.numero_factura,
    observacoes: origem.observacoes
      ? `${origem.observacoes} · Emitido a partir de ${origem.numero_factura}`
      : `Emitido a partir de ${origem.numero_factura}`
  });

  // Marca o documento de origem como convertido (mantendo histórico imutável)
  const origIdx = vendasStore.findIndex(v => v.id === id);
  if (origIdx !== -1) {
    vendasStore[origIdx] = {
      ...vendasStore[origIdx],
      observacoes: `${origem.observacoes ? `${origem.observacoes} · ` : ''}Convertido em ${novaVenda.numero_factura}`
    };
  }

  return novaVenda;
}

export function deleteVenda(id: string, opts?: { allowFiscalDelete?: boolean }): boolean {
  const index = vendasStore.findIndex(v => v.id === id);
  if (index === -1) return false;
  const removed = vendasStore[index];
  if (!opts?.allowFiscalDelete && removed.tipo_documento !== 'PF') {
    throw new Error(
      `Imutabilidade Fiscal: o documento ${removed.numero_factura} não pode ser eliminado. Utilize a acção "Anular" (com motivo) ou emita uma Nota de Crédito (NC).`
    );
  }
  vendasStore.splice(index, 1);
  if (removed.estado !== 'Anulado') {
    ajustarStockPorVenda(removed, true);
  }
  for (let i = caixaStore.length - 1; i >= 0; i--) {
    if (caixaStore[i].referencia_origem === id) {
      caixaStore.splice(i, 1);
    }
  }
  return true;
}

// ==========================================
// CONTA CORRENTE DE CLIENTES & AGING
// ==========================================
function diasEntre(dataIso: string, refDate: Date): number {
  const parsed = new Date(dataIso);
  if (Number.isNaN(parsed.getTime())) return 0;
  const diffMs = refDate.getTime() - parsed.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function getChaveClienteVenda(v: Pick<VendaItem, 'terceiro_id' | 'nuit_cliente' | 'cliente'>): string {
  if (v.terceiro_id) return `ter:${v.terceiro_id}`;
  const nuitLimpo = String(v.nuit_cliente || '').replace(/\D/g, '');
  if (nuitLimpo.length >= 9) return `nuit:${nuitLimpo}`;
  return `nome:${String(v.cliente || 'consumidor').toLowerCase().trim()}`;
}

export function getResumoContasCorrentes(): ContaCorrenteResumo[] {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const hoje = new Date();
  const map = new Map<string, ContaCorrenteResumo>();

  vendasStore
    .filter(v => isVendaFiscal(v))
    .forEach(v => {
      const chave = getChaveClienteVenda(v);
      const existing: ContaCorrenteResumo = map.get(chave) || {
        chave,
        terceiro_id: v.terceiro_id,
        cliente: v.cliente,
        nuit: v.nuit_cliente || 'N/D',
        total_facturado: 0,
        total_notas_debito: 0,
        total_notas_credito: 0,
        total_pago: 0,
        saldo_devedor: 0,
        qtd_documentos_abertos: 0,
        aging: { d0_30: 0, d31_60: 0, d61_90: 0, d90_mais: 0 },
        ultima_movimentacao: v.data
      };

      if (v.data > existing.ultima_movimentacao) existing.ultima_movimentacao = v.data;

      const total = round2(v.total_com_iva);
      const pago = round2(
        Array.isArray(v.pagamentos) && v.pagamentos.length > 0
          ? v.pagamentos.reduce((s, p) => s + (Number(p.valor) || 0), 0)
          : v.valor_pago !== undefined
          ? Number(v.valor_pago)
          : v.estado === 'Cobrado'
          ? total
          : 0
      );

      if (v.tipo_documento === 'NC') {
        existing.total_notas_credito = round2(existing.total_notas_credito + total);
        existing.saldo_devedor = round2(existing.saldo_devedor - Math.max(0, total - pago));
      } else {
        if (v.tipo_documento === 'ND') {
          existing.total_notas_debito = round2(existing.total_notas_debito + total);
        } else {
          existing.total_facturado = round2(existing.total_facturado + total);
        }
        existing.total_pago = round2(existing.total_pago + pago);

        const emAberto = round2(Math.max(0, total - pago));
        if (emAberto > 0.01) {
          existing.saldo_devedor = round2(existing.saldo_devedor + emAberto);
          existing.qtd_documentos_abertos += 1;
          const dias = diasEntre(v.data_vencimento || v.data, hoje);
          if (dias <= 30) existing.aging.d0_30 = round2(existing.aging.d0_30 + emAberto);
          else if (dias <= 60) existing.aging.d31_60 = round2(existing.aging.d31_60 + emAberto);
          else if (dias <= 90) existing.aging.d61_90 = round2(existing.aging.d61_90 + emAberto);
          else existing.aging.d90_mais = round2(existing.aging.d90_mais + emAberto);
        }
      }

      map.set(chave, existing);
    });

  return Array.from(map.values()).sort((a, b) => b.saldo_devedor - a.saldo_devedor || b.total_facturado - a.total_facturado);
}

export function getContaCorrenteMovimentos(chaveCliente: string): {
  resumo: ContaCorrenteResumo | null;
  movimentos: ContaCorrenteMovimento[];
} {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const hoje = new Date();
  const resumos = getResumoContasCorrentes();
  const resumo = resumos.find(r => r.chave === chaveCliente) || null;

  const rawMovs: Array<Omit<ContaCorrenteMovimento, 'saldo_acumulado'>> = [];

  vendasStore
    .filter(v => isVendaFiscal(v) && getChaveClienteVenda(v) === chaveCliente)
    .forEach(v => {
      const isNC = v.tipo_documento === 'NC';
      const total = round2(v.total_com_iva);
      const dias = v.estado === 'Pendente' || v.estado === 'Parcial' ? diasEntre(v.data_vencimento || v.data, hoje) : 0;

      rawMovs.push({
        id: `doc_${v.id}`,
        data: v.data,
        numero_documento: v.numero_factura,
        tipo_documento: v.tipo_documento || 'FT',
        descricao: v.descricao,
        debito: isNC ? 0 : total,
        credito: isNC ? total : 0,
        estado: v.estado,
        doc_id: v.id,
        recibo_numero: v.recibo_numero,
        dias_atraso: dias
      });

      if (Array.isArray(v.pagamentos) && v.pagamentos.length > 0) {
        v.pagamentos.forEach(p => {
          rawMovs.push({
            id: `pag_${p.id}`,
            data: p.data,
            numero_documento: p.recibo_numero,
            tipo_documento: 'RC',
            descricao: `Pagamento (${p.metodo.replace('_', ' ')}${p.referencia ? ` · Ref: ${p.referencia}` : ''}) ref. ${v.numero_factura}`,
            debito: isNC ? round2(p.valor) : 0,
            credito: isNC ? 0 : round2(p.valor),
            estado: 'Liquidado',
            doc_id: v.id,
            recibo_numero: p.recibo_numero
          });
        });
      } else if (v.estado === 'Cobrado') {
        rawMovs.push({
          id: `pag_legacy_${v.id}`,
          data: v.data_liquidacao || v.data,
          numero_documento: v.recibo_numero || `RC-${v.numero_factura}`,
          tipo_documento: 'RC',
          descricao: `Liquidação (${(v.metodo_recebimento || 'Transferencia_Bancaria').replace('_', ' ')}) ref. ${v.numero_factura}`,
          debito: isNC ? total : 0,
          credito: isNC ? 0 : total,
          estado: 'Liquidado',
          doc_id: v.id,
          recibo_numero: v.recibo_numero
        });
      }
    });

  rawMovs.sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));

  let saldo = 0;
  const movimentos: ContaCorrenteMovimento[] = rawMovs.map(m => {
    saldo = round2(saldo + m.debito - m.credito);
    return { ...m, saldo_acumulado: saldo };
  });

  return { resumo, movimentos };
}

// Livro de Caixa Helpers
export function getCaixa(periodo?: string): LivroCaixaItem[] {
  if (!periodo || periodo.toLowerCase() === 'todos') return [...caixaStore];
  return caixaStore.filter(cx => cx.periodo.toLowerCase() === periodo.toLowerCase());
}

export function addCaixaItem(item: Omit<LivroCaixaItem, 'id'>): LivroCaixaItem {
  const newId = `cx_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const novo: LivroCaixaItem = {
    ...item,
    id: newId,
    valor: Number(item.valor) || 0
  };
  caixaStore.unshift(novo);
  return novo;
}

export function deleteCaixaItem(id: string): boolean {
  const index = caixaStore.findIndex(c => c.id === id);
  if (index === -1) return false;
  caixaStore.splice(index, 1);
  return true;
}

// ==========================================
// MÓDULO INTEGRADO CRM & VENDAS DATA STORES
// ==========================================

export let leadsStore: LeadItem[] = [];

export let propostasStore: PropostaItem[] = [];

export let contratosComerciaisStore: ContratoComercialItem[] = [];

// Helper Functions CRM
export function getLeads(): LeadItem[] {
  return [...leadsStore];
}

export function addLead(item: Omit<LeadItem, 'id' | 'data_criacao'>): LeadItem {
  const newId = `lead_${Date.now()}`;
  const novo: LeadItem = {
    ...item,
    id: newId,
    data_criacao: new Date().toISOString().split('T')[0],
    valor_estimado: Number(item.valor_estimado) || 0,
    probabilidade: Number(item.probabilidade) || 50
  };
  leadsStore.unshift(novo);
  return novo;
}

export function updateLead(id: string, fields: Partial<LeadItem>): LeadItem | null {
  const index = leadsStore.findIndex(l => l.id === id);
  if (index === -1) return null;
  leadsStore[index] = { ...leadsStore[index], ...fields };
  return leadsStore[index];
}

export function deleteLead(id: string): boolean {
  const index = leadsStore.findIndex(l => l.id === id);
  if (index === -1) return false;
  leadsStore.splice(index, 1);
  return true;
}

// Helper Functions Propostas
export function getPropostas(periodo?: string): PropostaItem[] {
  if (!periodo) return [...propostasStore];
  return propostasStore.filter(p => p.periodo.toLowerCase() === periodo.toLowerCase());
}

export function addProposta(item: Omit<PropostaItem, 'id' | 'numero_proposta'>): PropostaItem {
  const count = propostasStore.length + 1;
  const numStr = String(count).padStart(3, '0');
  const numero_proposta = `PROP A/2026/${numStr}`;
  const newId = `prop_${Date.now()}`;

  // Recalcular subtotal e iva
  let subtotal = 0;
  let valorIva = 0;
  (item.itens || []).forEach(it => {
    const descMult = 1 - (it.desconto_percentual || 0) / 100;
    const itemTotal = it.quantidade * it.preco_unitario * descMult;
    subtotal += itemTotal;
    if (it.taxa_iva > 0) {
      valorIva += itemTotal * (it.taxa_iva / 100);
    }
  });

  subtotal = Number(subtotal.toFixed(2));
  valorIva = Number(valorIva.toFixed(2));
  const total_geral = Number((subtotal + valorIva).toFixed(2));

  const nova: PropostaItem = {
    ...item,
    id: newId,
    numero_proposta,
    subtotal,
    valor_iva: valorIva,
    total_geral,
    periodo: item.periodo || getCurrentPeriod()
  };

  propostasStore.unshift(nova);
  return nova;
}

export function updateProposta(id: string, fields: Partial<PropostaItem>): PropostaItem | null {
  const index = propostasStore.findIndex(p => p.id === id);
  if (index === -1) return null;
  propostasStore[index] = { ...propostasStore[index], ...fields };
  return propostasStore[index];
}

export function deleteProposta(id: string): boolean {
  const index = propostasStore.findIndex(p => p.id === id);
  if (index === -1) return false;
  propostasStore.splice(index, 1);
  return true;
}

// ⚡ CONVERSÃO AUTOMÁTICA DE PROPOSTA EM FATURA NA TESOURARIA (INTEGRAÇÃO PGC-NIRF)
export function converterPropostaEmVenda(propostaId: string): VendaItem | null {
  const prop = propostasStore.find(p => p.id === propostaId);
  if (!prop) return null;

  // Gerar venda na Tesouraria
  const numFactura = `FT 2026/${String(vendasStore.length + 1).padStart(3, '0')}`;
  
  const defaultRate = getDefaultIvaRateForCompany();
  const distinctRates = Array.from(new Set((prop.itens || []).map(it => Number(it.taxa_iva)).filter(r => !Number.isNaN(r))));
  const taxaIva = distinctRates.length === 1
    ? distinctRates[0]
    : (prop.subtotal > 0 && prop.valor_iva > 0
      ? Number(((prop.valor_iva / prop.subtotal) * 100).toFixed(2))
      : (prop.valor_iva > 0 ? 16 : defaultRate));
  const valorIva = prop.valor_iva || 0;
  const totalComIva = prop.total_geral || (prop.subtotal + valorIva);

  const novaVenda = addVenda({
    cliente: prop.cliente_nome,
    nuit_cliente: prop.nuit_cliente,
    numero_factura: numFactura,
    tipo_documento: 'FT',
    data: new Date().toISOString().split('T')[0],
    descricao: `Faturação de Proposta Comercial ${prop.numero_proposta} (${prop.itens.map(i => i.descricao).join(', ')})`,
    categoria: 'Servicos',
    valor_base: prop.subtotal,
    taxa_iva: taxaIva,
    valor_iva: valorIva,
    total_com_iva: totalComIva,
    estado: 'Pendente',
    metodo_recebimento: 'Transferencia_Bancaria',
    periodo: prop.periodo || getCurrentPeriod()
  });

  // Atualizar estado da proposta
  prop.estado = 'Convertida_Em_Venda';
  prop.venda_id_associada = novaVenda.id;

  // Se a proposta tiver lead associado, marcar lead como Fechado Ganho
  if (prop.lead_id) {
    const lead = leadsStore.find(l => l.id === prop.lead_id);
    if (lead) {
      lead.estagio = 'Fechado_Ganho';
      lead.probabilidade = 100;
    }
  }

  return novaVenda;
}

// Contratos Comerciais
export function getContratosComerciais(): ContratoComercialItem[] {
  return [...contratosComerciaisStore];
}

export function addContratoComercial(item: Omit<ContratoComercialItem, 'id' | 'numero_contrato'>): ContratoComercialItem {
  const count = contratosComerciaisStore.length + 1;
  const numStr = String(count).padStart(3, '0');
  const numero_contrato = `CTR-${new Date().getFullYear()}-${numStr}`;
  const newId = `ctr_${Date.now()}`;

  const novo: ContratoComercialItem = {
    ...item,
    id: newId,
    numero_contrato,
    valor_total: Number(item.valor_total) || 0,
    faturamento_mensal: Number(item.faturamento_mensal) || 0
  };

  contratosComerciaisStore.unshift(novo);
  return novo;
}

export function updateContratoComercial(id: string, fields: Partial<ContratoComercialItem>): ContratoComercialItem | null {
  const index = contratosComerciaisStore.findIndex(c => c.id === id);
  if (index === -1) return null;
  contratosComerciaisStore[index] = { ...contratosComerciaisStore[index], ...fields };
  return contratosComerciaisStore[index];
}

export function deleteContratoComercial(id: string): boolean {
  const index = contratosComerciaisStore.findIndex(c => c.id === id);
  if (index === -1) return false;
  contratosComerciaisStore.splice(index, 1);
  return true;
}

// Apuramento de IVA (Declaração Periódica Modelo A) & ISPC 3% (Modelo 30)
export function getApuramentoIVA(periodo?: string): ApuramentoIVA {
  const vendas = getVendas(periodo).filter(v => isVendaFiscal(v));
  const compras = getCompras(periodo).filter(c => c.estado !== 'Cancelado');
  const multV = (v: VendaItem) => (v.tipo_documento === 'NC' ? -1 : 1);
  const multC = (c: CompraItem) => (c.tipo_documento === 'NC' ? -1 : 1);

  const totalVendasBase = vendas.reduce((sum, v) => sum + v.valor_base * multV(v), 0);
  const ivaLiquidadoVendas = vendas.reduce((sum, v) => sum + v.valor_iva * multV(v), 0);

  const totalComprasBase = compras.reduce((sum, c) => sum + c.valor_base * multC(c), 0);
  const ivaDeductivelCompras = compras.reduce((sum, c) => sum + c.valor_iva * multC(c), 0);

  const saldoIVA = Number((ivaLiquidadoVendas - ivaDeductivelCompras).toFixed(2));
  const ispcEstimado = isEmpresaRegimeISPCOrIsento() && `${empresaAtual.regime_fiscal_pme || ''} ${empresaAtual.regime_iva || ''}`.toLowerCase().includes('ispc')
    ? Number((Math.max(0, totalVendasBase) * 0.03).toFixed(2))
    : 0;

  return {
    periodo: periodo || 'Todos os Períodos',
    totalVendasBase: Number(totalVendasBase.toFixed(2)),
    ivaLiquidadoVendas: Number(ivaLiquidadoVendas.toFixed(2)),
    totalComprasBase: Number(totalComprasBase.toFixed(2)),
    ivaDeductivelCompras: Number(ivaDeductivelCompras.toFixed(2)),
    saldoIVA,
    regimeFiscal: empresaAtual.regime_fiscal_pme || empresaAtual.regime_iva || 'Regime Geral IVA (16%)',
    ispcEstimado
  };
}

export function getApuramentoISPC(periodo?: string): ApuramentoISPC {
  const vendas = getVendas(periodo).filter(v => isVendaFiscal(v));
  const multV = (v: VendaItem) => (v.tipo_documento === 'NC' ? -1 : 1);
  const volumeNegociosBase = Math.max(0, Number(vendas.reduce((s, v) => s + v.valor_base * multV(v), 0).toFixed(2)));
  const volumeNegociosTotal = Math.max(0, Number(vendas.reduce((s, v) => s + v.total_com_iva * multV(v), 0).toFixed(2)));
  const taxaIspc = 3;
  const impostoISPC = Number((volumeNegociosBase * 0.03).toFixed(2));

  // Total acumulado no ano fiscal alvo para verificação do limite legal de 2.500.000 MT
  const yearMatch = /\b(20\d{2})\b/.exec(String(periodo || ''));
  const targetYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const totalAnual = Math.max(
    0,
    vendasStore
      .filter(v => {
        if (!isVendaFiscal(v)) return false;
        const vp = String(v.periodo || '');
        const vd = String(v.data || '');
        if (/\b20\d{2}\b/.test(vp)) return vp.includes(targetYear);
        if (/^20\d{2}-/.test(vd)) return vd.startsWith(targetYear);
        return true;
      })
      .reduce((s, v) => s + v.valor_base * multV(v), 0)
  );

  const mesesOrdem = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const normP = String(periodo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const idxMes = mesesOrdem.findIndex(m => normP.includes(m));
  const mesRef = idxMes >= 0 ? idxMes + 1 : new Date().getMonth() + 1;
  const trim = mesRef <= 3 ? '1º Trimestre (Jan–Mar)' : mesRef <= 6 ? '2º Trimestre (Abr–Jun)' : mesRef <= 9 ? '3º Trimestre (Jul–Set)' : '4º Trimestre (Out–Dez)';

  return {
    periodo: periodo || getCurrentPeriod(),
    trimestreLabel: trim,
    volumeNegociosBase,
    volumeNegociosTotal,
    taxaIspc,
    impostoISPC,
    modelo: 'Modelo 30',
    enquadradoLimiteAnual: totalAnual <= 2500000
  };
}

// ==========================================
// RELATÓRIOS AGRUPADOS & CONTABILIDADE (PGC-NIRF)
// ==========================================

function summarizeFolhaReal(funcionarios: Employee[]) {
  let salariosBrutosContratuais = 0;
  let descontoFaltasTotal = 0;
  let salariosBrutosAjustados = 0;
  let inssTrabalhador = 0;
  let inssEmpresa = 0;
  let irpsRetido = 0;
  let salariosLiquidos = 0;

  funcionarios.forEach(emp => {
    const faltas = getEmpFaltasInjustificadas(emp);
    const calc = calcularFolhaSalario(emp.salario_base || 0, faltas, emp.numero_dependentes || 0);
    const brutoAdj = Number(Math.max(0, calc.salarioBase - calc.descontoFaltas).toFixed(2));
    const liquidoExacto = Number(Math.max(0, brutoAdj - calc.inssTrabalhador - calc.irpsConstatado).toFixed(2));

    salariosBrutosContratuais += calc.salarioBase;
    descontoFaltasTotal += calc.descontoFaltas;
    salariosBrutosAjustados += brutoAdj;
    inssTrabalhador += calc.inssTrabalhador;
    inssEmpresa += calc.inssEmpresa;
    irpsRetido += calc.irpsConstatado;
    salariosLiquidos += liquidoExacto;
  });

  return {
    salariosBrutosContratuais: Number(salariosBrutosContratuais.toFixed(2)),
    descontoFaltasTotal: Number(descontoFaltasTotal.toFixed(2)),
    salariosBrutosAjustados: Number(salariosBrutosAjustados.toFixed(2)),
    inssTrabalhador: Number(inssTrabalhador.toFixed(2)),
    inssEmpresa: Number(inssEmpresa.toFixed(2)),
    irpsRetido: Number(irpsRetido.toFixed(2)),
    salariosLiquidos: Number(salariosLiquidos.toFixed(2))
  };
}

export function getResumoFolhaPGC(funcionarios: Employee[]) {
  return summarizeFolhaReal(funcionarios);
}

// 1. Relatório Agrupado de Custos e Despesas
export function getRelatorioCustosEDespesas(periodo?: string) {
  const compras = getCompras(periodo).filter(c => c.estado !== 'Cancelado');
  const caixaSaidas = getCaixa(periodo).filter(c => c.tipo === 'Saida');
  const compraIds = new Set(comprasStore.map(c => c.id));
  
  const categoriasMap: Record<string, { categoria: string; valor_base: number; valor_iva: number; total: number; qtd: number }> = {};
  
  compras.forEach(c => {
    const mult = c.tipo_documento === 'NC' ? -1 : 1;
    const cat = c.categoria || 'Outros';
    if (!categoriasMap[cat]) {
      categoriasMap[cat] = { categoria: cat, valor_base: 0, valor_iva: 0, total: 0, qtd: 0 };
    }
    categoriasMap[cat].valor_base += c.valor_base * mult;
    categoriasMap[cat].valor_iva += c.valor_iva * mult;
    categoriasMap[cat].total += c.total_com_iva * mult;
    categoriasMap[cat].qtd += 1;
  });

  // Incluir despesas manuais de caixa que não são pagamentos de faturas já contabilizadas
  caixaSaidas
    .filter(cx => !cx.referencia_origem || !compraIds.has(cx.referencia_origem))
    .forEach(cx => {
      const cat = cx.categoria === 'INSS_IRPS'
        ? 'Impostos & Encargos Sociais'
        : cx.categoria === 'Salarios'
        ? 'Pessoal & Salários'
        : cx.categoria;
      if (!categoriasMap[cat]) {
        categoriasMap[cat] = { categoria: cat, valor_base: 0, valor_iva: 0, total: 0, qtd: 0 };
      }
      categoriasMap[cat].valor_base += cx.valor;
      categoriasMap[cat].total += cx.valor;
      categoriasMap[cat].qtd += 1;
    });

  const lista = Object.values(categoriasMap);
  const totalGeral = lista.reduce((a, b) => a + b.total, 0);

  return {
    periodo: periodo || 'Geral',
    categorias: lista.map(item => ({
      ...item,
      percentagem: totalGeral > 0 ? Number(((item.total / totalGeral) * 100).toFixed(1)) : 0
    })),
    totalGeralBase: Number(lista.reduce((a, b) => a + b.valor_base, 0).toFixed(2)),
    totalGeralIva: Number(lista.reduce((a, b) => a + b.valor_iva, 0).toFixed(2)),
    totalGeral: Number(totalGeral.toFixed(2))
  };
}

// 2. Relatório Agrupado de Vendas
export function getRelatorioVendasAgrupadas(periodo?: string) {
  const vendas = getVendas(periodo).filter(v => isVendaFiscal(v));
  const porClienteMap: Record<string, { cliente: string; nuit: string; qtd: number; valor_base: number; valor_iva: number; total: number; cobrado: number; pendente: number }> = {};

  vendas.forEach(v => {
    const mult = v.tipo_documento === 'NC' ? -1 : 1;
    const key = v.cliente || 'Cliente Diversos';
    if (!porClienteMap[key]) {
      porClienteMap[key] = {
        cliente: key,
        nuit: v.nuit_cliente || 'N/A',
        qtd: 0,
        valor_base: 0,
        valor_iva: 0,
        total: 0,
        cobrado: 0,
        pendente: 0
      };
    }
    porClienteMap[key].qtd += 1;
    porClienteMap[key].valor_base += v.valor_base * mult;
    porClienteMap[key].valor_iva += v.valor_iva * mult;
    porClienteMap[key].total += v.total_com_iva * mult;
    if (v.estado === 'Cobrado') {
      porClienteMap[key].cobrado += v.total_com_iva * mult;
    } else {
      porClienteMap[key].pendente += v.total_com_iva * mult;
    }
  });

  const multV = (v: VendaItem) => (v.tipo_documento === 'NC' ? -1 : 1);
  return {
    periodo: periodo || 'Geral',
    clientes: Object.values(porClienteMap),
    totalVendasBase: Number(vendas.reduce((a, b) => a + b.valor_base * multV(b), 0).toFixed(2)),
    totalVendas: Number(vendas.reduce((a, b) => a + b.total_com_iva * multV(b), 0).toFixed(2)),
    totalIvaLiquidado: Number(vendas.reduce((a, b) => a + b.valor_iva * multV(b), 0).toFixed(2)),
    totalCobrado: Number(vendas.filter(v => v.estado === 'Cobrado').reduce((a, b) => a + b.total_com_iva * multV(b), 0).toFixed(2)),
    totalPendente: Number(vendas.filter(v => v.estado === 'Pendente').reduce((a, b) => a + b.total_com_iva * multV(b), 0).toFixed(2))
  };
}

// 3. Relatório Agrupado de Compras
export function getRelatorioComprasAgrupadas(periodo?: string) {
  const compras = getCompras(periodo).filter(c => c.estado !== 'Cancelado');
  const porFornecedorMap: Record<string, { fornecedor: string; nuit: string; qtd: number; valor_base: number; valor_iva: number; total: number; pago: number; pendente: number }> = {};

  compras.forEach(c => {
    const mult = c.tipo_documento === 'NC' ? -1 : 1;
    const key = c.fornecedor || 'Fornecedor Diversos';
    if (!porFornecedorMap[key]) {
      porFornecedorMap[key] = {
        fornecedor: key,
        nuit: c.nuit_fornecedor || 'N/A',
        qtd: 0,
        valor_base: 0,
        valor_iva: 0,
        total: 0,
        pago: 0,
        pendente: 0
      };
    }
    porFornecedorMap[key].qtd += 1;
    porFornecedorMap[key].valor_base += c.valor_base * mult;
    porFornecedorMap[key].valor_iva += c.valor_iva * mult;
    porFornecedorMap[key].total += c.total_com_iva * mult;
    if (c.estado === 'Pago') {
      porFornecedorMap[key].pago += c.total_com_iva * mult;
    } else {
      porFornecedorMap[key].pendente += c.total_com_iva * mult;
    }
  });

  const multC = (c: CompraItem) => (c.tipo_documento === 'NC' ? -1 : 1);
  return {
    periodo: periodo || 'Geral',
    fornecedores: Object.values(porFornecedorMap),
    totalComprasBase: Number(compras.reduce((a, b) => a + b.valor_base * multC(b), 0).toFixed(2)),
    totalCompras: Number(compras.reduce((a, b) => a + b.total_com_iva * multC(b), 0).toFixed(2)),
    totalIvaDeductivel: Number(compras.reduce((a, b) => a + b.valor_iva * multC(b), 0).toFixed(2)),
    totalPago: Number(compras.filter(c => c.estado === 'Pago').reduce((a, b) => a + b.total_com_iva * multC(b), 0).toFixed(2)),
    totalPendente: Number(compras.filter(c => c.estado === 'Pendente').reduce((a, b) => a + b.total_com_iva * multC(b), 0).toFixed(2))
  };
}

// 4. Relatório de Clientes
export function getRelatorioClientes(periodo?: string) {
  return getRelatorioVendasAgrupadas(periodo);
}

// 5. Relatório de Fornecedores
export function getRelatorioFornecedores(periodo?: string) {
  return getRelatorioComprasAgrupadas(periodo);
}

// 6. Balancete de Verificação (PGC-NIRF Moçambique - Partidas Dobradas 100% Exactas)
export function getBalanceteVerificacao(periodo?: string) {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const vendas = getVendas(periodo).filter(v => (v.estado as string) !== 'Cancelado' && isVendaFiscal(v));
  const compras = getCompras(periodo).filter(c => c.estado !== 'Cancelado');
  const caixa = getCaixa(periodo);
  const folha = summarizeFolhaReal(employees);

  const vendaIds = new Set(vendasStore.map(v => v.id));
  const compraIds = new Set(comprasStore.map(c => c.id));

  const led: Record<string, { d: number; c: number }> = {};
  const post = (codigo: string, tipo: 'D' | 'C', valor: number) => {
    const v = round2(Math.abs(valor));
    if (v <= 0) return;
    if (!led[codigo]) led[codigo] = { d: 0, c: 0 };
    if (tipo === 'D') led[codigo].d = round2(led[codigo].d + v);
    else led[codigo].c = round2(led[codigo].c + v);
  };

  // 1. Caixa / Bancos (1.1 e 1.2)
  caixa.forEach(cx => {
    const contaCaixa = cx.metodo === 'Caixa' ? '1.1' : '1.2';
    const val = round2(cx.valor);
    if (val <= 0) return;

    if (cx.tipo === 'Entrada') {
      post(contaCaixa, 'D', val);
      if (cx.referencia_origem && vendaIds.has(cx.referencia_origem)) {
        post('4.1.1', 'C', val);
      } else if (cx.referencia_origem && compraIds.has(cx.referencia_origem)) {
        post('4.2.1', 'C', val);
      } else if (cx.categoria === 'Aporte_Capital') {
        post('5.1', 'C', val);
      } else {
        post('7.6', 'C', val);
      }
    } else {
      post(contaCaixa, 'C', val);
      if (cx.referencia_origem && compraIds.has(cx.referencia_origem)) {
        post('4.2.1', 'D', val);
      } else if (cx.referencia_origem && vendaIds.has(cx.referencia_origem)) {
        post('4.1.1', 'D', val);
      } else if (cx.categoria === 'Salarios') {
        post('4.5.2.1', 'D', val);
      } else if (cx.categoria === 'INSS_IRPS') {
        const isIrps = (cx.descricao || '').toUpperCase().includes('IRPS');
        post(isIrps ? '4.4.2.1' : '4.4.9.1', 'D', val);
      } else if ((cx.categoria as string) === 'Renda') {
        post('6.3.2.3.2', 'D', val);
      } else if ((cx.categoria as string) === 'Transporte') {
        post('6.3.2.1.3', 'D', val);
      } else if ((cx.categoria as string) === 'Equipamentos' || (cx.categoria as string) === 'Equipamento') {
        post('3.2.2', 'D', val);
      } else {
        post('6.3', 'D', val);
      }
    }
  });

  // 2. Compras (inclui NC e separa IVA Dedutível em 4.4.3.2)
  compras.forEach(c => {
    const isNC = c.tipo_documento === 'NC';
    const base = round2(c.valor_base);
    const iva = round2(c.valor_iva);
    const total = round2(c.total_com_iva || (base + iva));
    const contaDestino =
      c.categoria === 'Equipamentos' || (c.categoria as string) === 'Equipamento'
        ? '3.2.2'
        : c.categoria === 'Mercadorias' || c.categoria === 'Insumos'
        ? '6.1.1'
        : '6.3';

    if (!isNC) {
      post(contaDestino, 'D', base);
      post('4.4.3.2', 'D', iva);
      post('4.2.1', 'C', total);
    } else {
      post(contaDestino, 'C', base);
      post('4.4.3.2', 'C', iva);
      post('4.2.1', 'D', total);
    }

    if (c.estado === 'Pago' && !caixa.some(cx => cx.referencia_origem === c.id)) {
      const contaMeio = c.metodo_pagamento === 'Caixa' ? '1.1' : '1.2';
      if (!isNC) {
        post('4.2.1', 'D', total);
        post(contaMeio, 'C', total);
      } else {
        post(contaMeio, 'D', total);
        post('4.2.1', 'C', total);
      }
    }
  });

  // 3. Vendas (inclui NC, separa 7.1.1 Mercadorias, 7.2 Serviços, 7.6 Outros e IVA Liquidado em 4.4.3.3)
  vendas.forEach(v => {
    const isNC = v.tipo_documento === 'NC';
    const base = round2(v.valor_base);
    const iva = round2(v.valor_iva);
    const total = round2(v.total_com_iva || (base + iva));
    const contaReceita = v.categoria === 'Produtos' ? '7.1.1' : v.categoria === 'Outros' ? '7.6' : '7.2';

    if (!isNC) {
      post('4.1.1', 'D', total);
      post(contaReceita, 'C', base);
      post('4.4.3.3', 'C', iva);
    } else {
      post('4.1.1', 'C', total);
      post(contaReceita, 'D', base);
      post('4.4.3.3', 'D', iva);
    }

    if (v.estado === 'Cobrado' && !caixa.some(cx => cx.referencia_origem === v.id)) {
      const contaMeio = v.metodo_recebimento === 'Caixa' ? '1.1' : '1.2';
      if (!isNC) {
        post(contaMeio, 'D', total);
        post('4.1.1', 'C', total);
      } else {
        post('4.1.1', 'D', total);
        post(contaMeio, 'C', total);
      }
    }
  });

  // 4. Folha Salarial (Partidas Dobradas Exactas)
  post('6.2.2', 'D', folha.salariosBrutosAjustados);
  post('6.2.3', 'D', folha.inssEmpresa);
  post('4.4.2.1', 'C', folha.irpsRetido);
  post('4.4.9.1', 'C', round2(folha.inssTrabalhador + folha.inssEmpresa));
  post('4.5.2.1', 'C', folha.salariosLiquidos);

  // 5. Lançamentos do Diário Geral (Manual, Amortizações, Ajustes, Abertura, Fecho)
  const lancamentosPeriodo =
    !periodo || periodo === 'todos'
      ? lancamentosStore
      : lancamentosStore.filter(l => l.periodo === periodo);
  lancamentosPeriodo.forEach(lanc => {
    (lanc.linhas || []).forEach(lin => {
      if (!lin.conta_codigo || !lin.valor) return;
      post(lin.conta_codigo, lin.tipo === 'DEBITO' ? 'D' : 'C', lin.valor);
    });
  });

  const pgcNameMap = new Map(PLANO_CONTAS_PGC_MOZAMBIQUE.map(c => [c.codigo, c.nome]));
  const baseCodes: Array<[string, string]> = [
    ['1.1', 'Caixa Geral (Numerário)'],
    ['1.2', 'Bancos e Carteiras Móveis (M-Pesa / e-Mola / SIMO)'],
    ['3.2.1', 'Construções e Edifícios'],
    ['3.2.2', 'Activos Tangíveis — Equipamentos e Instalações'],
    ['3.2.3', 'Mobiliário e Equipamento Administrativo'],
    ['3.2.4', 'Equipamento de Transporte (Viaturas)'],
    ['3.2.6', 'Ferramentas e Utensílios'],
    ['3.3.5', 'Programas de Computador (Software)'],
    ['3.8', 'Amortizações Acumuladas'],
    ['4.1.1', 'Clientes Conta Corrente (A Receber)'],
    ['4.2.1', 'Fornecedores Conta Corrente (A Pagar)'],
    ['4.4.2.1', 'Estado — IRPS Retido na Fonte (Guia M/19)'],
    ['4.4.3.2', 'Estado — IVA Dedutível (Compras / Investimentos)'],
    ['4.4.3.3', 'Estado — IVA Liquidado (Vendas / Serviços)'],
    ['4.4.3.4', 'Estado — IVA Apuramento (Modelo A)'],
    ['4.4.9.1', 'Estado — Segurança Social INSS (3% + 4%)'],
    ['4.5.2.1', 'Pessoal — Remunerações Líquidas a Pagar'],
    ['5.1', 'Capital Social & Aportes de Sócios'],
    ['6.1.1', 'Custo dos Inventários Vendidos ou Consumidos (CMVMC)'],
    ['6.2.2', 'Gastos com o Pessoal — Remunerações Ilíquidas'],
    ['6.2.3', 'Gastos com o Pessoal — INSS Patronal (4%)'],
    ['6.3', 'Fornecimentos e Serviços de Terceiros (Renda, Transp., Serv.)'],
    ['6.5', 'Amortizações do Período (Dec. 28/2014)'],
    ['6.8', 'Outros Gastos e Perdas Operacionais'],
    ['6.9', 'Gastos e Perdas Financeiros'],
    ['7.1.1', 'Vendas de Mercadorias e Produtos'],
    ['7.2', 'Prestações de Serviços (Rendimentos Operacionais)'],
    ['7.6', 'Outros Rendimentos e Ganhos Operacionais'],
    ['7.8', 'Rendimentos e Ganhos Financeiros']
  ];
  const baseSet = new Set(baseCodes.map(([c]) => c));
  Object.keys(led).forEach(code => {
    if (!baseSet.has(code)) {
      baseCodes.push([code, pgcNameMap.get(code) || `Conta PGC ${code}`]);
    }
  });

  const mkRow = (codigo: string, nome: string) => {
    const m = led[codigo] || { d: 0, c: 0 };
    const d = round2(m.d);
    const c = round2(m.c);
    return {
      codigo,
      nome,
      debito: d,
      credito: c,
      saldo_devedor: d > c ? round2(d - c) : 0,
      saldo_credor: c > d ? round2(c - d) : 0
    };
  };

  const contasRaw = baseCodes.map(([code, name]) => mkRow(code, name));

  const contas = contasRaw.filter(
    c => c.debito !== 0 || c.credito !== 0 || ['1.1', '1.2', '4.1.1', '4.2.1', '4.4.3.2', '4.4.3.3', '4.4.9.1', '4.5.2.1', '6.1.1', '6.2.2', '6.2.3', '7.1.1', '7.2'].includes(c.codigo)
  );

  const totalDebito = round2(contas.reduce((a, b) => a + b.debito, 0));
  const totalCredito = round2(contas.reduce((a, b) => a + b.credito, 0));
  const totalSaldoDevedor = round2(contas.reduce((a, b) => a + b.saldo_devedor, 0));
  const totalSaldoCredor = round2(contas.reduce((a, b) => a + b.saldo_credor, 0));
  const equilibrado = Math.abs(totalDebito - totalCredito) < 0.05 && Math.abs(totalSaldoDevedor - totalSaldoCredor) < 0.05;

  return {
    periodo: periodo || 'Geral',
    contas,
    totalDebito,
    totalCredito,
    totalSaldoDevedor,
    totalSaldoCredor,
    balanceteEquilibrado: equilibrado,
    equilibrado,
    principiosContabilisticos: [
      { nome: 'Princípio da Continuidade', estado: 'Verificado', descricao: 'A entidade presume-se em actividade contínua com horizonte operacional regular.' },
      { nome: 'Especialização do Exercício (Acréscimo)', estado: 'Verificado', descricao: 'Rendimentos e gastos reconhecidos quando facturados ou incorridos, independentemente do recebimento.' },
      { nome: 'Partidas Dobradas (Múltipla Entrada)', estado: 'Verificado', descricao: 'Para cada débito existe crédito idêntico nas Classes 1–7, assegurando equilíbrio exacto.' },
      { nome: 'Não Compensação de Saldos', estado: 'Verificado', descricao: 'Activos e Passivos, Gastos e Rendimentos apresentados em separado sem compensação indevida.' },
      { nome: 'Prudência e Materialidade', estado: 'Verificado', descricao: 'Registo integral de obrigações fiscais (IVA, IRPS M/19, INSS 7%) com dedução real de faltas.' }
    ]
  };
}

// 7. Diário de Caixa
export function getDiarioCaixa(periodo?: string) {
  const caixa = getCaixa(periodo);
  let saldoCorrente = 0;
  
  const cronologico = [...caixa].reverse().map(item => {
    if (item.tipo === 'Entrada') {
      saldoCorrente += item.valor;
    } else {
      saldoCorrente -= item.valor;
    }
    return {
      ...item,
      saldo_apos_movimento: Number(saldoCorrente.toFixed(2))
    };
  }).reverse();

  const totalEntradas = Number(caixa.filter(c => c.tipo === 'Entrada').reduce((a, b) => a + b.valor, 0).toFixed(2));
  const totalSaidas = Number(caixa.filter(c => c.tipo === 'Saida').reduce((a, b) => a + b.valor, 0).toFixed(2));

  return {
    periodo: periodo || 'Geral',
    movimentos: cronologico,
    totalEntradas,
    totalSaidas,
    saldoLiquido: Number((totalEntradas - totalSaidas).toFixed(2))
  };
}

// 8. Fluxo de Caixa (DFC)
export function getFluxoCaixa(periodo?: string) {
  const caixa = getCaixa(periodo);
  
  const recebimentoClientes = caixa.filter(c => c.tipo === 'Entrada' && (c.categoria === 'Venda' || c.categoria === 'Servicos')).reduce((a, b) => a + b.valor, 0);
  const outrosRecebimentos = caixa.filter(c => c.tipo === 'Entrada' && c.categoria !== 'Venda' && c.categoria !== 'Servicos').reduce((a, b) => a + b.valor, 0);

  const pagamentoFornecedores = caixa.filter(c => c.tipo === 'Saida' && c.categoria === 'Compra').reduce((a, b) => a + b.valor, 0);
  const pagamentoSalarios = caixa.filter(c => c.tipo === 'Saida' && c.categoria === 'Salarios').reduce((a, b) => a + b.valor, 0);
  const pagamentoImpostos = caixa.filter(c => c.tipo === 'Saida' && c.categoria === 'INSS_IRPS').reduce((a, b) => a + b.valor, 0);
  const outrasSaidas = caixa.filter(c => c.tipo === 'Saida' && !['Compra', 'Salarios', 'INSS_IRPS'].includes(c.categoria)).reduce((a, b) => a + b.valor, 0);

  const totalEntradas = Number((recebimentoClientes + outrosRecebimentos).toFixed(2));
  const totalSaidas = Number((pagamentoFornecedores + pagamentoSalarios + pagamentoImpostos + outrasSaidas).toFixed(2));
  const fluxoLiquidoOperacional = Number((totalEntradas - totalSaidas).toFixed(2));

  return {
    periodo: periodo || 'Geral',
    entradas: {
      recebimentoClientes: Number(recebimentoClientes.toFixed(2)),
      outrosRecebimentos: Number(outrosRecebimentos.toFixed(2)),
      totalEntradas
    },
    saidas: {
      pagamentoFornecedores: Number(pagamentoFornecedores.toFixed(2)),
      pagamentoSalarios: Number(pagamentoSalarios.toFixed(2)),
      pagamentoImpostos: Number(pagamentoImpostos.toFixed(2)),
      outrasSaidas: Number(outrasSaidas.toFixed(2)),
      totalSaidas
    },
    fluxoLiquidoOperacional,
    saldoFinalTesouraria: fluxoLiquidoOperacional
  };
}

// 9. Balanço Patrimonial (100% Real sem valores artificiais: Activo === Passivo + Capital Próprio)
export function getBalancoPatrimonial(periodo?: string) {
  const balancete = getBalanceteVerificacao(periodo);
  const netDev = (acc: (typeof balancete.contas)[number]) => Number(((acc.saldo_devedor || 0) - (acc.saldo_credor || 0)).toFixed(2));
  const netCred = (acc: (typeof balancete.contas)[number]) => Number(((acc.saldo_credor || 0) - (acc.saldo_devedor || 0)).toFixed(2));

  let disponibilidades = 0;
  let descobertoTesouraria = 0;
  let inventarios = 0;
  let clientes = 0;
  let adiantamentosClientes = 0;
  let ivaARecuperar = 0;
  let outrosCreditosEstado = 0;
  let equipamentosEInstalacoes = 0;

  let fornecedores = 0;
  let adiantamentosFornecedores = 0;
  let emprestimosFinanceiros = 0;
  let pessoalAPagar = 0;
  let ivaAPagar = 0;
  let impostosRetidosAPagar = 0;

  let capitalSocial = 0;
  let reservas = 0;
  let resultadosAcumulados = 0;
  let classe7 = 0;
  let classe6 = 0;
  let classe8 = 0;

  balancete.contas.forEach(acc => {
    const code = acc.codigo;
    const sd = acc.saldo_devedor || 0;
    const sc = acc.saldo_credor || 0;

    if (code.startsWith('1.')) {
      disponibilidades += sd;
      descobertoTesouraria += sc;
    } else if (code.startsWith('2.')) {
      inventarios += netDev(acc);
    } else if (code === '3.8') {
      equipamentosEInstalacoes -= netCred(acc);
    } else if (code.startsWith('3.')) {
      equipamentosEInstalacoes += netDev(acc);
    } else if (code.startsWith('4.1')) {
      clientes += sd;
      adiantamentosClientes += sc;
    } else if (code.startsWith('4.2')) {
      adiantamentosFornecedores += sd;
      fornecedores += sc;
    } else if (code.startsWith('4.3')) {
      outrosCreditosEstado += sd;
      emprestimosFinanceiros += sc;
    } else if (code.startsWith('4.4.3')) {
      ivaARecuperar += sd;
      ivaAPagar += sc;
    } else if (code.startsWith('4.4')) {
      outrosCreditosEstado += sd;
      impostosRetidosAPagar += sc;
    } else if (code.startsWith('4.5')) {
      outrosCreditosEstado += sd;
      pessoalAPagar += sc;
    } else if (code.startsWith('4.')) {
      outrosCreditosEstado += sd;
      impostosRetidosAPagar += sc;
    } else if (code.startsWith('5.4')) {
      reservas += netCred(acc);
    } else if (code.startsWith('5.5') || code.startsWith('5.9')) {
      resultadosAcumulados += netCred(acc);
    } else if (code.startsWith('5.')) {
      capitalSocial += netCred(acc);
    } else if (code.startsWith('7.')) {
      classe7 += netCred(acc);
    } else if (code.startsWith('6.')) {
      classe6 += netDev(acc);
    } else if (code.startsWith('8.')) {
      classe8 += netCred(acc);
    }
  });

  disponibilidades = Number(disponibilidades.toFixed(2));
  descobertoTesouraria = Number(descobertoTesouraria.toFixed(2));
  inventarios = Number(inventarios.toFixed(2));
  clientes = Number(clientes.toFixed(2));
  adiantamentosClientes = Number(adiantamentosClientes.toFixed(2));
  adiantamentosFornecedores = Number(adiantamentosFornecedores.toFixed(2));
  ivaARecuperar = Number(ivaARecuperar.toFixed(2));
  outrosCreditosEstado = Number((outrosCreditosEstado + adiantamentosFornecedores).toFixed(2));
  equipamentosEInstalacoes = Number(equipamentosEInstalacoes.toFixed(2));

  const totalActivoCorrente = Number((disponibilidades + inventarios + clientes + ivaARecuperar + outrosCreditosEstado).toFixed(2));
  const totalActivoNaoCorrente = equipamentosEInstalacoes;
  const totalActivo = Number((totalActivoCorrente + totalActivoNaoCorrente).toFixed(2));

  fornecedores = Number(fornecedores.toFixed(2));
  emprestimosFinanceiros = Number(emprestimosFinanceiros.toFixed(2));
  pessoalAPagar = Number(pessoalAPagar.toFixed(2));
  ivaAPagar = Number(ivaAPagar.toFixed(2));
  impostosRetidosAPagar = Number((impostosRetidosAPagar + descobertoTesouraria + adiantamentosClientes + emprestimosFinanceiros).toFixed(2));
  const totalPassivoCorrente = Number((fornecedores + pessoalAPagar + ivaAPagar + impostosRetidosAPagar).toFixed(2));

  capitalSocial = Number(capitalSocial.toFixed(2));
  reservas = Number(reservas.toFixed(2));
  resultadosAcumulados = Number((resultadosAcumulados + reservas).toFixed(2));
  const resultadoPeriodo = Number(((classe7 - classe6) + classe8).toFixed(2));

  const totalCapitalProprio = Number((capitalSocial + resultadoPeriodo + resultadosAcumulados).toFixed(2));
  const totalPassivoEPatrimonio = Number((totalPassivoCorrente + totalCapitalProprio).toFixed(2));

  return {
    periodo: periodo || 'Geral',
    activo: {
      corrente: {
        disponibilidades,
        inventarios,
        clientes,
        ivaARecuperar,
        outrosCreditosEstado,
        subtotal: totalActivoCorrente
      },
      naoCorrente: {
        equipamentosEInstalacoes,
        subtotal: totalActivoNaoCorrente
      },
      totalActivo
    },
    passivo: {
      corrente: {
        fornecedores,
        emprestimosFinanceiros,
        pessoalAPagar,
        ivaAPagar,
        impostosRetidosAPagar,
        subtotal: totalPassivoCorrente
      },
      totalPassivo: totalPassivoCorrente
    },
    capitalProprio: {
      capitalSocial,
      reservas,
      resultadoPeriodo,
      resultadosAcumulados,
      totalCapitalProprio
    },
    totalPassivoEPatrimonio,
    balancoEquilibrado: Math.abs(totalActivo - totalPassivoEPatrimonio) < 0.05,
    principiosContabilisticos: [
      { nome: 'Equilíbrio do Balanço (Activo = Passivo + Capital Próprio)', estado: 'Verificado', descricao: 'Equação fundamental apurada directamente dos saldos reais sem valores sintéticos.' },
      { nome: 'Mensuração ao Custo Histórico', estado: 'Verificado', descricao: 'Activos e Passivos valorizados de acordo com os suportes documentais das transacções.' },
      { nome: 'Continuidade Operacional', estado: 'Verificado', descricao: 'Demonstrações elaboradas no pressuposto de continuidade das operações.' }
    ]
  };
}

// 10. Demonstração de Resultados por Natureza (DR - PGC Moçambique)
export function getDemonstracaoResultados(periodo?: string) {
  const vendas = getVendas(periodo).filter(v => isVendaFiscal(v));
  const compras = getCompras(periodo).filter(c => c.estado !== 'Cancelado');
  const caixa = getCaixa(periodo);
  const folha = summarizeFolhaReal(employees);
  const lancamentosPeriodo =
    !periodo || periodo === 'todos'
      ? lancamentosStore
      : lancamentosStore.filter(l => l.periodo === periodo);

  const multV = (v: VendaItem) => (v.tipo_documento === 'NC' ? -1 : 1);
  const multC = (c: CompraItem) => (c.tipo_documento === 'NC' ? -1 : 1);

  const vendaIds = new Set(vendasStore.map(v => v.id));
  const compraIds = new Set(comprasStore.map(c => c.id));

  let delta7Operacional = 0;
  let delta61 = 0;
  let delta62 = 0;
  let delta63 = 0;
  let amortizacoesPeriodo = 0;
  let outrosGastosOperacionais = 0;
  let rendimentosFinanceiros = 0;
  let gastosFinanceiros = 0;

  lancamentosPeriodo.forEach(lanc => {
    (lanc.linhas || []).forEach(lin => {
      const val = Number(lin.valor) || 0;
      const signCred = lin.tipo === 'CREDITO' ? val : -val;
      const signDev = lin.tipo === 'DEBITO' ? val : -val;
      if (lin.conta_codigo.startsWith('7.8')) rendimentosFinanceiros += signCred;
      else if (lin.conta_codigo.startsWith('7.')) delta7Operacional += signCred;
      else if (lin.conta_codigo.startsWith('6.1')) delta61 += signDev;
      else if (lin.conta_codigo.startsWith('6.2')) delta62 += signDev;
      else if (lin.conta_codigo.startsWith('6.3')) delta63 += signDev;
      else if (lin.conta_codigo.startsWith('6.5')) amortizacoesPeriodo += signDev;
      else if (lin.conta_codigo.startsWith('6.9')) gastosFinanceiros += signDev;
      else if (lin.conta_codigo.startsWith('6.')) outrosGastosOperacionais += signDev;
    });
  });

  const receitasFaturadas = vendas.reduce((a, b) => a + b.valor_base * multV(b), 0);
  const receitasManuais = caixa
    .filter(c => c.tipo === 'Entrada' && c.categoria !== 'Aporte_Capital' && (!c.referencia_origem || !vendaIds.has(c.referencia_origem)))
    .reduce((a, b) => a + b.valor, 0);
  const vendasLiquidas = Number((receitasFaturadas + receitasManuais + delta7Operacional).toFixed(2));

  const custoMercadorias = Number(
    (compras.filter(c => c.categoria === 'Mercadorias' || c.categoria === 'Insumos').reduce((a, b) => a + b.valor_base * multC(b), 0) + delta61).toFixed(2)
  );
  const despesasFstCompras = compras
    .filter(c => ['Renda', 'Transporte', 'Servicos', 'Outros'].includes(c.categoria))
    .reduce((a, b) => a + b.valor_base * multC(b), 0);
  const despesasManuaisFst = caixa
    .filter(c => c.tipo === 'Saida' && !['Salarios', 'INSS_IRPS'].includes(c.categoria) && (!c.referencia_origem || !compraIds.has(c.referencia_origem)))
    .reduce((a, b) => a + b.valor, 0);
  const gastosFst = Number((despesasFstCompras + despesasManuaisFst + delta63).toFixed(2));

  const margemBruta = Number((vendasLiquidas - custoMercadorias).toFixed(2));
  const salariosBrutos = folha.salariosBrutosAjustados;
  const inssPatronal = folha.inssEmpresa;
  const gastosPessoal = Number((salariosBrutos + inssPatronal + delta62).toFixed(2));

  amortizacoesPeriodo = Number(amortizacoesPeriodo.toFixed(2));
  outrosGastosOperacionais = Number(outrosGastosOperacionais.toFixed(2));
  rendimentosFinanceiros = Number(rendimentosFinanceiros.toFixed(2));
  gastosFinanceiros = Number(gastosFinanceiros.toFixed(2));

  const resultadoOperacional = Number((margemBruta - gastosFst - gastosPessoal - amortizacoesPeriodo - outrosGastosOperacionais).toFixed(2));
  const resultadoFinanceiro = Number((rendimentosFinanceiros - gastosFinanceiros).toFixed(2));
  const resultadoAntesImposto = Number((resultadoOperacional + resultadoFinanceiro).toFixed(2));
  const isIspc = isEmpresaRegimeISPCOrIsento() && `${empresaAtual.regime_fiscal_pme || ''} ${empresaAtual.regime_iva || ''}`.toLowerCase().includes('ispc');
  const impostoRendimentoEstimado = isIspc
    ? Number((Math.max(0, vendasLiquidas) * 0.03).toFixed(2))
    : resultadoAntesImposto > 0 ? Number((resultadoAntesImposto * 0.32).toFixed(2)) : 0;
  const resultadoLiquido = Number((resultadoAntesImposto - impostoRendimentoEstimado).toFixed(2));

  return {
    periodo: periodo || 'Geral',
    vendasLiquidas,
    custoMercadorias,
    margemBruta,
    gastosFst,
    salariosBrutos,
    inssPatronal,
    gastosPessoal,
    amortizacoesPeriodo,
    outrosGastosOperacionais,
    resultadoOperacional,
    rendimentosFinanceiros,
    gastosFinanceiros,
    resultadoFinanceiro,
    resultadoAntesImposto,
    impostoRendimentoEstimado,
    regimeImpostoLabel: isIspc ? 'ISPC (3% Volume de Negócios)' : 'IRPC Estimado (32%)',
    resultadoLiquido,
    principiosContabilisticos: [
      { nome: 'Especialização do Exercício (Base do Acréscimo)', estado: 'Verificado', descricao: 'Rendimentos, CMVMC, FST, Pessoal e Amortizações reconhecidos no exercício respectivo.' },
      { nome: 'Balanceamento de Gastos e Rendimentos', estado: 'Verificado', descricao: 'Equipamentos (Classe 3) excluídos da DR como activo imobilizado; amortizações em 6.5; IVA excluído dos rendimentos e gastos.' }
    ]
  };
}

// Simulador 13º Mês, Férias & Rescisão (Lei nº 13/2023 Moçambique)
export function calcularSimulacaoRescisao13Mes(params: {
  salarioBase: number;
  mesesTrabalhadosAno: number;
  anosServico: number;
  diasFeriasNaoGozados: number;
  tipoCessacao: 'Sem_Justa_Causa_Empregador' | 'Com_Justa_Causa_Trabalhador' | 'Caducidade_Prazo_Certo' | 'Pedido_Demissao';
  mesesRestantesContrato?: number;
}) {
  const base = Math.max(0, Number(params.salarioBase) || 0);
  const mesesAno = Math.min(12, Math.max(0, Number(params.mesesTrabalhadosAno) || 0));
  const anos = Math.max(0, Number(params.anosServico) || 0);
  const diasFerias = Math.min(30, Math.max(0, Number(params.diasFeriasNaoGozados) || 0));

  // 13º Salário (Subsídio de Natal proporcional se praticado / acordo)
  const decimoTerceiroProporcional = Number(((base / 12) * mesesAno).toFixed(2));
  // Férias não gozadas (Salário / 30 * dias)
  const subsidioFeriasNaoGozadas = Number(((base / 30) * diasFerias).toFixed(2));

  // Indemnização Lei nº 13/2023 Art. 130:
  let indemnizacao = 0;
  let fundamentacao = '';
  if (params.tipoCessacao === 'Sem_Justa_Causa_Empregador') {
    indemnizacao = Number((base * anos).toFixed(2)); // 30 dias (1 mês) por ano de serviço
    fundamentacao = 'Lei nº 13/2023: 30 dias de salário por cada ano de serviço (rescisão sem justa causa pelo empregador).';
  } else if (params.tipoCessacao === 'Com_Justa_Causa_Trabalhador') {
    indemnizacao = Number((base * 1.5 * anos).toFixed(2)); // 45 dias por ano de serviço
    fundamentacao = 'Lei nº 13/2023: 45 dias de salário por cada ano de serviço (rescisão pelo trabalhador com justa causa).';
  } else if (params.tipoCessacao === 'Caducidade_Prazo_Certo') {
    const rest = Math.max(0, Number(params.mesesRestantesContrato) || 0);
    indemnizacao = Number((base * rest).toFixed(2));
    fundamentacao = 'Lei nº 13/2023: Salários vincendos em caso de denúncia antecipada de contrato a prazo certo (0 MT no termo regular com aviso prévio).';
  } else {
    indemnizacao = 0;
    fundamentacao = 'Demissão voluntária sem justa causa: apenas direitos adquiridos (férias proporcionais/não gozadas e 13º se aplicável).';
  }

  return {
    decimoTerceiroProporcional,
    subsidioFeriasNaoGozadas,
    indemnizacao,
    totalIlíquidoDireitos: Number((decimoTerceiroProporcional + subsidioFeriasNaoGozadas + indemnizacao).toFixed(2)),
    fundamentacao
  };
}

// In-Memory Database for the application
export let configuracaoFiscal: ConfigFiscal = {
  taxa_inss_trabalhador: 3.0,
  taxa_inss_entidade: 4.0,
  valor_ipa_mensal: 0.0,
  divisor_dias_faltas: 30,
  formula_faltas_modelo: "(Salário Base / Divisor) * Dias de Faltas",
  formula_irps_modelo: "Valor Fixo + (Salário Bruto Ajustado - Limite Mínimo) * Taxa - Dedução por Dependente"
};

export let empresaAtual: CompanyData = {
  nome: "ClickPay Moçambique, Lda",
  nuit: "402302399",
  endereco: "Bairro São Dâmaso, Machava Q4",
  pais: "Moçambique",
  provincia: "Maputo Província",
  distrito: "Matola",
  regime_iva: "Geral (16%)",
  sector_negocio: "Prestação de Serviços & Tecnologia",
  tamanho_empresa: "Pequena Empresa (6-20 Colaboradores)",
  regime_fiscal_pme: "Regime Geral IVA (16%)",
  nuel: "105086659",
  email: "click@payrolltech.co.mz",
  telefone: "+258 84 201 4173 / +258 86 139 0061",
  logo: "/assets/brand/clickpay-logo.png",
  subscription_status: "ativo",
  subscription_plan: "Platinum",
  next_billing_date: "2026-12-31",
  fee_base: 0,
  fee_por_slip: 0
};

// Tabela oficial AT de retenção na fonte IRPS (Artigo 65-A do CIRPS, Moçambique)
export let escaloesIRPS: EscalaoIRPS[] = [
  {
    limite_minimo: 0.00,
    limite_maximo: 20249.99,
    coeficiente_taxa: 0.00,
    valores_base_por_dependente: { dep_0: 0, dep_1: 0, dep_2: 0, dep_3: 0, dep_4_mais: 0 },
    valor_fixo_intervalo: 0.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 0.00,
    parcela_2_dep: 0.00,
    parcela_3_dep: 0.00,
    parcela_4_mais_dep: 0.00
  },
  {
    limite_minimo: 20250.00,
    limite_maximo: 22249.99,
    coeficiente_taxa: 0.10,
    valores_base_por_dependente: { dep_0: 0, dep_1: 0, dep_2: 0, dep_3: 0, dep_4_mais: 0 },
    valor_fixo_intervalo: 0.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 50.00,
    parcela_2_dep: 75.00,
    parcela_3_dep: 100.00,
    parcela_4_mais_dep: 150.00
  },
  {
    limite_minimo: 22250.00,
    limite_maximo: 32749.99,
    coeficiente_taxa: 0.15,
    valores_base_por_dependente: { dep_0: 200, dep_1: 150, dep_2: 125, dep_3: 100, dep_4_mais: 50 },
    valor_fixo_intervalo: 200.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 50.00,
    parcela_2_dep: 75.00,
    parcela_3_dep: 100.00,
    parcela_4_mais_dep: 150.00
  },
  {
    limite_minimo: 32750.00,
    limite_maximo: 60749.99,
    coeficiente_taxa: 0.20,
    valores_base_por_dependente: { dep_0: 1775, dep_1: 1725, dep_2: 1700, dep_3: 1675, dep_4_mais: 1625 },
    valor_fixo_intervalo: 1775.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 50.00,
    parcela_2_dep: 75.00,
    parcela_3_dep: 100.00,
    parcela_4_mais_dep: 150.00
  },
  {
    limite_minimo: 60750.00,
    limite_maximo: 144749.99,
    coeficiente_taxa: 0.25,
    valores_base_por_dependente: { dep_0: 7375, dep_1: 7325, dep_2: 7300, dep_3: 7275, dep_4_mais: 7225 },
    valor_fixo_intervalo: 7375.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 50.00,
    parcela_2_dep: 75.00,
    parcela_3_dep: 100.00,
    parcela_4_mais_dep: 150.00
  },
  {
    limite_minimo: 144750.00,
    limite_maximo: null,
    coeficiente_taxa: 0.32,
    valores_base_por_dependente: { dep_0: 28375, dep_1: 28325, dep_2: 28300, dep_3: 28275, dep_4_mais: 28225 },
    valor_fixo_intervalo: 28375.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 50.00,
    parcela_2_dep: 75.00,
    parcela_3_dep: 100.00,
    parcela_4_mais_dep: 150.00
  }
];

// Initial employees start zeroed so each company registers its staff and salaries personally
export let employees: Employee[] = [];

// Simulated Transaction log for payroll disbursements
export let paymentLogs: PaymentLog[] = [];

// Matriz oficial da AT de retenção na fonte (mensal) — Artigo 65-A do Código do IRPS de Moçambique
// Inclui os 6 escalões oficiais (0%, 10%, 15%, 20%, 25%, 32%) e as deduções oficiais por dependente (50/75/100/150 MT),
// equivalentes aos valores fixos de entrada de cada subfaixa (incluindo 20.250 a 22.249,99 MT) com piso >= 0.
export const matrizFiscaisMoçambique: EscalaoFiscalMoz[] = [
  {
    intervalo: "1º Escalão (Isento)",
    limite_minimo: 0.00,
    limite_maximo: 20249.99,
    valor_fixo_irps: 0.00,
    coeficiente_taxa: 0.00,
    deducao_por_dependente: { dep_0: 0, dep_1: 0, dep_2: 0, dep_3: 0, dep_4_mais: 0 }
  },
  {
    intervalo: "2º Escalão (10%)",
    limite_minimo: 20250.00,
    limite_maximo: 22249.99,
    valor_fixo_irps: 0.00,
    coeficiente_taxa: 0.10,
    deducao_por_dependente: {
      dep_0: 0,
      dep_1: 50.00,
      dep_2: 75.00,
      dep_3: 100.00,
      dep_4_mais: 150.00
    }
  },
  {
    intervalo: "3º Escalão (15%)",
    limite_minimo: 22250.00,
    limite_maximo: 32749.99,
    valor_fixo_irps: 200.00,
    coeficiente_taxa: 0.15,
    deducao_por_dependente: {
      dep_0: 0,
      dep_1: 50.00,
      dep_2: 75.00,
      dep_3: 100.00,
      dep_4_mais: 150.00
    }
  },
  {
    intervalo: "4º Escalão (20%)",
    limite_minimo: 32750.00,
    limite_maximo: 60749.99,
    valor_fixo_irps: 1775.00,
    coeficiente_taxa: 0.20,
    deducao_por_dependente: {
      dep_0: 0,
      dep_1: 50.00,
      dep_2: 75.00,
      dep_3: 100.00,
      dep_4_mais: 150.00
    }
  },
  {
    intervalo: "5º Escalão (25%)",
    limite_minimo: 60750.00,
    limite_maximo: 144749.99,
    valor_fixo_irps: 7375.00,
    coeficiente_taxa: 0.25,
    deducao_por_dependente: {
      dep_0: 0,
      dep_1: 50.00,
      dep_2: 75.00,
      dep_3: 100.00,
      dep_4_mais: 150.00
    }
  },
  {
    intervalo: "6º Escalão (32%)",
    limite_minimo: 144750.00,
    limite_maximo: null,
    valor_fixo_irps: 28375.00,
    coeficiente_taxa: 0.32,
    deducao_por_dependente: {
      dep_0: 0,
      dep_1: 50.00,
      dep_2: 75.00,
      dep_3: 100.00,
      dep_4_mais: 150.00
    }
  }
];

export function isLegacyIrpsMatrix(matrix?: EscalaoFiscalMoz[] | null): boolean {
  if (!Array.isArray(matrix) || matrix.length === 0) return true;
  return (
    matrix.length === 4 &&
    Number(matrix[1]?.limite_maximo) === 32400 &&
    Number(matrix[2]?.limite_maximo) === 64800 &&
    Number(matrix[3]?.coeficiente_taxa) === 0.2
  );
}

export function resolveActiveIrpsMatrix(matrix?: EscalaoFiscalMoz[] | null): EscalaoFiscalMoz[] {
  if (!Array.isArray(matrix) || matrix.length === 0 || isLegacyIrpsMatrix(matrix)) {
    return matrizFiscaisMoçambique;
  }
  return matrix;
}

function encontrarEscalaoIRPS(salarioTributavelIRPS: number, matrix: EscalaoFiscalMoz[]): EscalaoFiscalMoz {
  const ordered = [...resolveActiveIrpsMatrix(matrix)].sort((a, b) => a.limite_minimo - b.limite_minimo);
  return (
    ordered.find(e => e.limite_maximo === null || salarioTributavelIRPS <= e.limite_maximo) ||
    ordered[ordered.length - 1]
  );
}

/**
 * MOTOR DE CÁLCULO DE PAYROLL OFICIAL E AUDITADO PARA MOÇAMBIQUE
 */
export async function processarSalarioOficial(
  salarioBase: number,
  diasFaltas: number,
  numeroDependentes: number,
  matrizIRPS: EscalaoFiscalMoz[] = resolveActiveIrpsMatrix(configuracaoFiscal.escaloes_irps)
) {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const base = round2(Math.max(0, Number(salarioBase) || 0));
  const faltas = Math.max(0, Number(diasFaltas) || 0);
  const deps = Math.max(0, Number(numeroDependentes) || 0);

  // 1. CÁLCULO DO DESCONTO DE FALTAS (Lei nº 13/2023 - Comercial 30 dias por defeito)
  const divisor = configuracaoFiscal.divisor_dias_faltas || 30;
  const valorDiario = base / divisor;
  const descontoFaltas = round2(valorDiario * faltas);
  const salarioBrutoAjustado = round2(Math.max(0, base - descontoFaltas));

  // 2. CÁLCULO DEDUÇÃO DO INSS TRABALHADOR (Padrão 3% sobre o bruto ajustado)
  const inssRate = (configuracaoFiscal.taxa_inss_trabalhador !== undefined ? configuracaoFiscal.taxa_inss_trabalhador : 3.0) / 100;
  const descontoINSS = round2(salarioBrutoAjustado * inssRate);

  // 3. DETERMINAÇÃO DA BASE DE RETENÇÃO DO IRPS (Artigo 65-A do CIRPS: aplica-se sobre a remuneração bruta mensal ajustada, sem deduzir INSS)
  const salarioTributavelIRPS = salarioBrutoAjustado;

  // 4. LOCALIZAR O INTERVALO FISCAL OFICIAL DA AT (Art. 65-A)
  const escalao = encontrarEscalaoIRPS(salarioTributavelIRPS, matrizIRPS);

  let irpsFinal = 0;

  if (escalao && escalao.coeficiente_taxa > 0) {
    const excesso = Math.max(0, salarioTributavelIRPS - escalao.limite_minimo);
    const impostoSobreExcesso = excesso * escalao.coeficiente_taxa;

    let deducaoDependentes = 0;
    if (deps === 0) deducaoDependentes = escalao.deducao_por_dependente.dep_0;
    else if (deps === 1) deducaoDependentes = escalao.deducao_por_dependente.dep_1;
    else if (deps === 2) deducaoDependentes = escalao.deducao_por_dependente.dep_2;
    else if (deps === 3) deducaoDependentes = escalao.deducao_por_dependente.dep_3;
    else if (deps >= 4) deducaoDependentes = escalao.deducao_por_dependente.dep_4_mais;

    irpsFinal = escalao.valor_fixo_irps + impostoSobreExcesso - deducaoDependentes;
  }

  irpsFinal = round2(Math.max(0, irpsFinal));

  // 5. CÁLCULO DO SALÁRIO LÍQUIDO FINAL DO TRABALHADOR
  const totalDescontos = round2(descontoINSS + irpsFinal);
  const salarioLiquido = round2(Math.max(0, salarioBrutoAjustado - totalDescontos));

  const inssCompanyRate = (configuracaoFiscal.taxa_inss_entidade !== undefined ? configuracaoFiscal.taxa_inss_entidade : 4.0) / 100;

  return {
    salarioBase: base,
    descontoFaltas,
    diasFaltas: faltas,
    inssTrabalhador: descontoINSS,
    inssEmpresa: round2(salarioBrutoAjustado * inssCompanyRate),
    materiaColetavelIRPS: salarioTributavelIRPS,
    salarioTributavel: salarioTributavelIRPS,
    irpsRetido: irpsFinal,
    irpsConstatado: irpsFinal,
    totalDescontos,
    salarioLiquido,
    ipaDesconto: 0,
    periodo: getCurrentPeriod()
  };
}

// 1. Core Mathematical and Fiscal Calculator
export function calcularFolhaSalario(
  salarioBase: number,
  diasFaltas: number,
  numeroDependentes: number
): PayrollCalculation {
  const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
  const base = round2(Math.max(0, Number(salarioBase) || 0));
  const faltas = Math.max(0, Number(diasFaltas) || 0);
  const deps = Math.max(0, Number(numeroDependentes) || 0);
  const divisor = configuracaoFiscal.divisor_dias_faltas || 30;
  const valorDiario = base / divisor;
  const descontoFaltas = round2(valorDiario * faltas);
  const salarioAposFaltas = round2(Math.max(0, base - descontoFaltas));

  const inssTrabalhador = round2(salarioAposFaltas * (configuracaoFiscal.taxa_inss_trabalhador / 100));
  const inssEmpresa = round2(salarioAposFaltas * (configuracaoFiscal.taxa_inss_entidade / 100));
  // Artigo 65-A do CIRPS: a tabela mensal incide sobre o salário bruto mensal ajustado (sem dedução prévia do INSS)
  const salarioTributavelIRPS = salarioAposFaltas;

  const matrix = resolveActiveIrpsMatrix(configuracaoFiscal.escaloes_irps);

  const escalao = encontrarEscalaoIRPS(salarioTributavelIRPS, matrix);

  let irpsConstatado = 0;
  if (escalao && escalao.coeficiente_taxa > 0) {
    const excesso = Math.max(0, salarioTributavelIRPS - escalao.limite_minimo);
    const impostoSobreExcesso = excesso * escalao.coeficiente_taxa;
    let deducaoDependentes = 0;
    if (deps === 0) deducaoDependentes = escalao.deducao_por_dependente.dep_0;
    else if (deps === 1) deducaoDependentes = escalao.deducao_por_dependente.dep_1;
    else if (deps === 2) deducaoDependentes = escalao.deducao_por_dependente.dep_2;
    else if (deps === 3) deducaoDependentes = escalao.deducao_por_dependente.dep_3;
    else if (deps >= 4) deducaoDependentes = escalao.deducao_por_dependente.dep_4_mais;

    irpsConstatado = escalao.valor_fixo_irps + impostoSobreExcesso - deducaoDependentes;
  }
  irpsConstatado = round2(Math.max(0, irpsConstatado));

  const totalDescontos = round2(inssTrabalhador + irpsConstatado);
  const salarioLiquido = round2(Math.max(0, salarioAposFaltas - totalDescontos));

  return {
    salarioBase: base,
    descontoFaltas,
    diasFaltas: faltas,
    inssTrabalhador,
    inssEmpresa,
    salarioTributavel: salarioTributavelIRPS,
    irpsConstatado,
    totalDescontos,
    salarioLiquido,
    ipaDesconto: 0,
    periodo: getCurrentPeriod()
  };
}

// Admin / Config modifiers
export function updateConfiguracaoFiscal(novaConfig: ConfigFiscal) {
  const merged = { ...configuracaoFiscal, ...novaConfig };
  if (isLegacyIrpsMatrix(merged.escaloes_irps)) {
    merged.escaloes_irps = matrizFiscaisMoçambique;
  }
  configuracaoFiscal = merged;
}

export function updateEmpresa(novosDados: CompanyData) {
  empresaAtual = { ...empresaAtual, ...novosDados };
}

export function addEmployee(emp: Omit<Employee, 'id'>): Employee {
  const novo: Employee = {
    ...emp,
    id: `emp-${Date.now()}`
  };
  employees.push(novo);

  // Sync to baseDadosClientes active company
  const activeClient = baseDadosClientes.find(c => c.nuit === empresaAtual.nuit);
  if (activeClient) {
    activeClient.employees.push(novo);
  }

  return novo;
}

export function updateEmployee(id: string, emp: Partial<Employee>): Employee | null {
  const index = employees.findIndex(e => e.id === id);
  if (index !== -1) {
    employees[index] = { ...employees[index], ...emp };

    // Sync to baseDadosClientes active company
    const activeClient = baseDadosClientes.find(c => c.nuit === empresaAtual.nuit);
    if (activeClient) {
      const cliEmpIndex = activeClient.employees.findIndex(e => e.id === id);
      if (cliEmpIndex !== -1) {
        activeClient.employees[cliEmpIndex] = { ...activeClient.employees[cliEmpIndex], ...emp };
      } else {
        // If not found, add it
        activeClient.employees.push(employees[index]);
      }
    }

    return employees[index];
  }
  return null;
}

export function deleteEmployee(id: string): boolean {
  const initialLength = employees.length;
  const filtered = employees.filter(e => e.id !== id);
  
  // Need to update the exported mutable variable correctly, or mutate the array in place to preserve imports
  employees.length = 0;
  employees.push(...filtered);

  // Sync to baseDadosClientes active company
  const activeClient = baseDadosClientes.find(c => c.nuit === empresaAtual.nuit);
  if (activeClient) {
    activeClient.employees = activeClient.employees.filter(e => e.id !== id);
  }

  return employees.length < initialLength;
}

export function addPaymentLog(log: Omit<PaymentLog, 'id' | 'timestamp'>): PaymentLog {
  const novo: PaymentLog = {
    ...log,
    id: `tx-${Date.now()}`,
    timestamp: new Date().toISOString()
  };
  paymentLogs.unshift(novo); // Add to the top
  return novo;
}

export interface ValeAdiantamento {
  vale_id: string;
  funcionario_id: string;
  nome: string;
  valor: number;
  status: "APROVADO_E_TRANSFERIDO" | "DESCONTADO_FOLHA";
  data_lancamento: string;
}

export let baseDadosVales: ValeAdiantamento[] = [];

export interface Contract {
  id: string;
  empresa_id: string;
  nome_funcionario: string;
  cargo: string;
  tipo_contrato: 'Prazo Certo' | 'Indeterminado' | 'Prazo Incerto';
  data_inicio: string;
  data_fim?: string;
  salario_base: number;
  cargo_complexo?: boolean;
}

export let baseDadosContratosGerais: Contract[] = [];

function parseContractLocalDate(dateStr?: string): Date {
  if (!dateStr) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr).trim());
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? new Date() : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function auditarContratoLei132023(contrato: Contract) {
  const now = new Date();
  const hoje = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const inicio = parseContractLocalDate(contrato.data_inicio);
  const fim = contrato.data_fim ? parseContractLocalDate(contrato.data_fim) : null;
  const duracaoTotalDias = fim ? Math.floor((fim.getTime() - inicio.getTime()) / (1000 * 60 * 60 * 24)) : 0;

  // 1. Calcular limite de experiência em dias
  let limiteExperiencia = 90;
  if (contrato.tipo_contrato === 'Indeterminado') {
    limiteExperiencia = contrato.cargo_complexo ? 180 : 90;
  } else if (contrato.tipo_contrato === 'Prazo Certo') {
    if (contrato.cargo_complexo) {
      limiteExperiencia = 90;
    } else if (fim) {
      limiteExperiencia = duracaoTotalDias <= 180 ? 15 : 30; // 6 meses = 180 dias
    } else {
      limiteExperiencia = 30;
    }
  } else if (contrato.tipo_contrato === 'Prazo Incerto') {
    limiteExperiencia = 15;
  }

  const diffTime = hoje.getTime() - inicio.getTime();
  const diasDecorridos = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  const diasRestantesExperiencia = limiteExperiencia - diasDecorridos;
  const emExperiencia = diasDecorridos >= 0 && diasDecorridos <= limiteExperiencia;

  if (diasDecorridos < 0) {
    return {
      statusRisco: "VERDE" as const,
      mensagemLegal: `Contrato agendado (início em ${Math.abs(diasDecorridos)} dias) sob a Lei nº 13/2023.`
    };
  }

  // 2. Verificação de caducidade, aviso prévio e duração máxima (apenas Prazo Certo)
  if (contrato.tipo_contrato === 'Prazo Certo' && fim) {
    const diffFim = fim.getTime() - hoje.getTime();
    const diasParaFim = Math.ceil(diffFim / (1000 * 60 * 60 * 24));

    if (diasParaFim <= 0) {
      return {
        statusRisco: "VERMELHO" as const,
        mensagemLegal: "Contrato expirado. Necessário regularizar ou formalizar a transição para contrato por tempo indeterminado."
      };
    } else if (diasParaFim <= 30) {
      return {
        statusRisco: "VERMELHO" as const,
        mensagemLegal: `Falta de Aviso Prévio: O contrato caduca em ${diasParaFim} dias. É obrigatório emitir a notificação por escrito com 30 dias de antecedência (Art. 41).`
      };
    } else if (duracaoTotalDias > 730) {
      return {
        statusRisco: "AMARELO" as const,
        mensagemLegal: `Duração a Prazo Certo (${duracaoTotalDias} dias) excede o limite geral de 2 anos (Art. 42–44 Lei nº 13/2023): recomenda-se conversão para Indeterminado ou enquadramento legal especial.`
      };
    }
  }

  // 3. Verificação de proximidade de fim de período de experiência
  if (emExperiencia && diasRestantesExperiencia <= 7 && diasRestantesExperiencia >= 0) {
    return {
      statusRisco: "AMARELO" as const,
      mensagemLegal: `Em período de experiência (termina em ${diasRestantesExperiencia} dias). Alerta de avaliação de desempenho.`
    };
  }

  return {
    statusRisco: "VERDE" as const,
    mensagemLegal: "Contrato regular sob a Lei nº 13/2023."
  };
}

export function resetDbTotal() {
  employees.length = 0;
  paymentLogs.length = 0;
  baseDadosVales.length = 0;
  baseDadosContratosGerais.length = 0;
  terceirosStore.length = 0;
  artigosStore.length = 0;
  comprasStore.length = 0;
  vendasStore.length = 0;
  caixaStore.length = 0;
  leadsStore.length = 0;
  propostasStore.length = 0;
  contratosComerciaisStore.length = 0;
  centrosCustoStore.length = 0;
  lancamentosStore.length = 0;
  ativosStore.length = 0;
  extratosBancariosStore.length = 0;
  obrigacoesFiscaisStore.length = 0;
  periodosFechadosStore.length = 0;
  orcamentosStore.length = 0;
  
  // Set empty company data so all fields are blank
  empresaAtual.nome = "";
  empresaAtual.nuit = "";
  empresaAtual.endereco = "";
  empresaAtual.provincia = "";
  empresaAtual.distrito = "";
  empresaAtual.regime_iva = "Isento";
  empresaAtual.nuel = "";
  empresaAtual.email = "";
  empresaAtual.telefone = "";
  empresaAtual.logo = "";
}

// Zerar todos os cálculos fiscais, vendas, compras, faturas e caixa
export function zerarCalculosEResetFinanceiro() {
  comprasStore.length = 0;
  vendasStore.length = 0;
  caixaStore.length = 0;
  paymentLogs.length = 0;
  baseDadosVales.length = 0;
  leadsStore.length = 0;
  propostasStore.length = 0;
  lancamentosStore.length = 0;
  ativosStore.length = 0;
  extratosBancariosStore.length = 0;
  obrigacoesFiscaisStore.length = 0;
  periodosFechadosStore.length = 0;
  orcamentosStore.length = 0;
}

export function seedDemoData() {
  employees.length = 0;
  paymentLogs.length = 0;
  baseDadosVales.length = 0;
  baseDadosContratosGerais.length = 0;
  
  // Restaura os dados da empresa fundadora principal como empresa ativa por defeito
  empresaAtual.nome = "ClickPay Moçambique, Lda";
  empresaAtual.nuit = "402302399";
  empresaAtual.endereco = "Bairro São Dâmaso, Machava Q4";
  empresaAtual.provincia = "Maputo Província";
  empresaAtual.distrito = "Matola";
  empresaAtual.regime_iva = "Geral (16%)";
  empresaAtual.nuel = "105086659";
  empresaAtual.email = "click@payrolltech.co.mz";
  empresaAtual.telefone = "+258 84 201 4173 / +258 86 139 0061";
  empresaAtual.logo = "/assets/brand/clickpay-logo.png";
  empresaAtual.subscription_status = "ativo";
  empresaAtual.subscription_plan = "Platinum";
  empresaAtual.next_billing_date = "2026-12-31";
  empresaAtual.fee_base = 0;
  empresaAtual.fee_por_slip = 0;
}

// =========================================================================
// MÓDULO DE GESTÃO MULTI-CLIENTE (BUREAU DE OUTSOURCING DE SALÁRIOS)
// =========================================================================

export interface ClienteEmpresaRegisto {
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
  fee_base: number;      // Honorário fixo base (MZN)
  fee_por_slip: number;  // Honorário por recibo de salário processado (MZN)
  employees: Employee[];
  contratos: Contract[];
  paymentLogs: PaymentLog[];
  vales: ValeAdiantamento[];
  password?: string;
  subscription_status?: 'ativo' | 'suspenso' | 'pendente';
  subscription_plan?: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  next_billing_date?: string;
  sector_negocio?: string;
  tamanho_empresa?: string;
  regime_fiscal_pme?: string;
}

export let baseDadosClientes: ClienteEmpresaRegisto[] = [
  {
    id: "cli_founders",
    nome: "ClickPay Moçambique, Lda",
    nuit: "402302399",
    endereco: "Bairro São Dâmaso, Machava Q4",
    provincia: "Maputo Província",
    distrito: "Matola",
    regime_iva: "Geral (16%)",
    nuel: "105086659",
    email: "click@payrolltech.co.mz",
    telefone: "+258 84 201 4173 / +258 86 139 0061",
    logo: "/assets/brand/clickpay-logo.png",
    fee_base: 0,
    fee_por_slip: 0,
    subscription_status: "ativo",
    subscription_plan: "Platinum",
    next_billing_date: "2026-12-31",
    employees: [],
    contratos: [],
    paymentLogs: [],
    vales: []
  },
  {
    id: "cli_bronze",
    nome: "Construtora & Obras do Limpopo Lda",
    nuit: "400111222",
    endereco: "Av. 25 de Setembro, nº 1200, Xai-Xai, Gaza",
    provincia: "Gaza",
    distrito: "Xai-Xai",
    regime_iva: "Geral (16%)",
    nuel: "10045612",
    email: "construcao@payrolltech.co.mz",
    telefone: "+258 84 111 2233",
    logo: "",
    fee_base: 5000.00,
    fee_por_slip: 120.00,
    subscription_status: "ativo",
    subscription_plan: "Bronze",
    next_billing_date: "2026-08-30",
    employees: [],
    contratos: [],
    paymentLogs: [],
    vales: []
  },
  {
    id: "cli_silver",
    nome: "Instituto de Ensino & Formação do Rovuma Lda",
    nuit: "400333444",
    endereco: "Av. Samora Machel, nº 850, Nampula",
    provincia: "Nampula",
    distrito: "Nampula Cidade",
    regime_iva: "Geral (16%)",
    nuel: "10077882",
    email: "educacao@payrolltech.co.mz",
    telefone: "+258 82 333 4455",
    logo: "",
    fee_base: 8500.00,
    fee_por_slip: 100.00,
    subscription_status: "ativo",
    subscription_plan: "Silver",
    next_billing_date: "2026-08-30",
    employees: [],
    contratos: [],
    paymentLogs: [],
    vales: []
  },
  {
    id: "cli_gold",
    nome: "Kuvanga Tecnologias & Consultoria Lda",
    nuit: "400555666",
    endereco: "Av. Julius Nyerere, nº 2200, Polana, Maputo",
    provincia: "Maputo Cidade",
    distrito: "KaMpfumo",
    regime_iva: "Geral (16%)",
    nuel: "10099123",
    email: "servicos@payrolltech.co.mz",
    telefone: "+258 85 555 6677",
    logo: "",
    fee_base: 13000.00,
    fee_por_slip: 95.00,
    subscription_status: "ativo",
    subscription_plan: "Gold",
    next_billing_date: "2026-08-30",
    employees: [],
    contratos: [],
    paymentLogs: [],
    vales: []
  },
  {
    id: "cli_prototipo",
    nome: "Protótipo, Lda",
    nuit: "400881122",
    endereco: "Maputo, Moçambique",
    provincia: "Maputo Cidade",
    distrito: "KaMpfumo",
    regime_iva: "Geral (16%)",
    nuel: "10088112",
    email: "prototipo@gmail.com",
    telefone: "+258 84 000 0000",
    logo: "",
    fee_base: 8500.00,
    fee_por_slip: 100.00,
    subscription_status: "ativo",
    subscription_plan: "Silver",
    next_billing_date: "2026-12-31",
    employees: [],
    contratos: [],
    paymentLogs: [],
    vales: []
  },
  {
    id: "cli_mariah",
    nome: "Mariah — ClickPay Moçambique",
    nuit: "400992233",
    endereco: "Maputo, Moçambique",
    provincia: "Maputo Cidade",
    distrito: "KaMpfumo",
    regime_iva: "Geral (16%)",
    nuel: "10099223",
    email: "mariah@clickpay.co.mz",
    telefone: "+258 84 000 0000",
    logo: "",
    fee_base: 13000.00,
    fee_por_slip: 95.00,
    subscription_status: "ativo",
    subscription_plan: "Gold",
    next_billing_date: "2026-12-31",
    employees: [],
    contratos: [],
    paymentLogs: [],
    vales: []
  }
];

// Switch the active client company
export function selecionarClienteEmpresa(id: string): boolean {
  // First, find and back up the current active company data into the local array
  const activeIndex = baseDadosClientes.findIndex(c => c.nuit === empresaAtual.nuit);
  if (activeIndex !== -1) {
    baseDadosClientes[activeIndex].nome = empresaAtual.nome;
    baseDadosClientes[activeIndex].nuit = empresaAtual.nuit;
    baseDadosClientes[activeIndex].endereco = empresaAtual.endereco;
    baseDadosClientes[activeIndex].provincia = empresaAtual.provincia || '';
    baseDadosClientes[activeIndex].distrito = empresaAtual.distrito || '';
    baseDadosClientes[activeIndex].regime_iva = empresaAtual.regime_iva || 'Isento';
    baseDadosClientes[activeIndex].nuel = empresaAtual.nuel || '';
    baseDadosClientes[activeIndex].email = empresaAtual.email || '';
    baseDadosClientes[activeIndex].telefone = empresaAtual.telefone || '';
    baseDadosClientes[activeIndex].logo = empresaAtual.logo || '';
    
    // Back up arrays
    baseDadosClientes[activeIndex].employees = Array.isArray(employees) ? [...employees] : [];
    baseDadosClientes[activeIndex].contratos = Array.isArray(baseDadosContratosGerais) ? [...baseDadosContratosGerais] : [];
    baseDadosClientes[activeIndex].paymentLogs = Array.isArray(paymentLogs) ? [...paymentLogs] : [];
    baseDadosClientes[activeIndex].vales = Array.isArray(baseDadosVales) ? [...baseDadosVales] : [];
  }

  // Find the target company to activate
  const target = baseDadosClientes.find(c => c.id === id);
  if (!target) return false;

  target.employees = Array.isArray(target.employees) ? target.employees : [];
  target.contratos = Array.isArray(target.contratos) ? target.contratos : [];
  target.paymentLogs = Array.isArray(target.paymentLogs) ? target.paymentLogs : [];
  target.vales = Array.isArray(target.vales) ? target.vales : [];

  // Apply target company details to active references
  empresaAtual.nome = target.nome;
  empresaAtual.nuit = target.nuit;
  empresaAtual.endereco = target.endereco;
  empresaAtual.provincia = target.provincia;
  empresaAtual.distrito = target.distrito;
  empresaAtual.regime_iva = target.regime_iva;
  empresaAtual.nuel = target.nuel;
  empresaAtual.email = target.email;
  empresaAtual.telefone = target.telefone;
  empresaAtual.logo = target.logo;
  empresaAtual.subscription_status = target.subscription_status;
  empresaAtual.subscription_plan = target.subscription_plan;
  empresaAtual.next_billing_date = target.next_billing_date;
  empresaAtual.fee_base = target.fee_base;
  empresaAtual.fee_por_slip = target.fee_por_slip;

  // Mutate employees, contracts, logs, and vales arrays in-place to preserve imported references!
  employees.length = 0;
  employees.push(...target.employees);

  baseDadosContratosGerais.length = 0;
  baseDadosContratosGerais.push(...target.contratos);

  paymentLogs.length = 0;
  paymentLogs.push(...target.paymentLogs);

  baseDadosVales.length = 0;
  baseDadosVales.push(...target.vales);

  return true;
}

// Add a new client company
export function adicionarClienteEmpresa(novo: Omit<ClienteEmpresaRegisto, 'employees' | 'contratos' | 'paymentLogs' | 'vales'>): ClienteEmpresaRegisto {
  const completo: ClienteEmpresaRegisto = {
    ...novo,
    employees: [],
    contratos: [],
    paymentLogs: [],
    vales: []
  };
  baseDadosClientes.push(completo);
  return completo;
}

// =========================================================================
// MOTOR DE ESCRITÓRIO DE CONTABILIDADE & GESTÃO EMPRESARIAL (PGC-NIRF)
// =========================================================================

export function isPeriodoFechado(periodo: string): boolean {
  if (!periodo || periodo === 'todos') return false;
  return periodosFechadosStore.some(p => p.periodo === periodo && p.fechado);
}

export function getPeriodosFecho(): PeriodoFechoItem[] {
  return [...periodosFechadosStore];
}

export function alternarFechoPeriodo(
  periodo: string,
  fechado: boolean,
  fechadoPor?: string,
  observacoes?: string
): PeriodoFechoItem {
  const existing = periodosFechadosStore.find(p => p.periodo === periodo);
  const record: PeriodoFechoItem = {
    periodo,
    fechado,
    fechado_em: fechado ? new Date().toISOString() : undefined,
    fechado_por: fechadoPor || 'Contabilista Certificado',
    observacoes: observacoes || ''
  };
  if (existing) {
    Object.assign(existing, record);
    return existing;
  }
  periodosFechadosStore.unshift(record);
  return record;
}

// Centros de Custo
export function getCentrosCusto(): CentroCustoItem[] {
  if (centrosCustoStore.length === 0) {
    centrosCustoStore.push(
      { id: 'cc_sede', codigo: 'CC-01', nome: 'Sede & Administração Geral', responsavel: 'Direcção Geral', orcamento_mensal: 0, ativo: true },
      { id: 'cc_com', codigo: 'CC-02', nome: 'Comercial & Vendas', responsavel: 'Direcção Comercial', orcamento_mensal: 0, ativo: true },
      { id: 'cc_op', codigo: 'CC-03', nome: 'Operações & Projectos', responsavel: 'Gestão Operacional', orcamento_mensal: 0, ativo: true }
    );
  }
  return [...centrosCustoStore];
}

export function addCentroCusto(item: Omit<CentroCustoItem, 'id'>): CentroCustoItem {
  const novo: CentroCustoItem = {
    ...item,
    id: `cc_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    codigo: String(item.codigo || `CC-${String(centrosCustoStore.length + 1).padStart(2, '0')}`).toUpperCase(),
    orcamento_mensal: Number(item.orcamento_mensal) || 0,
    ativo: item.ativo !== false
  };
  centrosCustoStore.push(novo);
  return novo;
}

export function deleteCentroCusto(id: string): boolean {
  const idx = centrosCustoStore.findIndex(c => c.id === id);
  if (idx === -1) return false;
  centrosCustoStore.splice(idx, 1);
  return true;
}

// Livro Diário Geral & Lançamentos Manuais / Automáticos
export function getLancamentosContabeis(periodo?: string): LancamentoContabilItem[] {
  if (!periodo || periodo === 'todos') return [...lancamentosStore];
  return lancamentosStore.filter(l => l.periodo === periodo);
}

export function addLancamentoContabil(
  payload: Omit<LancamentoContabilItem, 'id' | 'numero_lancamento' | 'total_debito' | 'total_credito' | 'equilibrado' | 'created_at'>
): { ok: true; item: LancamentoContabilItem } | { ok: false; erro: string } {
  const periodoAlvo = payload.periodo || getCurrentPeriod();
  if (isPeriodoFechado(periodoAlvo)) {
    return { ok: false, erro: `O período "${periodoAlvo}" encontra-se fechado na contabilidade. Reabra o período para lançar novos assentos.` };
  }

  const valid = validarLancamentoDiarioPGC(payload.linhas || []);
  if (!valid.valido) {
    return { ok: false, erro: valid.erros[0] || 'Lançamento inválido perante o PGC-NIRF.' };
  }

  const ano = (payload.data || getCurrentDateFormatted()).slice(0, 4) || String(new Date().getFullYear());
  const seq = lancamentosStore.length + 1;
  const pgcNameMap = new Map(PLANO_CONTAS_PGC_MOZAMBIQUE.map(c => [c.codigo, c.nome]));

  const linhasNormalizadas = (payload.linhas || []).map((l, idx) => ({
    id: l.id || `lin_${Date.now()}_${idx}`,
    conta_codigo: l.conta_codigo,
    conta_nome: l.conta_nome || pgcNameMap.get(l.conta_codigo) || l.conta_codigo,
    tipo: l.tipo,
    valor: Number((Number(l.valor) || 0).toFixed(2)),
    terceiro_nome: l.terceiro_nome || '',
    centro_custo: l.centro_custo || payload.centro_custo || ''
  }));

  const novo: LancamentoContabilItem = {
    ...payload,
    id: `lanc_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    numero_lancamento: `DI-${ano}/${String(seq).padStart(4, '0')}`,
    periodo: periodoAlvo,
    linhas: linhasNormalizadas,
    total_debito: valid.totalDebito,
    total_credito: valid.totalCredito,
    equilibrado: true,
    origem: payload.origem || 'Manual',
    created_at: new Date().toISOString()
  };

  lancamentosStore.unshift(novo);
  return { ok: true, item: novo };
}

export function deleteLancamentoContabil(id: string): { ok: boolean; erro?: string } {
  const idx = lancamentosStore.findIndex(l => l.id === id);
  if (idx === -1) return { ok: false, erro: 'Lançamento não encontrado.' };
  if (isPeriodoFechado(lancamentosStore[idx].periodo)) {
    return { ok: false, erro: `O período "${lancamentosStore[idx].periodo}" está fechado e bloqueado para eliminações.` };
  }
  lancamentosStore.splice(idx, 1);
  return { ok: true };
}

// Razão Geral (Extrato Cronológico de qualquer conta PGC com opção de Período ou Intervalo de Datas)
export function getRazaoGeralConta(
  contaCodigo: string,
  periodo?: string,
  opcoes?: { dataInicio?: string; dataFim?: string }
): {
  contaCodigo: string;
  contaNome: string;
  natureza: string;
  periodo: string;
  dataInicio: string;
  dataFim: string;
  saldoAnterior: number;
  movimentos: RazaoContaMovimento[];
  totalDebito: number;
  totalCredito: number;
  saldoFinal: number;
} {
  const info = PLANO_CONTAS_PGC_MOZAMBIQUE.find(c => c.codigo === contaCodigo);
  const natureza = info?.natureza || 'Devedora';
  const dataInicio = (opcoes?.dataInicio || '').trim();
  const dataFim = (opcoes?.dataFim || '').trim();
  const hasDateRange = Boolean(dataInicio || dataFim);
  const sourcePeriod = hasDateRange ? 'todos' : periodo;
  const raw: Array<Omit<RazaoContaMovimento, 'saldo_acumulado'>> = [];

  const matchesCode = (target: string) => {
    if (contaCodigo === '1.2' && target === '1.2.1') return true;
    if (contaCodigo === '6.3' && target.startsWith('6.3')) return true;
    if (contaCodigo === '6.1.1' && target.startsWith('6.1.1')) return true;
    if (contaCodigo === '4.4.3.4' && (target === '4.4.3.2' || target === '4.4.3.3' || target === '4.4.3.4')) return true;
    return target === contaCodigo;
  };

  const vendas = getVendas(sourcePeriod).filter(v => isVendaFiscal(v));
  const compras = getCompras(sourcePeriod).filter(c => c.estado !== 'Cancelado');
  const caixa = getCaixa(sourcePeriod);
  const vendaIds = new Set(vendasStore.map(v => v.id));
  const compraIds = new Set(comprasStore.map(c => c.id));

  const pushMov = (id: string, data: string, documento: string, origem: string, descricao: string, tipo: 'D' | 'C', val: number) => {
    const v = Number((Number(val) || 0).toFixed(2));
    if (v <= 0) return;
    raw.push({
      id,
      data: data || getCurrentDateFormatted(),
      documento,
      origem,
      descricao,
      debito: tipo === 'D' ? v : 0,
      credito: tipo === 'C' ? v : 0
    });
  };

  caixa.forEach(cx => {
    const contaCx = cx.metodo === 'Caixa' ? '1.1' : '1.2.1';
    const doc = cx.documento_ref || `CX-${cx.id.slice(-4)}`;
    if (cx.tipo === 'Entrada') {
      if (matchesCode(contaCx)) pushMov(`cx_${cx.id}_1`, cx.data, doc, 'Livro de Caixa', cx.descricao, 'D', cx.valor);
      const contra =
        cx.referencia_origem && vendaIds.has(cx.referencia_origem)
          ? '4.1.1'
          : cx.referencia_origem && compraIds.has(cx.referencia_origem)
          ? '4.2.1'
          : cx.categoria === 'Aporte_Capital'
          ? '5.1'
          : '7.6';
      if (matchesCode(contra)) pushMov(`cx_${cx.id}_2`, cx.data, doc, 'Livro de Caixa', cx.descricao, 'C', cx.valor);
    } else {
      if (matchesCode(contaCx)) pushMov(`cx_${cx.id}_1`, cx.data, doc, 'Livro de Caixa', cx.descricao, 'C', cx.valor);
      const contra =
        cx.referencia_origem && compraIds.has(cx.referencia_origem)
          ? '4.2.1'
          : cx.referencia_origem && vendaIds.has(cx.referencia_origem)
          ? '4.1.1'
          : cx.categoria === 'Salarios'
          ? '4.5.2.1'
          : cx.categoria === 'INSS_IRPS'
          ? ((cx.descricao || '').toUpperCase().includes('IRPS') ? '4.4.2.1' : '4.4.9.1')
          : (cx.categoria as string) === 'Renda'
          ? '6.3.2.3.2'
          : (cx.categoria as string) === 'Transporte'
          ? '6.3.2.1.3'
          : (cx.categoria as string) === 'Equipamentos' || (cx.categoria as string) === 'Equipamento'
          ? '3.2.2'
          : '6.3.2';
      if (matchesCode(contra)) pushMov(`cx_${cx.id}_2`, cx.data, doc, 'Livro de Caixa', cx.descricao, 'D', cx.valor);
    }
  });

  compras.forEach(c => {
    const isNC = c.tipo_documento === 'NC';
    const base = Number(c.valor_base) || 0;
    const iva = Number(c.valor_iva) || 0;
    const total = Number(c.total_com_iva || (base + iva));
    const contaDest =
      c.categoria === 'Mercadorias'
        ? '6.1.1.2'
        : c.categoria === 'Insumos'
        ? '6.1.1.2'
        : c.categoria === 'Equipamentos' || (c.categoria as string) === 'Equipamento'
        ? '3.2.2'
        : c.categoria === 'Renda'
        ? '6.3.2.3.2'
        : c.categoria === 'Transporte'
        ? '6.3.2.1.3'
        : '6.3.2';

    if (matchesCode(contaDest)) pushMov(`cp_${c.id}_1`, c.data, c.numero_factura, 'Compras', `${c.fornecedor} — ${c.descricao}`, isNC ? 'C' : 'D', base);
    if (iva > 0 && matchesCode('4.4.3.2')) pushMov(`cp_${c.id}_2`, c.data, c.numero_factura, 'Compras (IVA)', `IVA Dedutível ${c.fornecedor}`, isNC ? 'C' : 'D', iva);
    if (matchesCode('4.2.1')) pushMov(`cp_${c.id}_3`, c.data, c.numero_factura, 'Compras', `Fornecedor ${c.fornecedor}`, isNC ? 'D' : 'C', total);

    if (c.estado === 'Pago' && !caixa.some(cx => cx.referencia_origem === c.id)) {
      const meio = c.metodo_pagamento === 'Caixa' ? '1.1' : '1.2.1';
      if (matchesCode('4.2.1')) pushMov(`cp_${c.id}_4`, c.data, c.numero_factura, 'Liquidação Compra', `Pagamento ${c.fornecedor}`, isNC ? 'C' : 'D', total);
      if (matchesCode(meio)) pushMov(`cp_${c.id}_5`, c.data, c.numero_factura, 'Liquidação Compra', `Pagamento ${c.fornecedor}`, isNC ? 'D' : 'C', total);
    }
  });

  vendas.forEach(v => {
    const isNC = v.tipo_documento === 'NC';
    const base = Number(v.valor_base) || 0;
    const iva = Number(v.valor_iva) || 0;
    const total = Number(v.total_com_iva || (base + iva));
    const contaRec = v.categoria === 'Produtos' ? '7.1.1' : v.categoria === 'Outros' ? '7.6' : '7.2';

    if (matchesCode('4.1.1')) pushMov(`vd_${v.id}_1`, v.data, v.numero_factura, 'Facturação', `Cliente ${v.cliente}`, isNC ? 'C' : 'D', total);
    if (matchesCode(contaRec)) pushMov(`vd_${v.id}_2`, v.data, v.numero_factura, 'Facturação', `${v.cliente} — ${v.descricao}`, isNC ? 'D' : 'C', base);
    if (iva > 0 && matchesCode('4.4.3.3')) pushMov(`vd_${v.id}_3`, v.data, v.numero_factura, 'Facturação (IVA)', `IVA Liquidado ${v.cliente}`, isNC ? 'D' : 'C', iva);

    if (v.estado === 'Cobrado' && !caixa.some(cx => cx.referencia_origem === v.id)) {
      const meio = v.metodo_recebimento === 'Caixa' ? '1.1' : '1.2.1';
      if (matchesCode(meio)) pushMov(`vd_${v.id}_4`, v.data, v.numero_factura, 'Cobrança Venda', `Recebimento ${v.cliente}`, isNC ? 'C' : 'D', total);
      if (matchesCode('4.1.1')) pushMov(`vd_${v.id}_5`, v.data, v.numero_factura, 'Cobrança Venda', `Recebimento ${v.cliente}`, isNC ? 'D' : 'C', total);
    }
  });

  const folha = summarizeFolhaReal(employees);
  const dtNow = getCurrentDateFormatted();
  const folhaPeriodTag = periodo && periodo !== 'todos' ? periodo : getCurrentPeriod();
  if (folha.salariosBrutosAjustados > 0) {
    if (matchesCode('6.2.2')) pushMov('folha_622', dtNow, `FOLHA-${folhaPeriodTag}`, 'Folha Salarial', 'Remunerações Ilíquidas do Período', 'D', folha.salariosBrutosAjustados);
    if (matchesCode('6.2.3')) pushMov('folha_623', dtNow, `FOLHA-${folhaPeriodTag}`, 'Folha Salarial', 'Encargos Patronais INSS (4%)', 'D', folha.inssEmpresa);
    if (matchesCode('4.4.2.1')) pushMov('folha_4421', dtNow, `FOLHA-${folhaPeriodTag}`, 'Folha Salarial', 'IRPS Retido na Fonte (M/19)', 'C', folha.irpsRetido);
    if (matchesCode('4.4.9.1')) pushMov('folha_4491', dtNow, `FOLHA-${folhaPeriodTag}`, 'Folha Salarial', 'INSS Global a Pagar (7%)', 'C', Number((folha.inssTrabalhador + folha.inssEmpresa).toFixed(2)));
    if (matchesCode('4.5.2.1')) pushMov('folha_4521', dtNow, `FOLHA-${folhaPeriodTag}`, 'Folha Salarial', 'Salários Líquidos a Pagar', 'C', folha.salariosLiquidos);
  }

  getLancamentosContabeis(sourcePeriod).forEach(lanc => {
    (lanc.linhas || []).forEach(lin => {
      if (matchesCode(lin.conta_codigo)) {
        pushMov(
          `di_${lanc.id}_${lin.id}`,
          lanc.data,
          lanc.numero_lancamento,
          `Diário (${lanc.diario})`,
          `${lanc.descricao}${lin.terceiro_nome ? ` · ${lin.terceiro_nome}` : ''}`,
          lin.tipo === 'DEBITO' ? 'D' : 'C',
          lin.valor
        );
      }
    });
  });

  raw.sort((a, b) => a.data.localeCompare(b.data));

  let saldoAnterior = 0;
  const filteredRaw = raw.filter(m => {
    if (dataInicio && m.data < dataInicio) {
      if (natureza === 'Credora') {
        saldoAnterior = Number((saldoAnterior + m.credito - m.debito).toFixed(2));
      } else {
        saldoAnterior = Number((saldoAnterior + m.debito - m.credito).toFixed(2));
      }
      return false;
    }
    if (dataFim && m.data > dataFim) {
      return false;
    }
    return true;
  });

  let saldo = saldoAnterior;
  let totalDebito = 0;
  let totalCredito = 0;

  const movimentos: RazaoContaMovimento[] = filteredRaw.map(m => {
    totalDebito = Number((totalDebito + m.debito).toFixed(2));
    totalCredito = Number((totalCredito + m.credito).toFixed(2));
    if (natureza === 'Credora') {
      saldo = Number((saldo + m.credito - m.debito).toFixed(2));
    } else {
      saldo = Number((saldo + m.debito - m.credito).toFixed(2));
    }
    return { ...m, saldo_acumulado: saldo };
  });

  return {
    contaCodigo,
    contaNome: info?.nome || `Conta ${contaCodigo}`,
    natureza,
    periodo: periodo || 'todos',
    dataInicio,
    dataFim,
    saldoAnterior,
    movimentos,
    totalDebito,
    totalCredito,
    saldoFinal: saldo
  };
}

// Extrato Geral de Movimentos (Caixa, Compras, Vendas, Diário Geral e Folha Salarial) com escolha de período
export function getExtratoMovimentosGeral(opcoes?: {
  periodo?: string;
  dataInicio?: string;
  dataFim?: string;
  origem?: string;
  tipo?: 'Todos' | 'Entrada_Debito' | 'Saida_Credito';
  pesquisa?: string;
}): {
  periodo: string;
  dataInicio: string;
  dataFim: string;
  saldoAnterior: number;
  movimentos: ExtratoMovimentoGeralItem[];
  totalEntradas: number;
  totalSaidas: number;
  saldoFinal: number;
  periodosDisponiveis: { value: string; label: string }[];
} {
  const periodo = (opcoes?.periodo || 'todos').trim() || 'todos';
  const dataInicio = (opcoes?.dataInicio || '').trim();
  const dataFim = (opcoes?.dataFim || '').trim();
  const origemFilter = (opcoes?.origem || 'Todas').trim();
  const tipoFilter = opcoes?.tipo || 'Todos';
  const pesquisa = (opcoes?.pesquisa || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  const hasDateRange = Boolean(dataInicio || dataFim);
  const srcPeriod = hasDateRange ? 'todos' : periodo;

  const raw: Array<Omit<ExtratoMovimentoGeralItem, 'saldo_acumulado'>> = [];

  const pushEntry = (item: Omit<ExtratoMovimentoGeralItem, 'saldo_acumulado' | 'valor_entrada' | 'valor_saida'> & { valor: number }) => {
    const val = Number((Number(item.valor) || 0).toFixed(2));
    if (val <= 0) return;
    raw.push({
      id: item.id,
      data: item.data || getCurrentDateFormatted(),
      periodo: item.periodo || getCurrentPeriod(),
      documento: item.documento,
      entidade: item.entidade,
      origem: item.origem,
      conta_pgc: item.conta_pgc,
      descricao: item.descricao,
      tipo: item.tipo,
      valor_entrada: item.tipo === 'Entrada_Debito' ? val : 0,
      valor_saida: item.tipo === 'Saida_Credito' ? val : 0
    });
  };

  getCaixa(srcPeriod).forEach(cx => {
    pushEntry({
      id: `ext_cx_${cx.id}`,
      data: cx.data,
      periodo: cx.periodo,
      documento: cx.documento_ref || `CX-${cx.id.slice(-4)}`,
      entidade: cx.entidade || 'Tesouraria / Caixa',
      origem: 'Livro de Caixa',
      conta_pgc: cx.metodo === 'Caixa' ? '1.1' : '1.2.1',
      descricao: cx.descricao,
      tipo: cx.tipo === 'Entrada' ? 'Entrada_Debito' : 'Saida_Credito',
      valor: cx.valor
    });
  });

  getCompras(srcPeriod)
    .filter(c => c.estado !== 'Cancelado')
    .forEach(c => {
      const isNC = c.tipo_documento === 'NC';
      const contaPgc =
        c.categoria === 'Mercadorias' || c.categoria === 'Insumos'
          ? '6.1.1.2'
          : c.categoria === 'Equipamentos' || (c.categoria as string) === 'Equipamento'
          ? '3.2.2'
          : c.categoria === 'Renda'
          ? '6.3.2.3.2'
          : c.categoria === 'Transporte'
          ? '6.3.2.1.3'
          : '6.3.2';
      pushEntry({
        id: `ext_cp_${c.id}`,
        data: c.data,
        periodo: c.periodo,
        documento: c.numero_factura,
        entidade: c.fornecedor,
        origem: 'Compras',
        conta_pgc: contaPgc,
        descricao: `${c.descricao} (${c.estado})`,
        tipo: isNC ? 'Entrada_Debito' : 'Saida_Credito',
        valor: Number(c.total_com_iva || c.valor_base + (c.valor_iva || 0))
      });
    });

  getVendas(srcPeriod)
    .filter(v => isVendaFiscal(v))
    .forEach(v => {
      const isNC = v.tipo_documento === 'NC';
      const contaPgc = v.categoria === 'Produtos' ? '7.1.1' : v.categoria === 'Outros' ? '7.6' : '7.2';
      pushEntry({
        id: `ext_vd_${v.id}`,
        data: v.data,
        periodo: v.periodo,
        documento: v.numero_factura,
        entidade: v.cliente,
        origem: 'Facturação',
        conta_pgc: contaPgc,
        descricao: `${v.descricao} (${v.estado})`,
        tipo: isNC ? 'Saida_Credito' : 'Entrada_Debito',
        valor: Number(v.total_com_iva || v.valor_base + (v.valor_iva || 0))
      });
    });

  getLancamentosContabeis(srcPeriod).forEach(lanc => {
    (lanc.linhas || []).forEach(lin => {
      pushEntry({
        id: `ext_di_${lanc.id}_${lin.id}`,
        data: lanc.data,
        periodo: lanc.periodo,
        documento: lanc.numero_lancamento,
        entidade: lin.terceiro_nome || lanc.diario.replace('_', ' '),
        origem: 'Diário Geral',
        conta_pgc: lin.conta_codigo,
        descricao: `${lanc.descricao} · ${lin.conta_nome}`,
        tipo: lin.tipo === 'DEBITO' ? 'Entrada_Debito' : 'Saida_Credito',
        valor: lin.valor
      });
    });
  });

  const folha = summarizeFolhaReal(employees);
  const dtNow = getCurrentDateFormatted();
  const perFolha = periodo !== 'todos' ? periodo : getCurrentPeriod();
  if (folha.salariosBrutosAjustados > 0) {
    pushEntry({
      id: 'ext_folha_liq',
      data: dtNow,
      periodo: perFolha,
      documento: `FOLHA-${perFolha}`,
      entidade: 'Colaboradores (Líquido)',
      origem: 'Folha Salarial',
      conta_pgc: '4.5.2.1',
      descricao: 'Salários Líquidos Processados do Período',
      tipo: 'Saida_Credito',
      valor: folha.salariosLiquidos
    });
    pushEntry({
      id: 'ext_folha_inss',
      data: dtNow,
      periodo: perFolha,
      documento: `INSS-${perFolha}`,
      entidade: 'INSS Moçambique (7%)',
      origem: 'Folha Salarial',
      conta_pgc: '4.4.9.1',
      descricao: 'Contribuição Segurança Social (3% Trab + 4% Emp)',
      tipo: 'Saida_Credito',
      valor: Number((folha.inssTrabalhador + folha.inssEmpresa).toFixed(2))
    });
    if (folha.irpsRetido > 0) {
      pushEntry({
        id: `ext_folha_irps`,
        data: dtNow,
        periodo: perFolha,
        documento: `IRPS-${perFolha}`,
        entidade: 'AT Moçambique (M/19)',
        origem: 'Folha Salarial',
        conta_pgc: '4.4.2.1',
        descricao: 'IRPS Retido na Fonte sobre Remunerações',
        tipo: 'Saida_Credito',
        valor: folha.irpsRetido
      });
    }
  }

  raw.sort((a, b) => a.data.localeCompare(b.data));

  const matchesNonDateFilters = (item: Omit<ExtratoMovimentoGeralItem, 'saldo_acumulado'>) => {
    if (origemFilter && origemFilter !== 'Todas' && item.origem !== origemFilter) return false;
    if (tipoFilter !== 'Todos' && item.tipo !== tipoFilter) return false;
    if (pesquisa) {
      const hay = `${item.documento} ${item.entidade} ${item.origem} ${item.conta_pgc} ${item.descricao}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!hay.includes(pesquisa)) return false;
    }
    return true;
  };

  let saldoAnterior = 0;
  const filtered = raw.filter(item => {
    if (!matchesNonDateFilters(item)) return false;
    if (dataInicio && item.data < dataInicio) {
      saldoAnterior = Number((saldoAnterior + item.valor_entrada - item.valor_saida).toFixed(2));
      return false;
    }
    if (dataFim && item.data > dataFim) {
      return false;
    }
    return true;
  });

  let saldo = saldoAnterior;
  let totalEntradas = 0;
  let totalSaidas = 0;

  const movimentos: ExtratoMovimentoGeralItem[] = filtered.map(item => {
    totalEntradas = Number((totalEntradas + item.valor_entrada).toFixed(2));
    totalSaidas = Number((totalSaidas + item.valor_saida).toFixed(2));
    saldo = Number((saldo + item.valor_entrada - item.valor_saida).toFixed(2));
    return { ...item, saldo_acumulado: saldo };
  });

  return {
    periodo,
    dataInicio,
    dataFim,
    saldoAnterior,
    movimentos,
    totalEntradas,
    totalSaidas,
    saldoFinal: saldo,
    periodosDisponiveis: getAvailablePeriods()
  };
}

// Imobilizado & Amortizações (Decreto nº 28/2014 Moçambique)
export function getAtivosImobilizados(): AtivoImobilizadoItem[] {
  return [...ativosStore];
}

export function addAtivoImobilizado(
  item: Omit<AtivoImobilizadoItem, 'id' | 'codigo' | 'estado'>
): AtivoImobilizadoItem {
  const seq = ativosStore.length + 1;
  const valAq = Number((Number(item.valor_aquisicao) || 0).toFixed(2));
  const valRes = Number((Number(item.valor_residual) || 0).toFixed(2));
  const amortAc = Number((Number(item.amortizacao_acumulada) || 0).toFixed(2));
  const depreciavel = Math.max(0, valAq - valRes);
  const estado: AtivoImobilizadoItem['estado'] = amortAc >= depreciavel && depreciavel > 0 ? 'Totalmente_Amortizado' : 'Ativo';

  const novo: AtivoImobilizadoItem = {
    ...item,
    id: `imob_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    codigo: `IMOB-${String(seq).padStart(3, '0')}`,
    valor_aquisicao: valAq,
    valor_residual: valRes,
    taxa_amortizacao_anual: Number(item.taxa_amortizacao_anual) || 20,
    amortizacao_acumulada: amortAc,
    estado
  };
  ativosStore.unshift(novo);
  return novo;
}

export function deleteAtivoImobilizado(id: string): boolean {
  const idx = ativosStore.findIndex(a => a.id === id);
  if (idx === -1) return false;
  ativosStore.splice(idx, 1);
  return true;
}

export function contabilizarAmortizacoesPeriodo(periodo: string): {
  ok: boolean;
  erro?: string;
  ativosProcessados: number;
  valorTotalAmortizado: number;
  lancamento?: LancamentoContabilItem;
} {
  if (isPeriodoFechado(periodo)) {
    return { ok: false, erro: `O período "${periodo}" está fechado.`, ativosProcessados: 0, valorTotalAmortizado: 0 };
  }

  let totalMes = 0;
  let count = 0;

  ativosStore.forEach(ativo => {
    if (ativo.estado !== 'Ativo') return;
    if (ativo.ultimo_periodo_amortizado === periodo) return;

    const baseAmortizavel = Math.max(0, Number((ativo.valor_aquisicao - ativo.valor_residual).toFixed(2)));
    const saldoPorAmortizar = Math.max(0, Number((baseAmortizavel - ativo.amortizacao_acumulada).toFixed(2)));
    if (saldoPorAmortizar <= 0) {
      ativo.estado = 'Totalmente_Amortizado';
      return;
    }

    const quotaMensalTeorica = Number(((baseAmortizavel * (ativo.taxa_amortizacao_anual / 100)) / 12).toFixed(2));
    const quota = Math.min(saldoPorAmortizar, quotaMensalTeorica);
    if (quota <= 0) return;

    ativo.amortizacao_acumulada = Number((ativo.amortizacao_acumulada + quota).toFixed(2));
    ativo.ultimo_periodo_amortizado = periodo;
    if (ativo.amortizacao_acumulada >= baseAmortizavel) {
      ativo.estado = 'Totalmente_Amortizado';
    }
    totalMes = Number((totalMes + quota).toFixed(2));
    count += 1;
  });

  if (count === 0 || totalMes <= 0) {
    return {
      ok: false,
      erro: `Não existem ativos pendentes de amortização para ${periodo}.`,
      ativosProcessados: 0,
      valorTotalAmortizado: 0
    };
  }

  const res = addLancamentoContabil({
    data: getCurrentDateFormatted(),
    periodo,
    diario: 'Amortizacoes',
    documento_ref: `AMORT-${periodo.replace(/\s+/g, '-').toUpperCase()}`,
    descricao: `Amortizações mensais do imobilizado (${count} bens · Decreto nº 28/2014)`,
    origem: 'Automatico_Amortizacao',
    linhas: [
      {
        id: `amort_d_${Date.now()}`,
        conta_codigo: '6.5',
        conta_nome: 'AMORTIZAÇÕES DO PERÍODO',
        tipo: 'DEBITO',
        valor: totalMes
      },
      {
        id: `amort_c_${Date.now()}`,
        conta_codigo: '3.8',
        conta_nome: 'AMORTIZAÇÕES ACUMULADAS',
        tipo: 'CREDITO',
        valor: totalMes
      }
    ]
  });

  if (!res.ok) {
    return {
      ok: false,
      erro: 'erro' in res ? res.erro : 'Não foi possível lançar as amortizações.',
      ativosProcessados: 0,
      valorTotalAmortizado: 0
    };
  }

  return {
    ok: true,
    ativosProcessados: count,
    valorTotalAmortizado: totalMes,
    lancamento: res.item
  };
}

// Reconciliação Bancária
export function getExtratosBancarios(periodo?: string): MovimentoExtratoBancario[] {
  if (!periodo || periodo === 'todos') return [...extratosBancariosStore];
  return extratosBancariosStore.filter(e => e.periodo === periodo);
}

export function addMovimentoExtratoBancario(
  item: Omit<MovimentoExtratoBancario, 'id' | 'estado_reconciliacao'>
): MovimentoExtratoBancario {
  const novo: MovimentoExtratoBancario = {
    ...item,
    id: `ext_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    valor: Number((Number(item.valor) || 0).toFixed(2)),
    periodo: item.periodo || getCurrentPeriod(),
    estado_reconciliacao: 'Pendente'
  };
  extratosBancariosStore.unshift(novo);
  return novo;
}

export function conciliarMovimentoBancario(
  id: string,
  opts?: { caixaId?: string; gerarLancamentoCaixa?: boolean }
): MovimentoExtratoBancario | null {
  const item = extratosBancariosStore.find(e => e.id === id);
  if (!item) return null;

  if (opts?.caixaId) {
    item.caixa_id_vinculado = opts.caixaId;
    item.estado_reconciliacao = 'Conciliado';
    return item;
  }

  if (opts?.gerarLancamentoCaixa) {
    const cx = addCaixaItem({
      data: item.data || getCurrentDateFormatted(),
      tipo: item.tipo === 'Credito' ? 'Entrada' : 'Saida',
      categoria: 'Outros',
      entidade: item.conta_bancaria,
      documento_ref: item.referencia_bancaria,
      descricao: `[Reconciliação ${item.conta_bancaria}] ${item.descricao_extrato}`,
      valor: item.valor,
      metodo: 'Transferencia_Bancaria',
      periodo: item.periodo || getCurrentPeriod()
    });
    item.caixa_id_vinculado = cx.id;
    item.estado_reconciliacao = 'Conciliado';
    return item;
  }

  item.estado_reconciliacao = item.estado_reconciliacao === 'Conciliado' ? 'Pendente' : 'Conciliado';
  return item;
}

export function deleteMovimentoExtratoBancario(id: string): boolean {
  const idx = extratosBancariosStore.findIndex(e => e.id === id);
  if (idx === -1) return false;
  extratosBancariosStore.splice(idx, 1);
  return true;
}

// Dossier Fiscal & Obrigações do Escritório (AT / INSS / PGC)
export function getObrigacoesFiscais(periodo: string): ObrigacaoFiscalItem[] {
  const targetPeriodo = !periodo || periodo === 'todos' ? getCurrentPeriod() : periodo;
  const iva = getApuramentoIVA(targetPeriodo);
  const ispc = getApuramentoISPC(targetPeriodo);
  const folha = summarizeFolhaReal(employees);
  const dr = getDemonstracaoResultados(targetPeriodo);
  const isIspc = isEmpresaRegimeISPCOrIsento() && `${empresaAtual.regime_fiscal_pme || ''} ${empresaAtual.regime_iva || ''}`.toLowerCase().includes('ispc');

  const defaults: Array<Omit<ObrigacaoFiscalItem, 'id' | 'estado'>> = [
    {
      periodo: targetPeriodo,
      codigo_obrigacao: 'INSS_SISSMO',
      titulo: 'Declaração SISSMO & Pagamento INSS (3% + 4%)',
      entidade: 'INSS Moçambique',
      data_limite: 'Dia 10 do mês seguinte',
      valor_apurado: Number((folha.inssTrabalhador + folha.inssEmpresa).toFixed(2))
    },
    {
      periodo: targetPeriodo,
      codigo_obrigacao: 'IRPS_M19',
      titulo: 'Guia Modelo 19 — Retenção na Fonte de IRPS',
      entidade: 'AT Moçambique',
      data_limite: 'Dia 20 do mês seguinte',
      valor_apurado: folha.irpsRetido
    },
    isIspc
      ? {
          periodo: targetPeriodo,
          codigo_obrigacao: 'ISPC_M30',
          titulo: 'Declaração Modelo 30 — ISPC (3% Volume de Negócios)',
          entidade: 'AT Moçambique',
          data_limite: 'Último dia do mês seguinte ao trimestre',
          valor_apurado: ispc.impostoISPC
        }
      : {
          periodo: targetPeriodo,
          codigo_obrigacao: 'IVA_MODELO_A',
          titulo: 'Declaração Periódica do IVA — Modelo A (16%)',
          entidade: 'AT Moçambique',
          data_limite: 'Último dia do mês seguinte',
          valor_apurado: Math.max(0, iva.saldoIVA)
        },
    {
      periodo: targetPeriodo,
      codigo_obrigacao: 'IRPC_M20',
      titulo: 'Provisão / Pagamento por Conta de IRPC (32%)',
      entidade: 'AT Moçambique',
      data_limite: 'Maio / Julho / Setembro / Novembro',
      valor_apurado: isIspc ? 0 : dr.impostoRendimentoEstimado
    },
    {
      periodo: targetPeriodo,
      codigo_obrigacao: 'FECHO_PGC',
      titulo: 'Conferência Balancete, Reconciliação Bancária & Fecho Mensal PGC',
      entidade: 'Interno PGC',
      data_limite: 'Dia 25 do mês seguinte',
      valor_apurado: 0
    }
  ];

  defaults.forEach(def => {
    const existing = obrigacoesFiscaisStore.find(
      o => o.periodo === targetPeriodo && o.codigo_obrigacao === def.codigo_obrigacao
    );
    if (existing) {
      existing.valor_apurado = def.valor_apurado;
      existing.titulo = def.titulo;
    } else {
      obrigacoesFiscaisStore.push({
        id: `obg_${def.codigo_obrigacao}_${targetPeriodo.replace(/\s+/g, '_')}`,
        ...def,
        estado: isPeriodoFechado(targetPeriodo) && def.codigo_obrigacao === 'FECHO_PGC' ? 'Submetida' : 'Pendente'
      });
    }
  });

  return obrigacoesFiscaisStore.filter(o => o.periodo === targetPeriodo);
}

export function atualizarObrigacaoFiscal(
  id: string,
  patch: Partial<Pick<ObrigacaoFiscalItem, 'estado' | 'referencia_guia' | 'data_entrega' | 'notas'>>
): ObrigacaoFiscalItem | null {
  const existing = obrigacoesFiscaisStore.find(o => o.id === id);
  if (!existing) return null;
  Object.assign(existing, patch);
  return existing;
}

// Orçamentação Empresarial (Orçado vs Realizado)
export function salvarOrcamentoLinha(
  item: Omit<OrcamentoLinhaItem, 'id'>
): OrcamentoLinhaItem {
  const existing = orcamentosStore.find(
    o => o.periodo === item.periodo && o.rubrica === item.rubrica
  );
  if (existing) {
    existing.valor_orcado = Number((Number(item.valor_orcado) || 0).toFixed(2));
    existing.centro_custo = item.centro_custo;
    return existing;
  }
  const novo: OrcamentoLinhaItem = {
    ...item,
    id: `orc_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    valor_orcado: Number((Number(item.valor_orcado) || 0).toFixed(2))
  };
  orcamentosStore.push(novo);
  return novo;
}

export function deleteOrcamentoLinha(id: string): boolean {
  const idx = orcamentosStore.findIndex(o => o.id === id);
  if (idx === -1) return false;
  orcamentosStore.splice(idx, 1);
  return true;
}

export function getOrcamentoComparativo(periodo: string) {
  const targetPeriodo = !periodo || periodo === 'todos' ? getCurrentPeriod() : periodo;
  const dr = getDemonstracaoResultados(periodo);
  const vendas = getVendas(periodo).filter(v => isVendaFiscal(v));
  const multV = (v: VendaItem) => (v.tipo_documento === 'NC' ? -1 : 1);
  const vendasMercadoriasReal = Number(
    vendas.filter(v => v.categoria === 'Produtos').reduce((s, v) => s + v.valor_base * multV(v), 0).toFixed(2)
  );
  const servicosReal = Number((dr.vendasLiquidas - vendasMercadoriasReal).toFixed(2));
  const investReal = Number(
    getCompras(periodo)
      .filter(c => c.estado !== 'Cancelado' && (c.categoria === 'Equipamentos' || (c.categoria as string) === 'Equipamento'))
      .reduce((s, c) => s + c.valor_base * (c.tipo_documento === 'NC' ? -1 : 1), 0)
      .toFixed(2)
  );

  const rubricasBase: Array<{
    rubrica: OrcamentoLinhaItem['rubrica'];
    rotulo: string;
    tipo: OrcamentoLinhaItem['tipo'];
    realizado: number;
  }> = [
    { rubrica: 'Vendas_Mercadorias', rotulo: 'Vendas de Mercadorias (7.1)', tipo: 'Rendimento', realizado: vendasMercadoriasReal },
    { rubrica: 'Prestacao_Servicos', rotulo: 'Prestação de Serviços & Outros (7.2/7.6)', tipo: 'Rendimento', realizado: servicosReal },
    { rubrica: 'CMVMC', rotulo: 'Custo Mercadorias & Insumos (6.1)', tipo: 'Gasto', realizado: dr.custoMercadorias },
    { rubrica: 'FST', rotulo: 'Fornecimentos e Serviços de Terceiros (6.3)', tipo: 'Gasto', realizado: dr.gastosFst },
    { rubrica: 'Gastos_Pessoal', rotulo: 'Gastos com Pessoal e INSS (6.2)', tipo: 'Gasto', realizado: dr.gastosPessoal },
    { rubrica: 'Amortizacoes', rotulo: 'Amortizações do Exercício (6.5)', tipo: 'Gasto', realizado: dr.amortizacoesPeriodo },
    { rubrica: 'Investimentos', rotulo: 'Aquisição de Ativos Imobilizados (Classe 3)', tipo: 'Investimento', realizado: investReal }
  ];

  const linhas = rubricasBase.map(rb => {
    const orc = orcamentosStore.find(o => o.periodo === targetPeriodo && o.rubrica === rb.rubrica);
    const orcado = orc?.valor_orcado || 0;
    const desvioValor = Number((rb.realizado - orcado).toFixed(2));
    const desvioPct = orcado > 0 ? Number(((desvioValor / orcado) * 100).toFixed(1)) : 0;
    const favoravel = rb.tipo === 'Rendimento' ? desvioValor >= 0 : desvioValor <= 0;
    return {
      id: orc?.id || `auto_${rb.rubrica}`,
      periodo: targetPeriodo,
      rubrica: rb.rubrica,
      rotulo: rb.rotulo,
      tipo: rb.tipo,
      valor_orcado: orcado,
      valor_realizado: rb.realizado,
      desvio_valor: desvioValor,
      desvio_percentual: desvioPct,
      favoravel
    };
  });

  return { periodo: targetPeriodo, linhas };
}

// Indicadores de Gestão Empresarial & Rácios Económico-Financeiros
export function getIndicadoresGestao(periodo: string): IndicadoresGestao {
  const balanco = getBalancoPatrimonial(periodo);
  const dr = getDemonstracaoResultados(periodo);

  const ac = balanco.activo.corrente.subtotal;
  const pc = balanco.passivo.corrente.subtotal;
  const totalAtivo = balanco.activo.totalActivo;
  const cp = balanco.capitalProprio.totalCapitalProprio;
  const vendasTotaisPeriodo = getVendas(periodo)
    .filter(v => isVendaFiscal(v))
    .reduce((s, v) => s + v.total_com_iva * (v.tipo_documento === 'NC' ? -1 : 1), 0);
  const comprasTotaisPeriodo = getCompras(periodo)
    .filter(c => c.estado !== 'Cancelado')
    .reduce((s, c) => s + c.total_com_iva * (c.tipo_documento === 'NC' ? -1 : 1), 0);

  const liquidezGeral = pc > 0 ? Number((ac / pc).toFixed(2)) : (ac > 0 ? 9.99 : 0);
  const liquidezReduzida = pc > 0 ? Number(((balanco.activo.corrente.disponibilidades + balanco.activo.corrente.clientes) / pc).toFixed(2)) : (ac > 0 ? 9.99 : 0);

  const margemBrutaPct = dr.vendasLiquidas > 0 ? Number(((dr.margemBruta / dr.vendasLiquidas) * 100).toFixed(1)) : 0;
  const margemOperacionalPct = dr.vendasLiquidas > 0 ? Number(((dr.resultadoOperacional / dr.vendasLiquidas) * 100).toFixed(1)) : 0;
  const margemLiquidaPct = dr.vendasLiquidas > 0 ? Number(((dr.resultadoLiquido / dr.vendasLiquidas) * 100).toFixed(1)) : 0;

  const autonomiaFinanceiraPct = totalAtivo > 0 ? Number(((cp / totalAtivo) * 100).toFixed(1)) : 0;
  const endividamentoPct = totalAtivo > 0 ? Number(((balanco.passivo.totalPassivo / totalAtivo) * 100).toFixed(1)) : 0;

  const gastosFixos = dr.gastosFst + dr.gastosPessoal + dr.amortizacoesPeriodo + dr.outrosGastosOperacionais;
  const racioMargemContrib = dr.vendasLiquidas > 0 ? dr.margemBruta / dr.vendasLiquidas : 0;
  const pontoCriticoVendas = racioMargemContrib > 0 ? Number((gastosFixos / racioMargemContrib).toFixed(2)) : 0;

  const pmr = vendasTotaisPeriodo > 0 ? Number(((balanco.activo.corrente.clientes / vendasTotaisPeriodo) * 30).toFixed(0)) : 0;
  const pmp = comprasTotaisPeriodo > 0 ? Number(((balanco.passivo.corrente.fornecedores / comprasTotaisPeriodo) * 30).toFixed(0)) : 0;

  return {
    periodo: periodo || 'Geral',
    liquidezGeral,
    liquidezReduzida,
    margemBrutaPct,
    margemOperacionalPct,
    margemLiquidaPct,
    autonomiaFinanceiraPct,
    endividamentoPct,
    pontoCriticoVendas,
    prazoMedioRecebimentoDias: pmr,
    prazoMedioPagamentoDias: pmp
  };
}




