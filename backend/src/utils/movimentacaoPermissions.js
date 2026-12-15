/**
 * Matriz de permissões por tipo de movimentação.
 *
 * Regra aprovada:
 * - USUARIO nunca cria/edita movimentações;
 * - DOACAO: apenas ADMIN;
 * - EMPRESTIMO e TRANSFERENCIA: ADMIN/GESTOR;
 * - demais tipos operacionais: ADMIN/GESTOR/TECNICO.
 */
export const MOVIMENTACAO_TIPO_ROLES = Object.freeze({
  ENTRADA: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  SAIDA: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  AJUSTE: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  DESCARTE: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  MANUTENCAO: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  MANUTENCAO_ENVIO: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  MANUTENCAO_RETORNO: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  FORMATACAO: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  DEVOLUCAO: Object.freeze(['ADMIN', 'GESTOR', 'TECNICO']),
  EMPRESTIMO: Object.freeze(['ADMIN', 'GESTOR']),
  TRANSFERENCIA: Object.freeze(['ADMIN', 'GESTOR']),
  DOACAO: Object.freeze(['ADMIN']),
});

export const normalizarTipoMovimentacao = (tipo) =>
  String(tipo ?? '').trim().toUpperCase();

export const podeExecutarTipoMovimentacao = (role, tipo) => {
  const tipoNormalizado = normalizarTipoMovimentacao(tipo);
  const roleNormalizado = String(role ?? '').trim().toUpperCase();
  const permitidos = MOVIMENTACAO_TIPO_ROLES[tipoNormalizado];
  if (!permitidos) return false;
  return permitidos.includes(roleNormalizado);
};

export const rolesPermitidosParaTipo = (tipo) =>
  MOVIMENTACAO_TIPO_ROLES[normalizarTipoMovimentacao(tipo)] || [];
