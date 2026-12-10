/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Download,
  Printer,
  Copy,
  Check,
  X
} from 'lucide-react';

interface SystemQrModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CLICKPAY_LOGO_PATH = '/assets/aistudio/clickpay-logo-transparente_050e4e60.png';
export const CLICKPAY_PRODUCTION_URL = 'https://clickpay.co.mz/';

export function getLiveDomainUrl(): string {
  if (typeof window === 'undefined') {
    return CLICKPAY_PRODUCTION_URL;
  }
  const { protocol, host, pathname } = window.location;
  // When accessed from an authenticated dev workspace URL (ais-dev-*),
  // rewrite to the public shared preview URL (ais-pre-*) so mobile scans open directly.
  const publicHost = host.startsWith('ais-dev-')
    ? host.replace(/^ais-dev-/, 'ais-pre-')
    : host;

  const cleanPath = pathname.endsWith('/index.html')
    ? pathname.slice(0, -'index.html'.length)
    : pathname;
  const normalizedPath = cleanPath.endsWith('/') ? cleanPath : `${cleanPath}/`;
  return `${protocol}//${publicHost}${normalizedPath}`;
}

interface QrMatrixData {
  size: number;
  path: string;
  data: Uint8Array | number[];
  badgeStart: number;
  badgeSize: number;
}

export function buildLiveQrMatrix(targetUrl: string): QrMatrixData | null {
  try {
    const createFn =
      (QRCode as unknown as { create?: typeof QRCode.create; default?: { create?: typeof QRCode.create } })
        ?.create ||
      (QRCode as unknown as { default?: { create?: typeof QRCode.create } })?.default?.create;

    if (!createFn) {
      return null;
    }

    // High (30%) error correction ensures 100% reliable mobile camera scans with center logo badge
    const qr = createFn(targetUrl, { errorCorrectionLevel: 'H' });
    const size = qr.modules.size;
    const data = qr.modules.data;

    // Reserve clean centered badge (~24% of modules) for the ClickPay logo
    const badgeModules = Math.max(7, Math.round(size * 0.24));
    const alignedBadge = badgeModules % 2 === size % 2 ? badgeModules : badgeModules + 1;
    const badgeStart = Math.floor((size - alignedBadge) / 2);
    const badgeEnd = badgeStart + alignedBadge;

    const parts: string[] = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const insideBadge =
          x >= badgeStart && x < badgeEnd && y >= badgeStart && y < badgeEnd;
        if (!insideBadge && data[y * size + x]) {
          parts.push(`M${x},${y}h1v1h-1z`);
        }
      }
    }

    return {
      size,
      path: parts.join(''),
      data,
      badgeStart,
      badgeSize: alignedBadge
    };
  } catch (err) {
    console.error('Erro ao construir matriz QR:', err);
    return null;
  }
}

async function fetchLogoAsDataUri(): Promise<string> {
  try {
    const res = await fetch(CLICKPAY_LOGO_PATH);
    if (!res.ok) throw new Error('Logo fetch failed');
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('FileReader failed'));
      reader.readAsDataURL(blob);
    });
  } catch {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${CLICKPAY_LOGO_PATH}`;
    }
    return CLICKPAY_LOGO_PATH;
  }
}

export function buildQrSvgMarkup(
  matrix: QrMatrixData,
  quietZone = 2,
  embeddedLogoHref?: string
): string {
  const total = matrix.size + quietZone * 2;
  const bx = matrix.badgeStart + quietZone;
  const by = matrix.badgeStart + quietZone;
  const bs = matrix.badgeSize;
  const logoPad = bs * 0.1;
  const logoHref = embeddedLogoHref || CLICKPAY_LOGO_PATH;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="Código QR ClickPay">`,
    `<rect width="${total}" height="${total}" fill="#FFFFFF"/>`,
    `<g transform="translate(${quietZone},${quietZone})">`,
    `<path d="${matrix.path}" fill="#0F172A"/>`,
    `</g>`,
    `<rect x="${bx}" y="${by}" width="${bs}" height="${bs}" rx="${(bs * 0.16).toFixed(2)}" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="0.25" shape-rendering="geometricPrecision"/>`,
    `<image href="${logoHref}" xlink:href="${logoHref}" x="${(bx + logoPad).toFixed(2)}" y="${(by + logoPad).toFixed(2)}" width="${(bs - logoPad * 2).toFixed(2)}" height="${(bs - logoPad * 2).toFixed(2)}" preserveAspectRatio="xMidYMid meet"/>`,
    `</svg>`
  ].join('');
}

