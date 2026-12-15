import crypto from 'crypto';

export type MobileOperator = 'MPESA' | 'EMOLA' | 'MKESH';
export type IntegrationMode = 'LIVE_API' | 'SANDBOX_API' | 'SIMULATION';
export type PaymentDirection = 'B2C' | 'C2B' | 'B2B' | 'REVERSAL';
export type DirectDebitFrequency = '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08';

export const DIRECT_DEBIT_FREQUENCY_LABELS: Record<DirectDebitFrequency, string> = {
  '01': 'Única (Uma vez)',
  '02': 'Diária',
  '03': 'Semanal',
  '04': 'Mensal',
  '05': 'Trimestral',
  '06': 'Semestral',
  '07': 'Anual',
  '08': 'Sob Demanda'
};

export interface DirectDebitMandate {
  id: string;
  companyId?: string;
  operator: 'MPESA';
  msisdn: string;
  serviceProviderCode: string;
  thirdPartyReference: string;
  thirdPartyConversationId: string;
  agreedTC: '1' | '0';
  frequency?: DirectDebitFrequency;
  firstPaymentDate?: string;
  startRangeOfDays?: string;
  endRangeOfDays?: string;
  expiryDate?: string;
  mandateId?: string;
  msisdnToken?: string;
  transactionReference?: string;
  conversationId?: string;
  customerName?: string;
  status: 'PENDENTE' | 'ATIVO' | 'SIMULADO_ATIVO' | 'REJEITADO' | 'CANCELADO';
  mode: IntegrationMode;
  simulated: boolean;
  responseCode?: string;
  responseMessage: string;
  createdAt: string;
  webhookConfirmedAt?: string;
}

export interface MobileMoneyTransaction {
  id: string;
  companyId?: string;
  direction: PaymentDirection;
  operator: MobileOperator;
  msisdn: string;
  receiverPartyCode?: string;
  amount: number;
  currency: 'MZN';
  reference: string;
  thirdPartyReference: string;
  operatorTransactionId?: string;
  conversationId?: string;
  beneficiaryName?: string;
  description?: string;
  status: 'INICIADO' | 'LIQUIDADO' | 'CONFIRMADO_OPERADORA' | 'SIMULADO_SUCESSO' | 'ESTORNADO' | 'FALHOU';
  mode: IntegrationMode;
  simulated: boolean;
  responseCode?: string;
  responseMessage: string;
  timestamp: string;
  webhookConfirmedAt?: string;
  reversedAt?: string;
  reversalTransactionId?: string;
  originalTransactionRef?: string;
}

export interface OperatorGatewayStatus {
  operator: MobileOperator;
  name: string;
  prefixes: string[];
  configured: boolean;
  env: 'sandbox' | 'production';
  mode: IntegrationMode;
  shortcodeMasked: string | null;
  requiredEnvVars: string[];
  missingEnvVars: string[];
  webhookPath: string;
  kycDocuments: string[];
  technicalRequirements: string[];
}

const mobileMoneyTransactions: MobileMoneyTransaction[] = [];
const directDebitMandates: DirectDebitMandate[] = [];

function maskShortcode(val?: string): string | null {
  const clean = String(val || '').trim();
  if (!clean) return null;
  if (clean.length <= 3) return '***';
  return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
}

/**
 * Normaliza números móveis moçambicanos para formato internacional 258XXXXXXXXX (12 dígitos).
 */
export function normalizeMozMsisdn(rawPhone: string): string {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('00258')) {
    digits = digits.slice(2);
  }
  if (digits.length === 9 && digits.startsWith('8')) {
    digits = `258${digits}`;
  } else if (digits.length === 10 && digits.startsWith('08')) {
    digits = `258${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Identifica automaticamente a operadora móvel pelo prefixo moçambicano:
 * - 84 / 85 -> Vodacom M-Pesa
 * - 86 / 87 -> Movitel e-Mola
 * - 82 / 83 -> Tmcel mKesh
 */
export function detectOperatorFromMsisdn(rawPhone: string): MobileOperator {
  const msisdn = normalizeMozMsisdn(rawPhone);
  const local = msisdn.startsWith('258') ? msisdn.slice(3) : msisdn;
  if (local.startsWith('86') || local.startsWith('87')) return 'EMOLA';
  if (local.startsWith('82') || local.startsWith('83')) return 'MKESH';
  return 'MPESA';
}

/**
 * Gera o Bearer Token oficial da Vodacom M-Pesa Open API usando encriptação RSA PKCS1 da API Key com a Public Key.
 */
export function generateMpesaBearerToken(apiKey: string, publicKeyRaw: string): string {
  const cleanedKey = publicKeyRaw.trim();
  const pem = cleanedKey.includes('BEGIN PUBLIC KEY')
    ? cleanedKey
    : `-----BEGIN PUBLIC KEY-----\n${cleanedKey.match(/.{1,64}/g)?.join('\n') || cleanedKey}\n-----END PUBLIC KEY-----`;

  const encrypted = crypto.publicEncrypt(
    {
      key: pem,
      padding: crypto.constants.RSA_PKCS1_PADDING
    },
    Buffer.from(apiKey.trim(), 'utf8')
  );
  return encrypted.toString('base64');
}

export function sanitizeMpesaAlnum(value: string, maxLen: number, fallback: string): string {
  const clean = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^0-9a-zA-Z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .trim();
  return clean || fallback.slice(0, maxLen);
}

export function cleanMpesaId(raw?: unknown): string {
  const str = String(raw ?? '').trim();
  if (!str || ['n/a', 'na', 'null', 'undefined', '-'].includes(str.toLowerCase())) {
    return '';
  }
  return str;
}

const MPESA_RESPONSE_CODES_PT: Record<string, string> = {
  'INS-0': 'Solicitação processada com sucesso.',
  'INS-1': 'Erro interno na plataforma M-Pesa.',
  'INS-6': 'Transação falhou.',
  'INS-9': 'Tempo limite da solicitação esgotado.',
  'INS-10': 'Transação duplicada.',
  'INS-13': 'Código curto (Shortcode) inválido.',
  'INS-15': 'Montante inválido utilizado.',
  'INS-17': 'Referência de transação inválida (deve ter 1 a 20 caracteres).',
  'INS-18': 'ID de transação inválido usado (deve ter 1 a 20 caracteres alfanuméricos).',
  'INS-20': 'Parâmetros obrigatórios em falta.',
  'INS-21': 'Falha na validação dos parâmetros.',
  'INS-23': 'Transação não encontrada na plataforma M-Pesa.',
  'INS-26': 'Moeda inválida utilizada (esperado MZN).',
  'INS-28': 'ID de conversa de terceiros inválido.',
  'INS-30': 'Descrição dos itens adquiridos inválida.',
  'INS-31': 'Descrição dos itens de pagamento inválida.',
  'INS-35': 'Esta transação não pertence à sua conta M-Pesa.',
  'INS-36': 'Termos e Condições do mandato inválidos (use 1 ou 0).',
  'INS-39': 'Data do primeiro pagamento inválida (formato YYYYMMDD).',
  'INS-40': 'Frequência de débito direto inválida (01 a 08).',
  'INS-41': 'Dia inicial do intervalo inválido (use 2 dígitos, ex: 01).',
  'INS-42': 'Dia final do intervalo inválido (use 2 dígitos, ex: 22).',
  'INS-43': 'Data de expiração do mandato inválida (formato YYYYMMDD).',
  'INS-990': 'Limite de valor da transação do cliente ultrapassado.',
  'INS-991': 'Limite de transações do cliente ultrapassado.',
  'INS-992': 'Vários limites de transação violados.',
  'INS-993': 'Limite de transações da organização ultrapassado.',
  'INS-994': 'Limite de valor de transação da organização ultrapassado.',
  'INS-995': 'Limite de transação única da API ultrapassado.',
  'INS-996': 'API utilizada fora do horário permitido.',
  'INS-997': 'API não ativada no portal Vodacom.',
  'INS-998': 'Mercado inválido (esperado vodacomMOZ).',
  'INS-2006': 'Saldo insuficiente na carteira empresarial M-Pesa.',
  'INS-2051': 'MSISDN inválido. Use formato moçambicano 25884XXXXXXX ou 25885XXXXXXX.'
};

export function describeMpesaResponseCode(code?: string, remoteDesc?: string, fallback?: string): string {
  const c = String(code || '').trim();
  if (c && MPESA_RESPONSE_CODES_PT[c]) {
    return remoteDesc ? `${MPESA_RESPONSE_CODES_PT[c]} (${remoteDesc})` : MPESA_RESPONSE_CODES_PT[c];
  }
  return remoteDesc || fallback || 'Resposta M-Pesa recebida.';
}

interface MpesaSessionCache {
  sessionId: string;
  fetchedAt: number;
  cacheKey: string;
}

let mpesaSessionCache: MpesaSessionCache | null = null;

function getMpesaConfig() {
  const env = (process.env.MPESA_ENV || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
  const apiVersion = (process.env.MPESA_API_VERSION || 'v2').toLowerCase() === 'v1' ? 'v1' : 'v2';
  const apiKey = (process.env.MPESA_API_KEY || '').trim();
  const publicKey = (process.env.MPESA_PUBLIC_KEY || '').trim();
  const shortcode = (process.env.MPESA_SHORTCODE || '').trim();
  const origin = (process.env.MPESA_ORIGIN || '*').trim();
  const webhookSecret = (process.env.MPESA_WEBHOOK_SECRET || '').trim();
  const missing: string[] = [];
  if (!apiKey) missing.push('MPESA_API_KEY');
  if (!publicKey) missing.push('MPESA_PUBLIC_KEY');
  if (!shortcode) missing.push('MPESA_SHORTCODE');
  const market = 'vodacomMOZ';
  const host = apiVersion === 'v2'
    ? 'openapi.m-pesa.com'
    : (env === 'production' ? 'api.vm.co.mz' : 'api.sandbox.vm.co.mz');
  const basePath = env === 'production'
    ? `/openapi/ipg/v2/${market}`
    : `/sandbox/ipg/v2/${market}`;
  return {
    env: env as 'sandbox' | 'production',
    apiVersion: apiVersion as 'v2' | 'v1',
    market,
    country: 'MOZ',
    currency: 'MZN',
    apiKey,
    publicKey,
    shortcode,
    origin,
    webhookSecret,
    configured: missing.length === 0,
    missing,
    host,
    basePath
  };
}

/**
 * Obtém (ou reutiliza em cache) a SessionID oficial da Vodacom M-Pesa OpenAPI v2 (/getSession/).
 */
export async function getMpesaSessionKey(
  cfg: ReturnType<typeof getMpesaConfig>,
  forceRefresh = false
): Promise<{ sessionId: string; freshlyCreated: boolean }> {
  const cacheKey = `${cfg.env}:${cfg.host}:${cfg.apiKey.slice(0, 8)}:${cfg.shortcode}`;
  const now = Date.now();
  const SESSION_TTL_MS = 25 * 60 * 1000;

  if (!forceRefresh && mpesaSessionCache && mpesaSessionCache.cacheKey === cacheKey && (now - mpesaSessionCache.fetchedAt) < SESSION_TTL_MS) {
    return { sessionId: mpesaSessionCache.sessionId, freshlyCreated: false };
  }

  const encryptedApiKey = generateMpesaBearerToken(cfg.apiKey, cfg.publicKey);
  const url = `https://${cfg.host}${cfg.basePath}/getSession/`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'Origin': cfg.origin,
      'Authorization': `Bearer ${encryptedApiKey}`
    }
  });
  const data: any = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.output_SessionID) {
    throw new Error(data.output_ResponseDesc || `Falha ao gerar SessionKey M-Pesa (HTTP ${resp.status}).`);
  }

  mpesaSessionCache = {
    sessionId: String(data.output_SessionID),
    fetchedAt: now,
    cacheKey
  };
  return { sessionId: mpesaSessionCache.sessionId, freshlyCreated: true };
}

