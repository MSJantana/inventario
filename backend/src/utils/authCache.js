// backend/src/utils/authCache.js

/**
 * Cache em memória para dados de usuário e tokens revogados.
 * Utiliza Map/Set simples e verifica TTL na leitura,
 * pois timers (setTimeout) não estão disponíveis no ambiente Code Mode.
 */

const USER_TTL_MS = 60 * 1000; // 60 segundos
const REVOKED_TOKEN_TTL_MS = 1 * 60 * 60 * 1000; // 1 hora

/** @type {Map<string, { data: object, expiresAt: number }>} */
const userCache = new Map();

/** @type {Set<string>} */
const revokedTokens = new Set();

/**
 * Obtém o usuário do cache, verificando o TTL.
 * @param {string} userId - ID do usuário.
 * @returns {object | null} Dados do usuário ou null se expirado/não encontrado.
 */
const getUser = (userId) => {
  const entry = userCache.get(userId);
  if (!entry || entry.expiresAt < Date.now()) {
    if (entry) userCache.delete(userId); // Limpa se expirou
    return null;
  }
  return entry.data;
};

/**
 * Define/atualiza o usuário no cache com TTL.
 * @param {string} userId - ID do usuário.
 * @param {object} userData - Dados do usuário.
 */
const setUser = (userId, userData) => {
  userCache.set(userId, {
    data: userData,
    expiresAt: Date.now() + USER_TTL_MS,
  });
};

/**
 * Invalida o usuário no cache (usado no logout/mudança de senha).
 * @param {string} userId - ID do usuário.
 */
const invalidateUser = (userId) => {
  userCache.delete(userId);
};

/**
 * Verifica se um JTI está na lista de tokens revogados.
 * @param {string} jti - JWT ID.
 * @returns {boolean} Verdadeiro se revogado.
 */
const isRevoked = (jti) => {
  // Note: Aqui não implementamos um TTL periódico para o Set,
  // mas para simplicidade, assumimos que a remoção deve ocorrer via lógica de negócio
  // ou que o token expirará em 1h de qualquer forma.
  return revokedTokens.has(jti);
};

/**
 * Adiciona o JTI à lista de revogados.
 * @param {string} jti - JWT ID.
 */
const revokeToken = (jti) => {
  revokedTokens.add(jti);
  // Em um ambiente real, um worker limparia tokens revogados após REVOKED_TOKEN_TTL_MS
};

module.exports = {
  getUser,
  setUser,
  invalidateUser,
  isRevoked,
  revokeToken,
};