/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface BankAccountDetails {
  banco: string;
  conta: string;
  nib: string;
  swift?: string;
  titular: string;
}

export const DEFAULT_BANK_ACCOUNTS: BankAccountDetails[] = [
  {
    banco: 'Millennium BIM',
    conta: 'Transferência Bancária (NIB)',
    nib: '000100000033141505157',
    swift: 'BIMOMZMA',
    titular: 'ClickPay Moçambique, Lda'
  },
  {
    banco: 'Absa Bank Moçambique',
    conta: '5566-7788-MZ',
    nib: '0003 0000 5566 7788 03',
    titular: 'ClickPay Moçambique, Lda'
  }
];

export const DEFAULT_MOBILE_WALLETS = {
  mpesa: '+258 84 201 4173',
  emola: '+258 871234567',
  mkesh: '+258 821234567'
};

export const CLICKPAY_OFFICIAL_CONTACT = {
  nome: 'ClickPay Moçambique, Lda',
  nuit: '402302399',
  nuel: '105086659',
  endereco: 'Bairro São Dâmaso, Machava Q4',
  cidade: 'Matola',
  distrito: 'Matola',
  provincia: 'Maputo Província',
  pais: 'Moçambique',
  localizacaoLinha: 'Bairro São Dâmaso, Machava Q4 · Matola, Moçambique',
  telefonePrimario: '+258 84 201 4173',
  telefoneSecundario: '+258 86 139 0061',
  telefone: '+258 84 201 4173 / +258 86 139 0061',
  emailPrimario: 'click@payrolltech.co.mz',
  emailSecundario: 'gersonjcumbane@gmail.com',
  email: 'click@payrolltech.co.mz / gersonjcumbane@gmail.com'
} as const;

const STALE_CLICKPAY_ADDRESS_RE = /(24\s*de\s*julho|julius\s*nyerere|edif[ií]cio\s*jat|\bjat\s*v\b|5[ºo°]\s*andar)/i;

export function isClickPayIssuer(empresa?: {
  nome?: string;
  nuit?: string;
  nuel?: string;
  id?: string;
}): boolean {
  if (!empresa) return false;
  if (empresa.id === 'cli_founders') return true;
  const nuit = String(empresa.nuit || '').replace(/\D/g, '');
  const nuel = String(empresa.nuel || '').replace(/\D/g, '');
  const nome = String(empresa.nome || '').toLowerCase();
  return (
    nuit === CLICKPAY_OFFICIAL_CONTACT.nuit ||
    nuel === CLICKPAY_OFFICIAL_CONTACT.nuel ||
    nome.includes('clickpay') ||
    nome.includes('payroll tech')
  );
}

export function isStaleClickPayAddress(endereco?: string): boolean {
  const val = String(endereco || '').trim();
  if (!val) return true;
  return STALE_CLICKPAY_ADDRESS_RE.test(val);
}

export function resolveClickPayDocumentIssuer<
  T extends {
    id?: string;
    nome?: string;
    nuit?: string;
    nuel?: string;
    endereco?: string;
    cidade?: string;
    distrito?: string;
    provincia?: string;
    email?: string;
    telefone?: string;
  }
>(empresa: T): T {
  if (!isClickPayIssuer(empresa)) return empresa;

  const useOfficialAddress = isStaleClickPayAddress(empresa.endereco);
  const rawTel = String(empresa.telefone || '').trim();
  const rawEmail = String(empresa.email || '').trim().toLowerCase();
  const useOfficialPhone =
    !rawTel ||
    rawTel.replace(/\D/g, '') === '258861390061' ||
    rawTel.replace(/\D/g, '') === '258842014173';
  const useOfficialEmail =
    !rawEmail ||
    rawEmail === CLICKPAY_OFFICIAL_CONTACT.emailPrimario ||
    rawEmail === CLICKPAY_OFFICIAL_CONTACT.emailSecundario;

  return {
    ...empresa,
    nuit: empresa.nuit || CLICKPAY_OFFICIAL_CONTACT.nuit,
    nuel: empresa.nuel || CLICKPAY_OFFICIAL_CONTACT.nuel,
    endereco: useOfficialAddress ? CLICKPAY_OFFICIAL_CONTACT.endereco : empresa.endereco,
    cidade: useOfficialAddress ? CLICKPAY_OFFICIAL_CONTACT.cidade : empresa.cidade,
    distrito: useOfficialAddress ? CLICKPAY_OFFICIAL_CONTACT.distrito : empresa.distrito,
    provincia: useOfficialAddress ? CLICKPAY_OFFICIAL_CONTACT.cidade : empresa.provincia,
    telefone: useOfficialPhone ? CLICKPAY_OFFICIAL_CONTACT.telefone : empresa.telefone,
    email: useOfficialEmail ? CLICKPAY_OFFICIAL_CONTACT.email : empresa.email
  };
}

