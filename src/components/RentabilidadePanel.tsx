import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Package, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { ArtigoItem, VendaItem } from '../types';
import { isVendaFiscal } from '../db_tax';

export interface RentabilidadePanelProps {
  vendas: VendaItem[];
  artigos: ArtigoItem[];
  selectedPeriod: string;
}

const fmtMzn = (val: number) =>
  `${(Number(val) || 0).toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;

export default function RentabilidadePanel({ vendas, artigos, selectedPeriod }: RentabilidadePanelProps) {
  const [view, setView] = useState<'produtos' | 'vendedores'>('produtos');
  const [taxaComissao, setTaxaComissao] = useState<number>(3);

  const report = useMemo(() => {
    const round2 = (n: number) => Number((Number(n) || 0).toFixed(2));
    const artMap = new Map<string, ArtigoItem>();
    artigos.forEach(a => artMap.set(a.id, a));

    const prodMap = new Map<
      string,
      { id: string; codigo: string; nome: string; tipo: string; unidades: number; receita: number; custo: number }
    >();
    const vendMap = new Map<
      string,
      { vendedor: string; docs: number; unidades: number; receita: number; custo: number; comissao: number }
    >();

    let totalReceita = 0;
    let totalCusto = 0;
    let totalComissoes = 0;
    let totalDocs = 0;

    for (const v of vendas) {
      if (v.estado === 'Anulado') continue;
      if (!isVendaFiscal(v)) continue;
      if (selectedPeriod !== 'todos' && v.periodo !== selectedPeriod) continue;

      const isNC = (v.tipo_documento || 'FT') === 'NC';
      const sinal = isNC ? -1 : 1;
      if (!isNC) totalDocs += 1;

      const seller = (v.vendedor || 'Sem Vendedor').trim() || 'Sem Vendedor';
      const rate =
        typeof v.comissao_percentual === 'number' && Number.isFinite(v.comissao_percentual)
          ? v.comissao_percentual
          : Math.max(0, Number(taxaComissao) || 0);

      if (!vendMap.has(seller)) {
        vendMap.set(seller, { vendedor: seller, docs: 0, unidades: 0, receita: 0, custo: 0, comissao: 0 });
      }
      const sRow = vendMap.get(seller)!;
      if (!isNC) sRow.docs += 1;

      let docReceita = 0;
      let docCusto = 0;
      let docUnits = 0;

      if (Array.isArray(v.linhas) && v.linhas.length > 0) {
        for (const l of v.linhas) {
          const qty = Number(l.quantidade) || 0;
          const art = l.artigo_id ? artMap.get(l.artigo_id) : undefined;
          const rec = round2((Number(l.subtotal_base) || qty * (Number(l.preco_unitario) || 0)) * sinal);
          const cus = round2((art ? Number(art.preco_compra) || 0 : 0) * qty * sinal);
          docReceita = round2(docReceita + rec);
          docCusto = round2(docCusto + cus);
          docUnits += qty * sinal;

          const key = l.artigo_id || `custom::${(l.descricao || 'Diversos').trim().toLowerCase()}`;
          if (!prodMap.has(key)) {
            prodMap.set(key, {
              id: key,
              codigo: art?.codigo || l.codigo || 'DIV',
              nome: art?.nome || l.descricao || 'Artigo / Serviço',
              tipo: art?.tipo || 'Produto',
              unidades: 0,
              receita: 0,
              custo: 0
            });
          }
          const p = prodMap.get(key)!;
          p.unidades = Number((p.unidades + qty * sinal).toFixed(3));
          p.receita = round2(p.receita + rec);
          p.custo = round2(p.custo + cus);
        }
      } else {
        const qty = Number(v.quantidade) || 1;
        const art = v.artigo_id ? artMap.get(v.artigo_id) : undefined;
        const rec = round2((Number(v.valor_base) || 0) * sinal);
        const cus = round2((art ? Number(art.preco_compra) || 0 : 0) * qty * sinal);
        docReceita = rec;
        docCusto = cus;
        docUnits = qty * sinal;

        const key = v.artigo_id || `custom::${(v.descricao || 'Diversos').trim().toLowerCase()}`;
        if (!prodMap.has(key)) {
          prodMap.set(key, {
            id: key,
            codigo: art?.codigo || 'DIV',
            nome: art?.nome || v.descricao || 'Artigo / Serviço',
            tipo: art?.tipo || 'Produto',
            unidades: 0,
            receita: 0,
            custo: 0
          });
        }
        const p = prodMap.get(key)!;
        p.unidades = Number((p.unidades + qty * sinal).toFixed(3));
        p.receita = round2(p.receita + rec);
        p.custo = round2(p.custo + cus);
      }

      totalReceita = round2(totalReceita + docReceita);
      totalCusto = round2(totalCusto + docCusto);
      sRow.unidades = Number((sRow.unidades + docUnits).toFixed(3));
      sRow.receita = round2(sRow.receita + docReceita);
      sRow.custo = round2(sRow.custo + docCusto);
      sRow.comissao = round2(sRow.comissao + docReceita * (rate / 100));
    }

    const porProduto = Array.from(prodMap.values())
      .map(p => {
        const margem = round2(p.receita - p.custo);
        const margemPct = p.receita > 0 ? round2((margem / p.receita) * 100) : 0;
        return { ...p, margem, margemPct };
      })
      .sort((a, b) => b.margem - a.margem);

    const porVendedor = Array.from(vendMap.values())
      .map(s => {
        const margem = round2(s.receita - s.custo);
        const margemPct = s.receita > 0 ? round2((margem / s.receita) * 100) : 0;
        const comissaoFinal = round2(Math.max(0, s.comissao));
        totalComissoes = round2(totalComissoes + comissaoFinal);
        return { ...s, margem, margemPct, comissao: comissaoFinal };
      })
      .sort((a, b) => b.receita - a.receita);

    const margemTotal = round2(totalReceita - totalCusto);
    const margemTotalPct = totalReceita > 0 ? round2((margemTotal / totalReceita) * 100) : 0;

    return {
      totalReceita,
      totalCusto,
      margemTotal,
      margemTotalPct,
      totalComissoes,
      totalDocs,
      porProduto,
      porVendedor
    };
  }, [vendas, artigos, selectedPeriod, taxaComissao]);

  const chartData = useMemo(() => {
    if (view === 'produtos') {
      return report.porProduto.slice(0, 8).map(p => ({
        nome: p.nome.length > 16 ? `${p.nome.slice(0, 15)}…` : p.nome,
        Receita: p.receita,
        Margem: p.margem
      }));
    }
    return report.porVendedor.slice(0, 8).map(s => ({
      nome: s.vendedor.length > 16 ? `${s.vendedor.slice(0, 15)}…` : s.vendedor,
      Receita: s.receita,
      Margem: s.margem
    }));
  }, [view, report]);

  const handleExportCsv = () => {
    const header =
      view === 'produtos'
        ? ['Codigo', 'Artigo', 'Tipo', 'Unidades', 'Receita Liquida (MT)', 'Custo Total (MT)', 'Margem Bruta (MT)', 'Margem (%)']
        : ['Vendedor', 'Documentos', 'Unidades', 'Receita Liquida (MT)', 'Custo Total (MT)', 'Margem Bruta (MT)', 'Margem (%)', 'Comissao (MT)'];
    const rows =
      view === 'produtos'
        ? report.porProduto.map(p => [p.codigo, `"${p.nome.replace(/"/g, '""')}"`, p.tipo, p.unidades, p.receita, p.custo, p.margem, p.margemPct])
        : report.porVendedor.map(s => [`"${s.vendedor.replace(/"/g, '""')}"`, s.docs, s.unidades, s.receita, s.custo, s.margem, s.margemPct, s.comissao]);
    const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rentabilidade_${view}_${selectedPeriod.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Receita Líquida (s/ IVA)</div>
          <div className="text-lg font-bold font-mono text-slate-900 tabular-nums mt-0.5">{fmtMzn(report.totalReceita)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">{report.totalDocs} documento(s) fiscal(is)</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Custo das Mercadorias</div>
          <div className="text-lg font-bold font-mono text-slate-900 tabular-nums mt-0.5">{fmtMzn(report.totalCusto)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Baseado no preço de compra</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Margem Bruta</div>
          <div className="text-lg font-bold font-mono text-emerald-700 tabular-nums mt-0.5">{fmtMzn(report.margemTotal)}</div>
          <div className="text-[10px] font-mono text-emerald-700 mt-0.5 tabular-nums">{report.margemTotalPct}% sobre receita</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Comissões Estimadas</div>
          <div className="text-lg font-bold font-mono text-slate-900 tabular-nums mt-0.5">{fmtMzn(report.totalComissoes)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Taxa base: {taxaComissao}%</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto flex-nowrap">
          <button
            type="button"
            onClick={() => setView('produtos')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
              view === 'produtos'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Package className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
            Por Produto ({report.porProduto.length})
          </button>
          <button
            type="button"
            onClick={() => setView('vendedores')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
              view === 'vendedores'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Users className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
            Por Vendedor ({report.porVendedor.length})
          </button>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap">
            Comissão padrão (%)
            <input
              type="number"
              min="0"
              max="50"
              step="0.5"
              value={taxaComissao}
              onChange={e => setTaxaComissao(Math.min(50, Math.max(0, Number(e.target.value) || 0)))}
              className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono text-right tabular-nums"
            />
          </label>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Chart */}
      {chartData.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-3">
            <BarChart3 className="w-4 h-4 text-slate-500" />
            {view === 'produtos' ? 'Top Produtos — Receita vs. Margem Bruta (MT)' : 'Desempenho por Vendedor — Receita vs. Margem (MT)'}
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="nome" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value: any) => fmtMzn(Number(value) || 0)}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Bar dataKey="Receita" fill="#0f172a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Margem" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Table */}
      {(view === 'produtos' ? report.porProduto.length : report.porVendedor.length) === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center">
          <BarChart3 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">Sem vendas fiscais no período selecionado</p>
          <p className="text-xs text-slate-500 mt-1">
            Emita Facturas (FT/FR/VD) para analisar margens por artigo e comissões por vendedor.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            {view === 'produtos' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Artigo</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3 text-right">Qtd.</th>
                    <th className="py-2.5 px-3 text-right">Receita Líq.</th>
                    <th className="py-2.5 px-3 text-right">Custo Total</th>
                    <th className="py-2.5 px-3 text-right">Margem Bruta</th>
                    <th className="py-2.5 px-4 text-right">Margem %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.porProduto.map(p => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{p.nome}</div>
                        <div className="text-[11px] font-mono text-slate-400">{p.codigo}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-500">{p.tipo}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{p.unidades}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">{fmtMzn(p.receita)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">{fmtMzn(p.custo)}</td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-bold tabular-nums ${
                          p.margem >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {fmtMzn(p.margem)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                          p.margemPct >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {p.margemPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Vendedor</th>
                    <th className="py-2.5 px-3 text-right">Docs</th>
                    <th className="py-2.5 px-3 text-right">Unidades</th>
                    <th className="py-2.5 px-3 text-right">Receita Líq.</th>
                    <th className="py-2.5 px-3 text-right">Custo Total</th>
                    <th className="py-2.5 px-3 text-right">Margem Bruta</th>
                    <th className="py-2.5 px-3 text-right">Margem %</th>
                    <th className="py-2.5 px-4 text-right">Comissão</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.porVendedor.map(s => (
                    <tr key={s.vendedor} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{s.vendedor}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{s.docs}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{s.unidades}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">{fmtMzn(s.receita)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">{fmtMzn(s.custo)}</td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-bold tabular-nums ${
                          s.margem >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {fmtMzn(s.margem)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{s.margemPct}%</td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                        {fmtMzn(s.comissao)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
