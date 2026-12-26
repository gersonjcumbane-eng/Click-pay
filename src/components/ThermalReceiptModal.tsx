import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Printer, X, FileText } from 'lucide-react';
import QRCode from 'qrcode';
import { CompanyData, MetodoPagamentoComercial, SessaoPosItem, VendaItem } from '../types';
import { getResumoIvaPorTaxa } from '../db_tax';
import { computeDocumentHashCode } from '../utils/documentUtils';

export interface ThermalReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: CompanyData;
  venda?: VendaItem | null;
  sessaoZ?: SessaoPosItem | null;
  armazemNome?: string;
  onOpenA4?: () => void;
}

const DOC_LABELS: Record<string, string> = {
  FT: 'FACTURA',
  FR: 'FACTURA-RECIBO',
  VD: 'VENDA A DINHEIRO',
  NC: 'NOTA DE CRÉDITO',
  ND: 'NOTA DE DÉBITO',
  GR: 'GUIA DE REMESSA',
  GT: 'GUIA DE TRANSPORTE',
  PF: 'PRÓ-FORMA',
  RC: 'RECIBO'
};

const METHOD_LABELS: Record<MetodoPagamentoComercial, string> = {
  Caixa: 'Numerário',
  'M-Pesa': 'M-Pesa',
  'E-Mola': 'e-Mola',
  TPA: 'TPA / Cartão',
  Transferencia_Bancaria: 'Transf. Bancária',
  Outro: 'Outro'
};

