import test from 'node:test';
import { strict as assert } from 'node:assert';
import { isStrongPassword } from '../../src/utils/password.js';

/**
 * Testes unitários para validação de senha forte (Política de Senha Forte - Item 3.3)
 *
 * Critérios:
 * - Mínimo 8 caracteres
 * - Pelo menos 1 letra maiúscula
 * - Pelo menos 1 letra minúscula
 * - Pelo menos 1 número
 * - Pelo menos 1 caractere especial (@ $ ! % * ? &)
 */

const senhasValidas = [
  'Senha@123',
  'Abcdef9!',
  'Teste123@',
  'MinhaSenha@2024',
  'A1b2c3d4@',
  'Inventario#2024',
  'Adm!nistr@d0r',
  'Equip@ment0s',
];

const senhasInvalidas = [
  // Muito curta
  'Ab1@',
  'Senha@',
  'A1@',
  '',
  '   ',

  // Sem maiúscula
  'senha@123',
  'abcdef9!',
  'teste123@',

  // Sem minúscula
  'SENHA@123',
  'ABCDEF9!',
  'TESTE123@',

  // Sem número
  'Senha@@',
  'Abcdef!!',
  'Teste@@',

  // Sem caractere especial
  'Senha123',
  'Abcdef9',
  'Teste123',

  // Somente números
  '12345678',
  '123456789',

  // Somente letras
  'SenhaForte',
  'SENHAFORTE',
  'senhaforte',

  // Sem especial, número muito curto
  'A1@',
];

test('Password: senhas válidas devem ser aceitas', () => {
  for (const senha of senhasValidas) {
    assert.ok(
      isStrongPassword(senha),
      `Senha deveria ser válida: "${senha}"`
    );
  }
});

test('Password: senhas inválidas devem ser rejeitadas', () => {
  for (const senha of senhasInvalidas) {
    assert.ok(
      !isStrongPassword(senha),
      `Senha deveria ser inválida: "${senha}"`
    );
  }
});

test('Password: entrada nula ou indefinida deve retornar falso', () => {
  assert.ok(!isStrongPassword(null));
  assert.ok(!isStrongPassword(undefined));
  assert.ok(!isStrongPassword(''));
  assert.ok(!isStrongPassword(12345));
  assert.ok(!isStrongPassword([]));
  assert.ok(!isStrongPassword({}));
});

test('Password: exatamente 8 caracteres com todos os critérios é válida', () => {
  assert.ok(isStrongPassword('A1b@c3d4'));
  assert.ok(isStrongPassword('Z9#xY2wQ'));
});

test('Password: 7 caracteres com todos os critérios é inválida (muito curta)', () => {
  assert.ok(!isStrongPassword('A1b@c3d'));
});
