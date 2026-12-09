export function getAuthToken(): string | null {
  return localStorage.getItem('authToken');
}

export function setAuthToken(token: string) {
  localStorage.setItem('authToken', token);
}

function isLocalhostUrl(u: string) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(u.trim());
}

export function getApiBaseUrl(): string {
  const ls = (localStorage.getItem('apiBaseUrl') || '').trim();
  const envVal = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';

  if (import.meta.env.DEV) {
    return ls || envVal || 'http://localhost:3002';
  }

  if (ls && !isLocalhostUrl(ls)) return ls;
  if (envVal && !isLocalhostUrl(envVal)) return envVal;

  return '/api';
}

export function setApiBaseUrl(url: string) {
  const v = url.trim();
  if (!import.meta.env.DEV && isLocalhostUrl(v)) {
    return;
  }
  localStorage.setItem('apiBaseUrl', v);
}

function b64DecodeUnicode(str: string): string {
  const replaced = str.replaceAll('-', '+').replaceAll('_', '/');
  const padded = replaced.padEnd(replaced.length + ((4 - (replaced.length % 4)) % 4), '=');
  try {
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.codePointAt(0) ?? 0);
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

export function decodeJwtPayload<T extends Record<string, unknown> = Record<string, unknown>>(
  token: string | null | undefined
): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const json = b64DecodeUnicode(parts[1]);
    if (!json) return null;
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

const EXPIRY_GRACE_SECONDS = 5;

export function isTokenExpired(
  token: string | null | undefined,
  { graceSeconds = EXPIRY_GRACE_SECONDS }: { graceSeconds?: number } = {}
): { expired: boolean; expiresAtSec: number | null; secondsLeft: number | null } {
  const payload = decodeJwtPayload<{ exp?: number; iat?: number }>(token);
  const exp = typeof payload?.exp === 'number' ? payload.exp : null;
  if (exp == null) {
    return { expired: false, expiresAtSec: null, secondsLeft: null };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const secondsLeft = exp - nowSec;
  return {
    expired: secondsLeft <= graceSeconds,
    expiresAtSec: exp,
    secondsLeft,
  };
}

const SESSION_EXPIRED_KEY = 'auth:session-expired-flag';

export function setSessionExpiredFlag(): void {
  try {
    sessionStorage.setItem(SESSION_EXPIRED_KEY, '1');
  } catch {
    /* ignore private mode / storage errors */
  }
}

export function consumeSessionExpiredFlag(): boolean {
  try {
    const val = sessionStorage.getItem(SESSION_EXPIRED_KEY);
    if (val) {
      sessionStorage.removeItem(SESSION_EXPIRED_KEY);
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function clearAuthStorage(): void {
  try {
    localStorage.removeItem('authToken');
    localStorage.removeItem('userName');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('userRole');
    localStorage.removeItem('userEscolaNome');
    // apiBaseUrl é configuração do ambiente, não dado de sessão: preservar.
  } catch {
    /* ignore storage errors */
  }
}

export async function getCsrfToken(tokenOverride?: string): Promise<string | null> {
  const token = tokenOverride ?? getAuthToken();
  if (!token) return null;

  try {
    const base = getApiBaseUrl();
    const baseNorm = base.replace(/\/+$/, '');
    const csrfUrl = baseNorm.endsWith('/api')
      ? `${baseNorm}/csrf-token`
      : `${baseNorm}/api/csrf-token`;

    const resp = await fetch(csrfUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!resp.ok) return null;
    const data = await resp.json();
    return data?.csrfToken ?? null;
  } catch {
    return null;
  }
}

export async function logout(tokenOverride?: string): Promise<{ ok: boolean; error?: string }> {
  const token = tokenOverride ?? getAuthToken();

  // Limpa o estado local imediatamente. O token capturado acima é usado para
  // revogar a sessão no backend, sem depender do localStorage (evita corrida
  // com um novo login enquanto a requisição está em andamento).
  clearAuthStorage();

  if (!token) {
    return { ok: true };
  }

  let csrfToken: string | null = null;
  try {
    csrfToken = await getCsrfToken(token);
  } catch {
    /* ignore falha ao obter CSRF; ainda tentamos o logout */
  }

  try {
    const base = getApiBaseUrl();
    const baseNorm = base.replace(/\/+$/, '');
    const logoutUrl = baseNorm.endsWith('/api')
      ? `${baseNorm}/usuarios/logout`
      : `${baseNorm}/api/usuarios/logout`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }

    const resp = await fetch(logoutUrl, {
      method: 'POST',
      headers,
      keepalive: true,
      signal: AbortSignal.timeout(8000),
    });

    // O storage já foi limpo no início; aqui só reportamos o resultado do backend.
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