export async function downloadLiveQrPng(targetUrl?: string): Promise<void> {
  const url = targetUrl || getLiveDomainUrl();
  const matrix = buildLiveQrMatrix(url);
  if (!matrix || typeof document === 'undefined') return;

  const quietZone = 2;
  const totalModules = matrix.size + quietZone * 2;
  const canvasSize = 1024;
  const scale = Math.floor(canvasSize / totalModules);
  const actualSize = totalModules * scale;

  const canvas = document.createElement('canvas');
  canvas.width = actualSize;
  canvas.height = actualSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, actualSize, actualSize);
  ctx.fillStyle = '#0F172A';

  const badgeEnd = matrix.badgeStart + matrix.badgeSize;
  for (let y = 0; y < matrix.size; y++) {
    for (let x = 0; x < matrix.size; x++) {
      const insideBadge =
        x >= matrix.badgeStart &&
        x < badgeEnd &&
        y >= matrix.badgeStart &&
        y < badgeEnd;
      if (!insideBadge && matrix.data[y * matrix.size + x]) {
        ctx.fillRect((x + quietZone) * scale, (y + quietZone) * scale, scale, scale);
      }
    }
  }

  // Draw central white badge + ClickPay logo
  const bx = (matrix.badgeStart + quietZone) * scale;
  const by = (matrix.badgeStart + quietZone) * scale;
  const bs = matrix.badgeSize * scale;
  const radius = Math.round(bs * 0.16);

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = Math.max(2, Math.round(scale * 0.25));
  ctx.beginPath();
  ctx.roundRect(bx, by, bs, bs, radius);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  await new Promise<void>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const pad = bs * 0.1;
        const maxW = bs - pad * 2;
        const maxH = bs - pad * 2;
        const ratio = Math.min(maxW / img.width, maxH / img.height);
        const drawW = img.width * ratio;
        const drawH = img.height * ratio;
        const dx = bx + (bs - drawW) / 2;
        const dy = by + (bs - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);
      } catch {
        // Fallback: keep QR cleanly without tainting canvas
      }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = CLICKPAY_LOGO_PATH;
  });

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = 'clickpay-qr.png';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadLiveQrSvg(targetUrl?: string): Promise<void> {
  const url = targetUrl || getLiveDomainUrl();
  const matrix = buildLiveQrMatrix(url);
  if (!matrix || typeof document === 'undefined') return;

  const dataUri = await fetchLogoAsDataUri();
  const svgMarkup = buildQrSvgMarkup(matrix, 2, dataUri);
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = 'clickpay-qr.svg';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(blobUrl);
}

export function SystemQrCodeSvg({
  className = 'w-56 h-56',
  targetUrl
}: {
  className?: string;
  targetUrl?: string;
}) {
  const resolvedUrl = useMemo(() => targetUrl || getLiveDomainUrl(), [targetUrl]);
  const matrix = useMemo(() => buildLiveQrMatrix(resolvedUrl), [resolvedUrl]);

  if (!matrix) {
    return (
      <div className="text-xs text-slate-500 py-8 text-center">
        Não foi possível gerar o código QR.
      </div>
    );
  }

  const quietZone = 2;
  const total = matrix.size + quietZone * 2;
  const bx = matrix.badgeStart + quietZone;
  const by = matrix.badgeStart + quietZone;
  const bs = matrix.badgeSize;
  const logoPad = bs * 0.1;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Código QR ClickPay"
      className={className}
    >
      <rect width={total} height={total} fill="#FFFFFF" />
      <g transform={`translate(${quietZone},${quietZone})`}>
        <path d={matrix.path} fill="#0F172A" />
      </g>
      <rect
        x={bx}
        y={by}
        width={bs}
        height={bs}
        rx={bs * 0.16}
        fill="#FFFFFF"
        stroke="#E2E8F0"
        strokeWidth={0.25}
        shapeRendering="geometricPrecision"
      />
      <image
        href={CLICKPAY_LOGO_PATH}
        x={bx + logoPad}
        y={by + logoPad}
        width={bs - logoPad * 2}
        height={bs - logoPad * 2}
        preserveAspectRatio="xMidYMid meet"
      />
    </svg>
  );
}

