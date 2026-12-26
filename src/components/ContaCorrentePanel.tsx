import React, { useEffect, useMemo, useState } from 'react';
import { Download, Search, ArrowLeft, ReceiptText } from 'lucide-react';
import { ContaCorrenteMovimento, ContaCorrenteResumo, VendaItem } from '../types';
import { getAuthHeaders } from '../lib/authSession';
import { getContaCorrenteMovimentos, getResumoContasCorrentes } from '../db_tax';

export interface ContaCorrentePanelProps {
  vendas: VendaItem[];
  onLiquidarVenda: (venda: VendaItem) => void;
  onOpenVendaA4: (venda: VendaItem) => void;
}

const fmt = (n: number) => n.toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ContaCorrentePanel({ vendas, onLiquidarVenda, onOpenVendaA4 }: ContaCorrentePanelProps) {
  const [clientes, setClientes] = useState<ContaCorrenteResumo[]>([]);
  const [search, setSearch] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [selectedChave, setSelectedChave] = useState<string | null>(null);
  const [movimentos, setMovimentos] = useState<ContaCorrenteMovimento[]>([]);
  const [selectedResumo, setSelectedResumo] = useState<ContaCorrenteResumo | null>(null);
  const [loading, setLoading] = useState(false);

  const loadResumo = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/vendas/conta-corrente', { headers: getAuthHeaders() });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json();
        setClientes(Array.isArray(data?.clientes) ? data.clientes : getResumoContasCorrentes());
        return;
      }
    } catch {
      // fallback local synchronized store
    } finally {
      setLoading(false);
    }
    setClientes(getResumoContasCorrentes());
  };

  useEffect(() => {
    loadResumo();
  }, [vendas]);

  useEffect(() => {
    if (!selectedChave) {
      setMovimentos([]);
      setSelectedResumo(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/vendas/conta-corrente?chave=${encodeURIComponent(selectedChave)}`, {
          headers: getAuthHeaders()
        });
        if (!cancelled && res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const data = await res.json();
          setSelectedResumo(data?.resumo || null);
          setMovimentos(Array.isArray(data?.movimentos) ? data.movimentos : []);
          return;
        }
      } catch {
        // fallback local
      }
      if (!cancelled) {
        const local = getContaCorrenteMovimentos(selectedChave);
        setSelectedResumo(local.resumo);
        setMovimentos(local.movimentos);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedChave, vendas]);

  const filtrados = useMemo(() => {
    return clientes.filter(c => {
      if (onlyOpen && c.saldo_devedor <= 0.01) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return c.cliente.toLowerCase().includes(q) || (c.nuit || '').toLowerCase().includes(q);
    });
  }, [clientes, onlyOpen, search]);

  const agingTotals = useMemo(() => {
    return clientes.reduce(
      (acc, c) => ({
        totalDevedor: acc.totalDevedor + c.saldo_devedor,
        d0_30: acc.d0_30 + c.aging.d0_30,
        d31_60: acc.d31_60 + c.aging.d31_60,
        d61_90: acc.d61_90 + c.aging.d61_90,
        d90_mais: acc.d90_mais + c.aging.d90_mais
      }),
      { totalDevedor: 0, d0_30: 0, d31_60: 0, d61_90: 0, d90_mais: 0 }
    );
  }, [clientes]);

  const exportExtratoCsv = () => {
    if (!selectedResumo) return;
    let csv = '\uFEFFData;Tipo;Documento;Descrição;Débito (MT);Crédito (MT);Saldo Acumulado (MT);Estado\n';
    movimentos.forEach(m => {
      csv += `${m.data};${m.tipo_documento};"${m.numero_documento}";"${m.descricao.replace(/"/g, '""')}";${m.debito};${m.credito};${m.saldo_acumulado};${m.estado}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Extrato_${selectedResumo.cliente.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (selectedChave && selectedResumo) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedChave(null)}
              className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Voltar à lista"
            >
              <ArrowLeft size={15} />
            </button>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-950 truncate">{selectedResumo.cliente}</h3>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                NUIT {selectedResumo.nuit} · {selectedResumo.qtd_documentos_abertos} doc(s) em aberto
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={exportExtratoCsv}
            className="px-3.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download size={13} />
            <span>Exportar Extrato CSV</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          <div className="p-3 border border-slate-200 rounded-lg bg-slate-50/60">
            <span className="font-sans text-[11px] text-slate-500 block">Total Facturado</span>
            <strong className="text-slate-900 text-sm">{fmt(selectedResumo.total_facturado + selectedResumo.total_notas_debito)} MT</strong>
          </div>
          <div className="p-3 border border-slate-200 rounded-lg bg-slate-50/60">
            <span className="font-sans text-[11px] text-slate-500 block">Notas de Crédito</span>
            <strong className="text-slate-700 text-sm">{fmt(selectedResumo.total_notas_credito)} MT</strong>
          </div>
          <div className="p-3 border border-slate-200 rounded-lg bg-slate-50/60">
            <span className="font-sans text-[11px] text-slate-500 block">Total Recebido</span>
            <strong className="text-emerald-800 text-sm">{fmt(selectedResumo.total_pago)} MT</strong>
          </div>
          <div className="p-3 border border-slate-200 rounded-lg bg-white">
            <span className="font-sans text-[11px] text-slate-500 block">Saldo Devedor</span>
            <strong className={`text-sm ${selectedResumo.saldo_devedor > 0.01 ? 'text-amber-800' : 'text-emerald-800'}`}>
              {fmt(selectedResumo.saldo_devedor)} MT
            </strong>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-3">Data</th>
                <th className="py-2.5 px-3">Documento</th>
                <th className="py-2.5 px-3">Descrição</th>
                <th className="py-2.5 px-3 text-right">Débito (MT)</th>
                <th className="py-2.5 px-3 text-right">Crédito (MT)</th>
                <th className="py-2.5 px-3 text-right">Saldo (MT)</th>
                <th className="py-2.5 px-3 text-center">Acção</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movimentos.map(m => {
                const origVenda = vendas.find(v => v.id === m.doc_id);
                const canPay = origVenda && (origVenda.estado === 'Pendente' || origVenda.estado === 'Parcial') && m.tipo_documento !== 'RC' && m.tipo_documento !== 'NC';
                return (
                  <tr key={m.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">{m.data}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {m.numero_documento}
                      {m.dias_atraso && m.dias_atraso > 0 ? (
                        <span className="ml-2 font-sans text-[11px] font-normal text-amber-800">
                          · {m.dias_atraso}d
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{m.descricao}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {m.debito > 0 ? fmt(m.debito) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800">
                      {m.credito > 0 ? fmt(m.credito) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-950">
                      {fmt(m.saldo_acumulado)}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canPay && origVenda && (
                          <button
                            type="button"
                            onClick={() => onLiquidarVenda(origVenda)}
                            className="px-2 py-1 bg-emerald-800 hover:bg-emerald-900 text-white rounded text-[11px] font-semibold cursor-pointer"
                          >
                            Receber RC
                          </button>
                        )}
                        {origVenda && (
                          <button
                            type="button"
                            onClick={() => onOpenVendaA4(origVenda)}
                            className="px-2 py-1 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded text-[11px] font-semibold cursor-pointer"
                          >
                            A4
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
    );
  }

  return (
    <div className="space-y-4">
      {/* Aging Buckets */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="font-sans text-[11px] text-slate-500 block">Total por Receber</span>
          <strong className="text-lg font-bold text-slate-950">{fmt(agingTotals.totalDevedor)} MT</strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="font-sans text-[11px] text-slate-500 block">0 – 30 dias</span>
          <strong className="text-base font-semibold text-slate-900">{fmt(agingTotals.d0_30)} MT</strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="font-sans text-[11px] text-slate-500 block">31 – 60 dias</span>
          <strong className="text-base font-semibold text-amber-800">{fmt(agingTotals.d31_60)} MT</strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="font-sans text-[11px] text-slate-500 block">61 – 90 dias</span>
          <strong className="text-base font-semibold text-amber-900">{fmt(agingTotals.d61_90)} MT</strong>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="font-sans text-[11px] text-slate-500 block">Acima de 90 dias</span>
          <strong className="text-base font-semibold text-rose-700">{fmt(agingTotals.d90_mais)} MT</strong>
        </div>
      </div>

      {/* Lista de Clientes */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-950">Conta Corrente de Clientes</h3>
            <p className="text-[11px] text-slate-500">
              Posição consolidada de facturação, notas de crédito/débito e saldos em aberto
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Pesquisar cliente ou NUIT..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-blue-900"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyOpen(!onlyOpen)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                onlyOpen
                  ? 'bg-blue-900 text-white border-blue-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Só com saldo
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-3">Cliente / NUIT</th>
                <th className="py-2.5 px-3 text-right">Facturado (MT)</th>
                <th className="py-2.5 px-3 text-right">NC (MT)</th>
                <th className="py-2.5 px-3 text-right">Recebido (MT)</th>
                <th className="py-2.5 px-3 text-right">Saldo em Dívida</th>
                <th className="py-2.5 px-3 text-center">Em Aberto</th>
                <th className="py-2.5 px-3 text-center">Extrato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && clientes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    A carregar conta corrente...
                  </td>
                </tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Sem movimentos de clientes para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filtrados.map(c => (
                  <tr key={c.chave} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900">{c.cliente}</p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">NUIT {c.nuit}</p>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {fmt(c.total_facturado + c.total_notas_debito)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {c.total_notas_credito > 0 ? fmt(c.total_notas_credito) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800">
                      {fmt(c.total_pago)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                      <span className={c.saldo_devedor > 0.01 ? 'text-amber-800' : 'text-emerald-800'}>
                        {fmt(c.saldo_devedor)} MT
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-600">
                      {c.qtd_documentos_abertos}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => setSelectedChave(c.chave)}
                        className="px-2.5 py-1 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <ReceiptText size={12} />
                        <span>Ver Extrato</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
