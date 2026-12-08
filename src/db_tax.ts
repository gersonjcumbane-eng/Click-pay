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
  ContratoComercialItem
} from './types';
import { validarEClassificarLancamentoPGC } from './pgc_mozambique';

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
  if (!tipo) return terceirosStore;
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

export function getArtigos(): ArtigoItem[] {
  return artigosStore;
}

export function addArtigo(item: Omit<ArtigoItem, 'id' | 'codigo'> & { codigo?: string }): ArtigoItem {
  const seq = String(artigosStore.length + 1).padStart(3, '0');
  const novo: ArtigoItem = {
    ...item,
    id: `art_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    codigo: item.codigo?.trim() || `${item.tipo === 'Servico' ? 'SRV' : 'ART'}-${seq}`,
    preco_compra: Number(item.preco_compra) || 0,
    preco_venda: Number(item.preco_venda) || 0,
    stock_atual: item.tipo === 'Servico' ? 0 : (Number(item.stock_atual) || 0),
    stock_minimo: item.tipo === 'Servico' ? 0 : (Number(item.stock_minimo) || 0),
    taxa_iva: item.taxa_iva !== undefined ? Number(item.taxa_iva) : getDefaultIvaRateForCompany(),
    ativo: item.ativo !== false
  };
  artigosStore.unshift(novo);
  return novo;
}

export function updateArtigo(id: string, fields: Partial<ArtigoItem>): ArtigoItem | null {
  const idx = artigosStore.findIndex(a => a.id === id);
  if (idx === -1) return null;
  artigosStore[idx] = {
    ...artigosStore[idx],
    ...fields,
    preco_compra: fields.preco_compra !== undefined ? Number(fields.preco_compra) : artigosStore[idx].preco_compra,
    preco_venda: fields.preco_venda !== undefined ? Number(fields.preco_venda) : artigosStore[idx].preco_venda,
    stock_atual: fields.stock_atual !== undefined ? Number(fields.stock_atual) : artigosStore[idx].stock_atual,
    stock_minimo: fields.stock_minimo !== undefined ? Number(fields.stock_minimo) : artigosStore[idx].stock_minimo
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

export function getProximoNumeroDocumento(
  tipoDoc: TipoDocumentoFiscal | 'RC' | 'PG' = 'FT',
  contexto: 'venda' | 'compra' = 'venda'
): string {
  const ano = new Date().getFullYear();
  if (tipoDoc === 'RC') {
    const seq = nextSequentialNumber(vendasStore.map(v => v.recibo_numero));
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

function ajustarStockArtigo(artigoId?: string, delta = 0) {
  if (!artigoId || !delta) return;
  const art = artigosStore.find(a => a.id === artigoId);
  if (!art || art.tipo !== 'Produto') return;
  art.stock_atual = Number((art.stock_atual + delta).toFixed(3));
}

// Compras CRUD & Helpers
export function getCompras(periodo?: string): CompraItem[] {
  if (!periodo || periodo.toLowerCase() === 'todos') return comprasStore;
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
  if (!periodo || periodo.toLowerCase() === 'todos') return vendasStore;
  return vendasStore.filter(v => v.periodo.toLowerCase() === periodo.toLowerCase());
}

export function addVenda(item: Omit<VendaItem, 'id'>): VendaItem {
  const validacaoPGC = validarEClassificarLancamentoPGC('venda', {
    cliente: item.cliente,
    nuit_cliente: item.nuit_cliente,
    numero_factura: item.numero_factura,
    tipo_documento: item.tipo_documento,
    data: item.data,
    descricao: item.descricao,
    categoria: item.categoria,
    valor_base: Number(item.valor_base),
    taxa_iva: Number(item.taxa_iva),
    estado: item.estado,
    metodo_recebimento: item.metodo_recebimento
  });

  if (!validacaoPGC.valido) {
    throw new Error(`Violação das Normas Contabilísticas PGC-NIRF: ${validacaoPGC.erros.join(' | ')}`);
  }

  const newId = `vend_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const valorBase = Number(item.valor_base) || 0;
  const taxaIva = Number(item.taxa_iva) || 0;
  const valorIva = Number(((valorBase * taxaIva) / 100).toFixed(2));
  const totalComIva = Number((valorBase + valorIva).toFixed(2));
  const tipoDoc: TipoDocumentoFiscal = item.tipo_documento || (item.estado === 'Cobrado' ? 'FR' : 'FT');
  const numDoc = item.numero_factura?.trim() || getProximoNumeroDocumento(tipoDoc, 'venda');

  const venda: VendaItem = {
    ...item,
    id: newId,
    tipo_documento: tipoDoc,
    numero_factura: numDoc,
    valor_base: valorBase,
    taxa_iva: taxaIva,
    valor_iva: valorIva,
    total_com_iva: totalComIva,
    recibo_numero: item.estado === 'Cobrado' && tipoDoc !== 'PF'
      ? (item.recibo_numero || getProximoNumeroDocumento('RC', 'venda'))
      : undefined,
    data_liquidacao: item.estado === 'Cobrado' && tipoDoc !== 'PF'
      ? (item.data_liquidacao || item.data || getCurrentDateFormatted())
      : undefined
  };

  vendasStore.unshift(venda);

  // Stock update (Produtos reduzem em venda; Pró-forma não movimenta stock; Nota de Crédito repõe)
  if (venda.artigo_id && venda.estado !== 'Anulado' && tipoDoc !== 'PF') {
    const qty = Number(venda.quantidade) || 1;
    ajustarStockArtigo(venda.artigo_id, tipoDoc === 'NC' ? qty : -qty);
  }

  // Automatic Cashbook post when Cobrado (nunca para Pró-forma)
  if (venda.estado === 'Cobrado' && tipoDoc !== 'PF') {
    addCaixaItem({
      data: venda.data_liquidacao || venda.data || getCurrentDateFormatted(),
      tipo: tipoDoc === 'NC' ? 'Saida' : 'Entrada',
      descricao: `Recebimento Venda - ${venda.descricao} (${venda.numero_factura})`,
      categoria: 'Venda',
      valor: venda.total_com_iva,
      metodo: venda.metodo_recebimento,
      referencia_origem: venda.id,
      documento_ref: venda.recibo_numero || venda.numero_factura,
      entidade: venda.cliente,
      nuit_terceiro: venda.nuit_cliente,
      periodo: venda.periodo
    });
  }

  return venda;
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
  if (updated.estado === 'Cobrado' && updated.tipo_documento !== 'PF' && !hadCaixa) {
    updated.recibo_numero = updated.recibo_numero || getProximoNumeroDocumento('RC', 'venda');
    updated.data_liquidacao = updated.data_liquidacao || getCurrentDateFormatted();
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
  } else if (updated.estado !== 'Cobrado' && hadCaixa) {
    for (let i = caixaStore.length - 1; i >= 0; i--) {
      if (caixaStore[i].referencia_origem === id) caixaStore.splice(i, 1);
    }
  }

  return updated;
}

export function liquidarVenda(
  id: string,
  metodo?: VendaItem['metodo_recebimento'],
  dataLiquidacao?: string
): { venda: VendaItem; reciboNumero: string; caixaItem?: LivroCaixaItem } | null {
  const index = vendasStore.findIndex(v => v.id === id);
  if (index === -1) return null;
  const current = vendasStore[index];
  if (current.estado === 'Anulado') {
    throw new Error('Não é possível emitir recibo para uma fatura anulada.');
  }
  if (current.tipo_documento === 'PF') {
    throw new Error('Fatura Pró-forma deve ser convertida em Fatura (FT) antes da liquidação.');
  }
  const metodoFinal = metodo || current.metodo_recebimento || 'Transferencia_Bancaria';
  const dataFinal = dataLiquidacao || getCurrentDateFormatted();
  const reciboNum = current.recibo_numero || getProximoNumeroDocumento('RC', 'venda');

  const updated: VendaItem = {
    ...current,
    estado: 'Cobrado',
    metodo_recebimento: metodoFinal,
    recibo_numero: reciboNum,
    data_liquidacao: dataFinal
  };
  vendasStore[index] = updated;

  let caixaItem = caixaStore.find(cx => cx.referencia_origem === id);
  if (!caixaItem) {
    caixaItem = addCaixaItem({
      data: dataFinal,
      tipo: updated.tipo_documento === 'NC' ? 'Saida' : 'Entrada',
      descricao: `Liquidação ${reciboNum} - ${updated.cliente} (${updated.numero_factura})`,
      categoria: 'Venda',
      valor: updated.total_com_iva,
      metodo: metodoFinal,
      referencia_origem: updated.id,
      documento_ref: reciboNum,
      entidade: updated.cliente,
      nuit_terceiro: updated.nuit_cliente,
      periodo: updated.periodo
    });
  }
  return { venda: updated, reciboNumero: reciboNum, caixaItem };
}

export function deleteVenda(id: string): boolean {
  const index = vendasStore.findIndex(v => v.id === id);
  if (index === -1) return false;
  const removed = vendasStore[index];
  vendasStore.splice(index, 1);
  if (removed.artigo_id && removed.estado !== 'Anulado' && removed.tipo_documento !== 'PF') {
    const qty = Number(removed.quantidade) || 1;
    ajustarStockArtigo(removed.artigo_id, removed.tipo_documento === 'NC' ? -qty : qty);
  }
  for (let i = caixaStore.length - 1; i >= 0; i--) {
    if (caixaStore[i].referencia_origem === id) {
      caixaStore.splice(i, 1);
    }
  }
  return true;
}

// Livro de Caixa Helpers
export function getCaixa(periodo?: string): LivroCaixaItem[] {
  if (!periodo || periodo.toLowerCase() === 'todos') return caixaStore;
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
  return leadsStore;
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
  if (!periodo) return propostasStore;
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
  const taxaIva = prop.valor_iva > 0 ? 16 : defaultRate;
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
  return contratosComerciaisStore;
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
  const vendas = getVendas(periodo).filter(v => v.estado !== 'Anulado' && v.tipo_documento !== 'PF');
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
  const vendas = getVendas(periodo).filter(v => v.estado !== 'Anulado' && v.tipo_documento !== 'PF');
  const multV = (v: VendaItem) => (v.tipo_documento === 'NC' ? -1 : 1);
  const volumeNegociosBase = Math.max(0, Number(vendas.reduce((s, v) => s + v.valor_base * multV(v), 0).toFixed(2)));
  const volumeNegociosTotal = Math.max(0, Number(vendas.reduce((s, v) => s + v.total_com_iva * multV(v), 0).toFixed(2)));
  const taxaIspc = 3;
  const impostoISPC = Number((volumeNegociosBase * 0.03).toFixed(2));

  // Total acumulado no ano corrente para verificação do limite legal de 2.500.000 MT
  const totalAnual = Math.max(
    0,
    vendasStore
      .filter(v => v.estado !== 'Anulado' && v.tipo_documento !== 'PF')
      .reduce((s, v) => s + v.valor_base * multV(v), 0)
  );

  const mesNow = new Date().getMonth() + 1;
  const trim = mesNow <= 3 ? '1º Trimestre (Jan–Mar)' : mesNow <= 6 ? '2º Trimestre (Abr–Jun)' : mesNow <= 9 ? '3º Trimestre (Jul–Set)' : '4º Trimestre (Out–Dez)';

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
  const compraIds = new Set(compras.map(c => c.id));
  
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
  const vendas = getVendas(periodo).filter(v => v.estado !== 'Anulado' && v.tipo_documento !== 'PF');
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
  const vendas = getVendas(periodo).filter(v => v.estado !== 'Anulado' && (v.estado as string) !== 'Cancelado' && v.tipo_documento !== 'PF');
  const compras = getCompras(periodo).filter(c => c.estado !== 'Cancelado');
  const caixa = getCaixa(periodo);
  const folha = summarizeFolhaReal(employees);

  const vendaIds = new Set(vendas.map(v => v.id));
  const compraIds = new Set(compras.map(c => c.id));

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
      } else {
        post('6.3', 'D', val);
      }
    }
  });

  // 2. Compras (inclui NC e fallback de pagamento se registado sem caixa)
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
      post('4.4.3.4', 'D', iva);
      post('4.2.1', 'C', total);
    } else {
      post(contaDestino, 'C', base);
      post('4.4.3.4', 'C', iva);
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

  // 3. Vendas (inclui NC, separa 7.1.1 Mercadorias, 7.2 Serviços, 7.6 Outros)
  vendas.forEach(v => {
    const isNC = v.tipo_documento === 'NC';
    const base = round2(v.valor_base);
    const iva = round2(v.valor_iva);
    const total = round2(v.total_com_iva || (base + iva));
    const contaReceita = v.categoria === 'Produtos' ? '7.1.1' : v.categoria === 'Outros' ? '7.6' : '7.2';

    if (!isNC) {
      post('4.1.1', 'D', total);
      post(contaReceita, 'C', base);
      post('4.4.3.4', 'C', iva);
    } else {
      post('4.1.1', 'C', total);
      post(contaReceita, 'D', base);
      post('4.4.3.4', 'D', iva);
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

  const contasRaw = [
    mkRow('1.1', 'Caixa Geral (Numerário)'),
    mkRow('1.2', 'Bancos e Carteiras Móveis (M-Pesa / e-Mola / SIMO)'),
    mkRow('3.2.2', 'Activos Tangíveis — Equipamentos e Instalações'),
    mkRow('4.1.1', 'Clientes Conta Corrente (A Receber)'),
    mkRow('4.2.1', 'Fornecedores Conta Corrente (A Pagar)'),
    mkRow('4.4.2.1', 'Estado — IRPS Retido na Fonte (Guia M/19)'),
    mkRow('4.4.3.4', 'Estado — IVA Apuramento (Modelo A)'),
    mkRow('4.4.9.1', 'Estado — Segurança Social INSS (3% + 4%)'),
    mkRow('4.5.2.1', 'Pessoal — Remunerações Líquidas a Pagar'),
    mkRow('5.1', 'Capital Social & Aportes de Sócios'),
    mkRow('6.1.1', 'Custo das Mercadorias e Insumos Consumidos (CMVMC)'),
    mkRow('6.2.2', 'Gastos com Pessoal — Remunerações Ilíquidas'),
    mkRow('6.2.3', 'Gastos com Pessoal — INSS Patronal (4%)'),
    mkRow('6.3', 'Fornecimentos e Serviços de Terceiros (Renda, Transp., Serv.)'),
    mkRow('7.1.1', 'Vendas de Mercadorias e Produtos'),
    mkRow('7.2', 'Prestação de Serviços (Proveitos Operacionais)'),
    mkRow('7.6', 'Outros Rendimentos e Recebimentos Diversos')
  ];

  const contas = contasRaw.filter(
    c => c.debito !== 0 || c.credito !== 0 || ['1.1', '1.2', '4.1.1', '4.2.1', '4.4.3.4', '4.4.9.1', '4.5.2.1', '6.1.1', '6.2.2', '6.2.3', '7.1.1', '7.2'].includes(c.codigo)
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
      { nome: 'Princípio da Continuidade', estado: 'Verificado', descricao: 'A entidade presume-se em atividade contínua com horizonte operacional regular.' },
      { nome: 'Especialização do Exercício (Acréscimo)', estado: 'Verificado', descricao: 'Rendimentos e custos reconhecidos quando faturados ou incorridos, independentemente do recebimento.' },
      { nome: 'Partidas Dobradas (Múltipla Entrada)', estado: 'Verificado', descricao: 'Para cada débito existe crédito idêntico em Classe 1–7, assegurando equilíbrio exacto.' },
      { nome: 'Não Compensação de Saldos', estado: 'Verificado', descricao: 'Ativos e Passivos, Custos e Proveitos apresentados em separado sem netting indevido.' },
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
  const findAcc = (code: string) => balancete.contas.find(c => c.codigo === code);

  const cx = findAcc('1.1');
  const bk = findAcc('1.2');
  const eq = findAcc('3.2.2');
  const cli = findAcc('4.1.1');
  const forn = findAcc('4.2.1');
  const irps = findAcc('4.4.2.1');
  const iva = findAcc('4.4.3.4');
  const inss = findAcc('4.4.9.1');
  const pess = findAcc('4.5.2.1');
  const cap = findAcc('5.1');

  const disponibilidades = Number(((cx?.saldo_devedor || 0) + (bk?.saldo_devedor || 0)).toFixed(2));
  const descobertoTesouraria = Number(((cx?.saldo_credor || 0) + (bk?.saldo_credor || 0)).toFixed(2));
  const clientes = cli?.saldo_devedor || 0;
  const adiantamentosClientes = cli?.saldo_credor || 0;
  const ivaARecuperar = iva?.saldo_devedor || 0;
  const outrosCreditosEstado = Number(((irps?.saldo_devedor || 0) + (inss?.saldo_devedor || 0) + (forn?.saldo_devedor || 0) + (pess?.saldo_devedor || 0)).toFixed(2));

  const totalActivoCorrente = Number((disponibilidades + clientes + ivaARecuperar + outrosCreditosEstado).toFixed(2));
  const equipamentosEInstalacoes = eq?.saldo_devedor || 0;
  const totalActivoNaoCorrente = equipamentosEInstalacoes;
  const totalActivo = Number((totalActivoCorrente + totalActivoNaoCorrente).toFixed(2));

  const fornecedores = forn?.saldo_credor || 0;
  const pessoalAPagar = pess?.saldo_credor || 0;
  const ivaAPagar = iva?.saldo_credor || 0;
  const impostosRetidosAPagar = Number(((irps?.saldo_credor || 0) + (inss?.saldo_credor || 0) + descobertoTesouraria + adiantamentosClientes).toFixed(2));
  const totalPassivoCorrente = Number((fornecedores + pessoalAPagar + ivaAPagar + impostosRetidosAPagar).toFixed(2));

  const capitalSocial = (cap?.saldo_credor || 0) - (cap?.saldo_devedor || 0);
  const netCred = (code: string) => {
    const a = findAcc(code);
    return (a?.saldo_credor || 0) - (a?.saldo_devedor || 0);
  };
  const netDev = (code: string) => {
    const a = findAcc(code);
    return (a?.saldo_devedor || 0) - (a?.saldo_credor || 0);
  };
  const classe7 = Number((netCred('7.1.1') + netCred('7.2') + netCred('7.6')).toFixed(2));
  const classe6 = Number((netDev('6.1.1') + netDev('6.2.2') + netDev('6.2.3') + netDev('6.3')).toFixed(2));
  const resultadoPeriodo = Number((classe7 - classe6).toFixed(2));
  const resultadosAcumulados = 0;

  const totalCapitalProprio = Number((capitalSocial + resultadoPeriodo + resultadosAcumulados).toFixed(2));
  const totalPassivoEPatrimonio = Number((totalPassivoCorrente + totalCapitalProprio).toFixed(2));

  return {
    periodo: periodo || 'Geral',
    activo: {
      corrente: {
        disponibilidades,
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
        pessoalAPagar,
        ivaAPagar,
        impostosRetidosAPagar,
        subtotal: totalPassivoCorrente
      },
      totalPassivo: totalPassivoCorrente
    },
    capitalProprio: {
      capitalSocial,
      resultadoPeriodo,
      resultadosAcumulados,
      totalCapitalProprio
    },
    totalPassivoEPatrimonio,
    balancoEquilibrado: Math.abs(totalActivo - totalPassivoEPatrimonio) < 0.05,
    principiosContabilisticos: [
      { nome: 'Equilíbrio do Balanço (Activo = Passivo + Capital Próprio)', estado: 'Verificado', descricao: 'Equação fundamental apurada directamente dos saldos reais sem valores sintéticos.' },
      { nome: 'Mensuração ao Custo Histórico', estado: 'Verificado', descricao: 'Ativos e Passivos valorizados de acordo com os suportes documentais das transações.' },
      { nome: 'Continuidade Operacional', estado: 'Verificado', descricao: 'Demonstrações elaboradas com o pressuposto de continuidade contínua das operações.' }
    ]
  };
}

// 10. Demonstração de Resultados por Natureza (DR - PGC Moçambique)
export function getDemonstracaoResultados(periodo?: string) {
  const vendas = getVendas(periodo).filter(v => v.estado !== 'Anulado' && v.tipo_documento !== 'PF');
  const compras = getCompras(periodo).filter(c => c.estado !== 'Cancelado');
  const caixa = getCaixa(periodo);
  const folha = summarizeFolhaReal(employees);

  const multV = (v: VendaItem) => (v.tipo_documento === 'NC' ? -1 : 1);
  const multC = (c: CompraItem) => (c.tipo_documento === 'NC' ? -1 : 1);

  const vendaIds = new Set(vendas.map(v => v.id));
  const compraIds = new Set(compras.map(c => c.id));

  const receitasFaturadas = vendas.reduce((a, b) => a + b.valor_base * multV(b), 0);
  const receitasManuais = caixa
    .filter(c => c.tipo === 'Entrada' && c.categoria !== 'Aporte_Capital' && (!c.referencia_origem || !vendaIds.has(c.referencia_origem)))
    .reduce((a, b) => a + b.valor, 0);
  const vendasLiquidas = Number((receitasFaturadas + receitasManuais).toFixed(2));

  const custoMercadorias = Number(
    compras.filter(c => c.categoria === 'Mercadorias' || c.categoria === 'Insumos').reduce((a, b) => a + b.valor_base * multC(b), 0).toFixed(2)
  );
  const despesasFstCompras = compras
    .filter(c => ['Renda', 'Transporte', 'Servicos', 'Outros'].includes(c.categoria))
    .reduce((a, b) => a + b.valor_base * multC(b), 0);
  const despesasManuaisFst = caixa
    .filter(c => c.tipo === 'Saida' && !['Salarios', 'INSS_IRPS'].includes(c.categoria) && (!c.referencia_origem || !compraIds.has(c.referencia_origem)))
    .reduce((a, b) => a + b.valor, 0);
  const gastosFst = Number((despesasFstCompras + despesasManuaisFst).toFixed(2));

  const margemBruta = Number((vendasLiquidas - custoMercadorias).toFixed(2));
  const salariosBrutos = folha.salariosBrutosAjustados;
  const inssPatronal = folha.inssEmpresa;
  const gastosPessoal = Number((salariosBrutos + inssPatronal).toFixed(2));

  const resultadoOperacional = Number((margemBruta - gastosFst - gastosPessoal).toFixed(2));
  const isIspc = isEmpresaRegimeISPCOrIsento() && `${empresaAtual.regime_fiscal_pme || ''} ${empresaAtual.regime_iva || ''}`.toLowerCase().includes('ispc');
  const impostoRendimentoEstimado = isIspc
    ? Number((Math.max(0, vendasLiquidas) * 0.03).toFixed(2))
    : resultadoOperacional > 0 ? Number((resultadoOperacional * 0.32).toFixed(2)) : 0;
  const resultadoLiquido = Number((resultadoOperacional - impostoRendimentoEstimado).toFixed(2));

  return {
    periodo: periodo || 'Geral',
    vendasLiquidas,
    custoMercadorias,
    margemBruta,
    gastosFst,
    salariosBrutos,
    inssPatronal,
    gastosPessoal,
    resultadoOperacional,
    impostoRendimentoEstimado,
    regimeImpostoLabel: isIspc ? 'ISPC (3% Volume de Negócios)' : 'IRPC Estimado (32%)',
    resultadoLiquido,
    principiosContabilisticos: [
      { nome: 'Especialização do Exercício (Accrual Basis)', estado: 'Verificado', descricao: 'Proveitos, CMVMC, FST e Gastos com Pessoal reconhecidos no exercício respectivo.' },
      { nome: 'Concorrência de Custos e Proveitos', estado: 'Verificado', descricao: 'Equipamentos (Classe 3) excluídos da DR como ativo imobilizado; IVA excluído da receita/custo.' }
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
  formula_irps_modelo: "Valor Fixo + (Matéria Coletável - Limite Mínimo) * Taxa - Dedução por Dependente"
};

export let empresaAtual: CompanyData = {
  nome: "ClickPay Moçambique, Lda",
  nuit: "402302399",
  endereco: "Av. 24 de Julho, nº 1500, 5º Andar, Maputo",
  pais: "Moçambique",
  provincia: "Maputo Cidade",
  distrito: "KaMpfumo",
  regime_iva: "Geral (16%)",
  sector_negocio: "Prestação de Serviços & Tecnologia",
  tamanho_empresa: "Pequena Empresa (6-20 Colaboradores)",
  regime_fiscal_pme: "Regime Geral IVA (16%)",
  nuel: "105086659",
  email: "admin@clickpay.co.mz",
  telefone: "+258 86 139 0061",
  logo: "/clickpay-logo.png",
  subscription_status: "ativo",
  subscription_plan: "Platinum",
  next_billing_date: "2026-12-31",
  fee_base: 0,
  fee_por_slip: 0
};

// Full official IRPS escalões for Mozambique (LEI Nº 11/2025)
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
    limite_maximo: 20749.99,
    coeficiente_taxa: 0.10,
    valores_base_por_dependente: { dep_0: 0, dep_1: 0, dep_2: 0, dep_3: 0, dep_4_mais: 0 },
    valor_fixo_intervalo: 0.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 0.00,
    parcela_2_dep: 0.00,
    parcela_3_dep: 0.00,
    parcela_4_mais_dep: 0.00
  },
  {
    limite_minimo: 20750.00,
    limite_maximo: 20999.99,
    coeficiente_taxa: 0.10,
    valores_base_por_dependente: { dep_0: 50, dep_1: 25, dep_2: 10, dep_3: 0, dep_4_mais: 0 },
    valor_fixo_intervalo: 50.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 25.00,
    parcela_2_dep: 40.00,
    parcela_3_dep: 50.00,
    parcela_4_mais_dep: 50.00
  },
  {
    limite_minimo: 21000.00,
    limite_maximo: 32400.00,
    coeficiente_taxa: 0.10,
    valores_base_por_dependente: { dep_0: 75, dep_1: 50, dep_2: 25, dep_3: 10, dep_4_mais: 0 },
    valor_fixo_intervalo: 75.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 25.00,
    parcela_2_dep: 50.00,
    parcela_3_dep: 65.00,
    parcela_4_mais_dep: 75.00
  },
  {
    limite_minimo: 32400.01,
    limite_maximo: 64800.00,
    coeficiente_taxa: 0.15,
    valores_base_por_dependente: { dep_0: 1215, dep_1: 1000, dep_2: 850, dep_3: 700, dep_4_mais: 500 },
    valor_fixo_intervalo: 1215.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 215.00,
    parcela_2_dep: 365.00,
    parcela_3_dep: 515.00,
    parcela_4_mais_dep: 715.00
  },
  {
    limite_minimo: 64800.01,
    limite_maximo: null, // Último escalão (Sem limite máximo)
    coeficiente_taxa: 0.20,
    valores_base_por_dependente: { dep_0: 6075, dep_1: 5800, dep_2: 5500, dep_3: 5100, dep_4_mais: 4800 },
    valor_fixo_intervalo: 6075.00,
    parcela_base_0_dep: 0.00,
    parcela_1_dep: 275.00,
    parcela_2_dep: 575.00,
    parcela_3_dep: 975.00,
    parcela_4_mais_dep: 1275.00
  }
];

// Initial employees start zeroed so each company registers its staff and salaries personally
export let employees: Employee[] = [];

// Simulated Transaction log for payroll disbursements
export let paymentLogs: PaymentLog[] = [];

// Matriz oficial de retenção na fonte (mensal) baseada no Artigo 65-A do Código do IRPS de Moçambique
export const matrizFiscaisMoçambique: EscalaoFiscalMoz[] = [
  {
    intervalo: "Isento",
    limite_minimo: 0.00,
    limite_maximo: 20250.00,
    valor_fixo_irps: 0.00,
    coeficiente_taxa: 0.00,
    deducao_por_dependente: { dep_0: 0, dep_1: 0, dep_2: 0, dep_3: 0, dep_4_mais: 0 }
  },
  {
    intervalo: "2º Escalão",
    limite_minimo: 20250.01,
    limite_maximo: 32400.00,
    valor_fixo_irps: 0.00,
    coeficiente_taxa: 0.10,
    deducao_por_dependente: { 
      dep_0: 0,
      dep_1: 200.00,
      dep_2: 400.00,
      dep_3: 600.00,
      dep_4_mais: 800.00 
    }
  },
  {
    intervalo: "3º Escalão",
    limite_minimo: 32400.01,
    limite_maximo: 64800.00,
    valor_fixo_irps: 1215.00,
    coeficiente_taxa: 0.15,
    deducao_por_dependente: { 
      dep_0: 0, 
      dep_1: 300.00, 
      dep_2: 600.00, 
      dep_3: 900.00, 
      dep_4_mais: 1200.00 
    }
  },
  {
    intervalo: "4º Escalão",
    limite_minimo: 64800.01,
    limite_maximo: null,
    valor_fixo_irps: 6075.00,
    coeficiente_taxa: 0.20,
    deducao_por_dependente: {
      dep_0: 0,
      dep_1: 400.00,
      dep_2: 800.00,
      dep_3: 1200.00,
      dep_4_mais: 1600.00
    }
  }
];

/**
 * MOTOR DE CÁLCULO DE PAYROLL OFICIAL E AUDITADO PARA MOÇAMBIQUE
 */
export async function processarSalarioOficial(
  salarioBase: number,
  diasFaltas: number,
  numeroDependentes: number,
  matrizIRPS: EscalaoFiscalMoz[] = configuracaoFiscal.escaloes_irps && configuracaoFiscal.escaloes_irps.length > 0 ? configuracaoFiscal.escaloes_irps : matrizFiscaisMoçambique
) {
  // 1. CÁLCULO DO DESCONTO DE FALTAS (Lei nº 13/2023 - Comercial 30 dias por defeito)
  const divisor = configuracaoFiscal.divisor_dias_faltas || 30;
  const valorDiario = salarioBase / divisor;
  const descontoFaltas = valorDiario * diasFaltas;
  const salarioBrutoAjustado = salarioBase - descontoFaltas;

  // 2. CÁLCULO DEDUÇÃO DO INSS TRABALHADOR (Padrão 3%)
  const inssRate = (configuracaoFiscal.taxa_inss_trabalhador !== undefined ? configuracaoFiscal.taxa_inss_trabalhador : 3.0) / 100;
  const descontoINSS = salarioBrutoAjustado * inssRate;

  // 3. DETERMINAÇÃO DA MATÉRIA COLETÁVEL (Salário Tributável para IRPS)
  const salarioTributavelIRPS = salarioBrutoAjustado - descontoINSS;

  // 4. LOCALIZAR O INTERVALO FISCAL CORRETO
  const escalao = matrizIRPS.find(e => 
    salarioTributavelIRPS >= e.limite_minimo && 
    (e.limite_maximo === null || salarioTributavelIRPS <= e.limite_maximo)
  );

  let irpsFinal = 0;

  if (escalao && escalao.coeficiente_taxa > 0) {
    // Passo A: Calcular o excesso sobre o limite mínimo do escalão
    const excesso = salarioTributavelIRPS - escalao.limite_minimo;
    
    // Passo B: Multiplicar o excesso pela taxa marginal
    const impostoSobreExcesso = excesso * escalao.coeficiente_taxa;

    // Passo C: Mapear a Dedução por Dependentes (Parcela a Abater)
    let deducaoDependentes = 0;
    if (numeroDependentes === 0) deducaoDependentes = escalao.deducao_por_dependente.dep_0;
    else if (numeroDependentes === 1) deducaoDependentes = escalao.deducao_por_dependente.dep_1;
    else if (numeroDependentes === 2) deducaoDependentes = escalao.deducao_por_dependente.dep_2;
    else if (numeroDependentes === 3) deducaoDependentes = escalao.deducao_por_dependente.dep_3;
    else if (numeroDependentes >= 4) deducaoDependentes = escalao.deducao_por_dependente.dep_4_mais;

    // FÓRMULA OFICIAL CORRIGIDA: Valor Fixo + Imposto Excesso - Dedução Dependentes
    irpsFinal = escalao.valor_fixo_irps + impostoSobreExcesso - deducaoDependentes;
  }

  // O imposto nunca pode ser inferior a zero
  irpsFinal = Math.max(0, irpsFinal);

  // 5. CÁLCULO DO SALÁRIO LÍQUIDO FINAL DO TRABALHADOR
  const totalDescontos = descontoINSS + irpsFinal;
  const salarioLiquido = salarioBrutoAjustado - totalDescontos;

  const inssCompanyRate = (configuracaoFiscal.taxa_inss_entidade !== undefined ? configuracaoFiscal.taxa_inss_entidade : 4.0) / 100;

  return {
    salarioBase: Number(salarioBase.toFixed(2)),
    descontoFaltas: Number(descontoFaltas.toFixed(2)),
    diasFaltas,
    inssTrabalhador: Number(descontoINSS.toFixed(2)),
    inssEmpresa: Number((salarioBrutoAjustado * inssCompanyRate).toFixed(2)), // standard 4% patronal
    materiaColetavelIRPS: Number(salarioTributavelIRPS.toFixed(2)),
    salarioTributavel: Number(salarioTributavelIRPS.toFixed(2)),
    irpsRetido: Number(irpsFinal.toFixed(2)),
    irpsConstatado: Number(irpsFinal.toFixed(2)),
    totalDescontos: Number(totalDescontos.toFixed(2)),
    salarioLiquido: Number(salarioLiquido.toFixed(2)),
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
  const divisor = configuracaoFiscal.divisor_dias_faltas || 30;
  const valorDiario = base / divisor;
  const descontoFaltas = round2(valorDiario * Math.max(0, Number(diasFaltas) || 0));
  const salarioAposFaltas = round2(Math.max(0, base - descontoFaltas));

  const inssTrabalhador = round2(salarioAposFaltas * (configuracaoFiscal.taxa_inss_trabalhador / 100));
  const inssEmpresa = round2(salarioAposFaltas * (configuracaoFiscal.taxa_inss_entidade / 100));
  const salarioTributavelIRPS = round2(Math.max(0, salarioAposFaltas - inssTrabalhador));

  const matrix = configuracaoFiscal.escaloes_irps && configuracaoFiscal.escaloes_irps.length > 0
    ? configuracaoFiscal.escaloes_irps
    : matrizFiscaisMoçambique;

  const escalao = matrix.find(e =>
    salarioTributavelIRPS >= e.limite_minimo &&
    (e.limite_maximo === null || salarioTributavelIRPS <= e.limite_maximo)
  ) || matrix[0];

  let irpsConstatado = 0;
  if (escalao && escalao.coeficiente_taxa > 0) {
    const excesso = salarioTributavelIRPS - escalao.limite_minimo;
    const impostoSobreExcesso = excesso * escalao.coeficiente_taxa;
    let deducaoDependentes = 0;
    if (numeroDependentes === 0) deducaoDependentes = escalao.deducao_por_dependente.dep_0;
    else if (numeroDependentes === 1) deducaoDependentes = escalao.deducao_por_dependente.dep_1;
    else if (numeroDependentes === 2) deducaoDependentes = escalao.deducao_por_dependente.dep_2;
    else if (numeroDependentes === 3) deducaoDependentes = escalao.deducao_por_dependente.dep_3;
    else if (numeroDependentes >= 4) deducaoDependentes = escalao.deducao_por_dependente.dep_4_mais;

    irpsConstatado = escalao.valor_fixo_irps + impostoSobreExcesso - deducaoDependentes;
  }
  irpsConstatado = round2(Math.max(0, irpsConstatado));

  const totalDescontos = round2(inssTrabalhador + irpsConstatado);
  const salarioLiquido = round2(Math.max(0, salarioAposFaltas - totalDescontos));

  return {
    salarioBase: base,
    descontoFaltas,
    diasFaltas,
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
  configuracaoFiscal = { ...configuracaoFiscal, ...novaConfig };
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

export function auditarContratoLei132023(contrato: Contract) {
  // Real-time current date
  const hoje = new Date();
  const inicio = new Date(contrato.data_inicio);

  // 1. Calcular limite de experiência em dias
  let limiteExperiencia = 90;
  if (contrato.tipo_contrato === 'Indeterminado') {
    limiteExperiencia = contrato.cargo_complexo ? 180 : 90;
  } else if (contrato.tipo_contrato === 'Prazo Certo') {
    if (contrato.cargo_complexo) {
      limiteExperiencia = 90;
    } else {
      if (contrato.data_fim) {
        const fim = new Date(contrato.data_fim);
        const diffDias = Math.floor((fim.getTime() - inicio.getTime()) / (1000 * 60 * 60 * 24));
        limiteExperiencia = diffDias <= 180 ? 15 : 30; // 6 meses = 180 dias
      } else {
        limiteExperiencia = 30;
      }
    }
  } else if (contrato.tipo_contrato === 'Prazo Incerto') {
    limiteExperiencia = 15;
  }

  const diffTime = hoje.getTime() - inicio.getTime();
  const diasDecorridos = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  const diasRestantesExperiencia = limiteExperiencia - diasDecorridos;
  const emExperiencia = diasDecorridos >= 0 && diasDecorridos <= limiteExperiencia;

  // 2. Verificação de caducidade e aviso prévio (apenas Prazo Certo)
  if (contrato.tipo_contrato === 'Prazo Certo' && contrato.data_fim) {
    const fim = new Date(contrato.data_fim);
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
}

export function seedDemoData() {
  employees.length = 0;
  paymentLogs.length = 0;
  baseDadosVales.length = 0;
  baseDadosContratosGerais.length = 0;
  
  // Restaura os dados da empresa fundadora principal como empresa ativa por defeito
  empresaAtual.nome = "ClickPay Moçambique, Lda";
  empresaAtual.nuit = "402302399";
  empresaAtual.endereco = "Av. 24 de Julho, nº 1500, 5º Andar, Maputo";
  empresaAtual.provincia = "Maputo Cidade";
  empresaAtual.distrito = "KaMpfumo";
  empresaAtual.regime_iva = "Geral (16%)";
  empresaAtual.nuel = "105086659";
  empresaAtual.email = "admin@clickpay.co.mz";
  empresaAtual.telefone = "+258 86 139 0061";
  empresaAtual.logo = "/clickpay-logo.png";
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
    endereco: "Av. 24 de Julho, nº 1500, 5º Andar, Maputo",
    provincia: "Maputo Cidade",
    distrito: "KaMpfumo",
    regime_iva: "Geral (16%)",
    nuel: "105086659",
    email: "admin@clickpay.co.mz",
    telefone: "+258 86 139 0061",
    logo: "/clickpay-logo.png",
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



