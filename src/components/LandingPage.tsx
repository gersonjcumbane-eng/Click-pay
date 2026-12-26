/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  Download,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  QrCode,
  ReceiptText,
  Warehouse,
  X
} from 'lucide-react';
import SupportTicketModal, {
  buildSupportMailtoUrl,
  buildSupportWhatsAppUrl,
  CLICKPAY_SUPPORT
} from './SupportTicketModal';
import SystemQrModal, { SystemQrCodeSvg, downloadLiveQrPng } from './SystemQrModal';
import { BillingCycle, CLICKPAY_PLANS, formatMzn } from '../lib/pricing';
import heroErpImg from '../assets/images/hero_clickpay_erp_1798295552797.jpg';
import posBalcaoImg from '../assets/images/pos_balcao_moza_1798295551376.jpg';
import armazemStockImg from '../assets/images/armazem_gestao_stock_1798295553889.jpg';

interface LandingPageProps {
  onEnterLogin: () => void;
  onEnterRegister?: () => void;
  onEnterPlanDemo: (plan: 'Bronze' | 'Silver' | 'Gold') => void;
}

const CAPABILITIES = [
  {
    index: '01',
    title: 'Facturação multi-linha e conta corrente',
    summary:
      'Emita facturas (FT), facturas-recibo (FR), vendas a dinheiro (VD), pró-formas (PF), guias de remessa e transporte (GR/GT), notas de crédito e débito (NC/ND) com numeração sequencial, hash de controlo e anulação auditada.',
    meta: 'IVA 16% · 5% · 0% · Pagamentos mistos · Aging 0–90+ dias',
    featured: true
  },
  {
    index: '02',
    title: 'Balcão POS e talão térmico',
    summary:
      'Operação rápida de caixa com leitura de código de barras, cálculo de troco, abertura e fecho Z de turno e impressão térmica em 58mm ou 80mm com código QR verificável.',
    meta: 'Numerário · M-Pesa · e-Mola · TPA',
    featured: false
  },
  {
    index: '03',
    title: 'Orçamentos e encomendas',
    summary:
      'Registe propostas e encomendas de clientes com prazos de validade e converta em documento fiscal ou guia de remessa num único clique, sem duplicar baixas de stock.',
    meta: 'ORC · ENC · Conversão directa FT/FR/PF/GR',
    featured: false
  },
  {
    index: '04',
    title: 'Preços, promoções e rentabilidade',
    summary:
      'Crie tabelas por segmento de cliente, exceções por artigo e campanhas promocionais com datas e quantidade mínima. Acompanhe margem bruta real por produto, desempenho por vendedor e comissões com exportação CSV.',
    meta: 'Margem bruta · Dedução de NC · Simulador de preço',
    featured: true
  },
  {
    index: '05',
    title: 'Gestão salarial, IRPS e SISSMO',
    summary:
      'Cálculo salarial alinhado com a legislação moçambicana (Lei 11/2025 e Lei 13/2023), recibos em PDF, mapas de INSS e gestão contratual.',
    meta: 'IRPS · INSS · Contratos de trabalho',
    featured: false
  },
  {
    index: '06',
    title: 'Contabilidade PGC-NIRF',
    summary:
      'Diário geral, razão, balancete, demonstração de resultados, balanço, apuramento de IVA Modelo A e controlo trimestral de ISPC integrados com as vendas.',
    meta: 'PGC-NIRF · IVA Modelo A · ISPC Modelo 30',
    featured: false
  }
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Estruture o catálogo',
    detail: 'Cadastre artigos, serviços, códigos de barras, custos de compra e taxas de IVA aplicáveis.'
  },
  {
    step: '02',
    title: 'Organize lojas e preços',
    detail: 'Defina armazéns, saldos iniciais, tabelas de preços por cliente e campanhas promocionais.'
  },
  {
    step: '03',
    title: 'Orçamente e venda',
    detail: 'Converta encomendas ou opere no balcão POS com talão térmico, pagamentos parciais e guias.'
  },
  {
    step: '04',
    title: 'Acompanhe margens e fiscalidade',
    detail: 'Consulte rentabilidade por produto e vendedor, conta corrente e relatórios de fecho.'
  }
];