function fmtMzn(val: number): string {
  return `${(Number(val) || 0).toLocaleString('pt-MZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} MT`;
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function ThermalReceiptModal({
  isOpen,
  onClose,
  company,
  venda,
  sessaoZ,
  armazemNome,
  onOpenA4
}: ThermalReceiptModalProps) {
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const receiptRef = useRef<HTMLDivElement | null>(null);

  const hashCode = useMemo(() => {
    if (!venda) return '';
    return venda.hash_controlo || computeDocumentHashCode(venda.numero_factura, venda.total_com_iva, company.nuit);
  }, [venda, company.nuit]);

  const ivaBreakdown = useMemo(() => {
    if (!venda) return [];
    return getResumoIvaPorTaxa(venda);
  }, [venda]);

  useEffect(() => {
    let active = true;
    if (!isOpen || !venda) {
      setQrDataUrl('');
      return;
    }
    const verifyText = JSON.stringify({
      doc: venda.numero_factura,
      nuit: company.nuit,
      total: Number(venda.total_com_iva || 0).toFixed(2),
      hash: hashCode,
      data: venda.data
    });
    QRCode.toDataURL(verifyText, {
      margin: 1,
      width: 140,
      color: { dark: '#0f172a', light: '#ffffff' }
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, venda, company.nuit, hashCode]);

  if (!isOpen || (!venda && !sessaoZ)) return null;

  const handlePrint = () => {
    if (!receiptRef.current) return;
    const widthCss = paperWidth === '58mm' ? '58mm' : '80mm';
    const fontSizeCss = paperWidth === '58mm' ? '10px' : '11.5px';
    const clonedHtml = receiptRef.current.innerHTML;
    const docHtml = `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(venda?.numero_factura || sessaoZ?.numero_sessao || 'Talão')}</title>
  <style>
    @page { size: ${widthCss} auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0 auto;
      padding: 2mm;
      width: ${widthCss};
      font-family: "Courier New", Courier, monospace;
      font-size: ${fontSizeCss};
      line-height: 1.35;
      color: #000;
      background: #fff;
    }
    .tr-center { text-align: center; }
    .tr-right { text-align: right; }
    .tr-bold { font-weight: 700; }
    .tr-sep { border-top: 1px dashed #000; margin: 6px 0; }
    .tr-row { display: flex; justify-content: space-between; gap: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: ${fontSizeCss}; }
    th, td { padding: 2px 0; vertical-align: top; }
    img { display: block; margin: 6px auto 2px; max-width: 110px; }
  </style>
</head>
<body>${clonedHtml}</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentWindow?.document;
    if (frameDoc) {
      frameDoc.open();
      frameDoc.write(docHtml);
      frameDoc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 1000);
        }
      }, 220);
    } else if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  const docTitle = venda ? DOC_LABELS[venda.tipo_documento || 'FR'] || 'DOCUMENTO' : 'FECHO DE CAIXA (Z)';
  const isCompact = paperWidth === '58mm';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <div>
              <h3 className="text-sm font-semibold text-slate-950">
                Impressão Térmica ({paperWidth})
              </h3>
              <p className="text-[11px] text-slate-500">
                {venda ? `${venda.numero_factura} · ${venda.cliente}` : sessaoZ?.numero_sessao}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex bg-slate-200/80 p-0.5 rounded-md">
                {(['80mm', '58mm'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setPaperWidth(w)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer transition-colors ${
                      paperWidth === w
                        ? 'bg-white text-slate-950 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar impressão térmica"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Preview area */}
          <div className="flex-1 overflow-y-auto p-6 bg-slate-100 flex justify-center">
            <div
              ref={receiptRef}
              className={`bg-white border border-slate-200 shadow-xs text-slate-950 font-mono leading-snug ${
                isCompact ? 'w-[228px] p-3 text-[10px]' : 'w-[304px] p-4 text-[11.5px]'
              }`}
            >
              {/* Cabeçalho Empresa */}
              <div className="tr-center text-center space-y-0.5">
                <div className="tr-bold font-bold text-xs uppercase">{company.nome}</div>
                <div>NUIT: {company.nuit || 'N/D'}</div>
                {company.endereco && <div className="text-[10px]">{company.endereco}</div>}
                {company.telefone && <div className="text-[10px]">Tel: {company.telefone}</div>}
              </div>

              <div className="tr-sep border-t border-dashed border-slate-400 my-2.5" />

              <div className="tr-center text-center space-y-0.5">
                <div className="tr-bold font-bold">{docTitle}</div>
                <div className="tr-bold font-bold">
                  {venda ? venda.numero_factura : sessaoZ?.numero_sessao}
                </div>
                <div className="text-[10px]">
                  {venda
                    ? `${venda.data} · ${new Date(venda.emitido_em || Date.now()).toLocaleTimeString('pt-MZ', {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}`
                    : `Abertura: ${new Date(sessaoZ!.aberto_em).toLocaleString('pt-MZ')}`}
                </div>
                {(armazemNome || sessaoZ?.armazem_nome) && (
                  <div className="text-[10px]">Local: {armazemNome || sessaoZ?.armazem_nome}</div>
                )}
              </div>

              {venda ? (
                <>
                  <div className="tr-sep border-t border-dashed border-slate-400 my-2.5" />

                  <div className="space-y-0.5 text-[10px]">
                    <div>
                      <span className="font-bold">Cliente:</span> {venda.cliente}
                    </div>
                    {venda.nuit_cliente && (
                      <div>
                        <span className="font-bold">NUIT:</span> {venda.nuit_cliente}
                      </div>
                    )}
                    <div>
                      <span className="font-bold">Estado:</span> {venda.estado}
                    </div>
                  </div>

                  {venda.estado === 'Anulado' && (
                    <div className="my-2 p-1.5 border border-slate-900 text-center font-bold text-[10px]">
                      *** DOCUMENTO ANULADO ***
                      {venda.motivo_anulacao && <div className="font-normal">{venda.motivo_anulacao}</div>}
                    </div>
                  )}

                  <div className="tr-sep border-t border-dashed border-slate-400 my-2.5" />

                  {/* Itens */}
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-dashed border-slate-400 text-[10px]">
                        <th className="text-left pb-1">Artigo / Desc.</th>
                        <th className="text-right pb-1">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(Array.isArray(venda.linhas) && venda.linhas.length > 0
                        ? venda.linhas
                        : [
                            {
                              id: 'l0',
                              descricao: venda.descricao,
                              quantidade: Number(venda.quantidade) || 1,
                              preco_unitario:
                                (Number(venda.valor_base) || 0) / Math.max(1, Number(venda.quantidade) || 1),
                              taxa_iva: venda.taxa_iva,
                              subtotal_base: venda.valor_base,
                              valor_desconto: venda.valor_desconto || 0,
                              valor_iva: venda.valor_iva,
                              total_com_iva: venda.total_com_iva
                            }
                          ]
                      ).map((l, idx) => (
                        <tr key={l.id || idx}>
                          <td className="py-1 pr-1">
                            <div className="font-semibold leading-tight">{l.descricao}</div>
                            <div className="text-[9.5px] text-slate-600">
                              {l.quantidade} x {fmtMzn(l.preco_unitario)}
                              {(l.desconto_percentual || 0) > 0 ? ` (-${l.desconto_percentual}%)` : ''} · IVA{' '}
                              {l.taxa_iva}%
                            </div>
                          </td>
                          <td className="py-1 text-right whitespace-nowrap align-top">
                            {fmtMzn(l.total_com_iva)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="tr-sep border-t border-dashed border-slate-400 my-2.5" />

                  {/* Totais */}
                  <div className="space-y-0.5 tabular-nums">
                    <div className="tr-row flex justify-between">
                      <span>Subtotal (s/ IVA)</span>
                      <span>{fmtMzn(venda.valor_base)}</span>
                    </div>
                    {(venda.valor_desconto || 0) > 0 && (
                      <div className="tr-row flex justify-between">
                        <span>Descontos</span>
                        <span>-{fmtMzn(venda.valor_desconto || 0)}</span>
                      </div>
                    )}
                    <div className="tr-row flex justify-between">
                      <span>IVA Total</span>
                      <span>{fmtMzn(venda.valor_iva)}</span>
                    </div>
                    <div className="tr-row tr-bold flex justify-between font-bold text-xs pt-1 border-t border-dashed border-slate-400">
                      <span>TOTAL</span>
                      <span>{fmtMzn(venda.total_com_iva)}</span>
                    </div>
                  </div>

                  {/* Resumo IVA */}
                  {ivaBreakdown.length > 0 && (
                    <>
                      <div className="tr-sep border-t border-dashed border-slate-400 my-2" />
                      <div className="text-[9.5px]">
                        <div className="tr-row flex justify-between font-bold mb-0.5">
                          <span>Taxa</span>
                          <span>Base</span>
                          <span>IVA</span>
                        </div>
                        {ivaBreakdown.map((b) => (
                          <div key={b.taxa} className="tr-row flex justify-between tabular-nums">
                            <span>{b.taxa}%</span>
                            <span>{b.incidencia.toFixed(2)}</span>
                            <span>{b.imposto.toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {/* Pagamentos e Troco */}
                  {Array.isArray(venda.pagamentos) && venda.pagamentos.length > 0 && (
                    <>
                      <div className="tr-sep border-t border-dashed border-slate-400 my-2" />
                      <div className="space-y-0.5 text-[10px] tabular-nums">
                        <div className="font-bold">Pagamentos:</div>
                        {venda.pagamentos.map((p) => (
                          <div key={p.id} className="tr-row flex justify-between">
                            <span>{METHOD_LABELS[p.metodo] || p.metodo}</span>
                            <span>{fmtMzn(p.valor)}</span>
                          </div>
                        ))}
                        {typeof venda.valor_entregue === 'number' && venda.valor_entregue > 0 && (
                          <div className="tr-row flex justify-between pt-0.5">
                            <span>Entregue</span>
                            <span>{fmtMzn(venda.valor_entregue)}</span>
                          </div>
                        )}
                        {typeof venda.troco === 'number' && venda.troco > 0 && (
                          <div className="tr-row tr-bold flex justify-between font-bold">
                            <span>Troco</span>
                            <span>{fmtMzn(venda.troco)}</span>
                          </div>
                        )}
                        {(venda.saldo_pendente || 0) > 0 && (
                          <div className="tr-row tr-bold flex justify-between font-bold">
                            <span>Em dívida</span>
                            <span>{fmtMzn(venda.saldo_pendente || 0)}</span>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  <div className="tr-sep border-t border-dashed border-slate-400 my-2.5" />

                  <div className="tr-center text-center text-[9.5px] space-y-1">
                    <div>Cód. Controlo: {hashCode}</div>
                    {qrDataUrl && <img src={qrDataUrl} alt="QR de verificação" className="mx-auto w-24 h-24" />}
                    <div>Processado por ClickPay ERP</div>
                    <div>Obrigado pela preferência!</div>
                  </div>
                </>
              ) : (
                sessaoZ && (
                  <>
                    <div className="tr-sep border-t border-dashed border-slate-400 my-2.5" />
                    <div className="space-y-0.5 text-[10px]">
                      <div>
                        <span className="font-bold">Operador:</span> {sessaoZ.operador}
                      </div>
                      <div>
                        <span className="font-bold">Estado:</span> {sessaoZ.estado}
                      </div>
                      {sessaoZ.fechado_em && (
                        <div>
                          <span className="font-bold">Fecho:</span>{' '}
                          {new Date(sessaoZ.fechado_em).toLocaleString('pt-MZ')}
                        </div>
                      )}
                      <div>
                        <span className="font-bold">Documentos:</span> {sessaoZ.qtd_documentos}
                      </div>
                    </div>

                    <div className="tr-sep border-t border-dashed border-slate-400 my-2.5" />
                    <div className="space-y-1 tabular-nums">
                      <div className="tr-row flex justify-between">
                        <span>Fundo de Maneio</span>
                        <span>{fmtMzn(sessaoZ.fundo_maneio)}</span>
                      </div>
                      <div className="tr-row tr-bold flex justify-between font-bold">
                        <span>Total Vendas</span>
                        <span>{fmtMzn(sessaoZ.total_vendas)}</span>
                      </div>
                    </div>

                    <div className="tr-sep border-t border-dashed border-slate-400 my-2" />
                    <div className="space-y-0.5 text-[10px] tabular-nums">
                      <div className="font-bold mb-0.5">Por Método de Pagamento:</div>
                      {Object.entries(sessaoZ.total_por_metodo || {}).length === 0 ? (
                        <div>Sem recebimentos registados</div>
                      ) : (
                        Object.entries(sessaoZ.total_por_metodo || {}).map(([m, val]) => (
                          <div key={m} className="tr-row flex justify-between">
                            <span>{METHOD_LABELS[m as MetodoPagamentoComercial] || m}</span>
                            <span>{fmtMzn(Number(val) || 0)}</span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="tr-sep border-t border-dashed border-slate-400 my-2" />
                    <div className="space-y-0.5 tabular-nums">
                      <div className="tr-row flex justify-between">
                        <span>Esperado em Caixa</span>
                        <span>{fmtMzn(sessaoZ.valor_esperado_caixa || 0)}</span>
                      </div>
                      {typeof sessaoZ.valor_contado === 'number' && (
                        <>
                          <div className="tr-row flex justify-between">
                            <span>Valor Contado</span>
                            <span>{fmtMzn(sessaoZ.valor_contado)}</span>
                          </div>
                          <div className="tr-row tr-bold flex justify-between font-bold">
                            <span>Diferença</span>
                            <span>{fmtMzn(sessaoZ.diferenca_caixa || 0)}</span>
                          </div>
                        </>
                      )}
                    </div>
                    {sessaoZ.observacoes && (
                      <div className="mt-2 text-[9.5px] border-t border-dashed border-slate-400 pt-1.5">
                        Obs: {sessaoZ.observacoes}
                      </div>
                    )}
                    <div className="tr-sep border-t border-dashed border-slate-400 my-2.5" />
                    <div className="tr-center text-center text-[9.5px]">Relatório Fecho Z · ClickPay ERP</div>
                  </>
                )
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-2">
            {onOpenA4 && venda ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenA4();
                }}
                className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText size={14} />
                <span>Abrir A4</span>
              </button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-950 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={14} />
                <span>Imprimir Talão ({paperWidth})</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
