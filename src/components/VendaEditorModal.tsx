import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Trash2, X, FileText, Truck, CreditCard, BookOpen } from 'lucide-react';
import {
  ArtigoItem,
  LinhaDocumentoItem,
  MetodoPagamentoComercial,
  TerceiroItem,
  TipoDocumentoFiscal,
  VendaItem
} from '../types';
import { getProximoNumeroDocumento, isDocumentoNaoFiscal, normalizarLinhasVenda } from '../db_tax';
import { validarEClassificarLancamentoPGC } from '../pgc_mozambique';

export interface VendaEditorInitialData {
  tipo_documento?: TipoDocumentoFiscal;
  cliente?: string;
  nuit_cliente?: string;
  terceiro_id?: string;
  doc_origem_id?: string;
  doc_origem_numero?: string;
  categoria?: VendaItem['categoria'];
  linhas?: Partial<LinhaDocumentoItem>[];
  observacoes?: string;
}

export interface VendaEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  terceiros: TerceiroItem[];
  artigos: ArtigoItem[];
  isRegimeIspc: boolean;
  defaultTaxRate: number;
  selectedPeriod: string;
  initialData?: VendaEditorInitialData | null;
  onSubmit: (payload: any) => Promise<boolean>;
}

const DOC_SERIES_OPTIONS: Array<{ value: TipoDocumentoFiscal; label: string; desc: string }> = [
  { value: 'FR', label: 'FR — Factura-Recibo', desc: 'Pago no acto (gera RC e caixa)' },
  { value: 'FT', label: 'FT — Factura (A Prazo)', desc: 'Conta corrente do cliente' },
  { value: 'VD', label: 'VD — Venda a Dinheiro', desc: 'Liquidação imediata em balcão' },
  { value: 'PF', label: 'PF — Pró-Forma', desc: 'Orçamento (sem efeito fiscal)' },
  { value: 'GR', label: 'GR — Guia de Remessa', desc: 'Saída de stock / entrega' },
  { value: 'GT', label: 'GT — Guia de Transporte', desc: 'Circulação de mercadorias' },
  { value: 'NC', label: 'NC — Nota de Crédito', desc: 'Anulação parcial / devolução' },
  { value: 'ND', label: 'ND — Nota de Débito', desc: 'Acerto adicional ao cliente' }
];

const PAYMENT_METHODS: Array<{ value: MetodoPagamentoComercial; label: string }> = [
  { value: 'Transferencia_Bancaria', label: 'Transferência Bancária' },
  { value: 'Caixa', label: 'Numerário (Caixa)' },
  { value: 'M-Pesa', label: 'M-Pesa' },
  { value: 'E-Mola', label: 'e-Mola' },
  { value: 'TPA', label: 'TPA (POS / Cartão)' },
  { value: 'Outro', label: 'Outro' }
];

interface EditableLine {
  id: string;
  artigo_id: string;
  codigo: string;
  descricao: string;
  unidade: string;
  quantidade: number;
  preco_unitario: number;
  desconto_percentual: number;
  taxa_iva: number;
  categoria: VendaItem['categoria'];
}

interface PaymentSlice {
  id: string;
  metodo: MetodoPagamentoComercial;
  valor: number;
  referencia: string;
}

