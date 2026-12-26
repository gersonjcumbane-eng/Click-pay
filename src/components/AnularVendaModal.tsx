import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';
import { VendaItem } from '../types';

export interface AnularVendaModalProps {
  venda: VendaItem | null;
  onClose: () => void;
  onConfirm: (vendaId: string, motivo: string) => Promise<void>;
}

export default function AnularVendaModal({ venda, onClose, onConfirm }: AnularVendaModalProps) {
  const [motivo, setMotivo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!venda) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (motivo.trim().length < 5) {
      setError('Indique o motivo de anulação (mínimo 5 caracteres).');
      return;
    }
    setSubmitting(true);
    try {
      await onConfirm(venda.id, motivo.trim());
      setMotivo('');
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Erro ao anular documento.');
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
          className="bg-white rounded-xl border border-slate-200 max-w-md w-full shadow-2xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/70">
            <div className="flex items-center gap-2 text-rose-900">
              <AlertTriangle size={18} />
              <h3 className="text-sm font-bold">Anular Documento Fiscal</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            <p className="text-slate-700 leading-relaxed">
              O documento <strong className="font-mono text-slate-950">{venda.numero_factura}</strong> ({venda.cliente} ·{' '}
              <span className="font-mono tabular-nums font-semibold">
                {venda.total_com_iva.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
              </span>
              ) será marcado como <strong>Anulado</strong>, preservando a sequência numérica e revertendo o stock e movimentos de caixa associados.
            </p>

            {error && (
              <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 font-medium">{error}</div>
            )}

            <div>
              <label className="block font-semibold text-slate-800 mb-1">Motivo da Anulação *</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={motivo}
                onChange={e => setMotivo(e.target.value)}
                placeholder="Ex: Emitida com NUIT incorreto / desistência do cliente antes da entrega..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-rose-700"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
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
                className="px-4 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white rounded-lg font-semibold cursor-pointer"
              >
                {submitting ? 'A anular...' : 'Confirmar Anulação'}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