export default function SystemQrModal({
  isOpen,
  onClose
}: SystemQrModalProps) {
  const defaultLiveUrl = useMemo(() => getLiveDomainUrl(), [isOpen]);
  const [qrMode, setQrMode] = useState<'live' | 'production'>('live');
  const [copied, setCopied] = useState(false);

  const activeQrUrl = qrMode === 'production' ? CLICKPAY_PRODUCTION_URL : defaultLiveUrl;
  const hasQr = useMemo(() => Boolean(buildLiveQrMatrix(activeQrUrl)), [activeQrUrl]);
  const showProductionSwitch = defaultLiveUrl !== CLICKPAY_PRODUCTION_URL;

  const handleCopyUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(activeQrUrl).catch(() => undefined);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!isOpen) {
    return null;
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print"
        role="dialog"
        aria-modal="true"
        aria-labelledby="system-qr-modal-title"
      >
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
          {/* Header com Logótipo ClickPay */}
          <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src={CLICKPAY_LOGO_PATH}
                alt="ClickPay"
                className="h-9 w-auto object-contain shrink-0"
              />
              <div>
                <h2 id="system-qr-modal-title" className="text-sm font-semibold text-slate-950 leading-tight">
                  Código QR Oficial ClickPay
                </h2>
                <p className="text-[11px] text-slate-500">
                  Acesso rápido ao sistema em qualquer telemóvel
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg cursor-pointer transition-colors"
              aria-label="Fechar janela do código QR"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-4">
            {showProductionSwitch && (
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setQrMode('live')}
                  className={`py-1.5 px-2.5 rounded-md cursor-pointer transition-colors ${
                    qrMode === 'live'
                      ? 'bg-white text-slate-950 border border-slate-200 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Acesso Cloud Atual
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('production')}
                  className={`py-1.5 px-2.5 rounded-md cursor-pointer transition-colors ${
                    qrMode === 'production'
                      ? 'bg-white text-slate-950 border border-slate-200 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  clickpay.co.mz
                </button>
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center gap-3 min-h-[268px]">
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <SystemQrCodeSvg className="w-56 h-56 block" targetUrl={activeQrUrl} />
              </div>

              <div className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg">
                <span className="text-[11px] font-mono text-slate-600 truncate">
                  {activeQrUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="text-[11px] font-semibold text-blue-900 hover:text-blue-950 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Copiar endereço"
                >
                  {copied ? <Check size={13} className="text-emerald-700" /> : <Copy size={13} />}
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!hasQr}
                onClick={() => {
                  void downloadLiveQrPng(activeQrUrl);
                }}
                className="px-3 py-2.5 bg-blue-900 hover:bg-blue-950 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download size={14} />
                <span>Baixar PNG</span>
              </button>
              <button
                type="button"
                disabled={!hasQr}
                onClick={() => {
                  void downloadLiveQrSvg(activeQrUrl);
                }}
                className="px-3 py-2.5 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download size={14} />
                <span>Baixar SVG</span>
              </button>
              <button
                type="button"
                disabled={!hasQr}
                onClick={() => window.print()}
                className="px-3 py-2.5 bg-slate-900 hover:bg-slate-950 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Printer size={14} />
                <span>Imprimir</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Folha A4 Isolada para Impressão Directa */}
      <div
        data-a4-print-sheet="true"
        className="hidden print:block p-10 bg-white text-slate-950 font-sans"
      >
        <div className="max-w-lg mx-auto border border-slate-300 rounded-2xl p-8 space-y-8 text-center a4-avoid-break">
          <div className="flex items-center justify-center gap-4 border-b border-slate-200 pb-6">
            <img
              src={CLICKPAY_LOGO_PATH}
              alt="ClickPay"
              className="h-16 w-auto object-contain"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
            <div className="text-left">
              <h1 className="text-xl font-semibold text-slate-950">ClickPay Moçambique</h1>
              <p className="text-xs text-slate-600">
                Facturação em Meticais &amp; Gestão Empresarial
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-950">
              Aponte a câmara do telemóvel para aceder
            </h2>

            <div className="inline-block border border-slate-200 rounded-xl p-4 bg-white">
              <SystemQrCodeSvg className="w-72 h-72 block" targetUrl={activeQrUrl} />
            </div>

            <p className="text-xs font-mono text-slate-600 break-all">
              {activeQrUrl}
            </p>
          </div>

          <div className="border-t border-slate-200 pt-4 flex items-center justify-between text-[11px] text-slate-500">
            <span>NUIT 402302399 · NUEL 105086659</span>
            <span>+258 84 201 4173 · click@payrolltech.co.mz</span>
          </div>
        </div>
      </div>
    </>
  );
}
