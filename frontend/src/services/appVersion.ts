import { getApiBaseUrl } from './auth';

export const APP_VERSION_UNSUPPORTED_EVENT = 'app-version-unsupported';

export type AppVersionInfo = {
  productVersion: string;
  latest: string;
  minSupported: string;
  enforce: boolean;
};

export type AppVersionBlockDetail = {
  current: string;
  minSupported: string;
  latest?: string;
};

let pendingBlock: AppVersionBlockDetail | null = null;

const VERSION_RE = /^\d+\.\d+\.\d+(?:\.\d+)?$/;

export function isValidVersion(value: string | null | undefined): boolean {
  return VERSION_RE.test(String(value ?? '').trim());
}

export function compareVersions(a: string, b: string): number {
  const pa = String(a ?? '').trim().split('.').map((n) => Number.parseInt(n, 10));
  const pb = String(b ?? '').trim().split('.').map((n) => Number.parseInt(n, 10));
  const len = Math.max(pa.length, pb.length);

  for (let i = 0; i < len; i += 1) {
    const va = Number.isFinite(pa[i]) ? pa[i] : 0;
    const vb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
}

export function isVersionSupported(current: string, minSupported: string): boolean {
  if (!isValidVersion(current) || !isValidVersion(minSupported)) return false;
  return compareVersions(current, minSupported) >= 0;
}

export function shouldBlockVersion(info: AppVersionInfo, current: string): boolean {
  return Boolean(info.enforce) && !isVersionSupported(current, info.minSupported);
}

export async function fetchAppVersionInfo(): Promise<AppVersionInfo | null> {
  try {
    const base = getApiBaseUrl().replace(/\/+$/, '');
    const url = base.endsWith('/api') ? `${base}/version` : `${base}/api/version`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as Partial<AppVersionInfo>;
    if (!data?.minSupported || typeof data.enforce !== 'boolean') return null;
    return {
      productVersion: String(data.productVersion ?? ''),
      latest: String(data.latest ?? ''),
      minSupported: String(data.minSupported),
      enforce: data.enforce,
    };
  } catch {
    return null;
  }
}

export function dispatchAppVersionUnsupported(detail: AppVersionBlockDetail): void {
  pendingBlock = detail;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<AppVersionBlockDetail>(APP_VERSION_UNSUPPORTED_EVENT, { detail }));
}

export function consumePendingAppVersionUnsupported(): AppVersionBlockDetail | null {
  const detail = pendingBlock;
  pendingBlock = null;
  return detail;
}
