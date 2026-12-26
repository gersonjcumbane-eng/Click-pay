export type BillingCycle = 'mensal' | 'anual';
export type PlanCode = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
export type OnboardingPlanKey = 'Starter' | 'Growth' | 'Business';

export interface ClickPayPlanSpec {
  id: OnboardingPlanKey;
  internalCode: Exclude<PlanCode, 'Platinum'>;
  name: string;
  segment: string;
  tagline: string;
  monthlyPriceMzn: number;
  annualMonthlyEquivalentMzn: number;
  annualTotalMzn: number;
  annualSavingsMzn: number;
  includedEmployees: number;
  includedUsersLabel: string;
  extraSlipFeeMzn: number;
  recommended?: boolean;
  features: string[];
}

export const ANNUAL_DISCOUNT_RATE = 0.2;
export const GATEWAY_TRANSFER_FEE_MZN = 35;

export const CLICKPAY_PLANS: ClickPayPlanSpec[] = [
  {
    id: 'Starter',
    internalCode: 'Bronze',
    name: 'Starter',
    segment: 'Microempresa',
    tagline: 'Para negócios em crescimento, lojas de bairro e prestadores de serviços.',
    monthlyPriceMzn: 5000,
    annualMonthlyEquivalentMzn: 4000,
    annualTotalMzn: 48000,
    annualSavingsMzn: 12000,
    includedEmployees: 5,
    includedUsersLabel: '1 utilizador',
    extraSlipFeeMzn: 120,
    features: [
      'Facturação multi-linha (FT, FR, VD, PF, NC, ND, GR, GT)',
      'Balcão POS rápido com talão térmico 58mm/80mm e QR Code',
      '1 utilizador incluído e conta corrente de clientes',
      'Até 5 colaboradores (+ 120 MT/recibo extra)',
      'Recibos de salário, IRPS (Lei 11/2025) & INSS',
      'Suporte técnico via WhatsApp e E-mail'
    ]
  },
  {
    id: 'Growth',
    internalCode: 'Silver',
    name: 'Profissional',
    segment: 'Pequena Empresa',
    tagline: 'Vendas, POS, orçamentos, promoções, rentabilidade e obrigações ao SISSMO.',
    monthlyPriceMzn: 8500,
    annualMonthlyEquivalentMzn: 6800,
    annualTotalMzn: 81600,
    annualSavingsMzn: 20400,
    includedEmployees: 20,
    includedUsersLabel: 'Até 5 utilizadores',
    extraSlipFeeMzn: 100,
    recommended: true,
    features: [
      'Tudo do plano Starter com até 5 utilizadores simultâneos',
      'Orçamentos e encomendas com conversão em 1 clique',
      'Tabelas de preços por cliente, promoções e simulador',
      'Relatórios de rentabilidade por artigo e comissões',
      'Até 20 colaboradores (+ 100 MT/recibo extra)',
      'Compras, stocks, CRM, SISSMO & Contratos (Lei 13/2023)'
    ]
  },
  {
    id: 'Business',
    internalCode: 'Gold',
    name: 'Empresarial',
    segment: 'Média Empresa',
    tagline: 'Multi-armazém, utilizadores ilimitados e contabilidade PGC-NIRF completa.',
    monthlyPriceMzn: 13000,
    annualMonthlyEquivalentMzn: 10400,
    annualTotalMzn: 124800,
    annualSavingsMzn: 31200,
    includedEmployees: 50,
    includedUsersLabel: 'Utilizadores ilimitados',
    extraSlipFeeMzn: 95,
    features: [
      'Tudo do plano Profissional com utilizadores ilimitados',
      'Gestão multi-armazém com transferências e auditoria de stock',
      'Fecho Z de caixa por armazém e operador POS',
      'Contabilidade PGC-NIRF: DRE, Balanço, IVA Modelo A e ISPC',
      'Até 50 colaboradores (+ 95 MT/recibo extra)',
      'Acompanhamento executivo prioritário'
    ]
  }
];

export function normalizePlanToInternal(plan?: string | null): PlanCode {
  const raw = String(plan || '').trim().toLowerCase();
  if (raw.includes('platinum')) return 'Platinum';
  if (raw.includes('gold') || raw.includes('business') || raw.includes('empresarial') || raw.includes('vitalicio')) {
    return 'Gold';
  }
  if (raw.includes('silver') || raw.includes('growth') || raw.includes('profissional')) {
    return 'Silver';
  }
  return 'Bronze';
}

export function normalizePlanToOnboarding(plan?: string | null): OnboardingPlanKey {
  const internal = normalizePlanToInternal(plan);
  if (internal === 'Silver') return 'Growth';
  if (internal === 'Gold' || internal === 'Platinum') return 'Business';
  return 'Starter';
}

export function getPlanSpec(plan?: string | null): ClickPayPlanSpec {
  const key = normalizePlanToOnboarding(plan);
  return CLICKPAY_PLANS.find((p) => p.id === key) || CLICKPAY_PLANS[0];
}

export function getPlanFeeMzn(plan?: string | null, cycle: BillingCycle = 'mensal'): number {
  const spec = getPlanSpec(plan);
  return cycle === 'anual' ? spec.annualTotalMzn : spec.monthlyPriceMzn;
}

export function getPlanMonthlyEquivalentMzn(plan?: string | null, cycle: BillingCycle = 'mensal'): number {
  const spec = getPlanSpec(plan);
  return cycle === 'anual' ? spec.annualMonthlyEquivalentMzn : spec.monthlyPriceMzn;
}

export function getPlanExtraSlipFeeMzn(plan?: string | null): number {
  return getPlanSpec(plan).extraSlipFeeMzn;
}

export function formatMzn(value: number, options?: { spaceGrouping?: boolean }): string {
  const fixed = Number(value || 0).toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const sep = options?.spaceGrouping ? ' ' : '.';
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return `${grouped},${decPart} MT`;
}
