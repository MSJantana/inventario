import test from 'node:test';
import { strict as assert } from 'node:assert';
import {
  getUser,
  setUser,
  invalidateUser,
  sanitizeUserForCache,
  isRevoked,
  revokeToken,
  wasRecentlyChecked,
  markChecked,
} from '../../src/utils/authCache.js';

/**
 * Testes unitários do cache de autenticação (correção do logout/JWT).
 *
 * Cobertura:
 * - Cache de usuário com TTL
 * - Invalidação explícita do usuário
 * - Blocklist de tokens revogados (jti)
 * - Expiração natural do token revogado
 * - Cache negativo da consulta ao banco (wasRecentlyChecked/markChecked)
 * - revokeToken invalida o cache negativo
 */

test('authCache: setUser/getUser mantém usuário dentro do TTL', () => {
  const usuario = { id: 'u1', nome: 'Teste' };
  setUser('u1', usuario);

  assert.deepEqual(getUser('u1'), usuario);
});

test('authCache: invalidateUser remove o usuário do cache', () => {
  setUser('u2', { id: 'u2' });
  invalidateUser('u2');

  assert.equal(getUser('u2'), null);
});

test('authCache: setUser/sanitizeUserForCache remove senha e tokens do cache', () => {
  setUser('u3', {
    id: 'u3',
    nome: 'Teste',
    senha: 'hash-secreto',
    resetToken: 'token-reset',
    resetTokenExpiry: new Date(),
  });

  const cached = getUser('u3');
  assert.equal(cached.senha, undefined);
  assert.equal(cached.resetToken, undefined);
  assert.equal(cached.resetTokenExpiry, undefined);
  assert.equal(cached.nome, 'Teste');

  const sanitized = sanitizeUserForCache({ id: 'u4', senha: 'x', resetToken: 'y' });
  assert.deepEqual(sanitized, { id: 'u4' });
});

test('authCache: isRevoked é falso para token nunca revogado', () => {
  assert.equal(isRevoked('jti-desconhecido'), false);
});

test('authCache: revokeToken torna o token revogado', () => {
  revokeToken('jti-1', Date.now() + 60_000);

  assert.equal(isRevoked('jti-1'), true);
});

test('authCache: token revogado expira e deixa de ser rejeitado', () => {
  const now = Date.now();
  revokeToken('jti-2', now + 1_000);

  assert.equal(isRevoked('jti-2', now + 500), true);
  assert.equal(isRevoked('jti-2', now + 1_001), false);
});

test('authCache: markChecked/wasRecentlyChecked marcam consulta ao banco', () => {
  assert.equal(wasRecentlyChecked('jti-3'), false);

  const now = Date.now();
  markChecked('jti-3', now);

  assert.equal(wasRecentlyChecked('jti-3', now + 1_000), true);
  // Após o TTL do cache negativo, deve consultar o banco novamente.
  assert.equal(wasRecentlyChecked('jti-3', now + 24 * 60 * 60 * 1000), false);
});

test('authCache: revokeToken invalida o cache negativo do mesmo jti', () => {
  const now = Date.now();
  markChecked('jti-4', now);
  assert.equal(wasRecentlyChecked('jti-4', now + 1_000), true);

  revokeToken('jti-4', now + 60_000);

  assert.equal(wasRecentlyChecked('jti-4', now + 1_000), false);
  assert.equal(isRevoked('jti-4', now + 1_000), true);
});
