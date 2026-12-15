import { getVersionInfo, isVersionSupported, isValidVersion } from '../utils/appVersion.js';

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

const buildPayload = (info, current) => ({
  error: 'Versão do aplicativo não suportada. Atualize para continuar.',
  code: 'APP_VERSION_UNSUPPORTED',
  current: current || null,
  minSupported: info.minSupported,
  latest: info.latest,
});

export const createAppVersionGuard = (getInfo = getVersionInfo) => (req, res, next) => {
  // Preflight CORS nunca deve ser bloqueado.
  if (req.method === 'OPTIONS') return next();
  if (SKIP_PATHS.has(req.path)) return next();

  const info = getInfo();
  if (!info.enforce) return next();

  const header = req.get('X-App-Version');
  const current = typeof header === 'string' ? header.trim() : '';

  if (!current) {
    if (!info.requireHeader) return next();
    res.set('Cache-Control', 'no-store');
    return res.status(426).json(buildPayload(info, null));
  }

  if (!isValidVersion(current) || !isVersionSupported(current, info.minSupported)) {
    res.set('Cache-Control', 'no-store');
    return res.status(426).json(buildPayload(info, current));
  }

  return next();
};

export const appVersionGuard = createAppVersionGuard();
