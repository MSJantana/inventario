import test from 'node:test';
import { strict as assert } from 'node:assert';
import errorHandler, { resolveHttpError } from '../../src/middlewares/errorHandler.js';
import { classErrorApp } from '../../src/services/MovimentacaoService.js';

test('errorHandler: aceita err.status (classErrorApp/legado) como status HTTP', () => {
  const err = classErrorApp('Regra de negócio violada', 400, 'REGRA');
  assert.equal(err.status, 400);
  assert.equal(err.statusCode, 400);
  assert.deepEqual(resolveHttpError(err), {
    statusCode: 400,
    message: 'Regra de negócio violada',
  });

  // Objeto legado que define apenas status.
  assert.deepEqual(resolveHttpError({ status: 403, message: 'Negado' }), {
    statusCode: 403,
    message: 'Negado',
  });
});

test('errorHandler: statusCode tem precedência sobre status', () => {
  assert.deepEqual(resolveHttpError({ statusCode: 404, status: 400, message: 'Não encontrado' }), {
    statusCode: 404,
    message: 'Não encontrado',
  });
});

test('errorHandler: status inválido ou ausente cai em 500', () => {
  assert.deepEqual(resolveHttpError({ status: 200, message: 'ok?' }), {
    statusCode: 500,
    message: 'ok?',
  });
  assert.deepEqual(resolveHttpError({ message: 'falha' }), {
    statusCode: 500,
    message: 'falha',
  });
  assert.deepEqual(resolveHttpError({}), {
    statusCode: 500,
    message: 'Ocorreu um erro interno no servidor.',
  });
});

test('errorHandler: resposta HTTP usa o status resolvido', () => {
  let statusSent = null;
  let bodySent = null;
  const req = {
    id: 'req-test',
    method: 'POST',
    originalUrl: '/api/teste',
    headers: {},
    log: { error() {}, warn() {}, info() {} },
  };
  const res = {
    status(code) {
      statusSent = code;
      return this;
    },
    json(payload) {
      bodySent = payload;
      return this;
    },
  };

  const previousEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    errorHandler({ status: 403, message: 'Sem permissão' }, req, res, () => {});
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
  }

  assert.equal(statusSent, 403);
  assert.equal(bodySent.statusCode, 403);
  assert.equal(bodySent.message, 'Sem permissão');
});
