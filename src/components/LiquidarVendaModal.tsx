import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Plus, Trash2, X, ReceiptText } from 'lucide-react';
import { MetodoPagamentoComercial, VendaItem } from '../types';

export interface LiquidarVendaModalProps {
  venda: VendaItem | null;
  onClose: () => void;
  onConfirm: (
    vendaId: string,
    payload: {
      metodo?: MetodoPagamentoComercial;
      valor_pago?: number;
      referencia?: string;
      data_liquidacao?: string;
      observacao?: string;
      pagamentos?: Array<{
        valor: number;
        metodo: MetodoPagamentoComercial;
        referencia?: string;
        data?: string;
      }>;
    }
  ) => Promise<void>;
}

const METHODS: Array<{ value: MetodoPagamentoComercial; label: string }> = [
  { value: 'Transferencia_Bancaria', label: 'Transferência Bancária' },
  { value: 'Caixa', label: 'Numerário (Caixa)' },
  { value: 'M-Pesa', label: 'M-Pesa' },
  { value: 'E-Mola', label: 'e-Mola' },
  { value: 'TPA', label: 'TPA (POS / Cartão)' },
  { value: 'Outro', label: 'Outro' }
];

interface SliceRow {
  id: string;
  metodo: MetodoPagamentoComercial;
  valor: number;
  referencia: string;
}

export default function LiquidarVendaModal({ venda, onClose, onConfirm }: LiquidarVendaModalProps) {
  const today = new Date().toISOString().split('T')[0];
  const [dataPag, setDataPag] = useState(today);
  const [observacao, setObservacao] = useState('');
  const [slices, setSlices] = useState<SliceRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const jaPago = useMemo(() => {
    if (!venda) return 0;
    if (Array.isArray(venda.pagamentos) && venda.pagamentos.length > 0) {
      return Number(venda.pagamentos.reduce((s, p) => s + (Number(p.valor) || 0), 0).toFixed(2));
    }
    return Number((venda.valor_pago !== undefined ? venda.valor_pago : venda.estado === 'Cobrado' ? venda.total_com_iva : 0).toFixed(2));
  }, [venda]);

  const emDivida = useMemo(() => {
    if (!venda) return 0;
    return Number(Math.max(0, venda.total_com_iva - jaPago).toFixed(2));
  }, [venda, jaPago]);

  useEffect(() => {
    if (!venda) return;
    setDataPag(today);
    setObservacao('');
    setError('');
    setSlices([
      {
        id: `sl_${Date.now()}`,
        metodo: venda.metodo_recebimento || 'Transferencia_Bancaria',
        valor: emDivida,
        referencia: ''
      }
    ]);
  }, [venda?.id, emDivida]);

  const totalInformado = useMemo(
    () => Number(slices.reduce((s, r) => s + (Number(r.valor) || 0), 0).toFixed(2)),
    [slices]
  );

  const restanteApos = Number(Math.max(0, emDivida - totalInformado).toFixed(2));

  if (!venda) return null;

  const handleAddSlice = () => {
    setSlices(prev => [
      ...prev,
      {
        id: `sl_${Date.now()}_${prev.length}`,
        metodo: 'Caixa',
        valor: Math.max(0, Number((emDivida - totalInformado).toFixed(2))),
        referencia: ''
      }
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const validos = slices.filter(s => Number(s.valor) > 0);
    if (validos.length === 0) {
      setError('Indique um valor de recebimento superior a 0,00 MT.');
      return;
    }
    if (totalInformado > emDivida + 0.05) {
      setError('O valor total informado excede o saldo em dívida deste documento.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(venda.id, {
        metodo: validos[0].metodo,
        data_liquidacao: dataPag,
        observacao: observacao.trim() || undefined,
        pagamentos: validos.map(s => ({
          metodo: s.metodo,
          valor: Number(s.valor),
          referencia: s.referencia.trim() || undefined,
          data: dataPag
        }))
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Erro ao registar recebimento.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.15 }}
          className="bg-white rounded-xl border border-slate-200 max-w-xl w-full shadow-2xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2">
              <ReceiptText size={18} className="text-emerald-800" />
              <div>
                <h3 className="text-sm font-bold text-slate-950">Registar Recebimento &amp; Emitir Recibo (RC)</h3>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {venda.numero_factura} · {venda.cliente}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar modal"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            {error && (
              <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 font-medium">{error}</div>
            )}

            <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono tabular-nums">
              <div>
                <span className="font-sans text-[11px] text-slate-500 block">Total Doc.</span>
                <span className="font-bold text-slate-900">
                  {venda.total_com_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                </span>
              </div>
              <div>
                <span className="font-sans text-[11px] text-slate-500 block">Já Pago</span>
                <span className="font-semibold text-emerald-800">
                  {jaPago.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                </span>
              </div>
              <div>
                <span className="font-sans text-[11px] text-slate-500 block">Saldo em Dívida</span>
                <span className="font-bold text-amber-800">
                  {emDivida.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Data do Recebimento *</label>
                <input
                  type="date"
                  required
                  value={dataPag}
                  onChange={e => setDataPag(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nota / Observação</label>
                <input
                  type="text"
                  placeholder="Ex: 1ª prestação ou pagamento final"
                  value={observacao}
                  onChange={e => setObservacao(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-slate-800">Meios de Pagamento (permite parcial ou misto)</label>
                <button
                  type="button"
                  onClick={handleAddSlice}
                  className="text-[11px] font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={12} />
                  <span>Dividir pagamento</span>
                </button>
              </div>

              {slices.map(s => (
                <div key={s.id} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={s.metodo}
                    onChange={e =>
                      setSlices(prev =>
                        prev.map(x => (x.id === s.id ? { ...x, metodo: e.target.value as MetodoPagamentoComercial } : x))
                      )
                    }
                    className="col-span-5 px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-[11px] font-medium"
                  >
                    {METHODS.map(m => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={s.valor || ''}
                    onChange={e =>
                      setSlices(prev => prev.map(x => (x.id === s.id ? { ...x, valor: parseFloat(e.target.value) || 0 } : x)))
                    }
                    placeholder="0.00"
                    className="col-span-3 px-2.5 py-2 border border-slate-300 rounded-lg text-right font-mono tabular-nums font-semibold"
                  />
                  <input
                    type="text"
                    placeholder="Ref. / NIB / MPesa"
                    value={s.referencia}
                    onChange={e =>
                      setSlices(prev => prev.map(x => (x.id === s.id ? { ...x, referencia: e.target.value } : x)))
                    }
                    className="col-span-3 px-2.5 py-2 border border-slate-300 rounded-lg font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    disabled={slices.length === 1}
                    onClick={() => setSlices(prev => prev.filter(x => x.id !== s.id))}
                    className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}

              <div className="flex items-center justify-between pt-1 text-[11px] font-mono tabular-nums text-slate-600">
                <span>
                  A registar:{' '}
                  <strong className="text-slate-900">
                    {totalInformado.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                  </strong>
                </span>
                <span>
                  {restanteApos <= 0.01
                    ? 'Fica totalmente liquidado (RC)'
                    : `Resta em dívida: ${restanteApos.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT (Parcial)`}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check size={14} />
                <span>{submitting ? 'A registar...' : 'Confirmar & Emitir Recibo'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
