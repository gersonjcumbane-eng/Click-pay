/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const SUPER_ADMIN_ROLE = 'SUPER_ADMIN_PAYROLL';

export const FOUNDER_EMAILS = [
  'gersonjcumbane@gmail.com',
  'click@payrolltech.co.mz'
] as const;

const FIREBASE_TOKEN_STORAGE_KEY = 'clickpay_fb_id_token';

function readStoredFirebaseToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return String(sessionStorage.getItem(FIREBASE_TOKEN_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

let memoryFirebaseIdToken = readStoredFirebaseToken();
let memoryGoogleAccessToken = '';
let registeredFirebaseTokenRefresher: ((forceRefresh?: boolean) => Promise<string>) | null = null;

export function registerFirebaseTokenRefresher(
  refresher: ((forceRefresh?: boolean) => Promise<string>) | null
): void {
  registeredFirebaseTokenRefresher = refresher;
}

export function setMemoryFirebaseToken(token?: string | null): void {
  const clean = typeof token === 'string' ? token.trim() : '';
  memoryFirebaseIdToken = clean;
  if (typeof window !== 'undefined') {
    try {
      if (clean) {
        sessionStorage.setItem(FIREBASE_TOKEN_STORAGE_KEY, clean);
      } else {
        sessionStorage.removeItem(FIREBASE_TOKEN_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
}

export function getMemoryFirebaseToken(): string {
  if (!memoryFirebaseIdToken) {
    memoryFirebaseIdToken = readStoredFirebaseToken();
  }
  return memoryFirebaseIdToken;
}

export async function syncActiveFirebaseToken(forceRefresh = false): Promise<string> {
  if (registeredFirebaseTokenRefresher) {
    try {
      const fresh = await registeredFirebaseTokenRefresher(forceRefresh);
      if (typeof fresh === 'string' && fresh.trim()) {
        setMemoryFirebaseToken(fresh.trim());
        return fresh.trim();
      }
    } catch {
      // fall through to stored token
    }
  }
  return getMemoryFirebaseToken();
}

export function clearAuthSession(): void {
  setMemoryFirebaseToken('');
  memoryGoogleAccessToken = '';
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('paytek_auth');
    localStorage.removeItem('paytek_role');
    localStorage.removeItem('paytek_token');
    localStorage.removeItem('paytek_user');
    localStorage.removeItem('paytek_company_id');
    localStorage.removeItem('paytek_company_name');
    localStorage.removeItem('paytek_sub_plan');
    localStorage.removeItem('paytek_sub_status');
    localStorage.removeItem('paytek_sub_expire');
    sessionStorage.removeItem(FIREBASE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function setMemoryGoogleAccessToken(token?: string | null): void {
  memoryGoogleAccessToken = typeof token === 'string' ? token.trim() : '';
}

export function getMemoryGoogleAccessToken(): string {
  return memoryGoogleAccessToken;
}

export function hasGmailAuthorization(): boolean {
  return Boolean(memoryGoogleAccessToken);
}

export function getAuthToken(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('paytek_token') || '';
}

export function getAuthUserEmail(): string {
  if (typeof window === 'undefined') return '';
  return String(localStorage.getItem('paytek_user') || '').toLowerCase().trim();
}

export function getActiveCompanyId(): string {
  if (typeof window === 'undefined') return '';
  return String(localStorage.getItem('paytek_company_id') || '').trim();
}

export function getAuthHeaders(extraHeaders?: Record<string, string>): Record<string, string> {
  const token = getAuthToken();
  const activeCompanyId = getActiveCompanyId();
  const fbToken = getMemoryFirebaseToken();
  return {
    ...(activeCompanyId ? { 'X-Company-Id': activeCompanyId } : {}),
    ...(extraHeaders || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(fbToken ? { 'X-Firebase-Id-Token': fbToken } : {}),
    ...(memoryGoogleAccessToken ? { 'X-Gmail-Access-Token': memoryGoogleAccessToken } : {})
  };
}

export function isSuperAdminRole(role?: string | null): boolean {
  const localRole = typeof window !== 'undefined' ? localStorage.getItem('paytek_role') : null;
  const effective = role !== undefined && role !== null ? role : localRole;
  return effective === SUPER_ADMIN_ROLE;
}

export function isFounderEmail(email?: string | null): boolean {
  const localEmail = getAuthUserEmail();
  const effective = String(email !== undefined && email !== null ? email : localEmail)
    .toLowerCase()
    .trim();
  if (!effective) return false;
  return (FOUNDER_EMAILS as readonly string[]).includes(effective);
}

export const PAYMENTS_MODULE_LOCKED = false;
export const SYSTEM_MODE = 'completo' as const;
export const PAYMENTS_LOCKED_MESSAGE =
  'Funcionalidades de pagamento e facturação disponíveis no sistema.';

export function isPaymentsLocked(): boolean {
  return PAYMENTS_MODULE_LOCKED;
}

export function isFounderUser(role?: string | null, email?: string | null): boolean {
  return isSuperAdminRole(role) && isFounderEmail(email);
}
