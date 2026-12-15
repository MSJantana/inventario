import test from 'node:test';
import { strict as assert } from 'node:assert';
import http from 'node:http';
import { app } from '../../src/index.js';

/**
 * Testes do bloqueio por versão mínima (GET /api/version + 426).
 * O guard lê process.env a cada requisição, então o teste pode ligar o
 * enforcement apenas durante sua execução.
 */

let server;

async function startServer() {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  return server.address().port;
}

async function stopServer() {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
    server = null;
  }
}

test('Versão: /api/version é público e o guard bloqueia clientes antigos com 426', async () => {
  const original = { ...process.env };
  process.env.APP_PRODUCT_VERSION = '1.4.0';
  process.env.APP_DISPLAY_VERSION = '1.4.0';
  process.env.APP_MIN_SUPPORTED = '1.4.0';
  process.env.APP_VERSION_ENFORCE = 'true';
  // APP_VERSION_REQUIRE_HEADER não é definido: o default deve ser true,
  // garantindo que clientes antigos (sem o header) sejam bloqueados.

  const port = await startServer();
  const base = `http://localhost:${port}`;

  try {
    const versionRes = await fetch(`${base}/api/version`);
    assert.equal(versionRes.status, 200);
    const versionBody = await versionRes.json();
    assert.equal(versionBody.latest, '1.4.0');
    assert.equal(versionBody.minSupported, '1.4.0');
    assert.equal(versionBody.enforce, true);
    assert.equal(versionRes.headers.get('x-app-version'), '1.4.0');

    const semHeader = await fetch(`${base}/api/equipamentos`);
    assert.equal(semHeader.status, 426);
    const semHeaderBody = await semHeader.json();
    assert.equal(semHeaderBody.code, 'APP_VERSION_UNSUPPORTED');

    const antigo = await fetch(`${base}/api/equipamentos`, {
      headers: { 'X-App-Version': '1.3.7.1' },
    });
    assert.equal(antigo.status, 426);

    const invalido = await fetch(`${base}/api/equipamentos`, {
      headers: { 'X-App-Version': 'versao-invalida' },
    });
    assert.equal(invalido.status, 426);

    const atual = await fetch(`${base}/api/equipamentos`, {
      headers: { 'X-App-Version': '1.4.0' },
    });
    // Passou pelo guard e chegou na autenticação.
    assert.equal(atual.status, 401);

    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);

    // Rota pública real de redefinição de senha não pode ser bloqueada pelo guard.
    const redefinir = await fetch(`${base}/api/usuarios/redefinir-senha`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(redefinir.status, 400);
  } finally {
    await stopServer();
    for (const key of Object.keys(process.env)) {
      if (!(key in original)) delete process.env[key];
    }
    Object.assign(process.env, original);
  }
});

test('Versão: APP_VERSION_MODE=log não bloqueia (enforce=false) e modo block bloqueia', async () => {
  const original = { ...process.env };
  process.env.APP_PRODUCT_VERSION = '1.4.1';
  process.env.APP_DISPLAY_VERSION = '1.4.1';
  process.env.APP_MIN_SUPPORTED = '1.4.0';
  process.env.APP_VERSION_MODE = 'log';
  delete process.env.APP_VERSION_ENFORCE;

  const port = await startServer();
  const base = `http://localhost:${port}`;

  try {
    const versionLog = await fetch(`${base}/api/version`);
    assert.equal(versionLog.status, 200);
    const bodyLog = await versionLog.json();
    assert.equal(bodyLog.minSupported, '1.4.0');
    assert.equal(bodyLog.enforce, false);

    const semHeader = await fetch(`${base}/api/equipamentos`);
    assert.equal(semHeader.status, 401);

    const antigo = await fetch(`${base}/api/equipamentos`, {
      headers: { 'X-App-Version': '1.3.7.1' },
    });
    assert.equal(antigo.status, 401);

    // APP_VERSION_MODE=block liga o enforcement mesmo sem APP_VERSION_ENFORCE.
    process.env.APP_VERSION_MODE = 'block';
    const versionBlock = await fetch(`${base}/api/version`);
    const bodyBlock = await versionBlock.json();
    assert.equal(bodyBlock.enforce, true);

    const bloqueado = await fetch(`${base}/api/equipamentos`, {
      headers: { 'X-App-Version': '1.3.7.1' },
    });
    assert.equal(bloqueado.status, 426);
    const bloqueadoBody = await bloqueado.json();
    assert.equal(bloqueadoBody.code, 'APP_VERSION_UNSUPPORTED');
    assert.equal(bloqueadoBody.minSupported, '1.4.0');
  } finally {
    await stopServer();
    for (const key of Object.keys(process.env)) {
      if (!(key in original)) delete process.env[key];
    }
    Object.assign(process.env, original);
  }
});
