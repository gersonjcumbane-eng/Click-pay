import React, { useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Trash2,
  Warehouse,
  LockOpen,
  Lock,
  CheckCircle2,
  X
} from 'lucide-react';
import {
  ArmazemItem,
  ArtigoItem,
  MetodoPagamentoComercial,
  PromocaoItem,
  SessaoPosItem,
  TabelaPrecoItem,
  TerceiroItem,
  VendaItem
} from '../types';
import { getProximoNumeroDocumento, getStockNoArmazem, normalizarLinhasVenda } from '../db_tax';

export interface PosBalcaoPanelProps {
  artigos: ArtigoItem[];
  terceiros: TerceiroItem[];
  armazens: ArmazemItem[];
  tabelasPreco?: TabelaPrecoItem[];
  promocoes?: PromocaoItem[];
  sessaoAtiva: SessaoPosItem | null;
  isRegimeIspc: boolean;
  defaultTaxRate: number;
  selectedPeriod: string;
  onEmitPosSale: (payload: any) => Promise<VendaItem | null>;
  onAbrirSessao: (payload: { armazem_id: string; operador: string; fundo_maneio: number }) => Promise<void>;
  onFecharSessao: (sessaoId: string, payload: { valor_contado: number; observacoes?: string }) => Promise<SessaoPosItem | null>;
  onPrintThermal: (venda: VendaItem, armazemNome?: string) => void;
  onPrintFechoZ: (sessao: SessaoPosItem) => void;
}

interface CartLine {
  artigo: ArtigoItem;
  quantidade: number;
  preco_unitario: number;
  desconto_percentual: number;
}

const METHODS: Array<{ value: MetodoPagamentoComercial; label: string }> = [
  { value: 'Caixa', label: 'Numerário' },
  { value: 'M-Pesa', label: 'M-Pesa' },
  { value: 'E-Mola', label: 'e-Mola' },
  { value: 'TPA', label: 'TPA' },
  { value: 'Transferencia_Bancaria', label: 'Transf.' }
];

const CASH_PRESETS = [500, 1000, 2000, 5000];