export default function LandingPage({
  onEnterLogin,
  onEnterRegister,
  onEnterPlanDemo
}: LandingPageProps) {
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('mensal');
  const [heroImgError, setHeroImgError] = useState(false);
  const [posImgError, setPosImgError] = useState(false);
  const [stockImgError, setStockImgError] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8F9FB] flex flex-col font-sans text-slate-900 antialiased selection:bg-slate-900 selection:text-white">
      {/* Header — strict 3-zone top bar contract */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand mark */}
          <a
            href="#top"
            className="flex items-center shrink-0 whitespace-nowrap"
            aria-label="ClickPay Moçambique"
          >
            <img
              src="/assets/brand/clickpay-logo.png"
              alt="ClickPay"
              className="h-10 w-auto object-contain"
              referrerPolicy="no-referrer"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
                const sibling = e.currentTarget.nextElementSibling as HTMLElement | null;
                if (sibling) sibling.style.display = 'inline';
              }}
            />
            <span className="hidden text-lg font-semibold tracking-tight text-slate-950 whitespace-nowrap">
              ClickPay
            </span>
          </a>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-slate-600">
            <a
              href="#funcionalidades"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Funcionalidades
            </a>
            <a
              href="#operacao"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              POS &amp; Stock
            </a>
            <a
              href="#planos"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Planos
            </a>
            <a
              href="#sobre"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Sobre Nós
            </a>
            <button
              type="button"
              onClick={onEnterLogin}
              className="hover:text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Entrar
            </button>
          </nav>

          {/* Zone 3: 1 primary action (+ compact mobile menu button) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEnterRegister || onEnterLogin}
              className="px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Criar Conta
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              aria-label="Abrir menu"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2 text-sm">
            {[
              { href: '#funcionalidades', label: 'Funcionalidades' },
              { href: '#operacao', label: 'POS & Stock' },
              { href: '#planos', label: 'Planos' },
              { href: '#sobre', label: 'Sobre Nós' },
              { href: '#contacto', label: 'Contactos' }
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-slate-700 font-medium border-b border-slate-100 last:border-b-0"
              >
                {item.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onEnterLogin();
              }}
              className="w-full text-left py-2 text-blue-900 font-semibold"
            >
              Entrar na minha conta
            </button>
          </div>
        )}
      </header>

      {/* Hero — asymmetric 2-column split + full-width fact strip */}
      <section id="top" className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-10 lg:pt-16 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-[12px] font-medium text-blue-900">
                ClickPay Moçambique · Vendas, Facturação &amp; Gestão Empresarial
              </p>

              <h1 className="text-[clamp(2.25rem,3.8vw,3.35rem)] font-semibold text-slate-950 tracking-tight leading-[1.08] text-balance">
                Facturação profissional, balcão POS e controlo de margens num único sistema.
              </h1>

              <p className="text-[15px] sm:text-base text-slate-600 leading-relaxed max-w-xl">
                Emita documentos fiscais em Meticais, venda rápido no balcão com código de barras e
                talão térmico, organize múltiplos armazéns, aplique tabelas de preços e promoções e
                feche a contabilidade e os salários na mesma plataforma.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onEnterRegister || onEnterLogin}
                  className="px-5 py-2.5 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-[13px] font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Criar Conta</span>
                  <ArrowRight size={15} />
                </button>

                <button
                  type="button"
                  onClick={onEnterLogin}
                  className="px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Aceder ao Painel
                </button>

                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="px-3.5 py-2.5 text-slate-700 hover:text-slate-950 text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <QrCode size={15} className="text-blue-900" />
                  <span>Ver Código QR</span>
                </button>
              </div>

              <div className="pt-2 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Moçambique (MZN)</span>
                <span aria-hidden="true">·</span>
                <span>IVA, ISPC e PGC-NIRF</span>
                <span aria-hidden="true">·</span>
                <span>IRPS (Lei 11/2025)</span>
                <span aria-hidden="true">·</span>
                <span>Dados isolados por empresa</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] sm:min-h-[360px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative">
                {!heroImgError ? (
                  <img
                    src={heroErpImg}
                    alt="Equipa empresarial moçambicana a gerir facturação e vendas no escritório"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-200 p-8 text-center">
                    <BarChart3 size={40} className="text-slate-400 mb-3" />
                    <p className="text-sm font-semibold">ClickPay ERP Moçambique</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Facturação, POS, Multi-Armazém e Contabilidade
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-column summary strip below hero */}
          <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            <div className="space-y-1">
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-950">
                FT · FR · VD · NC · GR
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Séries fiscais sequenciais, imutáveis após emissão e validadas com QR Code.
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-950">
                58mm / 80mm POS
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Venda de balcão com código de barras, pagamentos mistos e Fecho Z de caixa.
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-950">
                Multi-Armazém
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Saldos separados por loja ou depósito com transferências e histórico auditável.
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-950">
                IVA 16% · 5% · 0%
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Documentos multi-taxa, tabelas de preços, promoções e margens por vendedor.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities — Asymmetric bento grid */}
      <section id="funcionalidades" className="py-16 md:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
        <div className="max-w-2xl space-y-2.5 mb-10">
          <p className="text-[12px] font-medium text-blue-900">Plataforma Integrada</p>
          <h2 className="text-2xl sm:text-3xl font-semibold text-slate-950 tracking-tight text-balance">
            Tudo o que uma operação comercial precisa do orçamento ao fecho fiscal
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sem folhas de cálculo paralelas nem registos duplicados: cada venda actualiza o stock,
            a conta corrente do cliente, os relatórios de rentabilidade e os mapas contabilísticos.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {CAPABILITIES.map((cap) => (
            <div
              key={cap.index}
              className={`bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5 ${
                cap.featured ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="space-y-2.5">
                <p className="text-xs font-mono tabular-nums text-slate-400">{cap.index}.</p>
                <h3 className="text-lg font-semibold text-slate-950 tracking-tight">{cap.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">{cap.summary}</p>
              </div>
              <p className="text-xs text-slate-500 pt-4 border-t border-slate-100">{cap.meta}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Operational Showcase — POS & Multi-Warehouse */}
      <section id="operacao" className="bg-white border-y border-slate-200 py-16 md:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
          {/* Showcase 1: POS */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6">
              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!posImgError ? (
                  <img
                    src={posBalcaoImg}
                    alt="Balcão de atendimento com terminal POS, impressora térmica e leitor de código de barras"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={() => setPosImgError(true)}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-500">
                    <ReceiptText size={36} className="mb-2" />
                    <span className="text-xs font-medium">Balcão POS &amp; Talão Térmico</span>
                  </div>
                )}
              </div>
            </div>
            <div className="lg:col-span-6 space-y-5">
              <p className="text-[12px] font-medium text-blue-900">Frente de Loja</p>
              <h2 className="text-2xl sm:text-3xl font-semibold text-slate-950 tracking-tight text-balance">
                Balcão POS desenhado para atender sem filas e fechar o turno sem falhas
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Pesquise por nome ou leia o código de barras com tecla Enter. Aplique automaticamente
                a tabela de preços do cliente ou a melhor promoção em vigor, registe pagamentos
                simples ou divididos entre numerário, M-Pesa, e-Mola e TPA e imprima talão térmico
                com código QR.
              </p>
              <ul className="space-y-2.5 text-sm text-slate-700 pt-1">
                <li className="flex items-start gap-2.5">
                  <Check size={16} className="text-blue-900 shrink-0 mt-0.5" />
                  <span>Abertura e fecho Z com cálculo automático de esperado em caixa e diferença.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={16} className="text-blue-900 shrink-0 mt-0.5" />
                  <span>Impressão térmica em 58mm e 80mm com resumo de IVA por taxa e troco.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={16} className="text-blue-900 shrink-0 mt-0.5" />
                  <span>Atribuição directa do operador para apurar produtividade e comissões.</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Showcase 2: Multi-Warehouse */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center pt-12 border-t border-slate-100">
            <div className="lg:col-span-6 order-2 lg:order-1 space-y-5">
              <p className="text-[12px] font-medium text-blue-900">Stock &amp; Logística</p>
              <h2 className="text-2xl sm:text-3xl font-semibold text-slate-950 tracking-tight text-balance">
                Controlo real de stock entre lojas, depósitos e entregas
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Cada armazém mantém o seu saldo próprio por artigo. Transfira mercadoria entre
                unidades, registe entradas, saídas ou ajustes com motivo obrigatório e exporte o
                histórico completo de movimentos em CSV.
              </p>
              <ul className="space-y-2.5 text-sm text-slate-700 pt-1">
                <li className="flex items-start gap-2.5">
                  <Check size={16} className="text-blue-900 shrink-0 mt-0.5" />
                  <span>Bloqueio automático de transferências sem saldo disponível na origem.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={16} className="text-blue-900 shrink-0 mt-0.5" />
                  <span>Conversão de Guias de Remessa em Factura sem duplicar baixas de stock.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={16} className="text-blue-900 shrink-0 mt-0.5" />
                  <span>Reposição imediata ao anular documentos fiscais ou emitir notas de crédito.</span>
                </li>
              </ul>
            </div>
            <div className="lg:col-span-6 order-1 lg:order-2">
              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!stockImgError ? (
                  <img
                    src={armazemStockImg}
                    alt="Armazém comercial organizado para controlo de stock multi-localização"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={() => setStockImgError(true)}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-500">
                    <Warehouse size={36} className="mb-2" />
                    <span className="text-xs font-medium">Gestão Multi-Armazém</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow — 4 sequential steps separated by hairlines */}
      <section className="py-14 md:py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="space-y-1.5">
            <p className="text-[12px] font-medium text-blue-900">Como Funciona</p>
            <h2 className="text-2xl font-semibold text-slate-950 tracking-tight">
              Da criação de conta ao primeiro documento emitido
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Implementação directa no browser sem instalação local
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-slate-200">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="pt-6 pb-4 pr-6 lg:border-r lg:last:border-r-0 lg:pl-6 lg:first:pl-0 border-b lg:border-b-0 border-slate-200 space-y-2"
            >
              <span className="text-xs font-mono tabular-nums text-blue-900 font-semibold">
                {item.step}.
              </span>
              <h3 className="text-sm font-semibold text-slate-950">{item.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Plans & Pricing */}
      <section id="planos" className="bg-white border-t border-slate-200 py-16 md:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl space-y-2">
              <p className="text-[12px] font-medium text-blue-900">
                Planos em Meticais · Sem risco cambial
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold text-slate-950 tracking-tight text-balance">
                Escolha o plano adequado ao ritmo da sua empresa
              </h2>
              <p className="text-sm text-slate-600">
                Subscrição clara em Meticais com acesso imediato após activação da conta.
              </p>
            </div>

            <div
              role="group"
              aria-label="Ciclo de faturação"
              className="inline-flex items-center bg-slate-100 rounded-lg p-1 self-start md:self-auto shrink-0"
            >
              <button
                type="button"
                onClick={() => setBillingCycle('mensal')}
                className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  billingCycle === 'mensal'
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mensal
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('anual')}
                className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  billingCycle === 'anual'
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Anual (-20%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {CLICKPAY_PLANS.map((plan) => {
              const displayMonthly =
                billingCycle === 'anual' ? plan.annualMonthlyEquivalentMzn : plan.monthlyPriceMzn;
              const isRecommended = Boolean(plan.recommended);
              const isEnterprise = plan.internalCode === 'Gold';

              return (
                <div
                  key={plan.id}
                  className={`rounded-xl p-6 flex flex-col justify-between space-y-6 ${
                    isRecommended
                      ? 'bg-[#F8F9FB] border-2 border-blue-900'
                      : 'bg-white border border-slate-200'
                  }`}
                >
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`text-xs font-semibold ${
                            isRecommended ? 'text-blue-900' : 'text-slate-500'
                          }`}
                        >
                          {plan.name} · {plan.segment}
                        </p>
                        {isRecommended && (
                          <span className="text-[11px] font-semibold text-blue-900">Recomendado</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{plan.tagline}</p>
                    </div>

                    <div className="pt-4 border-t border-slate-200/80 space-y-1">
                      <div>
                        <span
                          className={`text-2xl font-semibold font-mono tabular-nums ${
                            isRecommended ? 'text-blue-900' : 'text-slate-950'
                          }`}
                        >
                          {formatMzn(displayMonthly)}
                        </span>
                        <span className="text-xs text-slate-500"> / mês</span>
                      </div>
                      {billingCycle === 'anual' ? (
                        <p className="text-[11px] text-emerald-800 font-medium tabular-nums">
                          Facturado {formatMzn(plan.annualTotalMzn)}/ano · Poupe {formatMzn(plan.annualSavingsMzn)}
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Ou {formatMzn(plan.annualMonthlyEquivalentMzn)}/mês no plano anual
                        </p>
                      )}
                    </div>

                    <ul className="space-y-2.5 text-xs text-slate-700 pt-2">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            size={14}
                            className={`${isRecommended ? 'text-blue-900' : 'text-slate-500'} shrink-0 mt-0.5`}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => onEnterPlanDemo(plan.internalCode)}
                    className={`w-full py-2.5 font-semibold rounded-lg text-xs cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      isRecommended
                        ? 'bg-blue-900 hover:bg-blue-950 text-white'
                        : isEnterprise
                        ? 'bg-slate-900 hover:bg-slate-950 text-white'
                        : 'bg-white hover:bg-slate-50 text-slate-900 border border-slate-300'
                    }`}
                  >
                    Escolher {plan.name}
                  </button>
                </div>
              );
            })}
          </div>

          <p className="mt-6 text-xs text-slate-500 leading-relaxed max-w-4xl">
            Valores apresentados em Meticais (MZN). Cada plano inclui o pacote completo de módulos indicado e base de colaboradores; recibos de salário acima do limite do plano são contabilizados por documento processado.
          </p>
        </div>
      </section>

      {/* Sobre Nós */}
      <section id="sobre" className="bg-[#F8F9FB] border-t border-slate-200 py-16 md:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-8 space-y-3">
              <p className="text-[12px] font-medium text-blue-900">Sobre Nós</p>
              <h2 className="text-2xl sm:text-3xl font-semibold text-slate-950 tracking-tight text-balance">
                Software concebido para a realidade comercial e fiscal de Moçambique
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                A ClickPay Moçambique desenvolve tecnologia de vendas, facturação electrónica e
                gestão empresarial adaptada às normas fiscais e laborais nacionais. Reunimos balcão
                POS, multi-armazém, gestão de clientes, processamento de salários e contabilidade
                PGC-NIRF num único ambiente seguro e auditável.
              </p>
            </div>

            <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-6 space-y-2">
              <p className="text-xs font-semibold text-slate-950">Sede &amp; Atendimento</p>
              <p className="text-sm font-medium text-slate-800">Bairro São Dâmaso, Machava Q4</p>
              <p className="text-xs text-slate-500">Matola · Moçambique</p>
              <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 font-mono">
                NUIT 402302399 · NUEL 105086659
              </p>
            </div>
          </div>

          <div className="pt-10 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-950">01. Missão</p>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Tornar a facturação, o controlo de stock e a conformidade fiscal simples e
                acessíveis às micro, pequenas e médias empresas em todo o país.
              </p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-950">02. Visão</p>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Ser a plataforma de referência para gestão comercial, facturação e administração
                empresarial em Moçambique pela fiabilidade técnica e rigor documental.
              </p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-950">03. Valores</p>
              <p className="text-[13px] text-slate-600 leading-relaxed">
                Rigor legal e fiscal · Transparência de preços em Meticais · Isolamento e segurança
                dos dados de cada empresa · Suporte directo e próximo do cliente.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Contactos */}
      <section id="contacto" className="bg-white border-t border-slate-200 py-14 md:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[12px] font-medium text-blue-900">Contactos</p>
              <h2 className="text-xl sm:text-2xl font-semibold text-slate-950 tracking-tight">
                Fale com a nossa equipa
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSupportModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              <MessageCircle size={15} />
              <span>Abrir Suporte</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-[#F8F9FB] rounded-xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2 text-slate-950">
                <Phone size={15} className="text-blue-900" />
                <span className="text-xs font-semibold">Telemóvel &amp; WhatsApp</span>
              </div>
              <div className="space-y-2 text-[13px] font-mono tabular-nums text-slate-700">
                <div className="flex items-center justify-between gap-2">
                  <a href="tel:+258842014173" className="hover:text-blue-900 transition-colors">
                    +258 84 201 4173
                  </a>
                  <a
                    href={buildSupportWhatsAppUrl({ number: CLICKPAY_SUPPORT.whatsappPrimaryNumber })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-sans text-[11px] font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                  >
                    WhatsApp
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <a href="tel:+258861390061" className="hover:text-blue-900 transition-colors">
                    +258 86 139 0061
                  </a>
                  <a
                    href={buildSupportWhatsAppUrl({ number: CLICKPAY_SUPPORT.whatsappSecondaryNumber })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-sans text-[11px] font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                  >
                    WhatsApp
                  </a>
                </div>
              </div>
            </div>

            <div className="bg-[#F8F9FB] rounded-xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2 text-slate-950">
                <Mail size={15} className="text-blue-900" />
                <span className="text-xs font-semibold">E-mail</span>
              </div>
              <div className="space-y-1 text-[13px] text-slate-700">
                <a
                  href={buildSupportMailtoUrl()}
                  className="text-blue-900 hover:underline font-medium break-all block"
                >
                  {CLICKPAY_SUPPORT.emailPrimary}
                </a>
                <a
                  href={buildSupportMailtoUrl()}
                  className="text-blue-900 hover:underline font-medium break-all block"
                >
                  {CLICKPAY_SUPPORT.emailCc}
                </a>
                <p className="text-xs text-slate-500 pt-1">
                  Atendimento comercial e suporte técnico
                </p>
              </div>
            </div>

            <div className="bg-[#F8F9FB] rounded-xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2 text-slate-950">
                <MapPin size={15} className="text-blue-900" />
                <span className="text-xs font-semibold">Endereço Físico</span>
              </div>
              <div className="space-y-1 text-[13px] text-slate-700 leading-relaxed">
                <p className="font-medium text-slate-900">Bairro São Dâmaso, Machava Q4</p>
                <p className="text-xs text-slate-500">Matola · Moçambique</p>
              </div>
            </div>

            <div className="bg-[#F8F9FB] rounded-xl border border-slate-200 p-5 space-y-3 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 text-slate-950">
                <div className="flex items-center gap-2">
                  <QrCode size={15} className="text-blue-900" />
                  <span className="text-xs font-semibold">Código QR</span>
                </div>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="text-[11px] font-semibold text-blue-900 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Ampliar
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="bg-white border border-slate-200 rounded-lg p-1.5 shrink-0 cursor-pointer hover:border-blue-900 transition-colors"
                  aria-label="Ampliar Código QR ClickPay"
                >
                  <SystemQrCodeSvg className="w-16 h-16 block" />
                </button>
                <div className="space-y-1.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => downloadLiveQrPng()}
                    className="w-full px-3 py-1.5 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Download size={12} />
                    <span>Baixar PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrModalOpen(true)}
                    className="w-full px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    SVG / Imprimir
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <SupportTicketModal
        isOpen={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        canalOrigem="Landing Page ClickPay"
      />

      <SystemQrModal isOpen={qrModalOpen} onClose={() => setQrModalOpen(false)} />

      {/* Quiet Footer */}
      <footer className="bg-slate-950 text-slate-400 py-8 border-t border-slate-900 text-xs mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-slate-200 font-semibold">ClickPay Moçambique</p>
            <p className="text-[11px] text-slate-500">
              © 2026 ClickPay Moçambique · NUIT 402302399 · NUEL 105086659
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px]">
            <a href="#funcionalidades" className="hover:text-white transition-colors">
              Funcionalidades
            </a>
            <a href="#operacao" className="hover:text-white transition-colors">
              POS &amp; Stock
            </a>
            <a href="#planos" className="hover:text-white transition-colors">
              Planos
            </a>
            <a href="#sobre" className="hover:text-white transition-colors">
              Sobre Nós
            </a>
            <a href="#contacto" className="hover:text-white transition-colors">
              Contactos
            </a>
          </div>
          <p className="text-[11px] text-slate-500">
            IRPS (Lei 11/2025) · Lei do Trabalho 13/2023 · PGC-NIRF · IVA/ISPC
          </p>
        </div>
      </footer>
    </div>
  );
}