function getEmolaConfig() {
  const env = (process.env.EMOLA_ENV || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
  const apiUrl = (process.env.EMOLA_API_URL || '').trim();
  const partnerCode = (process.env.EMOLA_PARTNER_CODE || '').trim();
  const apiKey = (process.env.EMOLA_API_KEY || '').trim();
  const secretKey = (process.env.EMOLA_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.EMOLA_WEBHOOK_SECRET || '').trim();
  const missing: string[] = [];
  if (!apiUrl) missing.push('EMOLA_API_URL');
  if (!partnerCode) missing.push('EMOLA_PARTNER_CODE');
  if (!apiKey) missing.push('EMOLA_API_KEY');
  if (!secretKey) missing.push('EMOLA_SECRET_KEY');
  return {
    env: env as 'sandbox' | 'production',
    apiUrl,
    partnerCode,
    apiKey,
    secretKey,
    webhookSecret,
    configured: missing.length === 0,
    missing
  };
}

function getMkeshConfig() {
  const env = (process.env.MKESH_ENV || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
  const apiUrl = (process.env.MKESH_API_URL || '').trim();
  const merchantCode = (process.env.MKESH_MERCHANT_CODE || '').trim();
  const clientId = (process.env.MKESH_CLIENT_ID || '').trim();
  const clientSecret = (process.env.MKESH_CLIENT_SECRET || '').trim();
  const webhookSecret = (process.env.MKESH_WEBHOOK_SECRET || '').trim();
  const missing: string[] = [];
  if (!apiUrl) missing.push('MKESH_API_URL');
  if (!merchantCode) missing.push('MKESH_MERCHANT_CODE');
  if (!clientId) missing.push('MKESH_CLIENT_ID');
  if (!clientSecret) missing.push('MKESH_CLIENT_SECRET');
  return {
    env: env as 'sandbox' | 'production',
    apiUrl,
    merchantCode,
    clientId,
    clientSecret,
    webhookSecret,
    configured: missing.length === 0,
    missing
  };
}

export function getMobileGatewayStatuses(): OperatorGatewayStatus[] {
  const mpesa = getMpesaConfig();
  const emola = getEmolaConfig();
  const mkesh = getMkeshConfig();

  return [
    {
      operator: 'MPESA',
      name: 'Vodacom M-Pesa OpenAPI v2 (vodacomMOZ)',
      prefixes: ['84', '85'],
      configured: mpesa.configured,
      env: mpesa.env,
      mode: mpesa.configured ? (mpesa.env === 'production' ? 'LIVE_API' : 'SANDBOX_API') : 'SIMULATION',
      shortcodeMasked: maskShortcode(mpesa.shortcode),
      requiredEnvVars: ['MPESA_ENV', 'MPESA_API_KEY', 'MPESA_PUBLIC_KEY', 'MPESA_SHORTCODE', 'MPESA_ORIGIN', 'MPESA_WEBHOOK_SECRET'],
      missingEnvVars: mpesa.missing,
      webhookPath: '/api/webhooks/mpesa',
      kycDocuments: [
        'Alvará Comercial & Certidão de Registo Comercial (NUEL)',
        'Comprovativo de NUIT e Certidão de Quitação Fiscal (AT)',
        'Pacto Social / Estatutos da ClickPay Moçambique',
        'BI/Passaporte dos sócios e carta de pedido M-Pesa Business (C2B + B2C)',
        'Comprovativo de NIB da conta bancária empresarial'
      ],
      technicalRequirements: [
        `C2B: /c2bPayment/singleStage/ · B2C: /b2cPayment/ · B2B: /b2bPayment/`,
        `Consulta & Inversão: /queryTransactionStatus/ e /reversal/`,
        `Servidor OpenAPI v2: https://${mpesa.host}${mpesa.basePath}/`,
        'Configurar IP/Domínio em Origin e registar URL HTTPS do Webhook M-Pesa'
      ]
    },
    {
      operator: 'EMOLA',
      name: 'Movitel e-Mola (Merchant Gateway)',
      prefixes: ['86', '87'],
      configured: emola.configured,
      env: emola.env,
      mode: emola.configured ? (emola.env === 'production' ? 'LIVE_API' : 'SANDBOX_API') : 'SIMULATION',
      shortcodeMasked: maskShortcode(emola.partnerCode),
      requiredEnvVars: ['EMOLA_ENV', 'EMOLA_API_URL', 'EMOLA_PARTNER_CODE', 'EMOLA_API_KEY', 'EMOLA_SECRET_KEY', 'EMOLA_WEBHOOK_SECRET'],
      missingEnvVars: emola.missing,
      webhookPath: '/api/webhooks/emola',
      kycDocuments: [
        'Carta formal de adesão ao serviço e-Mola Corporativo (C2B/B2C)',
        'Alvará, NUEL, NUIT e Certidão de Quitação Fiscal',
        'Documentos do representante legal e NIB empresarial para liquidação'
      ],
      technicalRequirements: [
        'Obter Partner Code, API Key, Secret Key e URL do Gateway Movitel',
        'Whitelist do IP fixo do servidor na Movitel e registo do Webhook HTTPS',
        'Carregamento de conta float empresarial para desembolsos salariais B2C'
      ]
    },
    {
      operator: 'MKESH',
      name: 'Tmcel mKesh (Enterprise API)',
      prefixes: ['82', '83'],
      configured: mkesh.configured,
      env: mkesh.env,
      mode: mkesh.configured ? (mkesh.env === 'production' ? 'LIVE_API' : 'SANDBOX_API') : 'SIMULATION',
      shortcodeMasked: maskShortcode(mkesh.merchantCode),
      requiredEnvVars: ['MKESH_ENV', 'MKESH_API_URL', 'MKESH_MERCHANT_CODE', 'MKESH_CLIENT_ID', 'MKESH_CLIENT_SECRET', 'MKESH_WEBHOOK_SECRET'],
      missingEnvVars: mkesh.missing,
      webhookPath: '/api/webhooks/mkesh',
      kycDocuments: [
        'Formulário de adesão mKesh Merchant/Enterprise assinado',
        'Alvará Comercial, NUIT, NUEL e Pacto Social',
        'Cópia do BI do representante legal e comprovativo de conta bancária'
      ],
      technicalRequirements: [
        'Obter Merchant Code, Client ID e Client Secret junto da Tmcel',
        'Configurar URL HTTPS de Callback mKesh para confirmações assíncronas'
      ]
    }
  ];
}

function recordTransaction(tx: MobileMoneyTransaction): MobileMoneyTransaction {
  mobileMoneyTransactions.unshift(tx);
  if (mobileMoneyTransactions.length > 200) {
    mobileMoneyTransactions.length = 200;
  }
  return tx;
}

export function listMobileTransactions(limit = 50, companyId?: string): MobileMoneyTransaction[] {
  const source = companyId
    ? mobileMoneyTransactions.filter((t) => t.companyId === companyId)
    : mobileMoneyTransactions;
  return source.slice(0, Math.max(1, Math.min(limit, 200)));
}

export function getMobileTransactionByRef(ref: string): MobileMoneyTransaction | undefined {
  return mobileMoneyTransactions.find(
    (t) =>
      t.id === ref ||
      t.thirdPartyReference === ref ||
      t.reference === ref ||
      t.operatorTransactionId === ref ||
      t.conversationId === ref
  );
}

function makeShortRef(prefix: string): string {
  const rnd = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}${Date.now().toString().slice(-5)}${rnd}`;
}

/**
 * Executa desembolso B2C (pagamento de salários, vales ou reembolsos para carteira móvel).
 * Usa API real quando os segredos da operadora estão configurados; caso contrário executa simulação segura.
 */
export async function dispatchB2CPayment(input: {
  phone: string;
  amount: number;
  reference?: string;
  thirdPartyReference?: string;
  beneficiaryName?: string;
  description?: string;
  operatorOverride?: MobileOperator;
}): Promise<MobileMoneyTransaction> {
  const msisdn = normalizeMozMsisdn(input.phone);
  const operator = input.operatorOverride || detectOperatorFromMsisdn(msisdn);
  const amount = Math.round(Number(input.amount || 0) * 100) / 100;
  const thirdPartyReference = input.thirdPartyReference || makeShortRef('CPB2C');
  const reference = input.reference || `SAL-${Date.now().toString().slice(-6)}`;
  const now = new Date().toISOString();

  if (operator === 'MPESA') {
    const cfg = getMpesaConfig();
    if (cfg.configured) {
      const mode: IntegrationMode = cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API';
      try {
        if (!/^[0-9]{12,14}$/.test(msisdn)) {
          return recordTransaction({
            id: `TX-MP-${Date.now()}`,
            direction: 'B2C',
            operator: 'MPESA',
            msisdn,
            amount,
            currency: 'MZN',
            reference,
            thirdPartyReference,
            beneficiaryName: input.beneficiaryName,
            description: input.description,
            status: 'FALHOU',
            mode,
            simulated: false,
            responseCode: 'INS-2051',
            responseMessage: describeMpesaResponseCode('INS-2051'),
            timestamp: now
          });
        }

        if (!Number.isFinite(amount) || amount <= 0 || !/^\d*\.?\d+$/.test(amount.toFixed(2))) {
          return recordTransaction({
            id: `TX-MP-${Date.now()}`,
            direction: 'B2C',
            operator: 'MPESA',
            msisdn,
            amount,
            currency: 'MZN',
            reference,
            thirdPartyReference,
            beneficiaryName: input.beneficiaryName,
            description: input.description,
            status: 'FALHOU',
            mode,
            simulated: false,
            responseCode: 'INS-15',
            responseMessage: describeMpesaResponseCode('INS-15'),
            timestamp: now
          });
        }

        if (!/^[0-9A-Za-z]{4,12}$/.test(cfg.shortcode)) {
          return recordTransaction({
            id: `TX-MP-${Date.now()}`,
            direction: 'B2C',
            operator: 'MPESA',
            msisdn,
            amount,
            currency: 'MZN',
            reference,
            thirdPartyReference,
            beneficiaryName: input.beneficiaryName,
            description: input.description,
            status: 'FALHOU',
            mode,
            simulated: false,
            responseCode: 'INS-13',
            responseMessage: describeMpesaResponseCode('INS-13'),
            timestamp: now
          });
        }

        const txRef = sanitizeMpesaAlnum(reference, 20, `SAL${Date.now().toString().slice(-6)}`);
        const convRef = sanitizeMpesaAlnum(thirdPartyReference, 40, makeShortRef('CPB2C'));
        const desc = sanitizeMpesaAlnum(
          input.description || (input.beneficiaryName ? `Pagamento ${input.beneficiaryName}` : 'Pagamento de salario'),
          256,
          'Pagamento de salario'
        );

        let url = `https://${cfg.host}:18345/ipg/v1x/b2cPayment/`;
        let bearer = '';
        let payload: Record<string, string> = {
          input_TransactionReference: txRef,
          input_CustomerMSISDN: msisdn,
          input_Amount: amount.toFixed(2),
          input_ThirdPartyReference: convRef,
          input_ServiceProviderCode: cfg.shortcode
        };

        if (cfg.apiVersion === 'v2') {
          const sess = await getMpesaSessionKey(cfg);
          bearer = generateMpesaBearerToken(sess.sessionId, cfg.publicKey);
          url = `https://${cfg.host}${cfg.basePath}/b2cPayment/`;
          payload = {
            input_Amount: amount.toFixed(2),
            input_Country: cfg.country,
            input_Currency: cfg.currency,
            input_CustomerMSISDN: msisdn,
            input_ServiceProviderCode: cfg.shortcode,
            input_ThirdPartyConversationID: convRef,
            input_TransactionReference: txRef,
            input_PaymentItemsDesc: desc
          };
        } else {
          bearer = generateMpesaBearerToken(cfg.apiKey, cfg.publicKey);
        }

        let resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Origin': cfg.origin,
            'Authorization': `Bearer ${bearer}`
          },
          body: JSON.stringify(payload)
        });
        let data: any = await resp.json().catch(() => ({}));

        if (cfg.apiVersion === 'v2' && (resp.status === 401 || data?.output_ResponseCode === 'INS-1')) {
          await new Promise((r) => setTimeout(r, 2500));
          const fresh = await getMpesaSessionKey(cfg, resp.status === 401);
          bearer = generateMpesaBearerToken(fresh.sessionId, cfg.publicKey);
          resp = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Origin': cfg.origin,
              'Authorization': `Bearer ${bearer}`
            },
            body: JSON.stringify(payload)
          });
          data = await resp.json().catch(() => ({}));
        }

        const ok = resp.ok && (!data.output_ResponseCode || data.output_ResponseCode === 'INS-0');
        const confirmedTxId = cleanMpesaId(data.output_TransactionID);
        const hasConfirmedTxId = Boolean(confirmedTxId);
        return recordTransaction({
          id: `TX-MP-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          direction: 'B2C',
          operator: 'MPESA',
          msisdn,
          amount,
          currency: 'MZN',
          reference: txRef,
          thirdPartyReference: cleanMpesaId(data.output_ThirdPartyConversationID) || convRef,
          conversationId: cleanMpesaId(data.output_ConversationID) || undefined,
          operatorTransactionId: confirmedTxId || cleanMpesaId(data.output_ConversationID) || undefined,
          beneficiaryName: input.beneficiaryName,
          description: desc,
          status: ok ? (hasConfirmedTxId ? 'LIQUIDADO' : 'INICIADO') : 'FALHOU',
          mode,
          simulated: false,
          responseCode: data.output_ResponseCode || String(resp.status),
          responseMessage: describeMpesaResponseCode(
            data.output_ResponseCode,
            data.output_ResponseDesc,
            ok
              ? (hasConfirmedTxId
                  ? 'Transferência M-Pesa B2C liquidada com sucesso.'
                  : 'Pedido M-Pesa B2C iniciado. Aguardando confirmação final assíncrona.')
              : 'Erro na API Vodacom M-Pesa B2C.'
          ),
          timestamp: now
        });
      } catch (err: any) {
        return recordTransaction({
          id: `TX-MP-${Date.now()}`,
          direction: 'B2C',
          operator: 'MPESA',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          beneficiaryName: input.beneficiaryName,
          status: 'FALHOU',
          mode,
          simulated: false,
          responseCode: 'NETWORK_ERROR',
          responseMessage: err?.message || 'Falha de ligação ao servidor M-Pesa.',
          timestamp: now
        });
      }
    }
  }

  if (operator === 'EMOLA') {
    const cfg = getEmolaConfig();
    if (cfg.configured) {
      const mode: IntegrationMode = cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API';
      try {
        const payload = {
          partnerCode: cfg.partnerCode,
          transactionType: 'B2C',
          reference,
          thirdPartyReference,
          msisdn,
          amount: amount.toFixed(2),
          currency: 'MZN',
          beneficiaryName: input.beneficiaryName || ''
        };
        const signature = crypto
          .createHmac('sha256', cfg.secretKey)
          .update(JSON.stringify(payload))
          .digest('hex');

        const resp = await fetch(`${cfg.apiUrl.replace(/\/+$/, '')}/b2c/disburse`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${cfg.apiKey}`,
            'X-Partner-Code': cfg.partnerCode,
            'X-Signature': signature
          },
          body: JSON.stringify(payload)
        });
        const data: any = await resp.json().catch(() => ({}));
        const ok = resp.ok;
        return recordTransaction({
          id: `TX-EM-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          direction: 'B2C',
          operator: 'EMOLA',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          operatorTransactionId: data.transactionId || data.id,
          beneficiaryName: input.beneficiaryName,
          status: ok ? 'LIQUIDADO' : 'FALHOU',
          mode,
          simulated: false,
          responseCode: String(data.code || resp.status),
          responseMessage: data.message || (ok ? 'Transferência e-Mola B2C concluída.' : 'Erro na API Movitel e-Mola.'),
          timestamp: now
        });
      } catch (err: any) {
        return recordTransaction({
          id: `TX-EM-${Date.now()}`,
          direction: 'B2C',
          operator: 'EMOLA',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          beneficiaryName: input.beneficiaryName,
          status: 'FALHOU',
          mode,
          simulated: false,
          responseCode: 'NETWORK_ERROR',
          responseMessage: err?.message || 'Falha de ligação ao gateway e-Mola.',
          timestamp: now
        });
      }
    }
  }

  if (operator === 'MKESH') {
    const cfg = getMkeshConfig();
    if (cfg.configured) {
      const mode: IntegrationMode = cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API';
      try {
        const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
        const resp = await fetch(`${cfg.apiUrl.replace(/\/+$/, '')}/b2c/transfer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Basic ${basic}`,
            'X-Merchant-Code': cfg.merchantCode
          },
          body: JSON.stringify({
            merchantCode: cfg.merchantCode,
            reference,
            thirdPartyReference,
            msisdn,
            amount: amount.toFixed(2),
            currency: 'MZN'
          })
        });
        const data: any = await resp.json().catch(() => ({}));
        const ok = resp.ok;
        return recordTransaction({
          id: `TX-MK-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          direction: 'B2C',
          operator: 'MKESH',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          operatorTransactionId: data.transactionId || data.id,
          beneficiaryName: input.beneficiaryName,
          status: ok ? 'LIQUIDADO' : 'FALHOU',
          mode,
          simulated: false,
          responseCode: String(data.code || resp.status),
          responseMessage: data.message || (ok ? 'Transferência mKesh B2C concluída.' : 'Erro na API Tmcel mKesh.'),
          timestamp: now
        });
      } catch (err: any) {
        return recordTransaction({
          id: `TX-MK-${Date.now()}`,
          direction: 'B2C',
          operator: 'MKESH',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          beneficiaryName: input.beneficiaryName,
          status: 'FALHOU',
          mode,
          simulated: false,
          responseCode: 'NETWORK_ERROR',
          responseMessage: err?.message || 'Falha de ligação ao gateway mKesh.',
          timestamp: now
        });
      }
    }
  }

  // Fallback seguro em Modo Simulação (quando as chaves da operadora ainda não foram inseridas nos Secrets)
  const simPrefix = operator === 'EMOLA' ? 'SIM-EM' : operator === 'MKESH' ? 'SIM-MK' : 'SIM-MP';
  return recordTransaction({
    id: `${simPrefix}-${Math.floor(100000 + Math.random() * 900000)}`,
    direction: 'B2C',
    operator,
    msisdn,
    amount,
    currency: 'MZN',
    reference,
    thirdPartyReference,
    operatorTransactionId: `${simPrefix}-${Math.floor(100000 + Math.random() * 900000)}`,
    beneficiaryName: input.beneficiaryName,
    status: 'SIMULADO_SUCESSO',
    mode: 'SIMULATION',
    simulated: true,
    responseCode: 'SIM-0',
    responseMessage: `Simulação B2C ${operator} concluída. Configure os Secrets da operadora no servidor para liquidação real.`,
    timestamp: now
  });
}