export default function PosBalcaoPanel({
  artigos,
  terceiros,
  armazens,
  tabelasPreco = [],
  promocoes = [],
  sessaoAtiva,
  isRegimeIspc,
  defaultTaxRate,
  selectedPeriod,
  onEmitPosSale,
  onAbrirSessao,
  onFecharSessao,
  onPrintThermal,
  onPrintFechoZ
}: PosBalcaoPanelProps) {
  const defaultArmazemId =
    sessaoAtiva?.armazem_id || armazens.find((a) => a.padrao)?.id || armazens[0]?.id || 'arm_principal';
  const [armazemId, setArmazemId] = useState<string>(defaultArmazemId);
  const [search, setSearch] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState<'Todos' | 'Produto' | 'Servico'>('Todos');
  const [docTipo, setDocTipo] = useState<'FR' | 'VD' | 'FT'>('FR');
  const [clienteId, setClienteId] = useState<string>('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [splitPayments, setSplitPayments] = useState<
    Array<{ id: string; metodo: MetodoPagamentoComercial; valor: number; referencia: string }>
  >([]);
  const [metodoPrincipal, setMetodoPrincipal] = useState<MetodoPagamentoComercial>('Caixa');
  const [valorEntregue, setValorEntregue] = useState<string>('');
  const [referencia, setReferencia] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Abrir / Fechar Turno POS
  const [showAbrirModal, setShowAbrirModal] = useState(false);
  const [operadorInput, setOperadorInput] = useState('Operador Balcão');
  const [fundoInput, setFundoInput] = useState('0');
  const [showFecharModal, setShowFecharModal] = useState(false);
  const [contadoInput, setContadoInput] = useState('');
  const [obsFecho, setObsFecho] = useState('');

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const armazemAtual = useMemo(
    () => armazens.find((a) => a.id === (sessaoAtiva?.armazem_id || armazemId)) || armazens[0],
    [armazens, armazemId, sessaoAtiva]
  );

  const clientes = useMemo(
    () => terceiros.filter((t) => t.tipo === 'Cliente' || t.tipo === 'Ambos'),
    [terceiros]
  );

  const filteredArtigos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return artigos.filter((a) => {
      if (a.ativo === false) return false;
      if (tipoFiltro !== 'Todos' && a.tipo !== tipoFiltro) return false;
      if (!q) return true;
      return (
        a.nome.toLowerCase().includes(q) ||
        a.codigo.toLowerCase().includes(q) ||
        (a.codigo_barras || '').toLowerCase().includes(q)
      );
    });
  }, [artigos, search, tipoFiltro]);

  const totals = useMemo(() => {
    const norm = normalizarLinhasVenda(
      cart.map((l) => ({
        artigo_id: l.artigo.id,
        codigo: l.artigo.codigo,
        descricao: l.artigo.nome,
        unidade: l.artigo.unidade,
        quantidade: l.quantidade,
        preco_unitario: l.preco_unitario,
        desconto_percentual: l.desconto_percentual,
        taxa_iva: isRegimeIspc ? 0 : l.artigo.taxa_iva ?? defaultTaxRate,
        categoria: l.artigo.tipo === 'Produto' ? 'Produtos' : 'Servicos'
      }))
    );
    return norm;
  }, [cart, isRegimeIspc, defaultTaxRate]);

  const totalSplit = useMemo(
    () => Number(splitPayments.reduce((s, p) => s + (Number(p.valor) || 0), 0).toFixed(2)),
    [splitPayments]
  );

  const troco = useMemo(() => {
    if (docTipo === 'FT') return 0;
    if (splitPayments.length > 0) return 0;
    if (metodoPrincipal !== 'Caixa') return 0;
    const ent = parseFloat(valorEntregue);
    if (!Number.isFinite(ent) || ent <= 0) return 0;
    return Number(Math.max(0, ent - totals.total_com_iva).toFixed(2));
  }, [docTipo, splitPayments, metodoPrincipal, valorEntregue, totals.total_com_iva]);

  const resolvePosDiscount = (art: ArtigoItem, qty: number): number => {
    const base = Number(art.preco_venda) || 0;
    if (base <= 0) return 0;
    const cli = clientes.find((c) => c.id === clienteId);
    const tabela =
      (cli?.tabela_preco_id ? tabelasPreco.find((t) => t.id === cli.tabela_preco_id && t.ativa) : undefined) ||
      tabelasPreco.find((t) => t.padrao && t.ativa);

    let afterTable = base;
    if (tabela) {
      const override = tabela.precos_por_artigo?.[art.id];
      if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
        afterTable = override;
      } else if (tabela.desconto_global_percentual > 0) {
        afterTable = Number((base * (1 - tabela.desconto_global_percentual / 100)).toFixed(2));
      }
    }

    const today = new Date().toISOString().split('T')[0];
    let best = afterTable;
    for (const p of promocoes) {
      if (!p.ativa) continue;
      if (p.data_inicio && today < p.data_inicio.slice(0, 10)) continue;
      if (p.data_fim && today > p.data_fim.slice(0, 10)) continue;
      if (p.artigo_ids && p.artigo_ids.length > 0 && !p.artigo_ids.includes(art.id)) continue;
      if (p.qtd_minima && qty < p.qtd_minima) continue;
      const candidate =
        p.tipo === 'valor_fixo'
          ? Math.max(0, Number((afterTable - p.valor).toFixed(2)))
          : Math.max(0, Number((afterTable * (1 - Math.min(100, p.valor) / 100)).toFixed(2)));
      if (candidate < best) best = candidate;
    }

    return best < base ? Number((((base - best) / base) * 100).toFixed(2)) : 0;
  };

  const addToCart = (art: ArtigoItem) => {
    setFeedback(null);
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.artigo.id === art.id);
      if (idx >= 0) {
        const nextQty = prev[idx].quantidade + 1;
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantidade: nextQty,
          desconto_percentual: resolvePosDiscount(art, nextQty)
        };
        return next;
      }
      return [
        ...prev,
        {
          artigo: art,
          quantidade: 1,
          preco_unitario: Number(art.preco_venda) || 0,
          desconto_percentual: resolvePosDiscount(art, 1)
        }
      ];
    });
  };

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = artigos.find(
      (a) =>
        a.ativo !== false &&
        ((a.codigo_barras || '').toLowerCase() === q || a.codigo.toLowerCase() === q)
    );
    const target = exact || (filteredArtigos.length === 1 ? filteredArtigos[0] : null);
    if (target) {
      addToCart(target);
      setSearch('');
    }
  };

  const updateCartQty = (artId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.artigo.id === artId ? { ...l, quantidade: Math.max(0, l.quantidade + delta) } : l))
        .filter((l) => l.quantidade > 0)
    );
  };

  const handleAddSplit = () => {
    const rest = Math.max(0, Number((totals.total_com_iva - totalSplit).toFixed(2)));
    setSplitPayments((prev) => [
      ...prev,
      {
        id: `sp_${Date.now()}_${prev.length}`,
        metodo: prev.length === 0 ? 'Caixa' : 'M-Pesa',
        valor: rest,
        referencia: ''
      }
    ]);
  };

  const handleFinalize = async () => {
    if (cart.length === 0) return;
    if (docTipo !== 'FT' && splitPayments.length > 0 && Math.abs(totalSplit - totals.total_com_iva) > 0.05) {
      setFeedback({
        type: 'err',
        text: `Soma dos pagamentos (${totalSplit.toFixed(2)} MT) difere do total (${totals.total_com_iva.toFixed(2)} MT).`
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const cli = clientes.find((c) => c.id === clienteId);
      const today = new Date().toISOString().split('T')[0];
      const numDoc = getProximoNumeroDocumento(docTipo, 'venda');
      const entNum = parseFloat(valorEntregue);

      const pagamentosPayload =
        docTipo === 'FT'
          ? []
          : splitPayments.length > 0
          ? splitPayments
              .filter((p) => Number(p.valor) > 0)
              .map((p) => ({
                valor: Number(p.valor),
                metodo: p.metodo,
                referencia: p.referencia || undefined,
                data: today
              }))
          : [
              {
                valor: totals.total_com_iva,
                metodo: metodoPrincipal,
                referencia: referencia.trim() || undefined,
                data: today
              }
            ];

      const payload = {
        tipo_documento: docTipo,
        numero_factura: numDoc,
        cliente: cli?.nome || 'Consumidor Final',
        nuit_cliente: cli?.nuit || '',
        terceiro_id: cli?.id,
        data: today,
        periodo: selectedPeriod,
        descricao:
          cart.length === 1
            ? cart[0].artigo.nome
            : `${cart[0].artigo.nome} (+${cart.length - 1} itens)`,
        categoria: cart.some((c) => c.artigo.tipo === 'Produto') ? 'Produtos' : 'Servicos',
        valor_base: totals.valor_base,
        valor_desconto: totals.valor_desconto,
        taxa_iva: totals.taxa_iva_efetiva,
        valor_iva: totals.valor_iva,
        total_com_iva: totals.total_com_iva,
        linhas: totals.linhas,
        estado: docTipo === 'FT' ? 'Pendente' : 'Cobrado',
        metodo_recebimento:
          splitPayments.length > 0 ? splitPayments[0].metodo : metodoPrincipal,
        referencia_pagamento: referencia.trim() || undefined,
        pagamentos: pagamentosPayload,
        armazem_id: armazemAtual?.id,
        pos_sessao_id: sessaoAtiva?.id,
        vendedor: sessaoAtiva?.operador || undefined,
        tabela_preco_id:
          cli?.tabela_preco_id || tabelasPreco.find((t) => t.padrao && t.ativa)?.id || undefined,
        valor_entregue:
          docTipo !== 'FT' && metodoPrincipal === 'Caixa' && splitPayments.length === 0 && Number.isFinite(entNum) && entNum > 0
            ? entNum
            : undefined,
        troco: troco > 0 ? troco : undefined
      };

      const emitted = await onEmitPosSale(payload);
      if (emitted) {
        setCart([]);
        setSplitPayments([]);
        setValorEntregue('');
        setReferencia('');
        setFeedback({ type: 'ok', text: `Emitido ${emitted.numero_factura} (${emitted.total_com_iva.toFixed(2)} MT)` });
        onPrintThermal(emitted, armazemAtual?.nome);
        searchInputRef.current?.focus();
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao concluir venda no POS.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra de Sessão POS & Armazém */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <Warehouse size={14} className="text-slate-500" />
            <span className="font-medium">Armazém:</span>
            <select
              value={sessaoAtiva?.armazem_id || armazemId}
              disabled={Boolean(sessaoAtiva)}
              onChange={(e) => setArmazemId(e.target.value)}
              className="px-2.5 py-1 border border-slate-300 rounded-md text-xs font-semibold bg-white disabled:bg-slate-50"
            >
              {armazens.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.codigo} — {a.nome}
                </option>
              ))}
            </select>
          </div>

          {sessaoAtiva ? (
            <div className="flex items-center gap-3 text-xs border-l border-slate-200 pl-3">
              <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold">
                <LockOpen size={13} />
                {sessaoAtiva.numero_sessao} aberta
              </span>
              <span className="text-slate-500 font-mono tabular-nums">
                {sessaoAtiva.qtd_documentos} vendas ·{' '}
                <strong className="text-slate-900">
                  {sessaoAtiva.total_vendas.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                </strong>
              </span>
            </div>
          ) : (
            <span className="text-xs text-amber-800 border-l border-slate-200 pl-3">
              Sem turno aberto (pode vender ou abrir sessão de caixa)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {sessaoAtiva ? (
            <>
              <button
                type="button"
                onClick={() => onPrintFechoZ(sessaoAtiva)}
                className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={13} />
                <span>Resumo X</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setContadoInput(String((sessaoAtiva.valor_esperado_caixa || 0).toFixed(2)));
                  setShowFecharModal(true);
                }}
                className="px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Lock size={13} />
                <span>Fechar Caixa (Z)</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowAbrirModal(true)}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-950 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LockOpen size={13} />
              <span>Abrir Sessão POS</span>
            </button>
          )}
        </div>
      </div>

      {/* Layout Split-Screen POS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Esquerda: Catálogo & Código de Barras */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Barcode size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleBarcodeKeyDown}
                placeholder="Pesquisar artigo, código ou ler código de barras (Enter)..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-800"
              />
            </div>
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
              {(['Todos', 'Produto', 'Servico'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipoFiltro(t)}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    tipoFiltro === t ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {t === 'Servico' ? 'Serviços' : t === 'Produto' ? 'Produtos' : 'Todos'}
                </button>
              ))}
            </div>
          </div>

          {filteredArtigos.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
              <Search size={20} className="mx-auto text-slate-300 mb-2" />
              <p className="text-xs font-medium text-slate-600">Sem artigos encontrados</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Adicione produtos ou serviços em <strong>Terceiros &amp; Stocks</strong>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              {filteredArtigos.map((art) => {
                const stockLocal = art.tipo === 'Produto' ? getStockNoArmazem(art, armazemAtual?.id) : null;
                const lowStock = stockLocal !== null && stockLocal <= (art.stock_minimo || 0);
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => addToCart(art)}
                    className="text-left p-3 rounded-lg border border-slate-200 hover:border-emerald-700 hover:bg-emerald-50/40 transition-colors cursor-pointer flex flex-col justify-between gap-2 min-h-[96px]"
                  >
                    <div>
                      <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between gap-1">
                        <span className="truncate">{art.codigo}</span>
                        <span>{isRegimeIspc ? '0%' : `${art.taxa_iva}%`} IVA</span>
                      </div>
                      <div className="text-xs font-semibold text-slate-900 line-clamp-2 mt-0.5">
                        {art.nome}
                      </div>
                    </div>
                    <div className="flex items-baseline justify-between gap-1 pt-1 border-t border-slate-100">
                      <span className="text-xs font-bold font-mono tabular-nums text-emerald-900">
                        {art.preco_venda.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                      </span>
                      {stockLocal !== null && (
                        <span
                          className={`text-[10px] font-mono tabular-nums ${
                            lowStock ? 'text-rose-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {stockLocal} {art.unidade}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Direita: Carrinho & Checkout */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <h4 className="text-sm font-semibold text-slate-950 flex items-center gap-1.5">
              <ShoppingBag size={15} className="text-emerald-800" />
              Carrinho ({cart.reduce((s, l) => s + l.quantidade, 0)})
            </h4>
            <div className="inline-flex bg-slate-100 p-0.5 rounded-md">
              {(['FR', 'VD', 'FT'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDocTipo(t)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    docTipo === t ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <select
            value={clienteId}
            onChange={(e) => setClienteId(e.target.value)}
            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
          >
            <option value="">Consumidor Final (Venda Balcão)</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome} {c.nuit ? `· NUIT ${c.nuit}` : ''}
              </option>
            ))}
          </select>

          {/* Itens */}
          <div className="max-h-[220px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {cart.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Clique num artigo ou leia o código de barras para adicionar.
              </div>
            ) : (
              cart.map((line) => {
                const sub = line.quantidade * line.preco_unitario * (1 - line.desconto_percentual / 100);
                return (
                  <div key={line.artigo.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900 truncate">{line.artigo.nome}</div>
                      <div className="text-[10.5px] font-mono text-slate-500 tabular-nums">
                        {line.preco_unitario.toFixed(2)} MT · IVA {isRegimeIspc ? 0 : line.artigo.taxa_iva}%
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.artigo.id, -1)}
                        className="w-6 h-6 rounded border border-slate-300 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                      >
                        <Minus size={11} />
                      </button>
                      <span className="w-7 text-center font-mono font-semibold tabular-nums">
                        {line.quantidade}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.artigo.id, 1)}
                        className="w-6 h-6 rounded border border-slate-300 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                      >
                        <Plus size={11} />
                      </button>
                    </div>
                    <div className="text-right font-mono font-semibold tabular-nums w-20 shrink-0">
                      {sub.toFixed(2)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setCart((p) => p.filter((x) => x.artigo.id !== line.artigo.id))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Totais */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-xs tabular-nums font-mono">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal (s/ IVA)</span>
              <span>{totals.valor_base.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>IVA</span>
              <span>{totals.valor_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
            </div>
            <div className="flex justify-between text-base font-bold text-slate-950 pt-1.5 border-t border-slate-200">
              <span>TOTAL</span>
              <span>{totals.total_com_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
            </div>
          </div>

          {/* Pagamento */}
          {docTipo !== 'FT' && (
            <div className="space-y-2.5">
              {splitPayments.length === 0 ? (
                <>
                  <div className="grid grid-cols-5 gap-1">
                    {METHODS.map((m) => (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => setMetodoPrincipal(m.value)}
                        className={`py-1.5 rounded-md text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                          metodoPrincipal === m.value
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {metodoPrincipal === 'Caixa' ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={valorEntregue}
                          onChange={(e) => setValorEntregue(e.target.value)}
                          placeholder="Valor entregue (MT)"
                          className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono tabular-nums"
                        />
                        <div className="text-right text-xs min-w-[92px]">
                          <span className="block text-[10px] text-slate-500">Troco</span>
                          <span className="font-mono font-bold text-emerald-800 tabular-nums">
                            {troco.toFixed(2)} MT
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {CASH_PRESETS.map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setValorEntregue(String(val))}
                            className="px-2 py-1 text-[10.5px] font-mono bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            {val}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setValorEntregue(totals.total_com_iva.toFixed(2))}
                          className="px-2 py-1 text-[10.5px] font-semibold bg-emerald-50 text-emerald-900 border border-emerald-200 rounded cursor-pointer"
                        >
                          Exacto
                        </button>
                      </div>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={referencia}
                      onChange={(e) => setReferencia(e.target.value)}
                      placeholder="Referência M-Pesa / TPA / Transf. (opcional)"
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                    />
                  )}

                  <button
                    type="button"
                    onClick={handleAddSplit}
                    disabled={cart.length === 0}
                    className="text-[11px] font-medium text-blue-900 hover:underline cursor-pointer disabled:opacity-40"
                  >
                    + Dividir pagamento em múltiplos métodos
                  </button>
                </>
              ) : (
                <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                    <span>Pagamento Misto</span>
                    <button
                      type="button"
                      onClick={() => setSplitPayments([])}
                      className="text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Voltar a método único
                    </button>
                  </div>
                  {splitPayments.map((sp) => (
                    <div key={sp.id} className="flex items-center gap-1.5">
                      <select
                        value={sp.metodo}
                        onChange={(e) =>
                          setSplitPayments((prev) =>
                            prev.map((x) =>
                              x.id === sp.id ? { ...x, metodo: e.target.value as MetodoPagamentoComercial } : x
                            )
                          )
                        }
                        className="px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
                      >
                        {METHODS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={sp.valor}
                        onChange={(e) =>
                          setSplitPayments((prev) =>
                            prev.map((x) =>
                              x.id === sp.id ? { ...x, valor: parseFloat(e.target.value) || 0 } : x
                            )
                          )
                        }
                        className="w-24 px-2 py-1 border border-slate-300 rounded text-[11px] font-mono tabular-nums"
                      />
                      <input
                        type="text"
                        value={sp.referencia}
                        onChange={(e) =>
                          setSplitPayments((prev) =>
                            prev.map((x) => (x.id === sp.id ? { ...x, referencia: e.target.value } : x))
                          )
                        }
                        placeholder="Ref."
                        className="flex-1 min-w-0 px-2 py-1 border border-slate-300 rounded text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => setSplitPayments((prev) => prev.filter((x) => x.id !== sp.id))}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  <div className="flex justify-between text-[11px] pt-1 font-mono">
                    <button
                      type="button"
                      onClick={handleAddSplit}
                      className="text-blue-900 font-sans font-medium cursor-pointer"
                    >
                      + Adicionar linha
                    </button>
                    <span
                      className={
                        Math.abs(totalSplit - totals.total_com_iva) <= 0.05
                          ? 'text-emerald-800 font-semibold'
                          : 'text-rose-700 font-semibold'
                      }
                    >
                      {totalSplit.toFixed(2)} / {totals.total_com_iva.toFixed(2)} MT
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {feedback && (
            <div
              className={`px-3 py-2 rounded-lg text-xs border flex items-center gap-2 ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.type === 'ok' && <CheckCircle2 size={14} />}
              <span>{feedback.text}</span>
            </div>
          )}

          <button
            type="button"
            disabled={cart.length === 0 || submitting}
            onClick={handleFinalize}
            className="w-full py-2.5 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Printer size={14} />
            <span>
              {submitting
                ? 'A emitir...'
                : `Concluir ${docTipo} & Imprimir Talão (${totals.total_com_iva.toLocaleString('pt-MZ', {
                    minimumFractionDigits: 2
                  })} MT)`}
            </span>
          </button>
        </div>
      </div>

      {/* Modal Abrir Sessão POS */}
      {showAbrirModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="text-sm font-semibold text-slate-950">Abrir Sessão POS</h4>
              <button type="button" onClick={() => setShowAbrirModal(false)} className="text-slate-400 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Armazém / Loja</label>
                <select
                  value={armazemId}
                  onChange={(e) => setArmazemId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {armazens.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.codigo} — {a.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Operador</label>
                <input
                  type="text"
                  value={operadorInput}
                  onChange={(e) => setOperadorInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Fundo de Maneio (MT)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={fundoInput}
                  onChange={(e) => setFundoInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAbrirModal(false)}
                className="px-3.5 py-2 bg-slate-100 rounded-lg text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onAbrirSessao({
                    armazem_id: armazemId,
                    operador: operadorInput.trim() || 'Operador Balcão',
                    fundo_maneio: parseFloat(fundoInput) || 0
                  });
                  setShowAbrirModal(false);
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Abrir Turno
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Fechar Sessão POS (Fecho Z) */}
      {showFecharModal && sessaoAtiva && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="text-sm font-semibold text-slate-950">
                Fecho de Caixa (Z) · {sessaoAtiva.numero_sessao}
              </h4>
              <button type="button" onClick={() => setShowFecharModal(false)} className="text-slate-400 cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-xs font-mono tabular-nums">
              <div className="flex justify-between">
                <span>Fundo Maneio</span>
                <span>{sessaoAtiva.fundo_maneio.toFixed(2)} MT</span>
              </div>
              <div className="flex justify-between">
                <span>Vendas em Caixa</span>
                <span>{(sessaoAtiva.total_por_metodo?.Caixa || 0).toFixed(2)} MT</span>
              </div>
              <div className="flex justify-between font-bold text-slate-950 pt-1 border-t border-slate-200">
                <span>Esperado em Caixa</span>
                <span>{(sessaoAtiva.valor_esperado_caixa || 0).toFixed(2)} MT</span>
              </div>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Valor Contado em Caixa (MT)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={contadoInput}
                  onChange={(e) => setContadoInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={obsFecho}
                  onChange={(e) => setObsFecho(e.target.value)}
                  placeholder="Ex: Quebra de trocos ou conferência normal"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowFecharModal(false)}
                className="px-3.5 py-2 bg-slate-100 rounded-lg text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const closed = await onFecharSessao(sessaoAtiva.id, {
                    valor_contado: parseFloat(contadoInput) || 0,
                    observacoes: obsFecho.trim() || undefined
                  });
                  setShowFecharModal(false);
                  setObsFecho('');
                  if (closed) onPrintFechoZ(closed);
                }}
                className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Confirmar Fecho Z
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
