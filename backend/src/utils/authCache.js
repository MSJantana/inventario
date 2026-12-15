// backend/src/utils/authCache.js

/**
 * Cache em memória para dados de usuário e tokens revogados.
 * Utiliza Map com TTL verificado na leitura.
 */

const USER_TTL_MS = 60 * 1000; // 60 segundos
const REVOKED_TOKEN_TTL_MS = 1 * 60 * 60 * 1000; // 1 hora
const parsedCheckTtl = Number.parseInt(process.env.REVOKED_CHECK_TTL_MS || '30000', 10);
const REVOKED_CHECK_TTL_MS =
  Number.isFinite(parsedCheckTtl) && parsedCheckTtl >= 0 ? parsedCheckTtl : 30000;

/** @type {Map<string, { data: object, expiresAt: number }>} */
const userCache = new Map();

/** @type {Map<string, number>} jti -> expiresAt (ms) */
const revokedTokens = new Map();

/** @type {Map<string, number>} jti -> verificadoEm (ms) */
const checkedTokens = new Map();

/**
 * Obtém o usuário do cache, verificando o TTL.
 * @param {string} userId - ID do usuário.
 * @returns {object | null} Dados do usuário ou null se expirado/não encontrado.
 */
export const getUser = (userId) => {
  const entry = userCache.get(userId);
  if (!entry || entry.expiresAt < Date.now()) {
    if (entry) userCache.delete(userId); // Limpa se expirou
    return null;
  }
  return entry.data;
};

const SENSITIVE_USER_FIELDS = ['senha', 'resetToken', 'resetTokenExpiry'];

/**
 * Remove dados sensíveis do usuário antes de guardá-lo em cache ou anexá-lo à requisição.
 * @param {object} userData - Dados do usuário.
 * @returns {object} Cópia sem senha/tokens de recuperação.
 */
export const sanitizeUserForCache = (userData) => {
  if (!userData || typeof userData !== 'object') return userData;
  const safe = { ...userData };
  for (const field of SENSITIVE_USER_FIELDS) {
    delete safe[field];
  }
  return safe;
};

/**
 * Define/atualiza o usuário no cache com TTL.
 * @param {string} userId - ID do usuário.
 * @param {object} userData - Dados do usuário.
 */
export const setUser = (userId, userData) => {
  userCache.set(userId, {
    data: sanitizeUserForCache(userData),
    expiresAt: Date.now() + USER_TTL_MS,
  });
};

/**
 * Invalida o usuário no cache (usado no logout/mudança de senha).
 * @param {string} userId - ID do usuário.
 */
export const invalidateUser = (userId) => {
  userCache.delete(userId);
};

/**
 * Verifica se um JTI está na lista de tokens revogados.
 * A entrada é removida automaticamente quando o token expira.
 * @param {string} jti - JWT ID.
 * @param {number} [now] - Timestamp atual (injetável para testes).
 * @returns {boolean} Verdadeiro se revogado e ainda não expirado.
 */
export const isRevoked = (jti, now = Date.now()) => {
  const expiresAt = revokedTokens.get(jti);
  if (!expiresAt) return false;
  if (expiresAt <= now) {
    revokedTokens.delete(jti);
    return false;
  }
  return true;
};

/**
 * Adiciona o JTI à lista de revogados até a expiração natural do token.
 * @param {string} jti - JWT ID.
 * @param {number} [expiresAtMs] - Expiração em ms (padrão: 1h).
 */
export const revokeToken = (jti, expiresAtMs = Date.now() + REVOKED_TOKEN_TTL_MS) => {
  revokedTokens.set(jti, expiresAtMs);
  checkedTokens.delete(jti);
};

/**
 * Indica se o JTI já foi consultado no banco recentemente (cache negativo).
 * Evita um SELECT por requisição para tokens válidos.
 * @param {string} jti - JWT ID.
 * @param {number} [now] - Timestamp atual (injetável para testes).
 * @returns {boolean} Verdadeiro se a consulta ainda está dentro do TTL.
 */
export const wasRecentlyChecked = (jti, now = Date.now()) => {
  const checkedAt = checkedTokens.get(jti);
  if (!checkedAt) return false;
  if (now - checkedAt > REVOKED_CHECK_TTL_MS) {
    checkedTokens.delete(jti);
    return false;
  }
  return true;
};

/**
 * Marca o JTI como consultado no banco (cache negativo).
 * @param {string} jti - JWT ID.
 * @param {number} [now] - Timestamp atual (injetável para testes).
 */
export const markChecked = (jti, now = Date.now()) => {
  checkedTokens.set(jti, now);
};

const pruneExpired = (now = Date.now()) => {
  for (const [jti, expiresAt] of revokedTokens) {
    if (expiresAt <= now) revokedTokens.delete(jti);
  }
  for (const [jti, checkedAt] of checkedTokens) {
    if (now - checkedAt > REVOKED_CHECK_TTL_MS) checkedTokens.delete(jti);
  }
};

// Limpeza periódica para evitar crescimento indefinido do cache.
const pruneTimer = setInterval(pruneExpired, 10 * 60 * 1000);
if (typeof pruneTimer.unref === 'function') pruneTimer.unref();