/**
 * Executa transferência B2B Etapa Única (empresa para empresa) na Vodacom M-Pesa OpenAPI v2 (/b2bPayment/).
 */
export async function dispatchB2BPayment(input: {
  receiverShortcode: string;
  amount: number;
  reference?: string;
  thirdPartyReference?: string;
  beneficiaryName?: string;
  description?: string;
}): Promise<MobileMoneyTransaction> {
  const receiverCode = String(input.receiverShortcode || '').trim();
  const amount = Math.round(Number(input.amount || 0) * 100) / 100;
  const thirdPartyReference = input.thirdPartyReference || makeShortRef('CPB2B');
  const reference = input.reference || `B2B-${Date.now().toString().slice(-6)}`;
  const now = new Date().toISOString();
  const cfg = getMpesaConfig();

  if (!/^[0-9A-Za-z]{4,12}$/.test(receiverCode)) {
    return recordTransaction({
      id: `B2B-MP-${Date.now()}`,
      direction: 'B2B',
      operator: 'MPESA',
      msisdn: receiverCode || 'N/A',
      receiverPartyCode: receiverCode,
      amount,
      currency: 'MZN',
      reference,
      thirdPartyReference,
      beneficiaryName: input.beneficiaryName,
      description: input.description,
      status: 'FALHOU',
      mode: cfg.configured ? (cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API') : 'SIMULATION',
      simulated: !cfg.configured,
      responseCode: 'INS-13',
      responseMessage: `${describeMpesaResponseCode('INS-13')} O Shortcode destinatário (ReceiverPartyCode) deve ter 4 a 12 caracteres alfanuméricos.`,
      timestamp: now
    });
  }

  if (!Number.isFinite(amount) || amount <= 0 || !/^\d*\.?\d+$/.test(amount.toFixed(2))) {
    return recordTransaction({
      id: `B2B-MP-${Date.now()}`,
      direction: 'B2B',
      operator: 'MPESA',
      msisdn: receiverCode,
      receiverPartyCode: receiverCode,
      amount,
      currency: 'MZN',
      reference,
      thirdPartyReference,
      beneficiaryName: input.beneficiaryName,
      description: input.description,
      status: 'FALHOU',
      mode: cfg.configured ? (cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API') : 'SIMULATION',
      simulated: !cfg.configured,
      responseCode: 'INS-15',
      responseMessage: describeMpesaResponseCode('INS-15'),
      timestamp: now
    });
  }

  if (cfg.configured) {
    const mode: IntegrationMode = cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API';
    if (!/^[0-9A-Za-z]{4,12}$/.test(cfg.shortcode)) {
      return recordTransaction({
        id: `B2B-MP-${Date.now()}`,
        direction: 'B2B',
        operator: 'MPESA',
        msisdn: receiverCode,
        receiverPartyCode: receiverCode,
        amount,
        currency: 'MZN',
        reference,
        thirdPartyReference,
        beneficiaryName: input.beneficiaryName,
        description: input.description,
        status: 'FALHOU',
        mode,
        simulated: false,
        responseCode: 'INS-13',
        responseMessage: describeMpesaResponseCode('INS-13'),
        timestamp: now
      });
    }

    try {
      const txRef = sanitizeMpesaAlnum(reference, 20, `B2B${Date.now().toString().slice(-6)}`);
      const convRef = sanitizeMpesaAlnum(thirdPartyReference, 40, makeShortRef('CPB2B'));
      const desc = sanitizeMpesaAlnum(
        input.description || (input.beneficiaryName ? `Pagamento B2B ${input.beneficiaryName}` : 'Pagamento B2B ClickPay'),
        256,
        'Pagamento B2B ClickPay'
      );

      let url = `https://${cfg.host}:18349/ipg/v1x/b2bPayment/`;
      let bearer = '';
      let payload: Record<string, string> = {
        input_TransactionReference: txRef,
        input_PrimaryPartyCode: cfg.shortcode,
        input_ReceiverPartyCode: receiverCode,
        input_Amount: amount.toFixed(2),
        input_ThirdPartyReference: convRef,
        input_PurchasedItemsDesc: desc
      };

      if (cfg.apiVersion === 'v2') {
        const sess = await getMpesaSessionKey(cfg);
        bearer = generateMpesaBearerToken(sess.sessionId, cfg.publicKey);
        url = `https://${cfg.host}${cfg.basePath}/b2bPayment/`;
        payload = {
          input_Amount: amount.toFixed(2),
          input_Country: cfg.country,
          input_Currency: cfg.currency,
          input_ReceiverPartyCode: receiverCode,
          input_PrimaryPartyCode: cfg.shortcode,
          input_ThirdPartyConversationID: convRef,
          input_TransactionReference: txRef,
          input_PurchasedItemsDesc: desc
        };
      } else {
        bearer = generateMpesaBearerToken(cfg.apiKey, cfg.publicKey);
      }

      let resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': cfg.origin,
          'Authorization': `Bearer ${bearer}`
        },
        body: JSON.stringify(payload)
      });
      let data: any = await resp.json().catch(() => ({}));

      if (cfg.apiVersion === 'v2' && (resp.status === 401 || data?.output_ResponseCode === 'INS-1')) {
        await new Promise((r) => setTimeout(r, 2500));
        const fresh = await getMpesaSessionKey(cfg, resp.status === 401);
        bearer = generateMpesaBearerToken(fresh.sessionId, cfg.publicKey);
        resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Origin': cfg.origin,
            'Authorization': `Bearer ${bearer}`
          },
          body: JSON.stringify(payload)
        });
        data = await resp.json().catch(() => ({}));
      }

      const ok = resp.ok && (!data.output_ResponseCode || data.output_ResponseCode === 'INS-0');
      const confirmedTxId = cleanMpesaId(data.output_TransactionID);
      const hasConfirmedTxId = Boolean(confirmedTxId);
      return recordTransaction({
        id: `B2B-MP-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        direction: 'B2B',
        operator: 'MPESA',
        msisdn: receiverCode,
        receiverPartyCode: receiverCode,
        amount,
        currency: 'MZN',
        reference: txRef,
        thirdPartyReference: cleanMpesaId(data.output_ThirdPartyConversationID) || convRef,
        conversationId: cleanMpesaId(data.output_ConversationID) || undefined,
        operatorTransactionId: confirmedTxId || cleanMpesaId(data.output_ConversationID) || undefined,
        beneficiaryName: input.beneficiaryName,
        description: desc,
        status: ok ? (hasConfirmedTxId ? 'LIQUIDADO' : 'INICIADO') : 'FALHOU',
        mode,
        simulated: false,
        responseCode: data.output_ResponseCode || String(resp.status),
        responseMessage: describeMpesaResponseCode(
          data.output_ResponseCode,
          data.output_ResponseDesc,
          ok
            ? (hasConfirmedTxId
                ? 'Transferência M-Pesa B2B liquidada com sucesso.'
                : 'Pedido M-Pesa B2B iniciado. Aguardando confirmação final assíncrona.')
            : 'Erro na API Vodacom M-Pesa B2B.'
        ),
        timestamp: now
      });
    } catch (err: any) {
      return recordTransaction({
        id: `B2B-MP-${Date.now()}`,
        direction: 'B2B',
        operator: 'MPESA',
        msisdn: receiverCode,
        receiverPartyCode: receiverCode,
        amount,
        currency: 'MZN',
        reference,
        thirdPartyReference,
        beneficiaryName: input.beneficiaryName,
        description: input.description,
        status: 'FALHOU',
        mode,
        simulated: false,
        responseCode: 'NETWORK_ERROR',
        responseMessage: err?.message || 'Erro de rede ao contactar M-Pesa B2B.',
        timestamp: now
      });
    }
  }

  return recordTransaction({
    id: `SIM-B2B-MP-${Math.floor(100000 + Math.random() * 900000)}`,
    direction: 'B2B',
    operator: 'MPESA',
    msisdn: receiverCode,
    receiverPartyCode: receiverCode,
    amount,
    currency: 'MZN',
    reference,
    thirdPartyReference,
    operatorTransactionId: `SIM-B2B-MP-${Math.floor(100000 + Math.random() * 900000)}`,
    beneficiaryName: input.beneficiaryName,
    description: input.description,
    status: 'SIMULADO_SUCESSO',
    mode: 'SIMULATION',
    simulated: true,
    responseCode: 'SIM-0',
    responseMessage: `Simulação B2B M-Pesa (${amount.toFixed(2)} MT para Shortcode ${receiverCode}) concluída. Configure os Secrets no servidor para liquidação real.`,
    timestamp: now
  });
}

/**
 * Executa cobrança C2B (recebimento de cliente / subscrição ERP / factura via prompt PIN USSD no telemóvel).
 */
export async function collectC2BPayment(input: {
  phone: string;
  amount: number;
  reference?: string;
  thirdPartyReference?: string;
  description?: string;
  operatorOverride?: MobileOperator;
}): Promise<MobileMoneyTransaction> {
  const msisdn = normalizeMozMsisdn(input.phone);
  const operator = input.operatorOverride || detectOperatorFromMsisdn(msisdn);
  const amount = Math.round(Number(input.amount || 0) * 100) / 100;
  const thirdPartyReference = input.thirdPartyReference || makeShortRef('CPC2B');
  const reference = input.reference || `FAT-${Date.now().toString().slice(-6)}`;
  const now = new Date().toISOString();

  if (operator === 'MPESA') {
    const cfg = getMpesaConfig();
    if (cfg.configured) {
      const mode: IntegrationMode = cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API';
      try {
        if (!/^[0-9]{12,14}$/.test(msisdn)) {
          return recordTransaction({
            id: `C2B-MP-${Date.now()}`,
            direction: 'C2B',
            operator: 'MPESA',
            msisdn,
            amount,
            currency: 'MZN',
            reference,
            thirdPartyReference,
            description: input.description,
            status: 'FALHOU',
            mode,
            simulated: false,
            responseCode: 'INS-2051',
            responseMessage: 'MSISDN inválido. Use formato moçambicano 25884XXXXXXX ou 25885XXXXXXX (12 dígitos).',
            timestamp: now
          });
        }

        const txRef = sanitizeMpesaAlnum(reference, 20, `FT${Date.now().toString().slice(-6)}`);
        const convRef = sanitizeMpesaAlnum(thirdPartyReference, 40, makeShortRef('CPC2B'));
        const desc = sanitizeMpesaAlnum(input.description || 'ClickPay ERP', 256, 'ClickPay ERP');

        let url = `https://${cfg.host}:18352/ipg/v1x/c2bPayment/singleStage/`;
        let bearer = '';
        let payload: Record<string, string> = {
          input_TransactionReference: txRef,
          input_CustomerMSISDN: msisdn,
          input_Amount: amount.toFixed(2),
          input_ThirdPartyReference: convRef,
          input_ServiceProviderCode: cfg.shortcode,
          input_PurchasedItemsDesc: desc
        };

        if (cfg.apiVersion === 'v2') {
          const sess = await getMpesaSessionKey(cfg);
          bearer = generateMpesaBearerToken(sess.sessionId, cfg.publicKey);
          url = `https://${cfg.host}${cfg.basePath}/c2bPayment/singleStage/`;
          payload = {
            input_Amount: amount.toFixed(2),
            input_Country: cfg.country,
            input_Currency: cfg.currency,
            input_CustomerMSISDN: msisdn,
            input_ServiceProviderCode: cfg.shortcode,
            input_ThirdPartyConversationID: convRef,
            input_TransactionReference: txRef,
            input_PurchasedItemsDesc: desc
          };
        } else {
          bearer = generateMpesaBearerToken(cfg.apiKey, cfg.publicKey);
        }

        let resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Origin': cfg.origin,
            'Authorization': `Bearer ${bearer}`
          },
          body: JSON.stringify(payload)
        });
        let data: any = await resp.json().catch(() => ({}));

        // Se a SessionID ainda estiver a propagar ou tiver expirado, aguarda breve intervalo / renova uma vez
        if (cfg.apiVersion === 'v2' && (resp.status === 401 || data?.output_ResponseCode === 'INS-1')) {
          await new Promise((r) => setTimeout(r, 2500));
          const fresh = await getMpesaSessionKey(cfg, resp.status === 401);
          bearer = generateMpesaBearerToken(fresh.sessionId, cfg.publicKey);
          resp = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Origin': cfg.origin,
              'Authorization': `Bearer ${bearer}`
            },
            body: JSON.stringify(payload)
          });
          data = await resp.json().catch(() => ({}));
        }

        const ok = resp.ok && (!data.output_ResponseCode || data.output_ResponseCode === 'INS-0');
        const confirmedTxId = cleanMpesaId(data.output_TransactionID);
        const hasConfirmedTxId = Boolean(confirmedTxId);
        return recordTransaction({
          id: `C2B-MP-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          direction: 'C2B',
          operator: 'MPESA',
          msisdn,
          amount,
          currency: 'MZN',
          reference: txRef,
          thirdPartyReference: cleanMpesaId(data.output_ThirdPartyConversationID) || convRef,
          conversationId: cleanMpesaId(data.output_ConversationID) || undefined,
          operatorTransactionId: confirmedTxId || cleanMpesaId(data.output_ConversationID) || undefined,
          description: desc,
          status: ok ? (hasConfirmedTxId ? 'LIQUIDADO' : 'INICIADO') : 'FALHOU',
          mode,
          simulated: false,
          responseCode: data.output_ResponseCode || String(resp.status),
          responseMessage: describeMpesaResponseCode(
            data.output_ResponseCode,
            data.output_ResponseDesc,
            ok
              ? (hasConfirmedTxId
                  ? 'Cobrança M-Pesa C2B confirmada com sucesso.'
                  : 'Pedido USSD Push enviado ao telemóvel do cliente. Aguardando confirmação de PIN.')
              : 'Pagamento C2B rejeitado/expirado.'
          ),
          timestamp: now
        });
      } catch (err: any) {
        return recordTransaction({
          id: `C2B-MP-${Date.now()}`,
          direction: 'C2B',
          operator: 'MPESA',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          description: input.description,
          status: 'FALHOU',
          mode,
          simulated: false,
          responseCode: 'NETWORK_ERROR',
          responseMessage: err?.message || 'Erro de rede ao contactar M-Pesa C2B.',
          timestamp: now
        });
      }
    }
  }

  if (operator === 'EMOLA') {
    const cfg = getEmolaConfig();
    if (cfg.configured) {
      const mode: IntegrationMode = cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API';
      try {
        const payload = {
          partnerCode: cfg.partnerCode,
          transactionType: 'C2B',
          reference,
          thirdPartyReference,
          msisdn,
          amount: amount.toFixed(2),
          currency: 'MZN',
          description: input.description || 'ClickPay ERP'
        };
        const signature = crypto
          .createHmac('sha256', cfg.secretKey)
          .update(JSON.stringify(payload))
          .digest('hex');

        const resp = await fetch(`${cfg.apiUrl.replace(/\/+$/, '')}/c2b/collect`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${cfg.apiKey}`,
            'X-Partner-Code': cfg.partnerCode,
            'X-Signature': signature
          },
          body: JSON.stringify(payload)
        });
        const data: any = await resp.json().catch(() => ({}));
        const ok = resp.ok;
        return recordTransaction({
          id: `C2B-EM-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          direction: 'C2B',
          operator: 'EMOLA',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          operatorTransactionId: data.transactionId || data.id,
          description: input.description,
          status: ok ? 'INICIADO' : 'FALHOU',
          mode,
          simulated: false,
          responseCode: String(data.code || resp.status),
          responseMessage: data.message || (ok ? 'Pedido de PIN e-Mola enviado ao telemóvel do cliente.' : 'Erro no pedido e-Mola C2B.'),
          timestamp: now
        });
      } catch (err: any) {
        return recordTransaction({
          id: `C2B-EM-${Date.now()}`,
          direction: 'C2B',
          operator: 'EMOLA',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          description: input.description,
          status: 'FALHOU',
          mode,
          simulated: false,
          responseCode: 'NETWORK_ERROR',
          responseMessage: err?.message || 'Erro de rede ao contactar e-Mola C2B.',
          timestamp: now
        });
      }
    }
  }

  if (operator === 'MKESH') {
    const cfg = getMkeshConfig();
    if (cfg.configured) {
      const mode: IntegrationMode = cfg.env === 'production' ? 'LIVE_API' : 'SANDBOX_API';
      try {
        const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
        const resp = await fetch(`${cfg.apiUrl.replace(/\/+$/, '')}/c2b/collect`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Basic ${basic}`,
            'X-Merchant-Code': cfg.merchantCode
          },
          body: JSON.stringify({
            merchantCode: cfg.merchantCode,
            reference,
            thirdPartyReference,
            msisdn,
            amount: amount.toFixed(2),
            currency: 'MZN',
            description: input.description || 'ClickPay ERP'
          })
        });
        const data: any = await resp.json().catch(() => ({}));
        const ok = resp.ok;
        return recordTransaction({
          id: `C2B-MK-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          direction: 'C2B',
          operator: 'MKESH',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          operatorTransactionId: data.transactionId || data.id,
          description: input.description,
          status: ok ? 'INICIADO' : 'FALHOU',
          mode,
          simulated: false,
          responseCode: String(data.code || resp.status),
          responseMessage: data.message || (ok ? 'Pedido de pagamento mKesh enviado.' : 'Erro no pedido mKesh C2B.'),
          timestamp: now
        });
      } catch (err: any) {
        return recordTransaction({
          id: `C2B-MK-${Date.now()}`,
          direction: 'C2B',
          operator: 'MKESH',
          msisdn,
          amount,
          currency: 'MZN',
          reference,
          thirdPartyReference,
          description: input.description,
          status: 'FALHOU',
          mode,
          simulated: false,
          responseCode: 'NETWORK_ERROR',
          responseMessage: err?.message || 'Erro de rede ao contactar mKesh C2B.',
          timestamp: now
        });
      }
    }
  }

  const simPrefix = operator === 'EMOLA' ? 'SIM-C2B-EM' : operator === 'MKESH' ? 'SIM-C2B-MK' : 'SIM-C2B-MP';
  return recordTransaction({
    id: `${simPrefix}-${Math.floor(100000 + Math.random() * 900000)}`,
    direction: 'C2B',
    operator,
    msisdn,
    amount,
    currency: 'MZN',
    reference,
    thirdPartyReference,
    operatorTransactionId: `${simPrefix}-${Math.floor(100000 + Math.random() * 900000)}`,
    description: input.description,
    status: 'SIMULADO_SUCESSO',
    mode: 'SIMULATION',
    simulated: true,
    responseCode: 'SIM-0',
    responseMessage: `Simulação de cobrança C2B ${operator} (${amount.toFixed(2)} MT para ${msisdn}). Configure os Secrets no servidor para prompt real de PIN.`,
    timestamp: now
  });
}

/**
 * Consulta o estado de uma transação na Vodacom M-Pesa (OpenAPI v2 vodacomMOZ ou v1x) ou no histórico local.
 */
export async function queryMobileTransactionStatus(ref: string): Promise<{
  found: boolean;
  transaction?: MobileMoneyTransaction;
  operatorResponse?: any;
}> {
  const tx = getMobileTransactionByRef(ref);
  const mpesa = getMpesaConfig();

  if (mpesa.configured && (!tx || (!tx.simulated && tx.operator === 'MPESA'))) {
    try {
      const rawQueryRef = tx?.operatorTransactionId || tx?.conversationId || tx?.thirdPartyReference || ref;
      const queryRef = String(rawQueryRef || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 32) || sanitizeMpesaAlnum(ref, 32, '0').replace(/\s+/g, '');
      const convRef = sanitizeMpesaAlnum(tx?.thirdPartyReference || ref, 40, makeShortRef('CPQRY'));

      let url = `https://${mpesa.host}:18353/ipg/v1x/queryTransactionStatus/?input_QueryReference=${encodeURIComponent(queryRef)}&input_ServiceProviderCode=${encodeURIComponent(mpesa.shortcode)}&input_ThirdPartyReference=${encodeURIComponent(convRef)}`;
      let bearer = '';
      if (mpesa.apiVersion === 'v2') {
        const sess = await getMpesaSessionKey(mpesa);
        bearer = generateMpesaBearerToken(sess.sessionId, mpesa.publicKey);
        url = `https://${mpesa.host}${mpesa.basePath}/queryTransactionStatus/?input_QueryReference=${encodeURIComponent(queryRef)}&input_ServiceProviderCode=${encodeURIComponent(mpesa.shortcode)}&input_ThirdPartyConversationID=${encodeURIComponent(convRef)}&input_Country=${encodeURIComponent(mpesa.country)}`;
      } else {
        bearer = generateMpesaBearerToken(mpesa.apiKey, mpesa.publicKey);
      }

      let resp = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Origin': mpesa.origin,
          'Authorization': `Bearer ${bearer}`
        }
      });
      let data: any = await resp.json().catch(() => null);

      if (mpesa.apiVersion === 'v2' && (resp.status === 401 || data?.output_ResponseCode === 'INS-1')) {
        await new Promise((r) => setTimeout(r, 2500));
        const fresh = await getMpesaSessionKey(mpesa, resp.status === 401);
        bearer = generateMpesaBearerToken(fresh.sessionId, mpesa.publicKey);
        resp = await fetch(url, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'Origin': mpesa.origin,
            'Authorization': `Bearer ${bearer}`
          }
        });
        data = await resp.json().catch(() => null);
      }

      const cleanOrigTxId = cleanMpesaId(data?.output_OriginalTransactionID || data?.output_TransactionID);

      if (tx && data) {
        const txStatusStr = String(data.output_ResponseTransactionStatus || '').toLowerCase();
        const reversedFlag = String(data.output_Reversed ?? '').toLowerCase();
        const isReversed =
          reversedFlag === 'true' ||
          reversedFlag === 'verdadeiro' ||
          txStatusStr.includes('revers') ||
          txStatusStr.includes('estorn');
        const isPending =
          txStatusStr.includes('pending') ||
          txStatusStr.includes('progress') ||
          txStatusStr.includes('pendent') ||
          txStatusStr.includes('iniciad') ||
          txStatusStr.includes('curso');

        if (isReversed) {
          tx.status = 'ESTORNADO';
          tx.reversedAt = tx.reversedAt || new Date().toISOString();
          if (cleanOrigTxId) tx.operatorTransactionId = cleanOrigTxId;
          tx.responseCode = data.output_ResponseCode || tx.responseCode;
          tx.responseMessage = describeMpesaResponseCode(data.output_ResponseCode, data.output_ResponseDesc, 'Transação estornada na operadora.');
        } else if (
          data.output_ResponseCode === 'INS-0' &&
          !isPending &&
          (txStatusStr === 'completed' ||
            txStatusStr === 'concluído' ||
            txStatusStr === 'concluido' ||
            txStatusStr === 'success' ||
            Boolean(cleanOrigTxId))
        ) {
          tx.status = 'LIQUIDADO';
          if (cleanOrigTxId) tx.operatorTransactionId = cleanOrigTxId;
          tx.responseCode = data.output_ResponseCode;
          tx.responseMessage = describeMpesaResponseCode(data.output_ResponseCode, data.output_ResponseDesc, tx.responseMessage);
        } else if (
          txStatusStr === 'failed' ||
          txStatusStr === 'cancelled' ||
          txStatusStr === 'cancelado' ||
          txStatusStr === 'falhou' ||
          txStatusStr === 'expired' ||
          (data.output_ResponseCode && data.output_ResponseCode !== 'INS-0')
        ) {
          tx.status = 'FALHOU';
          tx.responseCode = data.output_ResponseCode || tx.responseCode;
          tx.responseMessage = describeMpesaResponseCode(data.output_ResponseCode, data.output_ResponseDesc, tx.responseMessage);
        } else if (data.output_ResponseCode === 'INS-0' && isPending) {
          tx.status = 'INICIADO';
          tx.responseCode = data.output_ResponseCode;
          tx.responseMessage = describeMpesaResponseCode(data.output_ResponseCode, data.output_ResponseDesc, 'Transação em processamento na operadora.');
        }
      }
      const externalFound = Boolean(resp.ok && data && (!data.output_ResponseCode || data.output_ResponseCode === 'INS-0'));
      return { found: !!tx || externalFound, transaction: tx, operatorResponse: data };
    } catch {
      return { found: !!tx, transaction: tx };
    }
  }

  return { found: !!tx, transaction: tx };
}

