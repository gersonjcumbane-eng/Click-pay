import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  ClipboardList,
  Plus,
  Search,
  Trash2,
  X,
  XCircle
} from 'lucide-react';
import {
  ArmazemItem,
  ArtigoItem,
  EncomendaItem,
  LinhaDocumentoItem,
  PromocaoItem,
  TabelaPrecoItem,
  TerceiroItem
} from '../types';
import { normalizarLinhasVenda } from '../db_tax';

export interface EncomendasPanelProps {
  encomendas: EncomendaItem[];
  terceiros: TerceiroItem[];
  artigos: ArtigoItem[];
  armazens: ArmazemItem[];
  tabelasPreco: TabelaPrecoItem[];
  promocoes: PromocaoItem[];
  defaultTaxRate: number;
  selectedPeriod: string;
  onCreateEncomenda: (payload: any) => Promise<void>;
  onUpdateEncomenda: (id: string, payload: Partial<EncomendaItem>) => Promise<void>;
  onDeleteEncomenda: (id: string) => Promise<void>;
  onConverterEncomenda: (id: string, tipoDestino: 'FT' | 'FR' | 'PF' | 'GR') => Promise<void>;
}

const fmtMzn = (val: number) =>
  `${(Number(val) || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;

const todayIso = () => new Date().toISOString().split('T')[0];

function resolvePromoDiscountPct(
  artigo: ArtigoItem,
  tabela: TabelaPrecoItem | undefined,
  promocoes: PromocaoItem[],
  qty: number
): { precoUnit: number; descontoPct: number } {
  const base = Number(artigo.preco_venda) || 0;
  let afterTable = base;
  if (tabela && tabela.ativa) {
    const override = tabela.precos_por_artigo?.[artigo.id];
    if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
      afterTable = override;
    } else if (tabela.desconto_global_percentual > 0) {
      afterTable = Number((base * (1 - tabela.desconto_global_percentual / 100)).toFixed(2));
    }
  }
  const today = todayIso();
  let best = afterTable;
  for (const p of promocoes) {
    if (!p.ativa) continue;
    if (p.data_inicio && today < p.data_inicio.slice(0, 10)) continue;
    if (p.data_fim && today > p.data_fim.slice(0, 10)) continue;
    if (p.artigo_ids && p.artigo_ids.length > 0 && !p.artigo_ids.includes(artigo.id)) continue;
    if (p.qtd_minima && qty < p.qtd_minima) continue;
    const candidate =
      p.tipo === 'valor_fixo'
        ? Math.max(0, Number((afterTable - p.valor).toFixed(2)))
        : Math.max(0, Number((afterTable * (1 - Math.min(100, p.valor) / 100)).toFixed(2)));
    if (candidate < best) best = candidate;
  }
  const descontoPct = base > 0 && best < base ? Number((((base - best) / base) * 100).toFixed(2)) : 0;
  return { precoUnit: base, descontoPct };
}

export default function EncomendasPanel({
  encomendas,
  terceiros,
  artigos,
  armazens,
  tabelasPreco,
  promocoes,
  defaultTaxRate,
  selectedPeriod,
  onCreateEncomenda,
  onUpdateEncomenda,
  onDeleteEncomenda,
  onConverterEncomenda
}: EncomendasPanelProps) {
  const [estadoFiltro, setEstadoFiltro] = useState<'Todas' | EncomendaItem['estado']>('Todas');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [convertTarget, setConvertTarget] = useState<EncomendaItem | null>(null);
  const [tipoDestino, setTipoDestino] = useState<'FT' | 'FR' | 'PF' | 'GR'>('FT');

  const [form, setForm] = useState({
    tipo: 'Orcamento' as 'Orcamento' | 'Encomenda',
    terceiro_id: '',
    cliente: '',
    nuit_cliente: '',
    data: todayIso(),
    validade: '',
    vendedor: '',
    tabela_preco_id: '',
    armazem_id: '',
    observacoes: ''
  });
  const [linhas, setLinhas] = useState<Partial<LinhaDocumentoItem>[]>([
    { descricao: '', quantidade: 1, preco_unitario: 0, desconto_percentual: 0, taxa_iva: defaultTaxRate, unidade: 'Un' }
  ]);

  const clientes = useMemo(
    () => terceiros.filter(t => t.tipo === 'Cliente' || t.tipo === 'Ambos'),
    [terceiros]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return encomendas.filter(e => {
      if (estadoFiltro !== 'Todas' && e.estado !== estadoFiltro) return false;
      if (!q) return true;
      return (
        e.numero_encomenda.toLowerCase().includes(q) ||
        e.cliente.toLowerCase().includes(q) ||
        (e.vendedor || '').toLowerCase().includes(q)
      );
    });
  }, [encomendas, estadoFiltro, search]);

  const resumo = useMemo(() => {
    const abertas = encomendas.filter(e => e.estado === 'Rascunho' || e.estado === 'Aprovada');
    const convertidas = encomendas.filter(e => e.estado === 'Convertida');
    return {
      totalAbertas: abertas.length,
      valorAberto: abertas.reduce((s, e) => s + (Number(e.total_com_iva) || 0), 0),
      totalConvertidas: convertidas.length,
      valorConvertido: convertidas.reduce((s, e) => s + (Number(e.total_com_iva) || 0), 0)
    };
  }, [encomendas]);

  const totalsPreview = useMemo(() => normalizarLinhasVenda(linhas, defaultTaxRate), [linhas, defaultTaxRate]);

  const openNew = () => {
    const defaultVal = new Date();
    defaultVal.setDate(defaultVal.getDate() + 15);
    setForm({
      tipo: 'Orcamento',
      terceiro_id: '',
      cliente: '',
      nuit_cliente: '',
      data: todayIso(),
      validade: defaultVal.toISOString().split('T')[0],
      vendedor: '',
      tabela_preco_id: tabelasPreco.find(t => t.padrao && t.ativa)?.id || '',
      armazem_id: armazens.find(a => a.padrao)?.id || armazens[0]?.id || '',
      observacoes: ''
    });
    setLinhas([
      { descricao: '', quantidade: 1, preco_unitario: 0, desconto_percentual: 0, taxa_iva: defaultTaxRate, unidade: 'Un' }
    ]);
    setShowModal(true);
  };

  const handleSelectCliente = (id: string) => {
    const c = clientes.find(x => x.id === id);
    if (!c) {
      setForm(f => ({ ...f, terceiro_id: '' }));
      return;
    }
    setForm(f => ({
      ...f,
      terceiro_id: c.id,
      cliente: c.nome,
      nuit_cliente: c.nuit,
      tabela_preco_id: c.tabela_preco_id || f.tabela_preco_id
    }));
  };

  const handleSelectArtigo = (idx: number, artigoId: string) => {
    const art = artigos.find(a => a.id === artigoId);
    if (!art) return;
    const tab = tabelasPreco.find(t => t.id === form.tabela_preco_id && t.ativa);
    const qty = Math.max(1, Number(linhas[idx]?.quantidade) || 1);
    const pricing = resolvePromoDiscountPct(art, tab, promocoes, qty);
    setLinhas(prev =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              artigo_id: art.id,
              codigo: art.codigo,
              descricao: art.nome,
              unidade: art.unidade,
              preco_unitario: pricing.precoUnit,
              desconto_percentual: pricing.descontoPct,
              taxa_iva: art.taxa_iva
            }
          : l
      )
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totalsPreview.linhas.length === 0) return;
    setSaving(true);
    try {
      await onCreateEncomenda({
        ...form,
        cliente: form.cliente.trim() || 'Consumidor Final',
        nuit_cliente: form.nuit_cliente.trim() || '999999999',
        periodo: selectedPeriod === 'todos' ? undefined : selectedPeriod,
        linhas: totalsPreview.linhas
      });
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmConvert = async () => {
    if (!convertTarget) return;
    setSaving(true);
    try {
      await onConverterEncomenda(convertTarget.id, tipoDestino);
      setConvertTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Em Aberto</div>
          <div className="text-lg font-bold font-mono text-slate-900 tabular-nums mt-0.5">{resumo.totalAbertas}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Pipeline em Aberto</div>
          <div className="text-lg font-bold font-mono text-slate-900 tabular-nums mt-0.5">{fmtMzn(resumo.valorAberto)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Convertidas</div>
          <div className="text-lg font-bold font-mono text-emerald-700 tabular-nums mt-0.5">{resumo.totalConvertidas}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Receita Convertida</div>
          <div className="text-lg font-bold font-mono text-emerald-700 tabular-nums mt-0.5">{fmtMzn(resumo.valorConvertido)}</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto flex-nowrap">
          {(['Todas', 'Rascunho', 'Aprovada', 'Convertida', 'Cancelada'] as const).map(st => (
            <button
              key={st}
              type="button"
              onClick={() => setEstadoFiltro(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                estadoFiltro === st
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 lg:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Procurar nº, cliente, vendedor..."
              className="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Novo Orçamento / Encomenda
          </button>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center">
          <ClipboardList className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">Sem orçamentos ou encomendas</p>
          <p className="text-xs text-slate-500 mt-1">
            Registe propostas rápidas e converta em Factura (FT), Factura-Recibo (FR), Pró-Forma (PF) ou Guia (GR) em 1 clique.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4">Documento</th>
                  <th className="py-2.5 px-3">Cliente</th>
                  <th className="py-2.5 px-3">Data / Validade</th>
                  <th className="py-2.5 px-3">Vendedor</th>
                  <th className="py-2.5 px-3 text-right">Total c/ IVA</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map(enc => {
                  const statusColor =
                    enc.estado === 'Convertida'
                      ? 'text-emerald-700'
                      : enc.estado === 'Aprovada'
                      ? 'text-blue-700'
                      : enc.estado === 'Cancelada'
                      ? 'text-red-600'
                      : 'text-slate-600';

                  return (
                    <tr key={enc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">{enc.numero_encomenda}</div>
                        <div className="text-[11px] text-slate-500">
                          {enc.tipo === 'Orcamento' ? 'Orçamento' : 'Encomenda'} · {enc.linhas.length} linha(s)
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{enc.cliente}</div>
                        <div className="text-[11px] font-mono text-slate-400">NUIT {enc.nuit_cliente}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        <div>{enc.data}</div>
                        {enc.validade && <div className="text-slate-400">Val: {enc.validade}</div>}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{enc.vendedor || '—'}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {fmtMzn(enc.total_com_iva)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className={`font-semibold ${statusColor}`}>{enc.estado}</div>
                        {enc.doc_convertido_numero && (
                          <div className="text-[10px] font-mono text-slate-500">{enc.doc_convertido_numero}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {enc.estado === 'Rascunho' && (
                            <button
                              type="button"
                              onClick={() => onUpdateEncomenda(enc.id, { estado: 'Aprovada' })}
                              className="p-1.5 rounded border border-blue-200 text-blue-700 hover:bg-blue-50"
                              title="Aprovar"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(enc.estado === 'Rascunho' || enc.estado === 'Aprovada') && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConvertTarget(enc);
                                  setTipoDestino('FT');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-[11px] font-semibold"
                              >
                                <ArrowRightCircle className="w-3.5 h-3.5" />
                                Converter
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateEncomenda(enc.id, { estado: 'Cancelada' })}
                                className="p-1.5 rounded border border-amber-200 text-amber-700 hover:bg-amber-50"
                                title="Cancelar"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {enc.estado !== 'Convertida' && (
                            <button
                              type="button"
                              onClick={() => onDeleteEncomenda(enc.id)}
                              className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                              title="Eliminar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* Modal: Novo Orçamento / Encomenda */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">Novo Orçamento / Encomenda</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  Tipo
                  <select
                    value={form.tipo}
                    onChange={e => setForm(f => ({ ...f, tipo: e.target.value as 'Orcamento' | 'Encomenda' }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
                  >
                    <option value="Orcamento">Orçamento (ORC)</option>
                    <option value="Encomenda">Encomenda de Cliente (ENC)</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Data
                  <input
                    type="date"
                    value={form.data}
                    onChange={e => setForm(f => ({ ...f, data: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Validade / Entrega
                  <input
                    type="date"
                    value={form.validade}
                    onChange={e => setForm(f => ({ ...f, validade: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  Cliente Cadastrado
                  <select
                    value={form.terceiro_id}
                    onChange={e => handleSelectCliente(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
                  >
                    <option value="">— Introduzir manualmente —</option>
                    {clientes.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({c.nuit})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Nome do Cliente *
                  <input
                    type="text"
                    required
                    value={form.cliente}
                    onChange={e => setForm(f => ({ ...f, cliente: e.target.value }))}
                    placeholder="Nome da empresa ou cliente"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  NUIT
                  <input
                    type="text"
                    value={form.nuit_cliente}
                    onChange={e => setForm(f => ({ ...f, nuit_cliente: e.target.value }))}
                    placeholder="999999999"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  Vendedor
                  <input
                    type="text"
                    value={form.vendedor}
                    onChange={e => setForm(f => ({ ...f, vendedor: e.target.value }))}
                    placeholder="Nome do comercial"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Tabela de Preços
                  <select
                    value={form.tabela_preco_id}
                    onChange={e => setForm(f => ({ ...f, tabela_preco_id: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
                  >
                    <option value="">Padrão</option>
                    {tabelasPreco.filter(t => t.ativa).map(t => (
                      <option key={t.id} value={t.id}>
                        {t.nome}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Armazém
                  <select
                    value={form.armazem_id}
                    onChange={e => setForm(f => ({ ...f, armazem_id: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
                  >
                    <option value="">Padrão</option>
                    {armazens.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Lines */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">Linhas do Documento</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLinhas(prev => [
                        ...prev,
                        {
                          descricao: '',
                          quantidade: 1,
                          preco_unitario: 0,
                          desconto_percentual: 0,
                          taxa_iva: defaultTaxRate,
                          unidade: 'Un'
                        }
                      ])
                    }
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar Linha
                  </button>
                </div>
                <div className="p-3 space-y-2.5">
                  {linhas.map((ln, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-end pb-2 border-b border-slate-100 last:border-b-0 last:pb-0">
                      <label className="col-span-12 sm:col-span-4 text-[11px] text-slate-500">
                        Artigo / Descrição
                        <div className="flex gap-1 mt-1">
                          {artigos.length > 0 && (
                            <select
                              value={ln.artigo_id || ''}
                              onChange={e => handleSelectArtigo(idx, e.target.value)}
                              className="w-24 rounded border border-slate-200 px-1.5 py-1.5 text-xs bg-white"
                            >
                              <option value="">Artigo</option>
                              {artigos.map(a => (
                                <option key={a.id} value={a.id}>
                                  {a.codigo}
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            value={ln.descricao || ''}
                            onChange={e =>
                              setLinhas(prev => prev.map((x, i) => (i === idx ? { ...x, descricao: e.target.value } : x)))
                            }
                            placeholder="Descrição"
                            className="flex-1 min-w-0 rounded border border-slate-200 px-2 py-1.5 text-xs"
                          />
                        </div>
                      </label>
                      <label className="col-span-3 sm:col-span-2 text-[11px] text-slate-500">
                        Qtd
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={ln.quantidade ?? 1}
                          onChange={e =>
                            setLinhas(prev =>
                              prev.map((x, i) => (i === idx ? { ...x, quantidade: Number(e.target.value) || 0 } : x))
                            )
                          }
                          className="mt-1 w-full rounded border border-slate-200 px-2 py-1.5 text-xs font-mono tabular-nums"
                        />
                      </label>
                      <label className="col-span-4 sm:col-span-2 text-[11px] text-slate-500">
                        Preço Unit.
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={ln.preco_unitario ?? 0}
                          onChange={e =>
                            setLinhas(prev =>
                              prev.map((x, i) => (i === idx ? { ...x, preco_unitario: Number(e.target.value) || 0 } : x))
                            )
                          }
                          className="mt-1 w-full rounded border border-slate-200 px-2 py-1.5 text-xs font-mono tabular-nums"
                        />
                      </label>
                      <label className="col-span-2 sm:col-span-2 text-[11px] text-slate-500">
                        Desc. (%)
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={ln.desconto_percentual ?? 0}
                          onChange={e =>
                            setLinhas(prev =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, desconto_percentual: Number(e.target.value) || 0 } : x
                              )
                            )
                          }
                          className="mt-1 w-full rounded border border-slate-200 px-2 py-1.5 text-xs font-mono tabular-nums"
                        />
                      </label>
                      <label className="col-span-2 sm:col-span-1 text-[11px] text-slate-500">
                        IVA
                        <select
                          value={ln.taxa_iva ?? defaultTaxRate}
                          onChange={e =>
                            setLinhas(prev =>
                              prev.map((x, i) => (i === idx ? { ...x, taxa_iva: Number(e.target.value) || 0 } : x))
                            )
                          }
                          className="mt-1 w-full rounded border border-slate-200 px-1 py-1.5 text-xs bg-white font-mono"
                        >
                          <option value={16}>16%</option>
                          <option value={5}>5%</option>
                          <option value={0}>0%</option>
                        </select>
                      </label>
                      <div className="col-span-1 flex justify-end pb-1">
                        {linhas.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLinhas(prev => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="bg-slate-50 px-4 py-2.5 border-t border-slate-200 flex flex-wrap justify-end gap-5 text-xs font-mono tabular-nums">
                  <span className="text-slate-600">Base: {fmtMzn(totalsPreview.valor_base)}</span>
                  <span className="text-slate-600">Desc: {fmtMzn(totalsPreview.valor_desconto)}</span>
                  <span className="text-slate-600">IVA: {fmtMzn(totalsPreview.valor_iva)}</span>
                  <span className="font-bold text-slate-900">Total: {fmtMzn(totalsPreview.total_com_iva)}</span>
                </div>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Observações / Condições
                <input
                  type="text"
                  value={form.observacoes}
                  onChange={e => setForm(f => ({ ...f, observacoes: e.target.value }))}
                  placeholder="Prazo de entrega, validade comercial, pagamento..."
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || totalsPreview.linhas.length === 0}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'A emitir...' : 'Guardar Documento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Converter em Documento Comercial */}
      {convertTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Converter {convertTarget.numero_encomenda}</h3>
              <button type="button" onClick={() => setConvertTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Cliente: <span className="font-semibold text-slate-900">{convertTarget.cliente}</span> · Total:{' '}
              <span className="font-mono font-bold text-slate-900">{fmtMzn(convertTarget.total_com_iva)}</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              {([
                { code: 'FT', label: 'Factura (FT)', desc: 'Conta corrente' },
                { code: 'FR', label: 'Factura-Recibo (FR)', desc: 'Pronto pagamento' },
                { code: 'PF', label: 'Pró-Forma (PF)', desc: 'Sem impacto stock' },
                { code: 'GR', label: 'Guia Remessa (GR)', desc: 'Movimenta stock' }
              ] as const).map(opt => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setTipoDestino(opt.code)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    tipoDestino === opt.code
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConvertTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmConvert}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {saving ? 'A converter...' : `Gerar ${tipoDestino}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
