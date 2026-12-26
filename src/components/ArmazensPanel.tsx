import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  Plus,
  Trash2,
  Warehouse,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  SlidersHorizontal
} from 'lucide-react';
import { ArmazemItem, ArtigoItem, MovimentoStockItem, TipoMovimentoStock } from '../types';
import { getStockNoArmazem } from '../db_tax';

export interface ArmazensPanelProps {
  armazens: ArmazemItem[];
  artigos: ArtigoItem[];
  movimentos: MovimentoStockItem[];
  onCreateArmazem: (payload: {
    codigo?: string;
    nome: string;
    localizacao?: string;
    responsavel?: string;
    padrao?: boolean;
  }) => Promise<void>;
  onDeleteArmazem: (id: string) => Promise<void>;
  onRegistarMovimento: (payload: {
    tipo: TipoMovimentoStock;
    artigo_id: string;
    quantidade: number;
    armazem_origem_id?: string;
    armazem_destino_id?: string;
    motivo: string;
  }) => Promise<void>;
}

export default function ArmazensPanel({
  armazens,
  artigos,
  movimentos,
  onCreateArmazem,
  onDeleteArmazem,
  onRegistarMovimento
}: ArmazensPanelProps) {
  const produtos = useMemo(() => artigos.filter((a) => a.tipo === 'Produto'), [artigos]);
  const [showNewArmModal, setShowNewArmModal] = useState(false);
  const [armForm, setArmForm] = useState({ codigo: '', nome: '', localizacao: '', responsavel: '', padrao: false });

  const [movModal, setMovModal] = useState<{ open: boolean; tipo: TipoMovimentoStock }>({
    open: false,
    tipo: 'Transferencia'
  });
  const [movForm, setMovForm] = useState({
    artigo_id: '',
    armazem_origem_id: '',
    armazem_destino_id: '',
    quantidade: 1,
    motivo: ''
  });
  const [filtroTipo, setFiltroTipo] = useState<'Todos' | TipoMovimentoStock>('Todos');
  const [filtroArmazem, setFiltroArmazem] = useState<string>('Todos');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openMovModal = (tipo: TipoMovimentoStock) => {
    setErrorMsg('');
    const padraoId = armazens.find((a) => a.padrao)?.id || armazens[0]?.id || '';
    const outroId = armazens.find((a) => a.id !== padraoId)?.id || '';
    setMovForm({
      artigo_id: produtos[0]?.id || '',
      armazem_origem_id: padraoId,
      armazem_destino_id: tipo === 'Transferencia' ? outroId : padraoId,
      quantidade: 1,
      motivo: ''
    });
    setMovModal({ open: true, tipo });
  };

  const movimentosFiltrados = useMemo(() => {
    return movimentos.filter((m) => {
      if (filtroTipo !== 'Todos' && m.tipo !== filtroTipo) return false;
      if (
        filtroArmazem !== 'Todos' &&
        m.armazem_origem_id !== filtroArmazem &&
        m.armazem_destino_id !== filtroArmazem
      ) {
        return false;
      }
      return true;
    });
  }, [movimentos, filtroTipo, filtroArmazem]);

  const handleExportCsv = () => {
    const header = ['Data', 'Tipo', 'Código', 'Artigo', 'Origem', 'Destino', 'Quantidade', 'Saldo Após', 'Doc/Ref', 'Motivo'];
    const rows = movimentosFiltrados.map((m) => [
      m.data,
      m.tipo,
      m.artigo_codigo,
      `"${(m.artigo_nome || '').replace(/"/g, '""')}"`,
      `"${(m.armazem_origem_nome || '').replace(/"/g, '""')}"`,
      `"${(m.armazem_destino_nome || '').replace(/"/g, '""')}"`,
      String(m.quantidade),
      String(m.saldo_apos),
      m.documento_ref || '',
      `"${(m.motivo || '').replace(/"/g, '""')}"`
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `movimentos_stock_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Ações rápidas */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openMovModal('Entrada')}
            disabled={produtos.length === 0}
            className="px-3.5 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowDownLeft size={14} />
            <span>Entrada</span>
          </button>
          <button
            type="button"
            onClick={() => openMovModal('Transferencia')}
            disabled={produtos.length === 0 || armazens.length < 2}
            className="px-3.5 py-2 bg-blue-900 hover:bg-blue-950 disabled:opacity-40 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeftRight size={14} />
            <span>Transferir Stock</span>
          </button>
          <button
            type="button"
            onClick={() => openMovModal('Saida')}
            disabled={produtos.length === 0}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 disabled:opacity-40 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowUpRight size={14} />
            <span>Saída / Quebra</span>
          </button>
          <button
            type="button"
            onClick={() => openMovModal('Ajuste')}
            disabled={produtos.length === 0}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 disabled:opacity-40 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal size={14} />
            <span>Ajuste / Inventário</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg('');
            setShowNewArmModal(true);
          }}
          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={14} />
          <span>Novo Armazém / Loja</span>
        </button>
      </div>

      {/* Lista de Armazéns */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {armazens.map((arm) => {
          const totalUnidades = produtos.reduce((s, p) => s + getStockNoArmazem(p, arm.id), 0);
          const valorCusto = produtos.reduce(
            (s, p) => s + getStockNoArmazem(p, arm.id) * (Number(p.preco_compra) || 0),
            0
          );
          const skusComStock = produtos.filter((p) => getStockNoArmazem(p, arm.id) > 0).length;
          return (
            <div key={arm.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Warehouse size={16} className="text-slate-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-950 truncate">{arm.nome}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {arm.codigo}
                      {arm.padrao ? ' · Padrão' : ''}
                    </div>
                  </div>
                </div>
                {!arm.padrao && (
                  <button
                    type="button"
                    onClick={() => onDeleteArmazem(arm.id)}
                    title="Eliminar armazém vazio"
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              {arm.localizacao && <p className="text-[11px] text-slate-500">{arm.localizacao}</p>}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                <div>
                  <span className="text-slate-500 block">SKUs</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{skusComStock}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Unidades</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{totalUnidades}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block">Custo</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {valorCusto.toLocaleString('pt-MZ', { maximumFractionDigits: 0 })} MT
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Matriz de Stock por Armazém */}
      {produtos.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-950">Mapa de Stock por Armazém</h4>
            <span className="text-[11px] text-slate-500">{produtos.length} produtos</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Artigo</th>
                  {armazens.map((a) => (
                    <th key={a.id} className="text-right px-4 py-2.5 font-medium whitespace-nowrap">
                      {a.codigo}
                    </th>
                  ))}
                  <th className="text-right px-4 py-2.5 font-semibold text-slate-900">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {produtos.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2">
                      <div className="font-medium text-slate-900">{p.nome}</div>
                      <div className="text-[10.5px] font-mono text-slate-400">{p.codigo}</div>
                    </td>
                    {armazens.map((a) => {
                      const q = getStockNoArmazem(p, a.id);
                      return (
                        <td key={a.id} className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                          {q}
                        </td>
                      );
                    })}
                    <td
                      className={`px-4 py-2 text-right font-mono font-semibold tabular-nums ${
                        p.stock_atual <= (p.stock_minimo || 0) ? 'text-rose-700' : 'text-slate-950'
                      }`}
                    >
                      {p.stock_atual} {p.unidade}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Histórico de Movimentos */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-950">
            Histórico de Movimentos de Stock ({movimentosFiltrados.length})
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filtroArmazem}
              onChange={(e) => setFiltroArmazem(e.target.value)}
              className="px-2.5 py-1 border border-slate-300 rounded-md text-[11px] bg-white"
            >
              <option value="Todos">Todos os Armazéns</option>
              {armazens.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </select>
            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value as any)}
              className="px-2.5 py-1 border border-slate-300 rounded-md text-[11px] bg-white"
            >
              <option value="Todos">Todos os Tipos</option>
              {(['Entrada', 'Saida', 'Transferencia', 'Ajuste', 'Venda', 'Anulacao'] as TipoMovimentoStock[]).map(
                (t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                )
              )}
            </select>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-2.5 py-1 bg-white hover:bg-slate-50 border border-slate-300 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Download size={12} />
              <span>CSV</span>
            </button>
          </div>
        </div>
        {movimentosFiltrados.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Sem movimentos de stock registados ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Data</th>
                  <th className="text-left px-4 py-2 font-medium">Tipo</th>
                  <th className="text-left px-4 py-2 font-medium">Artigo</th>
                  <th className="text-left px-4 py-2 font-medium">Origem / Destino</th>
                  <th className="text-right px-4 py-2 font-medium">Qtd</th>
                  <th className="text-right px-4 py-2 font-medium">Saldo Após</th>
                  <th className="text-left px-4 py-2 font-medium">Motivo / Doc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movimentosFiltrados.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">{m.data}</td>
                    <td className="px-4 py-2 font-medium text-slate-900 whitespace-nowrap">{m.tipo}</td>
                    <td className="px-4 py-2">
                      <span className="font-medium text-slate-900">{m.artigo_nome}</span>
                      <span className="block text-[10px] font-mono text-slate-400">{m.artigo_codigo}</span>
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {m.tipo === 'Transferencia'
                        ? `${m.armazem_origem_nome || '-'} → ${m.armazem_destino_nome || '-'}`
                        : m.armazem_destino_nome || m.armazem_origem_nome || '-'}
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums">{m.quantidade}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">{m.saldo_apos}</td>
                    <td className="px-4 py-2 text-slate-600 max-w-xs truncate">{m.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Novo Armazém */}
      {showNewArmModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="text-sm font-semibold text-slate-950">Novo Armazém / Loja</h4>
              <button type="button" onClick={() => setShowNewArmModal(false)} className="text-slate-400 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            {errorMsg && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2 rounded">{errorMsg}</div>}
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Código</label>
                  <input
                    type="text"
                    placeholder="ARM-02"
                    value={armForm.codigo}
                    onChange={(e) => setArmForm({ ...armForm, codigo: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Nome *</label>
                  <input
                    type="text"
                    placeholder="Loja Matola"
                    value={armForm.nome}
                    onChange={(e) => setArmForm({ ...armForm, nome: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Localização</label>
                <input
                  type="text"
                  placeholder="Av. União Africana, Matola"
                  value={armForm.localizacao}
                  onChange={(e) => setArmForm({ ...armForm, localizacao: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Responsável</label>
                <input
                  type="text"
                  value={armForm.responsavel}
                  onChange={(e) => setArmForm({ ...armForm, responsavel: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={armForm.padrao}
                  onChange={(e) => setArmForm({ ...armForm, padrao: e.target.checked })}
                />
                <span>Definir como armazém padrão</span>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewArmModal(false)}
                className="px-3.5 py-2 bg-slate-100 rounded-lg text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  if (!armForm.nome.trim()) {
                    setErrorMsg('Indique o nome do armazém.');
                    return;
                  }
                  setSubmitting(true);
                  try {
                    await onCreateArmazem(armForm);
                    setArmForm({ codigo: '', nome: '', localizacao: '', responsavel: '', padrao: false });
                    setShowNewArmModal(false);
                  } catch (err: any) {
                    setErrorMsg(err?.message || 'Erro ao criar armazém.');
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Guardar Armazém
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Movimento de Stock */}
      {movModal.open && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="text-sm font-semibold text-slate-950">
                Movimento de Stock · {movModal.tipo}
              </h4>
              <button
                type="button"
                onClick={() => setMovModal({ ...movModal, open: false })}
                className="text-slate-400 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            {errorMsg && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2 rounded">{errorMsg}</div>}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Produto *</label>
                <select
                  value={movForm.artigo_id}
                  onChange={(e) => setMovForm({ ...movForm, artigo_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.codigo} — {p.nome} (Total: {p.stock_atual} {p.unidade})
                    </option>
                  ))}
                </select>
              </div>
              {movModal.tipo === 'Transferencia' ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Origem *</label>
                    <select
                      value={movForm.armazem_origem_id}
                      onChange={(e) => setMovForm({ ...movForm, armazem_origem_id: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {armazens.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Destino *</label>
                    <select
                      value={movForm.armazem_destino_id}
                      onChange={(e) => setMovForm({ ...movForm, armazem_destino_id: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      {armazens.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Armazém *</label>
                  <select
                    value={movForm.armazem_destino_id}
                    onChange={(e) =>
                      setMovForm({
                        ...movForm,
                        armazem_origem_id: e.target.value,
                        armazem_destino_id: e.target.value
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {armazens.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {movModal.tipo === 'Ajuste' ? 'Nova Quantidade Contada *' : 'Quantidade *'}
                </label>
                <input
                  type="number"
                  min={movModal.tipo === 'Ajuste' ? '0' : '0.01'}
                  step="0.01"
                  value={movForm.quantidade}
                  onChange={(e) => setMovForm({ ...movForm, quantidade: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Motivo *</label>
                <input
                  type="text"
                  placeholder="Ex: Reposição de loja, inventário mensal, quebra..."
                  value={movForm.motivo}
                  onChange={(e) => setMovForm({ ...movForm, motivo: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMovModal({ ...movModal, open: false })}
                className="px-3.5 py-2 bg-slate-100 rounded-lg text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  setErrorMsg('');
                  setSubmitting(true);
                  try {
                    await onRegistarMovimento({
                      tipo: movModal.tipo,
                      artigo_id: movForm.artigo_id,
                      quantidade: movForm.quantidade,
                      armazem_origem_id: movForm.armazem_origem_id || undefined,
                      armazem_destino_id: movForm.armazem_destino_id || undefined,
                      motivo: movForm.motivo.trim() || movModal.tipo
                    });
                    setMovModal({ ...movModal, open: false });
                  } catch (err: any) {
                    setErrorMsg(err?.message || 'Erro ao registar movimento.');
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Confirmar Movimento
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
