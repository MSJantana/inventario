/**
 * Validação de senha forte (Política de Senha Forte - Item 3.3)
 *
 * Critérios:
 * - Mínimo 8 caracteres
 * - Pelo menos 1 letra maiúscula
 * - Pelo menos 1 letra minúscula
 * - Pelo menos 1 número
 * - Pelo menos 1 caractere especial (@ $ ! % * ? &)
 */

/**
 * Valida se a senha atende aos critérios de segurança.
 * @param {string} password - Senha a ser validada
 * @returns {boolean} true se a senha for forte
 */
export const isStrongPassword = (password) => {
  if (!password || typeof password !== 'string') {
    return false;
  }
  const strongPasswordRegex = /(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}/;
  return strongPasswordRegex.test(password);
};
