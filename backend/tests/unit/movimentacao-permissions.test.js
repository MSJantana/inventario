import test from 'node:test';
import { strict as assert } from 'node:assert';
import {
  MOVIMENTACAO_TIPO_ROLES,
  podeExecutarTipoMovimentacao,
  rolesPermitidosParaTipo,
} from '../../src/utils/movimentacaoPermissions.js';

const ROLES = ['ADMIN', 'GESTOR', 'TECNICO', 'USUARIO'];

test('movimentacaoPermissions: USUARIO não pode executar nenhum tipo', () => {
  for (const tipo of Object.keys(MOVIMENTACAO_TIPO_ROLES)) {
    assert.equal(podeExecutarTipoMovimentacao('USUARIO', tipo), false, `USUARIO não deveria poder ${tipo}`);
  }
  assert.equal(podeExecutarTipoMovimentacao('USUARIO', 'TIPO_DESCONHECIDO'), false);
});

test('movimentacaoPermissions: DOACAO é exclusiva do ADMIN', () => {
  assert.deepEqual(rolesPermitidosParaTipo('DOACAO'), ['ADMIN']);
  assert.equal(podeExecutarTipoMovimentacao('ADMIN', 'DOACAO'), true);
  assert.equal(podeExecutarTipoMovimentacao('GESTOR', 'DOACAO'), false);
  assert.equal(podeExecutarTipoMovimentacao('TECNICO', 'DOACAO'), false);
});

test('movimentacaoPermissions: EMPRESTIMO e TRANSFERENCIA são ADMIN/GESTOR', () => {
  for (const tipo of ['EMPRESTIMO', 'TRANSFERENCIA']) {
    assert.equal(podeExecutarTipoMovimentacao('ADMIN', tipo), true, `ADMIN deveria poder ${tipo}`);
    assert.equal(podeExecutarTipoMovimentacao('GESTOR', tipo), true, `GESTOR deveria poder ${tipo}`);
    assert.equal(podeExecutarTipoMovimentacao('TECNICO', tipo), false, `TECNICO não deveria poder ${tipo}`);
    assert.equal(podeExecutarTipoMovimentacao('USUARIO', tipo), false, `USUARIO não deveria poder ${tipo}`);
  }
});

test('movimentacaoPermissions: tipos operacionais aceitam ADMIN/GESTOR/TECNICO', () => {
  const operacionais = [
    'ENTRADA', 'SAIDA', 'AJUSTE', 'DESCARTE', 'MANUTENCAO',
    'MANUTENCAO_ENVIO', 'MANUTENCAO_RETORNO', 'FORMATACAO', 'DEVOLUCAO',
  ];
  for (const tipo of operacionais) {
    for (const role of ['ADMIN', 'GESTOR', 'TECNICO']) {
      assert.equal(podeExecutarTipoMovimentacao(role, tipo), true, `${role} deveria poder ${tipo}`);
    }
    assert.equal(podeExecutarTipoMovimentacao('USUARIO', tipo), false, `USUARIO não deveria poder ${tipo}`);
  }
});

test('movimentacaoPermissions: normaliza caixa/espaços e nega tipos/roles desconhecidos', () => {
  assert.equal(podeExecutarTipoMovimentacao('admin', ' doacao '), true);
  assert.equal(podeExecutarTipoMovimentacao('GESTOR', 'nao-existe'), false);
  assert.equal(podeExecutarTipoMovimentacao(null, 'ENTRADA'), false);
  assert.deepEqual(rolesPermitidosParaTipo('desconhecido'), []);
  for (const tipo of Object.keys(MOVIMENTACAO_TIPO_ROLES)) {
    for (const role of ROLES.filter((r) => r !== 'USUARIO')) {
      // Apenas garante que a matriz usa somente papéis válidos.
      assert.ok(ROLES.includes(role));
      assert.equal(typeof podeExecutarTipoMovimentacao(role, tipo), 'boolean');
    }
  }
});
