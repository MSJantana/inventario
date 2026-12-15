/**
 * Compatibilidade de versão do aplicativo.
 *
 * A versão exibida pode ter 3 segmentos (1.3.7) ou 4 (1.3.7.2).
 * A comparação é numérica, da esquerda para a direita, tratando
 * segmentos ausentes como 0.
 */

const VERSION_RE = /^\d+\.\d+\.\d+(?:\.\d+)?$/;

export const isValidVersion = (value) => VERSION_RE.test(String(value ?? '').trim());

export const compareVersions = (a, b) => {
  const pa = String(a ?? '').trim().split('.').map((n) => Number.parseInt(n, 10));
  const pb = String(b ?? '').trim().split('.').map((n) => Number.parseInt(n, 10));
  const len = Math.max(pa.length, pb.length);

  for (let i = 0; i < len; i += 1) {
    const va = Number.isFinite(pa[i]) ? pa[i] : 0;
    const vb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
};

export const isVersionSupported = (current, minSupported) => {
  if (!isValidVersion(current) || !isValidVersion(minSupported)) return false;
  return compareVersions(current, minSupported) >= 0;
};

const parseBoolean = (value, fallback = false) => {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
};

const safeVersion = (value, fallback) => {
  const normalized = String(value ?? '').trim().replace(/^v/i, '');
  return isValidVersion(normalized) ? normalized : fallback;
};

/**
 * Lê a configuração de versão do ambiente.
 *
 * Variáveis (a primeira de cada linha tem prioridade):
 * - APP_PRODUCT_VERSION | APP_VERSION | npm_package_version: versão SemVer do produto (ex.: 1.4.0)
 * - APP_DISPLAY_VERSION | APP_BUILD_VERSION: versão exibida/tagueada (ex.: 1.4.0 ou 1.3.7.2)
 * - APP_MIN_SUPPORTED | APP_VERSION: versão mínima aceita (ex.: 1.4.0)
 * - APP_VERSION_ENFORCE: true para rejeitar clientes abaixo do mínimo
 * - APP_VERSION_MODE: off | log | block (shadow mode). APP_VERSION_ENFORCE=true
 *   tem precedência e equivale a block.
 * - APP_VERSION_REQUIRE_HEADER: true (default) para rejeitar requisições sem X-App-Version
 *   quando o enforcement está ligado; false permite clientes que não enviam o header
 */
export const getVersionInfo = (env = process.env) => {
  const productVersion = safeVersion(
    env.APP_PRODUCT_VERSION || env.APP_VERSION || env.npm_package_version,
    '0.0.0'
  );
  const latest = safeVersion(
    env.APP_DISPLAY_VERSION || env.APP_BUILD_VERSION || env.APP_VERSION,
    productVersion
  );
  let minSupported = safeVersion(
    env.APP_MIN_SUPPORTED || env.APP_VERSION,
    productVersion
  );

  // Evita uma configuração que bloquearia até a versão atual.
  if (compareVersions(minSupported, latest) > 0) minSupported = latest;

  const enforce = parseBoolean(env.APP_VERSION_ENFORCE, false);
  const configuredMode = String(env.APP_VERSION_MODE ?? '').trim().toLowerCase();
  const mode = enforce
    ? 'block'
    : (['off', 'log', 'block'].includes(configuredMode) ? configuredMode : 'off');

  return {
    productVersion,
    latest,
    minSupported,
    mode,
    enforce: mode === 'block',
    requireHeader: parseBoolean(env.APP_VERSION_REQUIRE_HEADER, true),
  };
};
