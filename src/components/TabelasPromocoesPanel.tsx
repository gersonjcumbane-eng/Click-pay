import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CalendarDays,
  Check,
  Edit2,
  Percent,
  Plus,
  Power,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import { ArtigoItem, PromocaoItem, TabelaPrecoItem } from '../types';

export interface TabelasPromocoesPanelProps {
  tabelas: TabelaPrecoItem[];
  promocoes: PromocaoItem[];
  artigos: ArtigoItem[];
  onCreateTabela: (payload: Omit<TabelaPrecoItem, 'id' | 'created_at' | 'codigo'> & { codigo?: string }) => Promise<void>;
  onUpdateTabela: (id: string, payload: Partial<TabelaPrecoItem>) => Promise<void>;
  onDeleteTabela: (id: string) => Promise<void>;
  onCreatePromocao: (payload: Omit<PromocaoItem, 'id' | 'created_at'>) => Promise<void>;
  onUpdatePromocao: (id: string, payload: Partial<PromocaoItem>) => Promise<void>;
  onDeletePromocao: (id: string) => Promise<void>;
}

const fmtMzn = (val: number) =>
  `${(Number(val) || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;

const todayIso = () => new Date().toISOString().split('T')[0];

function previewPrice(
  artigo: ArtigoItem | undefined,
  tabela: TabelaPrecoItem | undefined,
  promocoes: PromocaoItem[],
  qty: number
) {
  if (!artigo) return null;
  const base = Number(artigo.preco_venda) || 0;
  let afterTable = base;
  let origem = 'Preço padrão';
  if (tabela && tabela.ativa) {
    const override = tabela.precos_por_artigo?.[artigo.id];
    if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
      afterTable = override;
      origem = `${tabela.nome} (exceção)`;
    } else if (tabela.desconto_global_percentual > 0) {
      afterTable = Number((base * (1 - tabela.desconto_global_percentual / 100)).toFixed(2));
      origem = `${tabela.nome} (-${tabela.desconto_global_percentual}%)`;
    }
  }
  const today = todayIso();
  let best = afterTable;
  let promoNome = '';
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
    if (candidate < best) {
      best = candidate;
      promoNome = p.nome;
    }
  }
  const descPct = base > 0 && best < base ? Number((((base - best) / base) * 100).toFixed(2)) : 0;
  return { base, final: best, descPct, origem: promoNome ? `${origem} + ${promoNome}` : origem };
}

export default function TabelasPromocoesPanel({
  tabelas,
  promocoes,
  artigos,
  onCreateTabela,
  onUpdateTabela,
  onDeleteTabela,
  onCreatePromocao,
  onUpdatePromocao,
  onDeletePromocao
}: TabelasPromocoesPanelProps) {
  const [subView, setSubView] = useState<'tabelas' | 'promocoes'>('tabelas');
  const [saving, setSaving] = useState(false);

  // Simulator state
  const [simArtigoId, setSimArtigoId] = useState('');
  const [simTabelaId, setSimTabelaId] = useState('');
  const [simQty, setSimQty] = useState(1);

  // Price List Modal
  const [tabelaModalOpen, setTabelaModalOpen] = useState(false);
  const [editingTabelaId, setEditingTabelaId] = useState<string | null>(null);
  const [tabelaForm, setTabelaForm] = useState({
    codigo: '',
    nome: '',
    descricao: '',
    desconto_global_percentual: 0,
    ativa: true,
    padrao: false,
    precos_por_artigo: {} as Record<string, string>
  });

  // Promotion Modal
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [promoForm, setPromoForm] = useState({
    nome: '',
    descricao: '',
    tipo: 'percentual' as 'percentual' | 'valor_fixo',
    valor: 10,
    data_inicio: todayIso(),
    data_fim: todayIso(),
    qtd_minima: '',
    artigo_ids: [] as string[],
    ativa: true
  });

  const simResult = useMemo(() => {
    const art = artigos.find(a => a.id === simArtigoId) || artigos[0];
    const tab = tabelas.find(t => t.id === simTabelaId) || tabelas.find(t => t.padrao && t.ativa);
    return previewPrice(art, tab, promocoes, Math.max(1, Number(simQty) || 1));
  }, [artigos, tabelas, promocoes, simArtigoId, simTabelaId, simQty]);

  const openNewTabela = () => {
    setEditingTabelaId(null);
    setTabelaForm({
      codigo: '',
      nome: '',
      descricao: '',
      desconto_global_percentual: 0,
      ativa: true,
      padrao: tabelas.length === 0,
      precos_por_artigo: {}
    });
    setTabelaModalOpen(true);
  };

  const openEditTabela = (t: TabelaPrecoItem) => {
    const mapped: Record<string, string> = {};
    if (t.precos_por_artigo) {
      Object.entries(t.precos_por_artigo).forEach(([k, v]) => {
        mapped[k] = String(v);
      });
    }
    setEditingTabelaId(t.id);
    setTabelaForm({
      codigo: t.codigo,
      nome: t.nome,
      descricao: t.descricao || '',
      desconto_global_percentual: t.desconto_global_percentual,
      ativa: t.ativa,
      padrao: Boolean(t.padrao),
      precos_por_artigo: mapped
    });
    setTabelaModalOpen(true);
  };

  const handleSaveTabela = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tabelaForm.nome.trim()) return;
    setSaving(true);
    try {
      const precosNum: Record<string, number> = {};
      Object.entries(tabelaForm.precos_por_artigo).forEach(([k, v]) => {
        const cleaned = String(v).trim();
        if (cleaned !== '' && Number.isFinite(Number(cleaned)) && Number(cleaned) >= 0) {
          precosNum[k] = Number(cleaned);
        }
      });
      const payload = {
        codigo: tabelaForm.codigo.trim() || undefined,
        nome: tabelaForm.nome.trim(),
        descricao: tabelaForm.descricao.trim() || undefined,
        desconto_global_percentual: Math.min(100, Math.max(0, Number(tabelaForm.desconto_global_percentual) || 0)),
        ativa: tabelaForm.ativa,
        padrao: tabelaForm.padrao,
        precos_por_artigo: precosNum
      };
      if (editingTabelaId) {
        await onUpdateTabela(editingTabelaId, payload);
      } else {
        await onCreateTabela(payload);
      }
      setTabelaModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const openNewPromo = () => {
    setEditingPromoId(null);
    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);
    setPromoForm({
      nome: '',
      descricao: '',
      tipo: 'percentual',
      valor: 10,
      data_inicio: todayIso(),
      data_fim: nextMonth.toISOString().split('T')[0],
      qtd_minima: '',
      artigo_ids: [],
      ativa: true
    });
    setPromoModalOpen(true);
  };

  const openEditPromo = (p: PromocaoItem) => {
    setEditingPromoId(p.id);
    setPromoForm({
      nome: p.nome,
      descricao: p.descricao || '',
      tipo: p.tipo,
      valor: p.valor,
      data_inicio: p.data_inicio,
      data_fim: p.data_fim,
      qtd_minima: p.qtd_minima ? String(p.qtd_minima) : '',
      artigo_ids: Array.isArray(p.artigo_ids) ? [...p.artigo_ids] : [],
      ativa: p.ativa
    });
    setPromoModalOpen(true);
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoForm.nome.trim()) return;
    setSaving(true);
    try {
      const payload = {
        nome: promoForm.nome.trim(),
        descricao: promoForm.descricao.trim() || undefined,
        tipo: promoForm.tipo,
        valor: Math.max(0, Number(promoForm.valor) || 0),
        data_inicio: promoForm.data_inicio,
        data_fim: promoForm.data_fim,
        qtd_minima: promoForm.qtd_minima ? Number(promoForm.qtd_minima) : undefined,
        artigo_ids: promoForm.artigo_ids.length > 0 ? promoForm.artigo_ids : undefined,
        ativa: promoForm.ativa
      };
      if (editingPromoId) {
        await onUpdatePromocao(editingPromoId, payload);
      } else {
        await onCreatePromocao(payload);
      }
      setPromoModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const toggleArtigoPromo = (id: string) => {
    setPromoForm(prev => ({
      ...prev,
      artigo_ids: prev.artigo_ids.includes(id)
        ? prev.artigo_ids.filter(x => x !== id)
        : [...prev.artigo_ids, id]
    }));
  };

  const today = todayIso();

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center gap-2 overflow-x-auto flex-nowrap">
          <button
            type="button"
            onClick={() => setSubView('tabelas')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
              subView === 'tabelas'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Tag className="w-3.5 h-3.5 inline-block mr-1.5 -mt-0.5" />
            Tabelas de Preços ({tabelas.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('promocoes')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
              subView === 'promocoes'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Percent className="w-3.5 h-3.5 inline-block mr-1.5 -mt-0.5" />
            Promoções ({promocoes.length})
          </button>
        </div>

        <button
          type="button"
          onClick={subView === 'tabelas' ? openNewTabela : openNewPromo}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
        >
          <Plus className="w-4 h-4" />
          {subView === 'tabelas' ? 'Nova Tabela' : 'Nova Promoção'}
        </button>
      </div>

      {/* Live Price Simulator */}
      {artigos.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
          <div className="flex flex-col lg:flex-row lg:items-end gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 lg:pb-2 whitespace-nowrap">
              <Calculator className="w-4 h-4 text-slate-500" />
              Simulador de Preço
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
              <label className="text-[11px] font-medium text-slate-600">
                Artigo
                <select
                  value={simArtigoId || artigos[0]?.id || ''}
                  onChange={e => setSimArtigoId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  {artigos.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.codigo} — {a.nome} ({fmtMzn(a.preco_venda)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[11px] font-medium text-slate-600">
                Tabela de Preços
                <select
                  value={simTabelaId}
                  onChange={e => setSimTabelaId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                >
                  <option value="">Padrão do sistema</option>
                  {tabelas.filter(t => t.ativa).map(t => (
                    <option key={t.id} value={t.id}>
                      {t.nome} ({t.desconto_global_percentual > 0 ? `-${t.desconto_global_percentual}%` : 'preços específicos'})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[11px] font-medium text-slate-600">
                Quantidade
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={simQty}
                  onChange={e => setSimQty(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 tabular-nums"
                />
              </label>
            </div>
            {simResult && (
              <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2 flex items-center gap-4 whitespace-nowrap">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Preço Final</div>
                  <div className="text-sm font-bold font-mono text-emerald-700 tabular-nums">{fmtMzn(simResult.final)}</div>
                </div>
                <div className="border-l border-slate-200 pl-3">
                  <div className="text-[10px] text-slate-500 truncate max-w-[180px]" title={simResult.origem}>
                    {simResult.origem}
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 tabular-nums">
                    {simResult.descPct > 0 ? `-${simResult.descPct}% face a ${fmtMzn(simResult.base)}` : 'Sem desconto aplicado'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TABELAS DE PREÇOS */}
      {subView === 'tabelas' ? (
        tabelas.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center">
            <Tag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">Nenhuma tabela de preços configurada</p>
            <p className="text-xs text-slate-500 mt-1">
              Crie tabelas como Grossista, Revendedor ou VIP com desconto global ou preços fixos por artigo.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {tabelas.map(t => {
              const overridesCount = t.precos_por_artigo ? Object.keys(t.precos_por_artigo).length : 0;
              return (
                <div key={t.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-slate-500">{t.codigo}</span>
                        <h4 className="text-sm font-bold text-slate-900 mt-0.5">{t.nome}</h4>
                      </div>
                      <span
                        className={`text-[11px] font-semibold ${
                          !t.ativa ? 'text-slate-400' : t.padrao ? 'text-emerald-700' : 'text-slate-600'
                        }`}
                      >
                        {!t.ativa ? 'Inativa' : t.padrao ? 'Padrão' : 'Ativa'}
                      </span>
                    </div>
                    {t.descricao && <p className="text-xs text-slate-500 mt-1.5">{t.descricao}</p>}
                    <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-slate-100">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">Desconto Global</div>
                        <div className="text-sm font-bold font-mono text-slate-800 tabular-nums">
                          {t.desconto_global_percentual}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">Exceções p/ Artigo</div>
                        <div className="text-sm font-bold font-mono text-slate-800 tabular-nums">{overridesCount}</div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 mt-4 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onUpdateTabela(t.id, { ativa: !t.ativa })}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      title={t.ativa ? 'Desativar' : 'Ativar'}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditTabela(t)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      title="Editar"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTabela(t.id)}
                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                      title="Eliminar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : /* PROMOÇÕES */ promocoes.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center">
          <Percent className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">Nenhuma promoção criada</p>
          <p className="text-xs text-slate-500 mt-1">
            Defina descontos percentuais ou em Meticais com datas de validade e quantidade mínima.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4">Campanha</th>
                  <th className="py-2.5 px-3">Desconto</th>
                  <th className="py-2.5 px-3">Validade</th>
                  <th className="py-2.5 px-3">Âmbito</th>
                  <th className="py-2.5 px-3">Qtd. Mín.</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {promocoes.map(p => {
                  const expired = p.data_fim && today > p.data_fim.slice(0, 10);
                  const upcoming = p.data_inicio && today < p.data_inicio.slice(0, 10);
                  const statusLabel = !p.ativa ? 'Pausada' : expired ? 'Expirada' : upcoming ? 'Agendada' : 'Em vigor';
                  const statusCls = !p.ativa
                    ? 'text-slate-400'
                    : expired
                    ? 'text-amber-700'
                    : upcoming
                    ? 'text-blue-700'
                    : 'text-emerald-700';

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{p.nome}</div>
                        {p.descricao && <div className="text-[11px] text-slate-500">{p.descricao}</div>}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-800 tabular-nums whitespace-nowrap">
                        {p.tipo === 'percentual' ? `-${p.valor}%` : `-${fmtMzn(p.valor)}`}
                      </td>
                      <td className="py-3 px-3 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                        <CalendarDays className="w-3 h-3 inline mr-1 text-slate-400" />
                        {p.data_inicio} → {p.data_fim}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {p.artigo_ids && p.artigo_ids.length > 0
                          ? `${p.artigo_ids.length} artigo(s)`
                          : 'Todos os artigos'}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 tabular-nums">
                        {p.qtd_minima || '—'}
                      </td>
                      <td className={`py-3 px-3 font-semibold whitespace-nowrap ${statusCls}`}>{statusLabel}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onUpdatePromocao(p.id, { ativa: !p.ativa })}
                            className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                            title={p.ativa ? 'Pausar' : 'Ativar'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditPromo(p)}
                            className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                            title="Editar"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePromocao(p.id)}
                            className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                            title="Eliminar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      {/* Modal: Tabela de Preços */}
      {tabelaModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                {editingTabelaId ? 'Editar Tabela de Preços' : 'Nova Tabela de Preços'}
              </h3>
              <button type="button" onClick={() => setTabelaModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTabela} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  Código
                  <input
                    type="text"
                    value={tabelaForm.codigo}
                    onChange={e => setTabelaForm(f => ({ ...f, codigo: e.target.value }))}
                    placeholder="TAB-GROS"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700 sm:col-span-2">
                  Nome da Tabela *
                  <input
                    type="text"
                    required
                    value={tabelaForm.nome}
                    onChange={e => setTabelaForm(f => ({ ...f, nome: e.target.value }))}
                    placeholder="Ex: Tabela Grossista, Cliente VIP..."
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  Desconto Global (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={tabelaForm.desconto_global_percentual}
                    onChange={e => setTabelaForm(f => ({ ...f, desconto_global_percentual: Number(e.target.value) || 0 }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700 sm:col-span-2">
                  Descrição
                  <input
                    type="text"
                    value={tabelaForm.descricao}
                    onChange={e => setTabelaForm(f => ({ ...f, descricao: e.target.value }))}
                    placeholder="Condições comerciais ou público-alvo"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
              </div>
              <div className="flex items-center gap-6 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tabelaForm.ativa}
                    onChange={e => setTabelaForm(f => ({ ...f, ativa: e.target.checked }))}
                  />
                  Tabela ativa
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tabelaForm.padrao}
                    onChange={e => setTabelaForm(f => ({ ...f, padrao: e.target.checked }))}
                  />
                  Definir como padrão para novos clientes
                </label>
              </div>

              {artigos.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    Preços Específicos por Artigo (opcional — deixa vazio para aplicar o desconto global)
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                    {artigos.map(a => (
                      <div key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-mono text-slate-400 mr-2">{a.codigo}</span>
                          <span className="text-slate-800 truncate">{a.nome}</span>
                          <span className="text-[11px] text-slate-400 ml-2 font-mono">Base: {fmtMzn(a.preco_venda)}</span>
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={tabelaForm.precos_por_artigo[a.id] ?? ''}
                          onChange={e =>
                            setTabelaForm(f => ({
                              ...f,
                              precos_por_artigo: { ...f.precos_por_artigo, [a.id]: e.target.value }
                            }))
                          }
                          placeholder="MT"
                          className="w-28 rounded border border-slate-200 px-2 py-1 text-right font-mono text-xs tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTabelaModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'A guardar...' : 'Guardar Tabela'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Promoção */}
      {promoModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                {editingPromoId ? 'Editar Promoção' : 'Nova Promoção'}
              </h3>
              <button type="button" onClick={() => setPromoModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePromo} className="p-5 overflow-y-auto space-y-4">
              <label className="block text-xs font-medium text-slate-700">
                Nome da Campanha *
                <input
                  type="text"
                  required
                  value={promoForm.nome}
                  onChange={e => setPromoForm(f => ({ ...f, nome: e.target.value }))}
                  placeholder="Ex: Campanha Fim de Mês"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  Tipo de Desconto
                  <select
                    value={promoForm.tipo}
                    onChange={e => setPromoForm(f => ({ ...f, tipo: e.target.value as 'percentual' | 'valor_fixo' }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
                  >
                    <option value="percentual">Percentagem (%)</option>
                    <option value="valor_fixo">Valor Fixo (MT)</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Valor ({promoForm.tipo === 'percentual' ? '%' : 'MT'}) *
                  <input
                    type="number"
                    min="0"
                    max={promoForm.tipo === 'percentual' ? 100 : undefined}
                    step="0.01"
                    required
                    value={promoForm.valor}
                    onChange={e => setPromoForm(f => ({ ...f, valor: Number(e.target.value) || 0 }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Qtd. Mínima (opc.)
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={promoForm.qtd_minima}
                    onChange={e => setPromoForm(f => ({ ...f, qtd_minima: e.target.value }))}
                    placeholder="Ex: 5"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  Data de Início *
                  <input
                    type="date"
                    required
                    value={promoForm.data_inicio}
                    onChange={e => setPromoForm(f => ({ ...f, data_inicio: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Data de Fim *
                  <input
                    type="date"
                    required
                    value={promoForm.data_fim}
                    onChange={e => setPromoForm(f => ({ ...f, data_fim: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </label>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Descrição
                <input
                  type="text"
                  value={promoForm.descricao}
                  onChange={e => setPromoForm(f => ({ ...f, descricao: e.target.value }))}
                  placeholder="Notas internas da campanha"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </label>

              {artigos.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>Artigos abrangidos ({promoForm.artigo_ids.length === 0 ? 'Todos' : `${promoForm.artigo_ids.length} selecionados`})</span>
                    {promoForm.artigo_ids.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPromoForm(f => ({ ...f, artigo_ids: [] }))}
                        className="text-slate-500 hover:text-slate-800 underline"
                      >
                        Aplicar a todos
                      </button>
                    )}
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
                    {artigos.map(a => {
                      const checked = promoForm.artigo_ids.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleArtigoPromo(a.id)}
                          className={`w-full flex items-center justify-between px-3 py-1.5 text-left text-xs ${
                            checked ? 'bg-emerald-50/70 text-emerald-900' : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <span className="truncate">
                            <span className="font-mono text-slate-400 mr-2">{a.codigo}</span>
                            {a.nome}
                          </span>
                          {checked && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={promoForm.ativa}
                  onChange={e => setPromoForm(f => ({ ...f, ativa: e.target.checked }))}
                />
                Campanha ativa
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPromoModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'A guardar...' : 'Guardar Promoção'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
