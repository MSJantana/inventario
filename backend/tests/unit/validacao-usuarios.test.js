import test from 'node:test';
import { strict as assert } from 'node:assert';
import { validarUsuarioAtualizacao } from '../../src/middlewares/validacao.js';

const runMiddleware = (body) => {
  const req = { body };
  const captured = { status: null, body: null, nextCalled: false };
  const res = {
    status(code) {
      captured.status = code;
      return this;
    },
    json(payload) {
      captured.body = payload;
      return this;
    },
  };
  validarUsuarioAtualizacao(req, res, () => {
    captured.nextCalled = true;
  });
  return captured;
};

test('validarUsuarioAtualizacao: sem senha é permitido', () => {
  const result = runMiddleware({ nome: 'Ana', email: 'ana@example.com' });
  assert.equal(result.nextCalled, true);
  assert.equal(result.status, null);
});

test('validarUsuarioAtualizacao: senha vazia é tratada como não informada', () => {
  const result = runMiddleware({ nome: 'Ana', email: 'ana@example.com', senha: '' });
  assert.equal(result.nextCalled, true);
});

test('validarUsuarioAtualizacao: senha forte é aceita', () => {
  const result = runMiddleware({
    nome: 'Ana',
    email: 'ana@example.com',
    senha: 'SenhaForte1!',
  });
  assert.equal(result.nextCalled, true);
  assert.equal(result.status, null);
});

test('validarUsuarioAtualizacao: senha fraca retorna 400', () => {
  const result = runMiddleware({ nome: 'Ana', email: 'ana@example.com', senha: '123456' });
  assert.equal(result.nextCalled, false);
  assert.equal(result.status, 400);
  assert.match(result.body.error, /mínimo 8 caracteres/);
});

test('validarUsuarioAtualizacao: email inválido retorna 400', () => {
  const result = runMiddleware({ nome: 'Ana', email: 'email-invalido' });
  assert.equal(result.nextCalled, false);
  assert.equal(result.status, 400);
  assert.match(result.body.error, /email inválido/i);
});

test('validarUsuarioAtualizacao: nome/email ausentes retornam 400', () => {
  const semNome = runMiddleware({ email: 'ana@example.com' });
  assert.equal(semNome.status, 400);
  assert.equal(semNome.nextCalled, false);

  const semEmail = runMiddleware({ nome: 'Ana' });
  assert.equal(semEmail.status, 400);
  assert.equal(semEmail.nextCalled, false);
});
