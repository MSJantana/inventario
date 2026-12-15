import { getVersionInfo, isVersionSupported, isValidVersion } from '../utils/appVersion.js';
import { logger } from '../utils/logger.js';

// Rotas que precisam continuar acessíveis mesmo em versões antigas:
// - /version: o cliente descobre a versão mínima;
// - /health: monitoramento;
// - /csrf-token: emissão do token usada pelo cliente antigo (as escritas continuam bloqueadas);
// - /usuarios/login, /usuarios/recuperar-senha, /usuarios/redefinir-senha:
//   o usuário precisa conseguir autenticar/recuperar a senha para ver o aviso de atualização;
// - /usuarios/reset-password: alias legado mantido por compatibilidade;
// - /usuarios/logout: o usuário sempre pode revogar a sessão.
const SKIP_PATHS = new Set([
  '/version',
  '/health',
  '/csrf-token',
  '/usuarios/login',
  '/usuarios/recuperar-senha',
  '/usuarios/redefinir-senha',
  '/usuarios/reset-password',
  '/usuarios/logout',
]);

const SHADOW_DEDUPE_TTL_MS = 10 * 60 * 1000;
const SHADOW_DEDUPE_MAX_ENTRIES = 5000;

const buildPayload = (info, current) => ({
  error: 'Versão do aplicativo não suportada. Atualize para continuar.',
  code: 'APP_VERSION_UNSUPPORTED',
  current: current || null,
  minSupported: info.minSupported,
  latest: info.latest,
});

const getVersionViolation = (info, header) => {
  const current = typeof header === 'string' ? header.trim() : '';
  if (!current) {
    return info.requireHeader ? { reason: 'missing_header', current: null } : null;
  }
  if (!isValidVersion(current)) {
    return { reason: 'invalid_version', current };
  }
  if (!isVersionSupported(current, info.minSupported)) {
    return { reason: 'unsupported_version', current };
  }
  return null;
};

const getRequestPath = (req) => {
  const raw = req.originalUrl || req.url || req.path || '/';
  return String(raw).split('?')[0] || '/';
};

const getClientIp = (req) => req.ip || req.socket?.remoteAddress || null;

export const createAppVersionGuard = (
  getInfo = getVersionInfo,
  { dedupeTtlMs = SHADOW_DEDUPE_TTL_MS, now = Date.now } = {}
) => {
  const shadowSeen = new Map();

  const shouldLogShadow = (key) => {
    const timestamp = now();
    for (const [seenKey, expiresAt] of shadowSeen) {
      if (expiresAt <= timestamp) shadowSeen.delete(seenKey);
    }
    const existingExpiry = shadowSeen.get(key);
    if (existingExpiry && existingExpiry > timestamp) return false;
    shadowSeen.set(key, timestamp + dedupeTtlMs);
    if (shadowSeen.size > SHADOW_DEDUPE_MAX_ENTRIES) {
      let toRemove = shadowSeen.size - SHADOW_DEDUPE_MAX_ENTRIES;
      for (const seenKey of shadowSeen.keys()) {
        if (toRemove <= 0) break;
        shadowSeen.delete(seenKey);
        toRemove -= 1;
      }
    }
    return true;
  };

  return (req, res, next) => {
    // Preflight CORS nunca deve ser bloqueado.
    if (req.method === 'OPTIONS') return next();
    if (SKIP_PATHS.has(req.path)) return next();

    const info = getInfo();
    const mode = info.mode || (info.enforce ? 'block' : 'off');
    if (mode === 'off') return next();

    const violation = getVersionViolation(info, req.get('X-App-Version'));
    if (!violation) return next();

    if (mode === 'block') {
      res.set('Cache-Control', 'no-store');
      return res.status(426).json(buildPayload(info, violation.current));
    }

    // Shadow mode (log): registra a incompatibilidade sem bloquear o cliente.
    const ip = getClientIp(req);
    const path = getRequestPath(req);
    const dedupeKey = `${ip || ''}|${violation.current || ''}|${path}`;
    if (shouldLogShadow(dedupeKey)) {
      const payload = {
        event: 'app_version_shadow',
        reason: violation.reason,
        path,
        current: violation.current,
        minSupported: info.minSupported,
        ip,
      };
      if (req.log && typeof req.log.warn === 'function') {
        req.log.warn(payload, 'app_version_shadow');
      } else {
        logger.warn(payload, 'app_version_shadow');
      }
    }
    return next();
  };
};

export const appVersionGuard = createAppVersionGuard();
