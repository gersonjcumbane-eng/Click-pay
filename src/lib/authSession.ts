/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const SUPER_ADMIN_ROLE = 'SUPER_ADMIN_PAYROLL';

export const FOUNDER_EMAILS = [
  'gersonjcumbane@gmail.com',
  'admin@clickpay.co.mz',
  'admin@payrolltech.co.mz',
  'click@payrolltech.co.mz'
] as const;

let memoryFirebaseIdToken = '';
let memoryGoogleAccessToken = '';

export function setMemoryFirebaseToken(token?: string | null): void {
  memoryFirebaseIdToken = typeof token === 'string' ? token.trim() : '';
}

export function getMemoryFirebaseToken(): string {
  return memoryFirebaseIdToken;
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
  return {
    ...(activeCompanyId ? { 'X-Company-Id': activeCompanyId } : {}),
    ...(extraHeaders || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(memoryFirebaseIdToken ? { 'X-Firebase-Id-Token': memoryFirebaseIdToken } : {}),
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