/**
 * Executa Inversão / Estorno (Reversal) na Vodacom M-Pesa OpenAPI v2 (/reversal/) ou em modo simulado.
 */
export async function reverseMobileTransaction(input: {
  ref: string;
  amount?: number;
}): Promise<{
  success: boolean;
  transaction?: MobileMoneyTransaction;
  reversalTransaction: MobileMoneyTransaction;
  operatorResponse?: any;
}> {
  const origTx = getMobileTransactionByRef(input.ref);
  const now = new Date().toISOString();

  if (origTx && origTx.status === 'ESTORNADO') {
    throw new Error('Esta transação já foi estornada anteriormente.');
  }
  if (origTx && origTx.status === 'FALHOU') {
    throw new Error('Não é possível estornar uma transação que falhou.');
  }
  if (origTx && origTx.direction === 'REVERSAL') {
    throw new Error('Não é possível estornar um registo de estorno.');
  }

  const hasExplicitAmount = input.amount !== undefined && input.amount !== null && Number.isFinite(Number(input.amount));
  const targetAmount = Math.round(Number(hasExplicitAmount ? input.amount : (origTx?.amount || 0)) * 100) / 100;
  if (hasExplicitAmount || origTx) {
    if (!Number.isFinite(targetAmount) || targetAmount <= 0 || !/^\d*\.?\d+$/.test(targetAmount.toFixed(2))) {
      throw new Error('Informe um valor de estorno positivo válido em MT.');
    }
    if (origTx && targetAmount > origTx.amount) {
      throw new Error(`O valor do estorno (${targetAmount.toFixed(2)} MT) não pode exceder o valor original (${origTx.amount.toFixed(2)} MT).`);
    }
  }

  const mpesa = getMpesaConfig();
  const revConvRef = sanitizeMpesaAlnum(makeShortRef('CPREV'), 40, `CPREV${Date.now()}`);
  const candidateTxId = String(origTx?.operatorTransactionId || input.ref || '').trim();
  const targetTxId = candidateTxId || origTx?.conversationId || '';

  if (mpesa.configured && (!origTx || (!origTx.simulated && origTx.operator === 'MPESA'))) {
    const mode: IntegrationMode = mpesa.env === 'production' ? 'LIVE_API' : 'SANDBOX_API';

    if (mpesa.apiVersion === 'v2' && !/^[0-9a-zA-Z]{1,20}$/.test(targetTxId)) {
      const failed = recordTransaction({
        id: `REV-MP-${Date.now()}`,
        direction: 'REVERSAL',
        operator: 'MPESA',
        msisdn: origTx?.msisdn || '258840000000',
        amount: targetAmount,
        currency: 'MZN',
        reference: origTx?.reference || input.ref.slice(0, 20),
        thirdPartyReference: revConvRef,
        description: `Estorno inválido ${targetTxId.slice(0, 32)}`,
        status: 'FALHOU',
        mode,
        simulated: false,
        responseCode: 'INS-18',
        responseMessage: `${describeMpesaResponseCode('INS-18')} Clique em "Verificar" primeiro para obter o TransactionID confirmado.`,
        timestamp: now
      });
      return { success: false, transaction: origTx, reversalTransaction: failed };
    }

    if (!/^[0-9A-Za-z]{4,12}$/.test(mpesa.shortcode)) {
      const failed = recordTransaction({
        id: `REV-MP-${Date.now()}`,
        direction: 'REVERSAL',
        operator: 'MPESA',
        msisdn: origTx?.msisdn || '258840000000',
        amount: targetAmount,
        currency: 'MZN',
        reference: origTx?.reference || input.ref,
        thirdPartyReference: revConvRef,
        description: `Estorno ${targetTxId}`,
        status: 'FALHOU',
        mode,
        simulated: false,
        responseCode: 'INS-13',
        responseMessage: describeMpesaResponseCode('INS-13'),
        timestamp: now
      });
      return { success: false, transaction: origTx, reversalTransaction: failed };
    }

    try {
      let url = `https://${mpesa.host}:18354/ipg/v1x/reversal/`;
      let bearer = '';
      let payload: Record<string, string> = {
        input_TransactionID: targetTxId,
        input_SecurityCredential: mpesa.apiKey,
        input_InitiatorIdentifier: mpesa.shortcode,
        input_ThirdPartyReference: revConvRef,
        input_ServiceProviderCode: mpesa.shortcode,
        input_ReversalAmount: targetAmount.toFixed(2)
      };

      if (mpesa.apiVersion === 'v2') {
        const sess = await getMpesaSessionKey(mpesa);
        bearer = generateMpesaBearerToken(sess.sessionId, mpesa.publicKey);
        url = `https://${mpesa.host}${mpesa.basePath}/reversal/`;
        payload = {
          input_Country: mpesa.country,
          input_ServiceProviderCode: mpesa.shortcode,
          input_ThirdPartyConversationID: revConvRef,
          input_TransactionID: targetTxId
        };
        if (targetAmount > 0 && hasExplicitAmount) {
          payload.input_ReversalAmount = targetAmount.toFixed(2);
        } else if (origTx && targetAmount > 0) {
          payload.input_ReversalAmount = targetAmount.toFixed(2);
        }
      } else {
        bearer = generateMpesaBearerToken(mpesa.apiKey, mpesa.publicKey);
      }

      let resp = await fetch(url, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Origin': mpesa.origin,
          'Authorization': `Bearer ${bearer}`
        },
        body: JSON.stringify(payload)
      });
      let data: any = await resp.json().catch(() => ({}));

      if (mpesa.apiVersion === 'v2' && (resp.status === 401 || data?.output_ResponseCode === 'INS-1')) {
        await new Promise((r) => setTimeout(r, 2500));
        const fresh = await getMpesaSessionKey(mpesa, resp.status === 401);
        bearer = generateMpesaBearerToken(fresh.sessionId, mpesa.publicKey);
        resp = await fetch(url, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Origin': mpesa.origin,
            'Authorization': `Bearer ${bearer}`
          },
          body: JSON.stringify(payload)
        });
        data = await resp.json().catch(() => ({}));
      }

      const ok = resp.ok && (!data.output_ResponseCode || data.output_ResponseCode === 'INS-0');
      const hasConfirmedTxId = Boolean(data.output_TransactionID);

      if (ok && hasConfirmedTxId && origTx) {
        origTx.status = 'ESTORNADO';
        origTx.reversedAt = now;
        origTx.reversalTransactionId = data.output_TransactionID;
      }

      const reversalTx = recordTransaction({
        id: `REV-MP-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        direction: 'REVERSAL',
        operator: 'MPESA',
        msisdn: origTx?.msisdn || '258840000000',
        amount: targetAmount,
        currency: 'MZN',
        reference: origTx?.reference || targetTxId.slice(0, 20),
        thirdPartyReference: data.output_ThirdPartyConversationID || revConvRef,
        conversationId: data.output_ConversationID,
        operatorTransactionId: data.output_TransactionID || data.output_ConversationID,
        originalTransactionRef: origTx?.id || targetTxId,
        description: `Estorno ref ${targetTxId}`,
        status: ok ? (hasConfirmedTxId ? 'LIQUIDADO' : 'INICIADO') : 'FALHOU',
        mode,
        simulated: false,
        responseCode: data.output_ResponseCode || String(resp.status),
        responseMessage: describeMpesaResponseCode(
          data.output_ResponseCode,
          data.output_ResponseDesc,
          ok
            ? (hasConfirmedTxId
                ? 'Estorno (Inversão) M-Pesa liquidado com sucesso.'
                : 'Pedido de estorno (Inversão) iniciado. Aguardando confirmação final assíncrona.')
            : 'Falha ao executar estorno M-Pesa.'
        ),
        timestamp: now
      });

      return {
        success: ok,
        transaction: origTx,
        reversalTransaction: reversalTx,
        operatorResponse: data
      };
    } catch (err: any) {
      const failed = recordTransaction({
        id: `REV-MP-${Date.now()}`,
        direction: 'REVERSAL',
        operator: 'MPESA',
        msisdn: origTx?.msisdn || '258840000000',
        amount: targetAmount,
        currency: 'MZN',
        reference: origTx?.reference || input.ref,
        thirdPartyReference: revConvRef,
        description: `Estorno ref ${targetTxId}`,
        status: 'FALHOU',
        mode,
        simulated: false,
        responseCode: 'NETWORK_ERROR',
        responseMessage: err?.message || 'Erro de rede ao solicitar estorno M-Pesa.',
        timestamp: now
      });
      return { success: false, transaction: origTx, reversalTransaction: failed };
    }
  }

  // Modo Simulação (para transações simuladas ou operadoras sem chaves configuradas)
  const simRevId = `SIM-REV-${Math.floor(100000 + Math.random() * 900000)}`;
  if (origTx) {
    origTx.status = 'ESTORNADO';
    origTx.reversedAt = now;
    origTx.reversalTransactionId = simRevId;
  }
  const simReversal = recordTransaction({
    id: simRevId,
    direction: 'REVERSAL',
    operator: origTx?.operator || 'MPESA',
    msisdn: origTx?.msisdn || '258840000000',
    amount: targetAmount,
    currency: 'MZN',
    reference: origTx?.reference || input.ref,
    thirdPartyReference: revConvRef,
    operatorTransactionId: simRevId,
    description: `Estorno simulado ref ${targetTxId}`,
    status: 'SIMULADO_SUCESSO',
    mode: 'SIMULATION',
    simulated: true,
    responseCode: 'SIM-0',
    responseMessage: `Estorno simulado de ${targetAmount.toFixed(2)} MT concluído com sucesso.`,
    timestamp: now
  });
  return { success: true, transaction: origTx, reversalTransaction: simReversal };
}

function recordDirectDebitMandate(mandate: DirectDebitMandate): DirectDebitMandate {
  directDebitMandates.unshift(mandate);
  if (directDebitMandates.length > 200) {
    directDebitMandates.length = 200;
  }
  return mandate;
}

export function listDirectDebitMandates(limit = 50, companyId?: string): DirectDebitMandate[] {
  const source = companyId
    ? directDebitMandates.filter((m) => m.companyId === companyId)
    : directDebitMandates;
  return source.slice(0, Math.max(1, Math.min(limit, 200)));
}

export function getDirectDebitMandateByRef(ref: string): DirectDebitMandate | undefined {
  const clean = String(ref || '').trim();
  if (!clean) return undefined;
  return directDebitMandates.find(
    (m) =>
      m.id === clean ||
      m.mandateId === clean ||
      m.thirdPartyReference === clean ||
      m.thirdPartyConversationId === clean ||
      m.conversationId === clean ||
      m.transactionReference === clean
  );
}

function normalizeDirectDebitDate(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{8}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.replace(/-/g, '');
  const dmy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) return `${dmy[3]}${dmy[2]}${dmy[1]}`;
  return s.replace(/\D/g, '');
}

function normalizeTwoDigitDay(raw?: string): string {
  const digits = String(raw || '').trim().replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 1) return `0${digits}`;
  return digits.slice(0, 2);
}

/**
 * Cria um mandato de Débito Direto na Vodacom M-Pesa OpenAPI v2 (/directDebitCreation/)
 * ou em modo simulado quando os Secrets não estão configurados.
 */
export async function createDirectDebitMandate(input: {
  phone: string;
  agreedTC: boolean | '1' | '0' | string;
  thirdPartyReference?: string;
  thirdPartyConversationId?: string;
  frequency?: DirectDebitFrequency | '';
  firstPaymentDate?: string;
  startRangeOfDays?: string;
  endRangeOfDays?: string;
  expiryDate?: string;
  customerName?: string;
}): Promise<DirectDebitMandate> {
  const msisdn = normalizeMozMsisdn(input.phone);
  const cfg = getMpesaConfig();
  const mode: IntegrationMode = cfg.configured
    ? cfg.env === 'production'
      ? 'LIVE_API'
      : 'SANDBOX_API'
    : 'SIMULATION';
  const now = new Date().toISOString();

  const agreedTC: '1' | '0' =
    input.agreedTC === true || String(input.agreedTC).trim() === '1' ? '1' : '0';
  const rawThirdPartyRef = String(input.thirdPartyReference || '').trim();
  const cleanThirdPartyRef = rawThirdPartyRef
    ? rawThirdPartyRef.replace(/[^0-9a-zA-Z]/g, '').slice(0, 32)
    : makeShortRef('DDREF').slice(0, 32);
  const convRef = sanitizeMpesaAlnum(
    input.thirdPartyConversationId || makeShortRef('CPDD'),
    40,
    makeShortRef('CPDD')
  );

  const rawFreq = String(input.frequency || '').trim();
  const frequency = rawFreq ? (rawFreq as DirectDebitFrequency) : undefined;
  const todayYmd = now.slice(0, 10).replace(/-/g, '');
  const expiryNormalized = normalizeDirectDebitDate(input.expiryDate);

  const makeFailure = (code: string, message?: string): DirectDebitMandate =>
    recordDirectDebitMandate({
      id: `DDM-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      operator: 'MPESA',
      msisdn,
      serviceProviderCode: cfg.shortcode || '171717',
      thirdPartyReference: cleanThirdPartyRef || 'DDREF',
      thirdPartyConversationId: convRef,
      agreedTC,
      frequency,
      expiryDate: expiryNormalized || undefined,
      customerName: input.customerName?.trim() || undefined,
      status: 'REJEITADO',
      mode,
      simulated: !cfg.configured,
      responseCode: code,
      responseMessage: message || describeMpesaResponseCode(code),
      createdAt: now
    });

  if (!/^[0-9]{12,14}$/.test(msisdn)) {
    return makeFailure('INS-2051');
  }
  if (agreedTC !== '1') {
    return makeFailure(
      'INS-36',
      'O cliente precisa concordar com os Termos e Condições (input_AgreedTC = 1) para criar o mandato.'
    );
  }
  if (!/^[0-9a-zA-Z]{1,32}$/.test(cleanThirdPartyRef)) {
    return makeFailure(
      'INS-21',
      'Referência do mandato (input_ThirdPartyReference) deve conter apenas caracteres alfanuméricos (1 a 32).'
    );
  }
  if (frequency && !/^0[1-8]$/.test(frequency)) {
    return makeFailure('INS-40');
  }
  if (expiryNormalized && !/^[0-9]{8}$/.test(expiryNormalized)) {
    return makeFailure('INS-43');
  }

  // Regras oficiais de Frequência da documentação Vodacom M-Pesa:
  // - Sem frequência: FirstPaymentDate, StartRangeOfDays e EndRangeOfDays ficam em branco/omitidos.
  // - 01, 02, 03, 08: FirstPaymentDate obrigatória (padrão hoje YYYYMMDD); Start/EndRangeOfDays vazios/omitidos.
  // - 04, 05, 06, 07: FirstPaymentDate obrigatória (padrão hoje YYYYMMDD); Start/EndRangeOfDays opcionais (^[0-9]{2}$).
  let firstPaymentDate: string | undefined;
  let startRangeOfDays: string | undefined;
  let endRangeOfDays: string | undefined;

  if (frequency) {
    const rawFirst = normalizeDirectDebitDate(input.firstPaymentDate) || todayYmd;
    if (!/^[0-9]{8}$/.test(rawFirst)) {
      return makeFailure('INS-39');
    }
    firstPaymentDate = rawFirst;

    const allowsDayRange = ['04', '05', '06', '07'].includes(frequency);
    if (allowsDayRange) {
      const startDay = normalizeTwoDigitDay(input.startRangeOfDays);
      const endDay = normalizeTwoDigitDay(input.endRangeOfDays);
      if (startDay) {
        if (!/^[0-9]{2}$/.test(startDay) || Number(startDay) < 1 || Number(startDay) > 31) {
          return makeFailure('INS-41');
        }
        startRangeOfDays = startDay;
      }
      if (endDay) {
        if (!/^[0-9]{2}$/.test(endDay) || Number(endDay) < 1 || Number(endDay) > 31) {
          return makeFailure('INS-42');
        }
        endRangeOfDays = endDay;
      }
    }
  }

  if (cfg.configured) {
    if (!/^([0-9A-Za-z]{4,12})$/.test(cfg.shortcode)) {
      return makeFailure('INS-13');
    }
    try {
      const sess = await getMpesaSessionKey(cfg);
      let bearer = generateMpesaBearerToken(sess.sessionId, cfg.publicKey);
      const envPath = cfg.env === 'production' ? '/openapi' : '/sandbox';
      const url = `https://${cfg.host}${envPath}/ipg/v2/${cfg.country === 'MOZ' ? 'vodacomMOZ' : 'vodacomMOZ'}/directDebitCreation/`;

      const payload: Record<string, string> = {
        input_AgreedTC: agreedTC,
        input_Country: cfg.country,
        input_CustomerMSISDN: msisdn,
        input_ServiceProviderCode: cfg.shortcode,
        input_ThirdPartyConversationID: convRef,
        input_ThirdPartyReference: cleanThirdPartyRef
      };
      if (frequency) payload.input_Frequency = frequency;
      if (firstPaymentDate) payload.input_FirstPaymentDate = firstPaymentDate;
      if (startRangeOfDays) payload.input_StartRangeOfDays = startRangeOfDays;
      if (endRangeOfDays) payload.input_EndRangeOfDays = endRangeOfDays;
      if (expiryNormalized) payload.input_ExpiryDate = expiryNormalized;

      let resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': cfg.origin,
          'Authorization': `Bearer ${bearer}`
        },
        body: JSON.stringify(payload)
      });
      let data: any = await resp.json().catch(() => ({}));

      if (resp.status === 401 || data?.output_ResponseCode === 'INS-1') {
        await new Promise((r) => setTimeout(r, 2500));
        const fresh = await getMpesaSessionKey(cfg, resp.status === 401);
        bearer = generateMpesaBearerToken(fresh.sessionId, cfg.publicKey);
        resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Origin': cfg.origin,
            'Authorization': `Bearer ${bearer}`
          },
          body: JSON.stringify(payload)
        });
        data = await resp.json().catch(() => ({}));
      }

      const ok = resp.ok && (!data.output_ResponseCode || data.output_ResponseCode === 'INS-0');
      const mandateId = cleanMpesaId(data.output_MandateID);
      const msisdnToken = cleanMpesaId(data.output_MsisdnToken);
      const txRef = cleanMpesaId(data.output_TransactionReference);
      const convId = cleanMpesaId(data.output_ConversationID);
      const syncActive = Boolean(mandateId || msisdnToken);

      return recordDirectDebitMandate({
        id: `DDM-MP-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        operator: 'MPESA',
        msisdn,
        serviceProviderCode: cfg.shortcode,
        thirdPartyReference: cleanThirdPartyRef,
        thirdPartyConversationId: cleanMpesaId(data.output_ThirdPartyConversationID) || convRef,
        agreedTC,
        frequency,
        firstPaymentDate,
        startRangeOfDays,
        endRangeOfDays,
        expiryDate: expiryNormalized || undefined,
        mandateId: mandateId || undefined,
        msisdnToken: msisdnToken || undefined,
        transactionReference: txRef || undefined,
        conversationId: convId || undefined,
        customerName: input.customerName?.trim() || undefined,
        status: ok ? (syncActive ? 'ATIVO' : 'PENDENTE') : 'REJEITADO',
        mode,
        simulated: false,
        responseCode: data.output_ResponseCode || String(resp.status),
        responseMessage: describeMpesaResponseCode(
          data.output_ResponseCode,
          data.output_ResponseDesc,
          ok
            ? syncActive
              ? 'Mandato de Débito Direto criado e autorizado com sucesso.'
              : 'Pedido de Débito Direto iniciado. Aguardando confirmação do cliente no telemóvel / Webhook.'
            : 'Falha ao criar mandato de Débito Direto.'
        ),
        createdAt: now
      });
    } catch (err: any) {
      return recordDirectDebitMandate({
        id: `DDM-MP-${Date.now()}`,
        operator: 'MPESA',
        msisdn,
        serviceProviderCode: cfg.shortcode,
        thirdPartyReference: cleanThirdPartyRef,
        thirdPartyConversationId: convRef,
        agreedTC,
        frequency,
        firstPaymentDate,
        startRangeOfDays,
        endRangeOfDays,
        expiryDate: expiryNormalized || undefined,
        customerName: input.customerName?.trim() || undefined,
        status: 'REJEITADO',
        mode,
        simulated: false,
        responseCode: 'NETWORK_ERROR',
        responseMessage: err?.message || 'Erro de rede ao contactar Vodacom M-Pesa Direct Debit.',
        createdAt: now
      });
    }
  }

  // Modo Simulação (sem Secrets M-Pesa configurados no servidor)
  const simMandateId = `15${Math.floor(100 + Math.random() * 899)}`;
  const simToken = crypto.randomBytes(16).toString('base64');
  const simTxRef = `simdd${crypto.randomBytes(8).toString('hex')}`;
  return recordDirectDebitMandate({
    id: `SIM-DDM-${Math.floor(100000 + Math.random() * 900000)}`,
    operator: 'MPESA',
    msisdn,
    serviceProviderCode: cfg.shortcode || '171717',
    thirdPartyReference: cleanThirdPartyRef,
    thirdPartyConversationId: convRef,
    agreedTC,
    frequency,
    firstPaymentDate,
    startRangeOfDays,
    endRangeOfDays,
    expiryDate: expiryNormalized || undefined,
    mandateId: simMandateId,
    msisdnToken: simToken,
    transactionReference: simTxRef,
    customerName: input.customerName?.trim() || undefined,
    status: 'SIMULADO_ATIVO',
    mode: 'SIMULATION',
    simulated: true,
    responseCode: 'SIM-0',
    responseMessage: `Mandato simulado #${simMandateId} (${frequency ? DIRECT_DEBIT_FREQUENCY_LABELS[frequency] : 'Sem frequência'}). Configure os Secrets M-Pesa no servidor para criação real.`,
    createdAt: now
  });
}

