import test from 'node:test';
import { strict as assert } from 'node:assert';
import { createAppVersionGuard } from '../../src/middlewares/appVersion.js';

const INFO_LOG = {
  productVersion: '1.4.1',
  latest: '1.4.1',
  minSupported: '1.4.0',
  mode: 'log',
  enforce: false,
  requireHeader: true,
};

const INFO_BLOCK = { ...INFO_LOG, mode: 'block', enforce: true };

const createRequest = ({
  path = '/equipamentos',
  originalUrl = '/api/equipamentos',
  method = 'GET',
  header,
  ip = '10.0.0.10',
} = {}) => {
  const warnings = [];
  const req = {
    method,
    path,
    originalUrl,
    ip,
    get(name) {
      return name.toLowerCase() === 'x-app-version' ? header : undefined;
    },
    log: {
      warn(payload, message) {
        warnings.push({ payload, message });
      },
    },
  };
  return { req, warnings };
};

const createResponse = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

test('appVersionGuard: modo log não bloqueia e registra evento estruturado sem dados sensíveis', () => {
  const guard = createAppVersionGuard(() => INFO_LOG);
  const { req, warnings } = createRequest({
    header: undefined,
    originalUrl: '/api/equipamentos?token=segredo&cpf=123',
  });
  const res = createResponse();
  let nextCalled = false;

  guard(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, 200);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].message, 'app_version_shadow');
  assert.deepEqual(warnings[0].payload, {
    event: 'app_version_shadow',
    reason: 'missing_header',
    path: '/api/equipamentos',
    current: null,
    minSupported: '1.4.0',
    ip: '10.0.0.10',
  });
  assert.equal(JSON.stringify(warnings[0]).includes('segredo'), false);
  assert.equal(JSON.stringify(warnings[0]).includes('123'), false);
});

test('appVersionGuard: modo log classifica header inválido e versão abaixo do mínimo', () => {
  const guard = createAppVersionGuard(() => INFO_LOG);
  const invalido = createRequest({ path: '/usuarios', originalUrl: '/api/usuarios', header: 'v1.4.1' });
  const antigo = createRequest({ path: '/movimentacoes', originalUrl: '/api/movimentacoes', header: '1.3.7.1' });
  const atual = createRequest({ path: '/escolas', originalUrl: '/api/escolas', header: '1.4.0' });

  for (const item of [invalido, antigo, atual]) {
    let nextCalled = false;
    guard(item.req, createResponse(), () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  }

  assert.equal(invalido.warnings[0].payload.reason, 'invalid_version');
  assert.equal(invalido.warnings[0].payload.current, 'v1.4.1');
  assert.equal(antigo.warnings[0].payload.reason, 'unsupported_version');
  assert.equal(antigo.warnings[0].payload.current, '1.3.7.1');
  assert.equal(atual.warnings.length, 0);
});

test('appVersionGuard: log deduplica por (ip, current, path) com TTL', () => {
  let currentTime = 1_000;
  const guard = createAppVersionGuard(() => INFO_LOG, {
    dedupeTtlMs: 100,
    now: () => currentTime,
  });

  const warnFor = (options) => {
    const { req, warnings } = createRequest(options);
    guard(req, createResponse(), () => {});
    return warnings.length;
  };

  assert.equal(warnFor({ header: '1.3.7.1' }), 1);
  assert.equal(warnFor({ header: '1.3.7.1' }), 0);
  assert.equal(warnFor({ header: '1.3.7.1', ip: '10.0.0.11' }), 1);
  assert.equal(warnFor({ header: '1.3.7.1', path: '/escolas', originalUrl: '/api/escolas' }), 1);
  assert.equal(warnFor({ header: '1.3.6', ip: '10.0.0.12' }), 1);

  currentTime += 101;
  assert.equal(warnFor({ header: '1.3.7.1' }), 1);
});

test('appVersionGuard: modo log sem requireHeader não registra cliente sem header', () => {
  const guard = createAppVersionGuard(() => ({ ...INFO_LOG, requireHeader: false }));
  const { req, warnings } = createRequest({ header: undefined });
  let nextCalled = false;
  guard(req, createResponse(), () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(warnings.length, 0);
});

test('appVersionGuard: modo block bloqueia com 426 e libera rota atual e skip paths', () => {
  const guard = createAppVersionGuard(() => INFO_BLOCK);

  const semHeader = createRequest({ header: undefined });
  const resSemHeader = createResponse();
  let nextSemHeader = false;
  guard(semHeader.req, resSemHeader, () => {
    nextSemHeader = true;
  });
  assert.equal(nextSemHeader, false);
  assert.equal(resSemHeader.statusCode, 426);
  assert.equal(resSemHeader.headers['Cache-Control'], 'no-store');
  assert.equal(resSemHeader.body.code, 'APP_VERSION_UNSUPPORTED');
  assert.equal(resSemHeader.body.current, null);

  const antigo = createRequest({ header: '1.3.7.1' });
  const resAntigo = createResponse();
  let nextAntigo = false;
  guard(antigo.req, resAntigo, () => {
    nextAntigo = true;
  });
  assert.equal(nextAntigo, false);
  assert.equal(resAntigo.statusCode, 426);
  assert.equal(resAntigo.body.current, '1.3.7.1');

  const atual = createRequest({ header: '1.4.0' });
  const resAtual = createResponse();
  let nextAtual = false;
  guard(atual.req, resAtual, () => {
    nextAtual = true;
  });
  assert.equal(nextAtual, true);
  assert.equal(resAtual.statusCode, 200);

  const skip = createRequest({ path: '/version', originalUrl: '/api/version', header: undefined });
  const resSkip = createResponse();
  let nextSkip = false;
  guard(skip.req, resSkip, () => {
    nextSkip = true;
  });
  assert.equal(nextSkip, true);
  assert.equal(resSkip.statusCode, 200);

  const options = createRequest({ method: 'OPTIONS', header: undefined });
  const resOptions = createResponse();
  let nextOptions = false;
  guard(options.req, resOptions, () => {
    nextOptions = true;
  });
  assert.equal(nextOptions, true);
});

test('appVersionGuard: modo off não bloqueia nem registra', () => {
  const guard = createAppVersionGuard(() => ({ ...INFO_LOG, mode: 'off' }));
  const { req, warnings } = createRequest({ header: undefined });
  const res = createResponse();
  let nextCalled = false;
  guard(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, 200);
  assert.equal(warnings.length, 0);
});