const makeBlankLine = (defaultTaxRate: number): EditableLine => ({
  id: `ln_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
  artigo_id: '',
  codigo: '',
  descricao: '',
  unidade: 'Un',
  quantidade: 1,
  preco_unitario: 0,
  desconto_percentual: 0,
  taxa_iva: defaultTaxRate,
  categoria: 'Servicos'
});

const defaultDueDate = (days = 30): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

const normalizeText = (s: string) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export default function VendaEditorModal({
  isOpen,
  onClose,
  terceiros,
  artigos,
  isRegimeIspc,
  defaultTaxRate,
  selectedPeriod,
  initialData,
  onSubmit
}: VendaEditorModalProps) {
  const today = new Date().toISOString().split('T')[0];

  const [tipoDoc, setTipoDoc] = useState<TipoDocumentoFiscal>('FT');
  const [numeroFactura, setNumeroFactura] = useState('');
  const [dataDoc, setDataDoc] = useState(today);
  const [dataVencimento, setDataVencimento] = useState(defaultDueDate(30));
  const [terceiroId, setTerceiroId] = useState('');
  const [cliente, setCliente] = useState('');
  const [nuitCliente, setNuitCliente] = useState('');
  const [clienteSearch, setClienteSearch] = useState('');
  const [categoria, setCategoria] = useState<VendaItem['categoria']>('Servicos');
  const [observacoes, setObservacoes] = useState('');
  const [vendedor, setVendedor] = useState('');
  const [docOrigemId, setDocOrigemId] = useState('');
  const [docOrigemNumero, setDocOrigemNumero] = useState('');
  const [localCarga, setLocalCarga] = useState('');
  const [localDescarga, setLocalDescarga] = useState('');
  const [matriculaViatura, setMatriculaViatura] = useState('');
  const [linhas, setLinhas] = useState<EditableLine[]>([makeBlankLine(defaultTaxRate)]);
  const [estado, setEstado] = useState<'Pendente' | 'Cobrado'>('Pendente');
  const [pagamentoMisto, setPagamentoMisto] = useState(false);
  const [metodoPrincipal, setMetodoPrincipal] = useState<MetodoPagamentoComercial>('Transferencia_Bancaria');
  const [referenciaPrincipal, setReferenciaPrincipal] = useState('');
  const [slices, setSlices] = useState<PaymentSlice[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const initTipo: TipoDocumentoFiscal = initialData?.tipo_documento || 'FT';
    setTipoDoc(initTipo);
    setNumeroFactura(getProximoNumeroDocumento(initTipo, 'venda'));
    setDataDoc(today);
    setDataVencimento(defaultDueDate(30));
    setTerceiroId(initialData?.terceiro_id || '');
    setCliente(initialData?.cliente || '');
    setNuitCliente(initialData?.nuit_cliente || '');
    setClienteSearch('');
    setCategoria(initialData?.categoria || 'Servicos');
    setObservacoes(initialData?.observacoes || '');
    setVendedor('');
    setDocOrigemId(initialData?.doc_origem_id || '');
    setDocOrigemNumero(initialData?.doc_origem_numero || '');
    setLocalCarga('');
    setLocalDescarga('');
    setMatriculaViatura('');
    setEstado(initTipo === 'FR' || initTipo === 'VD' ? 'Cobrado' : 'Pendente');
    setPagamentoMisto(false);
    setMetodoPrincipal('Transferencia_Bancaria');
    setReferenciaPrincipal('');
    setSlices([]);
    setLocalError('');

    if (initialData?.linhas && initialData.linhas.length > 0) {
      setLinhas(
        initialData.linhas.map((l, idx) => ({
          id: `ln_init_${idx}_${Date.now()}`,
          artigo_id: l.artigo_id || '',
          codigo: l.codigo || '',
          descricao: l.descricao || '',
          unidade: l.unidade || 'Un',
          quantidade: Number(l.quantidade) || 1,
          preco_unitario: Number(l.preco_unitario) || 0,
          desconto_percentual: Number(l.desconto_percentual) || 0,
          taxa_iva: isRegimeIspc ? 0 : (l.taxa_iva !== undefined ? Number(l.taxa_iva) : defaultTaxRate),
          categoria: l.categoria || initialData.categoria || 'Servicos'
        }))
      );
    } else {
      setLinhas([makeBlankLine(defaultTaxRate)]);
    }
  }, [isOpen, initialData, defaultTaxRate, isRegimeIspc]);

  const naoFiscal = isDocumentoNaoFiscal(tipoDoc);
  const isGuia = tipoDoc === 'GR' || tipoDoc === 'GT';
  const isNotaRect = tipoDoc === 'NC' || tipoDoc === 'ND';

  const totais = useMemo(() => {
    const norm = normalizarLinhasVenda(linhas, defaultTaxRate);
    const porTaxa = new Map<number, { incidencia: number; imposto: number }>();
    norm.linhas.forEach(l => {
      const prev = porTaxa.get(l.taxa_iva) || { incidencia: 0, imposto: 0 };
      porTaxa.set(l.taxa_iva, {
        incidencia: Number((prev.incidencia + l.subtotal_base).toFixed(2)),
        imposto: Number((prev.imposto + l.valor_iva).toFixed(2))
      });
    });
    return {
      ...norm,
      resumoIva: Array.from(porTaxa.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([taxa, vals]) => ({ taxa, ...vals }))
    };
  }, [linhas, defaultTaxRate]);

  const somaSlices = useMemo(
    () => Number(slices.reduce((s, p) => s + (Number(p.valor) || 0), 0).toFixed(2)),
    [slices]
  );

  const classifPGC = useMemo(
    () =>
      validarEClassificarLancamentoPGC('venda', {
        cliente,
        nuit_cliente: nuitCliente,
        numero_factura: numeroFactura,
        tipo_documento: tipoDoc,
        data: dataDoc,
        descricao: totais.linhas[0]?.descricao || 'Documento Comercial',
        categoria,
        valor_base: totais.valor_base,
        taxa_iva: totais.taxa_iva_efetiva,
        estado: naoFiscal ? 'Pendente' : estado,
        metodo_recebimento: metodoPrincipal
      }),
    [cliente, nuitCliente, numeroFactura, tipoDoc, dataDoc, totais, categoria, naoFiscal, estado, metodoPrincipal]
  );

  const handleTipoChange = (td: TipoDocumentoFiscal) => {
    setTipoDoc(td);
    setNumeroFactura(getProximoNumeroDocumento(td, 'venda'));
    if (isDocumentoNaoFiscal(td)) {
      setEstado('Pendente');
      setPagamentoMisto(false);
    } else if (td === 'FR' || td === 'VD') {
      setEstado('Cobrado');
    } else {
      setEstado('Pendente');
    }
  };

  const handleSelectArtigo = (lineId: string, artigoId: string) => {
    const art = artigos.find(a => a.id === artigoId);
    setLinhas(prev =>
      prev.map(l => {
        if (l.id !== lineId) return l;
        if (!art) return { ...l, artigo_id: '' };
        return {
          ...l,
          artigo_id: art.id,
          codigo: art.codigo,
          descricao: art.nome,
          unidade: art.unidade || 'Un',
          preco_unitario: Number(art.preco_venda) || 0,
          taxa_iva: isRegimeIspc ? 0 : (art.taxa_iva !== undefined ? Number(art.taxa_iva) : defaultTaxRate),
          categoria: art.tipo === 'Produto' ? 'Produtos' : 'Servicos'
        };
      })
    );
  };

  const updateLine = (lineId: string, patch: Partial<EditableLine>) => {
    setLinhas(prev => prev.map(l => (l.id === lineId ? { ...l, ...patch } : l)));
  };

  const addLine = () => {
    setLinhas(prev => [...prev, makeBlankLine(defaultTaxRate)]);
  };

  const removeLine = (lineId: string) => {
    setLinhas(prev => (prev.length > 1 ? prev.filter(l => l.id !== lineId) : prev));
  };

  const togglePagamentoMisto = () => {
    if (!pagamentoMisto) {
      const half = Number((totais.total_com_iva / 2).toFixed(2));
      const rest = Number((totais.total_com_iva - half).toFixed(2));
      setSlices([
        { id: `sl_1_${Date.now()}`, metodo: 'M-Pesa', valor: half, referencia: '' },
        { id: `sl_2_${Date.now()}`, metodo: 'Caixa', valor: rest, referencia: '' }
      ]);
    }
    setPagamentoMisto(!pagamentoMisto);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');

    if (!cliente.trim()) {
      setLocalError('Indique o nome do cliente.');
      return;
    }
    if (totais.linhas.length === 0 || totais.valor_base <= 0) {
      setLocalError('Adicione pelo menos uma linha com descrição e valor superior a 0,00 MT.');
      return;
    }

    const pagamentosPayload =
      !naoFiscal && estado === 'Cobrado' && pagamentoMisto
        ? slices.filter(s => Number(s.valor) > 0).map(s => ({
            metodo: s.metodo,
            valor: Number(s.valor),
            referencia: s.referencia.trim() || undefined,
            data: dataDoc
          }))
        : undefined;

    if (pagamentosPayload && somaSlices > totais.total_com_iva + 0.05) {
      setLocalError('A soma dos meios de pagamento não pode ultrapassar o total do documento.');
      return;
    }

    const firstCat = totais.linhas[0]?.categoria || categoria;
    const payload = {
      tipo_documento: tipoDoc,
      numero_factura: numeroFactura.trim() || getProximoNumeroDocumento(tipoDoc, 'venda'),
      data: dataDoc,
      data_vencimento: !naoFiscal && estado === 'Pendente' ? dataVencimento : dataDoc,
      terceiro_id: terceiroId || undefined,
      cliente: cliente.trim(),
      nuit_cliente: nuitCliente.trim() || 'Consumidor Final',
      categoria: firstCat,
      descricao:
        totais.linhas.length === 1
          ? totais.linhas[0].descricao
          : `${totais.linhas[0].descricao} (+${totais.linhas.length - 1} ${totais.linhas.length - 1 === 1 ? 'item' : 'itens'})`,
      linhas: totais.linhas,
      valor_base: totais.valor_base,
      valor_desconto: totais.valor_desconto,
      taxa_iva: totais.taxa_iva_efetiva,
      valor_iva: totais.valor_iva,
      total_com_iva: totais.total_com_iva,
      estado: naoFiscal ? 'Pendente' : estado,
      metodo_recebimento: pagamentosPayload?.[0]?.metodo || metodoPrincipal,
      referencia_pagamento: !pagamentoMisto ? referenciaPrincipal.trim() || undefined : undefined,
      pagamentos: pagamentosPayload,
      doc_origem_id: docOrigemId || undefined,
      doc_origem_numero: docOrigemNumero || undefined,
      observacoes: observacoes.trim() || undefined,
      vendedor: vendedor.trim() || undefined,
      local_carga: isGuia ? localCarga.trim() || undefined : undefined,
      local_descarga: isGuia ? localDescarga.trim() || undefined : undefined,
      matricula_viatura: isGuia ? matriculaViatura.trim() || undefined : undefined,
      periodo: selectedPeriod
    };

    setSubmitting(true);
    try {
      const ok = await onSubmit(payload);
      if (ok) onClose();
    } catch (err: any) {
      setLocalError(err?.message || 'Erro ao emitir documento.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredClientes = terceiros.filter(t => {
    if (t.tipo !== 'Cliente' && t.tipo !== 'Ambos') return false;
    if (!clienteSearch.trim()) return true;
    const q = normalizeText(clienteSearch);
    return normalizeText(t.nome).includes(q) || normalizeText(t.nuit || '').includes(q);
  });

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.16 }}
          className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full shadow-2xl max-h-[94vh] flex flex-col overflow-hidden my-auto"
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/70">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText size={18} className="text-blue-900 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-950 truncate">
                  Emissão de Documento Comercial
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isRegimeIspc ? 'Regime ISPC / Isento (0%)' : 'Regime IVA Moçambique (16% / 5% / 0%)'}
                  <span aria-hidden="true"> · </span>
                  Multi-linhas com validação PGC-NIRF
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar editor"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
            {localError && (
              <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 font-medium">
                {localError}
              </div>
            )}

            {/* Série / Documento / Datas */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Tipo / Série do Documento</label>
                <select
                  value={tipoDoc}
                  onChange={e => handleTipoChange(e.target.value as TipoDocumentoFiscal)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                >
                  {DOC_SERIES_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.desc}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">N.º Documento *</label>
                <input
                  type="text"
                  required
                  value={numeroFactura}
                  onChange={e => setNumeroFactura(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Data de Emissão *</label>
                <input
                  type="date"
                  required
                  value={dataDoc}
                  onChange={e => setDataDoc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>
            </div>

            {/* Cliente */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-slate-100">
              <div className="md:col-span-4">
                <label className="block font-semibold text-slate-700 mb-1">Cliente Registado</label>
                <input
                  type="text"
                  placeholder="Filtrar cadastro..."
                  value={clienteSearch}
                  onChange={e => setClienteSearch(e.target.value)}
                  className="w-full px-2.5 py-1.5 mb-1.5 border border-slate-200 rounded-md text-[11px] bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-900"
                />
                <select
                  value={terceiroId}
                  onChange={e => {
                    const t = terceiros.find(item => item.id === e.target.value);
                    if (t) {
                      setTerceiroId(t.id);
                      setCliente(t.nome);
                      setNuitCliente(t.nuit || '');
                      const dias = t.condicao_pagamento === '15 Dias' ? 15 : t.condicao_pagamento === 'Pronto' ? 0 : 30;
                      setDataVencimento(defaultDueDate(dias));
                    } else {
                      setTerceiroId('');
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-blue-900"
                >
                  <option value="">-- Introduzir manualmente --</option>
                  {filteredClientes.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.nome} ({t.nuit || 'S/ NUIT'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-5">
                <label className="block font-semibold text-slate-700 mb-1">Nome / Razão Social do Cliente *</label>
                <input
                  type="text"
                  required
                  list="venda-editor-clientes"
                  placeholder="Ex: Empresa Cliente, Lda"
                  value={cliente}
                  onChange={e => setCliente(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-900"
                />
                <datalist id="venda-editor-clientes">
                  {terceiros
                    .filter(t => t.tipo === 'Cliente' || t.tipo === 'Ambos')
                    .map(t => (
                      <option key={t.id} value={t.nome}>
                        {t.nuit || ''}
                      </option>
                    ))}
                </datalist>
              </div>

              <div className="md:col-span-3">
                <label className="block font-semibold text-slate-700 mb-1">NUIT do Cliente</label>
                <input
                  type="text"
                  placeholder="9 dígitos ou Consumidor Final"
                  value={nuitCliente}
                  onChange={e => setNuitCliente(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-900"
                />
              </div>
            </div>

            {/* Dados opcionais de transporte (GR / GT) ou referência (NC / ND) */}
            {isGuia && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="sm:col-span-3 flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <Truck size={14} className="text-blue-900" />
                  <span>Dados de Transporte &amp; Expedição</span>
                </div>
                <input
                  type="text"
                  placeholder="Local de carga (ex: Armazém Matola)"
                  value={localCarga}
                  onChange={e => setLocalCarga(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
                <input
                  type="text"
                  placeholder="Local de descarga / entrega"
                  value={localDescarga}
                  onChange={e => setLocalDescarga(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
                <input
                  type="text"
                  placeholder="Matrícula / Motorista"
                  value={matriculaViatura}
                  onChange={e => setMatriculaViatura(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
            )}

            {isNotaRect && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-amber-50/60 border border-amber-200">
                <div>
                  <label className="block font-semibold text-amber-950 mb-1">
                    Documento de Origem (ex: FT 2026/001)
                  </label>
                  <input
                    type="text"
                    placeholder="Referência da factura retificada"
                    value={docOrigemNumero}
                    onChange={e => setDocOrigemNumero(e.target.value)}
                    className="w-full px-3 py-1.5 border border-amber-300 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-amber-950 mb-1">
                    Motivo da {tipoDoc === 'NC' ? 'Nota de Crédito' : 'Nota de Débito'}
                  </label>
                  <input
                    type="text"
                    placeholder={tipoDoc === 'NC' ? 'Devolução, desconto ou correção...' : 'Juros, frete adicional ou diferença...'}
                    value={observacoes}
                    onChange={e => setObservacoes(e.target.value)}
                    className="w-full px-3 py-1.5 border border-amber-300 rounded-lg bg-white"
                  />
                </div>
              </div>
            )}

            {/* Tabela Multi-linhas */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900">Linhas do Documento ({linhas.length})</h4>
                <button
                  type="button"
                  onClick={addLine}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Plus size={13} />
                  <span>Adicionar Linha</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse min-w-[760px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 text-[11px] font-semibold border-b border-slate-200">
                      <th className="py-2 px-2.5 w-[210px]">Artigo / Serviço</th>
                      <th className="py-2 px-2.5">Descrição *</th>
                      <th className="py-2 px-2 w-[72px] text-right">Qtd.</th>
                      <th className="py-2 px-2 w-[108px] text-right">Pr. Unit. (MT)</th>
                      <th className="py-2 px-2 w-[68px] text-right">Desc.%</th>
                      <th className="py-2 px-2 w-[76px] text-right">IVA</th>
                      <th className="py-2 px-2.5 w-[108px] text-right">Total (MT)</th>
                      <th className="py-2 px-1.5 w-[36px]" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {linhas.map(l => {
                      const bruto = (Number(l.quantidade) || 0) * (Number(l.preco_unitario) || 0);
                      const base = bruto * (1 - Math.min(100, Math.max(0, Number(l.desconto_percentual) || 0)) / 100);
                      const totalLinha = base * (1 + (Number(l.taxa_iva) || 0) / 100);
                      return (
                        <tr key={l.id} className="align-top">
                          <td className="p-2">
                            <select
                              value={l.artigo_id}
                              onChange={e => handleSelectArtigo(l.id, e.target.value)}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-md bg-white text-[11px] focus:outline-none focus:border-blue-900"
                            >
                              <option value="">-- Descrição livre --</option>
                              {artigos.map(a => (
                                <option key={a.id} value={a.id}>
                                  {a.codigo} · {a.nome}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              required
                              placeholder="Designação do produto ou serviço"
                              value={l.descricao}
                              onChange={e => updateLine(l.id, { descricao: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-[11px] focus:outline-none focus:border-blue-900"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={l.quantidade}
                              onChange={e => updateLine(l.id, { quantidade: parseFloat(e.target.value) || 0 })}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-right font-mono tabular-nums text-[11px] focus:outline-none focus:border-blue-900"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={l.preco_unitario || ''}
                              onChange={e => updateLine(l.id, { preco_unitario: parseFloat(e.target.value) || 0 })}
                              placeholder="0.00"
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-right font-mono tabular-nums text-[11px] focus:outline-none focus:border-blue-900"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.5"
                              value={l.desconto_percentual || ''}
                              onChange={e => updateLine(l.id, { desconto_percentual: parseFloat(e.target.value) || 0 })}
                              placeholder="0"
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-right font-mono tabular-nums text-[11px] focus:outline-none focus:border-blue-900"
                            />
                          </td>
                          <td className="p-2">
                            <select
                              value={l.taxa_iva}
                              onChange={e => updateLine(l.id, { taxa_iva: parseFloat(e.target.value) })}
                              className="w-full px-1.5 py-1.5 border border-slate-200 rounded-md bg-white text-right font-mono text-[11px] focus:outline-none focus:border-blue-900"
                            >
                              <option value={16}>16%</option>
                              <option value={5}>5%</option>
                              <option value={0}>0%</option>
                            </select>
                          </td>
                          <td className="p-2 pt-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {totalLinha.toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-2 pt-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => removeLine(l.id)}
                              disabled={linhas.length === 1}
                              aria-label="Remover linha"
                              className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer transition-colors"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Condições de Pagamento & Resumo */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-slate-200">
              <div className="md:col-span-7 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Situação na Emissão</label>
                    <select
                      value={naoFiscal ? 'Pendente' : estado}
                      disabled={naoFiscal}
                      onChange={e => setEstado(e.target.value as 'Pendente' | 'Cobrado')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold disabled:bg-slate-100"
                    >
                      <option value="Pendente">A Prazo / Conta Corrente (Pendente)</option>
                      <option value="Cobrado">Liquidado no Acto (Emite Recibo RC)</option>
                    </select>
                  </div>
                  {!naoFiscal && estado === 'Pendente' ? (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Data de Vencimento</label>
                      <input
                        type="date"
                        value={dataVencimento}
                        onChange={e => setDataVencimento(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Categoria PGC Principal</label>
                      <select
                        value={categoria}
                        onChange={e => setCategoria(e.target.value as VendaItem['categoria'])}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Servicos">Prestação de Serviços (7.2)</option>
                        <option value="Produtos">Venda de Mercadorias (7.1)</option>
                        <option value="Outros">Outros Rendimentos (7.6)</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Meios de Pagamento Manuais (Único ou Misto) */}
                {!naoFiscal && estado === 'Cobrado' && (
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <CreditCard size={14} className="text-blue-900" />
                        Registo de Recebimento Manual
                      </span>
                      <button
                        type="button"
                        onClick={togglePagamentoMisto}
                        className="text-[11px] font-semibold text-blue-900 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        {pagamentoMisto ? 'Usar meio único' : 'Dividir em pagamento misto'}
                      </button>
                    </div>

                    {!pagamentoMisto ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <select
                          value={metodoPrincipal}
                          onChange={e => setMetodoPrincipal(e.target.value as MetodoPagamentoComercial)}
                          className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                        >
                          {PAYMENT_METHODS.map(m => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Ref. comprovativo / talão (opcional)"
                          value={referenciaPrincipal}
                          onChange={e => setReferenciaPrincipal(e.target.value)}
                          className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono text-[11px]"
                        />
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {slices.map(s => (
                          <div key={s.id} className="grid grid-cols-12 gap-2 items-center">
                            <select
                              value={s.metodo}
                              onChange={e =>
                                setSlices(prev =>
                                  prev.map(x => (x.id === s.id ? { ...x, metodo: e.target.value as MetodoPagamentoComercial } : x))
                                )
                              }
                              className="col-span-4 px-2 py-1.5 border border-slate-300 rounded-md bg-white text-[11px]"
                            >
                              {PAYMENT_METHODS.map(m => (
                                <option key={m.value} value={m.value}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={s.valor || ''}
                              onChange={e =>
                                setSlices(prev =>
                                  prev.map(x => (x.id === s.id ? { ...x, valor: parseFloat(e.target.value) || 0 } : x))
                                )
                              }
                              className="col-span-3 px-2 py-1.5 border border-slate-300 rounded-md bg-white text-right font-mono tabular-nums text-[11px]"
                            />
                            <input
                              type="text"
                              placeholder="Ref."
                              value={s.referencia}
                              onChange={e =>
                                setSlices(prev => prev.map(x => (x.id === s.id ? { ...x, referencia: e.target.value } : x)))
                              }
                              className="col-span-4 px-2 py-1.5 border border-slate-300 rounded-md bg-white font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => setSlices(prev => prev.filter(x => x.id !== s.id))}
                              className="col-span-1 text-slate-400 hover:text-rose-600 cursor-pointer flex justify-center"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                        <div className="flex items-center justify-between text-[11px] pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setSlices(prev => [
                                ...prev,
                                {
                                  id: `sl_${Date.now()}`,
                                  metodo: 'TPA',
                                  valor: Math.max(0, Number((totais.total_com_iva - somaSlices).toFixed(2))),
                                  referencia: ''
                                }
                              ])
                            }
                            className="text-blue-900 font-semibold hover:underline cursor-pointer"
                          >
                            + Adicionar meio
                          </button>
                          <span className="font-mono tabular-nums text-slate-700">
                            Alocado: {somaSlices.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} /{' '}
                            {totais.total_com_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!isNotaRect && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Vendedor (opcional)</label>
                      <input
                        type="text"
                        placeholder="Nome do comercial"
                        value={vendedor}
                        onChange={e => setVendedor(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Observações (opcional)</label>
                      <input
                        type="text"
                        placeholder="Condições de entrega, referência de encomenda ou notas ao cliente..."
                        value={observacoes}
                        onChange={e => setObservacoes(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Quadro de Totais & IVA por Taxa */}
              <div className="md:col-span-5 space-y-3">
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Resumo Fiscal</span>
                    <span className="text-[11px] text-slate-500">MZN</span>
                  </div>
                  <div className="p-3.5 space-y-1.5 font-mono tabular-nums">
                    <div className="flex justify-between text-slate-600">
                      <span className="font-sans">Base Tributável</span>
                      <span>{totais.valor_base.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                    </div>
                    {totais.valor_desconto > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span className="font-sans">Descontos Comerciais</span>
                        <span>-{totais.valor_desconto.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                      </div>
                    )}
                    {totais.resumoIva.map(r => (
                      <div key={r.taxa} className="flex justify-between text-slate-600">
                        <span className="font-sans">IVA {r.taxa > 0 ? `${r.taxa}%` : 'Isento (0%)'}</span>
                        <span>{r.imposto.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT</span>
                      </div>
                    ))}
                    <div className="pt-2 mt-2 border-t border-slate-200 flex justify-between items-baseline">
                      <span className="font-sans font-bold text-slate-950">Total Geral</span>
                      <span className="text-base font-bold text-slate-950">
                        {totais.total_com_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 text-[11px] space-y-1">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <BookOpen size={13} className="text-slate-600" />
                      Validação PGC-NIRF
                    </span>
                    <span className={classifPGC.valido ? 'text-emerald-700' : 'text-rose-700'}>
                      {classifPGC.valido ? 'Conforme' : 'Pendente'}
                    </span>
                  </div>
                  {classifPGC.alertas.length > 0 && (
                    <p className="text-slate-600 leading-snug">{classifPGC.alertas[0]}</p>
                  )}
                  {classifPGC.valido && (
                    <p className="text-slate-500 font-mono tabular-nums">
                      Débito {classifPGC.totalDebito.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} · Crédito{' '}
                      {classifPGC.totalCredito.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500">
                {naoFiscal
                  ? 'Documento não fiscal: pode ser convertido em FT ou FR mais tarde.'
                  : 'Após emissão, o documento fica protegido contra alteração ou eliminação directa.'}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-blue-900 hover:bg-blue-950 disabled:opacity-60 text-white rounded-lg font-semibold cursor-pointer transition-colors whitespace-nowrap"
                >
                  {submitting ? 'A emitir...' : `Emitir ${tipoDoc}`}
                </button>
              </div>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