/**
 * Processa callbacks/webhooks assíncronos enviados por M-Pesa (OpenAPI v2 e v1x), e-Mola ou mKesh.
 */
export function processOperatorWebhook(
  operator: MobileOperator,
  headers: Record<string, string | string[] | undefined>,
  payload: any,
  query?: Record<string, any>
): { valid: boolean; reason?: string; transaction: MobileMoneyTransaction; ackPayload: Record<string, string> } {
  const configuredSecret =
    operator === 'MPESA' ? getMpesaConfig().webhookSecret :
    operator === 'EMOLA' ? getEmolaConfig().webhookSecret :
    getMkeshConfig().webhookSecret;

  if (!configuredSecret) {
    throw new Error('Segredo de Webhook não configurado para esta operadora.');
  }

  const incomingSecret = String(
    headers['x-webhook-secret'] ||
    headers['x-signature'] ||
    headers['authorization']?.toString().replace(/^Bearer\s+/i, '') ||
    query?.secret ||
    query?.token ||
    ''
  ).trim();
  const expectedDigest = crypto.createHash('sha256').update(configuredSecret, 'utf8').digest();
  const incomingDigest = crypto.createHash('sha256').update(incomingSecret, 'utf8').digest();
  if (!incomingSecret || !crypto.timingSafeEqual(expectedDigest, incomingDigest)) {
    throw new Error('Assinatura ou segredo de Webhook inválido.');
  }

  const origConvId = String(
    payload?.input_OriginalConversationID ||
    payload?.output_OriginalConversationID ||
    payload?.output_ConversationID ||
    ''
  ).trim();
  const ref = String(
    payload?.input_ThirdPartyConversationID ||
    payload?.output_ThirdPartyConversationID ||
    payload?.input_ThirdPartyReference ||
    payload?.thirdPartyReference ||
    payload?.output_ThirdPartyReference ||
    payload?.reference ||
    ''
  ).trim();
  const opTxId = String(
    payload?.input_OriginalTransactionID ||
    payload?.input_TransactionID ||
    payload?.output_OriginalTransactionID ||
    payload?.output_TransactionID ||
    payload?.transactionId ||
    payload?.output_ConversationID ||
    payload?.id ||
    ''
  ).trim();
  const rawCode = String(
    payload?.input_ResultCode ||
    payload?.output_ResponseCode ||
    payload?.status ||
    payload?.code ||
    'INS-0'
  ).trim();
  const desc = payload?.input_ResultDesc || payload?.output_ResponseDesc || payload?.message;
  const reversedFlag = String(payload?.input_Reversed ?? payload?.output_Reversed ?? '').toLowerCase();
  const isReversedCallback = reversedFlag === 'true' || reversedFlag === 'verdadeiro';
  const isSuccess =
    rawCode === 'INS-0' ||
    rawCode.toUpperCase() === 'SUCCESS' ||
    rawCode.toUpperCase() === 'COMPLETED' ||
    rawCode.toUpperCase() === 'PAID' ||
    rawCode === '0' ||
    rawCode === '200';

  const mandateId = cleanMpesaId(payload?.input_MandateID || payload?.output_MandateID);
  const msisdnToken = cleanMpesaId(payload?.input_MsisdnToken || payload?.output_MsisdnToken);
  const txRefToken = cleanMpesaId(payload?.input_TransactionReference || payload?.output_TransactionReference);

  const existingMandate =
    (origConvId && getDirectDebitMandateByRef(origConvId)) ||
    (ref && getDirectDebitMandateByRef(ref)) ||
    (mandateId && getDirectDebitMandateByRef(mandateId));

  const now = new Date().toISOString();

  if (existingMandate && (mandateId || msisdnToken || payload?.input_MandateID !== undefined)) {
    existingMandate.status = isSuccess ? 'ATIVO' : 'REJEITADO';
    if (mandateId) existingMandate.mandateId = mandateId;
    if (msisdnToken) existingMandate.msisdnToken = msisdnToken;
    if (txRefToken) existingMandate.transactionReference = txRefToken;
    if (origConvId) existingMandate.conversationId = origConvId;
    existingMandate.responseCode = rawCode;
    existingMandate.responseMessage = describeMpesaResponseCode(
      rawCode,
      desc,
      isSuccess ? 'Mandato de Débito Direto confirmado via Webhook.' : 'Mandato de Débito Direto rejeitado.'
    );
    existingMandate.webhookConfirmedAt = now;

    const syntheticTx: MobileMoneyTransaction = {
      id: existingMandate.id,
      direction: 'C2B',
      operator,
      msisdn: existingMandate.msisdn,
      amount: 0,
      currency: 'MZN',
      reference: existingMandate.thirdPartyReference,
      thirdPartyReference: existingMandate.thirdPartyConversationId,
      conversationId: existingMandate.conversationId,
      operatorTransactionId: existingMandate.mandateId || existingMandate.transactionReference,
      status: isSuccess ? 'CONFIRMADO_OPERADORA' : 'FALHOU',
      mode: existingMandate.mode,
      simulated: existingMandate.simulated,
      responseCode: rawCode,
      responseMessage: existingMandate.responseMessage,
      timestamp: existingMandate.createdAt,
      webhookConfirmedAt: now
    };
    return {
      valid: true,
      transaction: syntheticTx,
      ackPayload: {
        output_OriginalConversationID: origConvId || existingMandate.conversationId || '',
        output_ResponseCode: '0',
        output_ResponseDesc: 'Resultado aceito com sucesso',
        output_ThirdPartyConversationID: ref || existingMandate.thirdPartyConversationId
      }
    };
  }

  const existing =
    (origConvId && getMobileTransactionByRef(origConvId)) ||
    (ref && getMobileTransactionByRef(ref)) ||
    (opTxId && getMobileTransactionByRef(opTxId));

  if (existing) {
    existing.status = isReversedCallback ? 'ESTORNADO' : isSuccess ? 'CONFIRMADO_OPERADORA' : 'FALHOU';
    if (isReversedCallback) existing.reversedAt = existing.reversedAt || now;
    if (opTxId) existing.operatorTransactionId = opTxId;
    if (origConvId) existing.conversationId = origConvId;
    existing.responseCode = rawCode;
    existing.responseMessage = desc || existing.responseMessage;
    existing.webhookConfirmedAt = now;

    if (existing.direction === 'REVERSAL' && isSuccess && existing.originalTransactionRef) {
      const linkedOrig = getMobileTransactionByRef(existing.originalTransactionRef);
      if (linkedOrig && linkedOrig.status !== 'ESTORNADO') {
        linkedOrig.status = 'ESTORNADO';
        linkedOrig.reversedAt = now;
        linkedOrig.reversalTransactionId = opTxId || existing.operatorTransactionId || existing.id;
      }
    }
    return {
      valid: true,
      transaction: existing,
      ackPayload: {
        output_OriginalConversationID: origConvId || existing.conversationId || '',
        output_ResponseCode: '0',
        output_ResponseDesc: 'Resultado aceito com sucesso',
        output_ThirdPartyConversationID: ref || existing.thirdPartyReference
      }
    };
  }

  const msisdn = normalizeMozMsisdn(
    payload?.input_CustomerMSISDN || payload?.msisdn || payload?.phone || '258840000000'
  );
  const created = recordTransaction({
    id: `WH-${operator}-${Date.now()}`,
    direction: String(payload?.transactionType || '').toUpperCase() === 'B2C' ? 'B2C' : 'C2B',
    operator,
    msisdn,
    amount: Number(payload?.input_Amount || payload?.amount || 0),
    currency: 'MZN',
    reference: ref || `WH-${Date.now().toString().slice(-6)}`,
    thirdPartyReference: ref || opTxId || `WH-${Date.now()}`,
    conversationId: origConvId || undefined,
    operatorTransactionId: opTxId || undefined,
    status: isSuccess ? 'CONFIRMADO_OPERADORA' : 'FALHOU',
    mode: 'LIVE_API',
    simulated: false,
    responseCode: rawCode,
    responseMessage: desc || `Callback recebido de ${operator}.`,
    timestamp: now,
    webhookConfirmedAt: now
  });

  return {
    valid: true,
    transaction: created,
    ackPayload: {
      output_OriginalConversationID: origConvId || created.conversationId || '',
      output_ResponseCode: '0',
      output_ResponseDesc: 'Resultado aceito com sucesso',
      output_ThirdPartyConversationID: ref || created.thirdPartyReference
    }
  };
}