/**
 * Converte um valor numérico em meticais para formato extenso em português.
 */
export function numeroParaExtenso(num: number): string {
  if (num === 0) return "Zero Meticais";
  
  const unidades = ["", "Um", "Dois", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove"];
  const dezenas_10_19 = ["Dez", "Onze", "Doze", "Treze", "Catorze", "Quinze", "Dezasseis", "Dezassete", "Dezoito", "Dezanove"];
  const dezenas = ["", "", "Vinte", "Trinta", "Quarenta", "Cinquenta", "Sessenta", "Setenta", "Oitenta", "Noventa"];
  const centenas = ["", "Cento", "Duzentos", "Trezentos", "Quatrocentos", "Quinhentos", "Seiscentos", "Setecentos", "Oitocentos", "Novecentos"];

  function converterGrupo(n: number): string {
    if (n === 0) return "";
    let extenso = "";
    const c = Math.floor(n / 100);
    const d = Math.floor((n % 100) / 10);
    const u = n % 10;

    if (c > 0) {
      if (c === 1 && d === 0 && u === 0) {
        extenso += "Cem";
      } else {
        extenso += centenas[c];
      }
    }

    if (d > 0) {
      if (extenso !== "") extenso += " e ";
      if (d === 1) {
        extenso += dezenas_10_19[u];
        return extenso;
      } else {
        extenso += dezenas[d];
      }
    }

    if (u > 0) {
      if (extenso !== "") extenso += " e ";
      extenso += unidades[u];
    }

    return extenso;
  }

  const inteira = Math.floor(num);
  const centavos = Math.round((num - inteira) * 100);

  let resultado = "";

  if (inteira > 0) {
    const milhoes = Math.floor(inteira / 1000000);
    const milhares = Math.floor((inteira % 1000000) / 1000);
    const unidades_fim = inteira % 1000;

    let partes: string[] = [];

    if (milhoes > 0) {
      partes.push(converterGrupo(milhoes) + (milhoes === 1 ? " Milhão" : " Milhões"));
    }
    if (milhares > 0) {
      partes.push(converterGrupo(milhares) + " Mil");
    }
    if (unidades_fim > 0) {
      partes.push(converterGrupo(unidades_fim));
    }

    resultado = partes.join(" e ") + (inteira === 1 ? " Metical" : " Meticais");
  }

  if (centavos > 0) {
    if (resultado !== "") resultado += " e ";
    resultado += converterGrupo(centavos) + (centavos === 1 ? " Centavo" : " Centavos");
  }

  return resultado;
}

export const CLICKPAY_COMPUTER_NOTE =
  'Processado por computador · Formato A4 (CLICKPAY ERP ENTERPRISE)';

/**
 * Gera um hash curto determinístico para controlo interno do documento.
 */
export function computeDocumentHashCode(numeroDocumento: string, total: number, nuit?: string): string {
  const seed = `${numeroDocumento}|${Number(total || 0).toFixed(2)}|${nuit || '402302399'}|CLICKPAY`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return `${hex.slice(0, 4)}-${numeroDocumento.replace(/[^A-Z0-9]/gi, '').slice(-4) || 'MZ26'}`;
}

