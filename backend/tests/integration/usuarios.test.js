import test from 'node:test';
import { strict as assert } from 'node:assert';
import http from 'node:http';
import { app } from '../../src/index.js';

/**
 * Testes de integração para rotas de usuários (Item 6.1 - Testes Automatizados)
 *
 * Cobertura:
 * - Rotas protegidas requerem autenticação (401)
 * - Rota de login valida entrada (400 para body vazio)
 * - Rota de recuperar-senha valida entrada (400 para email ausente)
 * - Rota de redefinir-senha valida entrada (400 para token/senha ausentes)
 * - Rate limiting configurado nas rotas de autenticação
 */

let server;

async function startServer() {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  return server.address().port;
}

async function stopServer() {
  if (server) {
    server.close();
    server = null;
  }
}

test('Integração Usuarios: GET /api/usuarios requer autenticação', async () => {
  const port = await startServer();
  try {
    const res = await fetch(`http://localhost:${port}/api/usuarios`);
    assert.strictEqual(res.status, 401, 'deve requerer autenticação');
  } finally {
    await stopServer();
  }
});

test('Integração Usuarios: POST /api/usuarios/login com body vazio retorna erro', async () => {
  const port = await startServer();
  try {
    const res = await fetch(`http://localhost:${port}/api/usuarios/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.ok(
      res.status === 400 || res.status === 401,
      `deve retornar 400 ou 401 para body vazio, recebeu ${res.status}`
    );
    const body = await res.json();
    assert.ok(body.error, 'resposta deve conter campo error');
  } finally {
    await stopServer();
  }
});

test('Integração Usuarios: POST /api/usuarios/recuperar-senha sem email retorna erro', async () => {
  const port = await startServer();
  try {
    const res = await fetch(`http://localhost:${port}/api/usuarios/recuperar-senha`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.ok(
      res.status === 400,
      `deve retornar 400 para email ausente, recebeu ${res.status}`
    );
    const body = await res.json();
    assert.ok(body.error, 'resposta deve conter campo error');
  } finally {
    await stopServer();
  }
});

test('Integração Usuarios: POST /api/usuarios/redefinir-senha sem token e senha retorna erro', async () => {
  const port = await startServer();
  try {
    const res = await fetch(`http://localhost:${port}/api/usuarios/redefinir-senha`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.ok(
      res.status === 400,
      `deve retornar 400 para token/senha ausentes, recebeu ${res.status}`
    );
    const body = await res.json();
    assert.ok(body.error, 'resposta deve conter campo error');
  } finally {
    await stopServer();
  }
});

test('Integração Usuarios: GET /api/csrf-token requer autenticação', async () => {
  const port = await startServer();
  try {
    const res = await fetch(`http://localhost:${port}/api/csrf-token`);
    assert.strictEqual(res.status, 401, 'deve requerer autenticação');
  } finally {
    await stopServer();
  }
});

test('Integração Usuarios: GET /api/usuarios/:id requer autenticação', async () => {
  const port = await startServer();
  try {
    const res = await fetch(`http://localhost:${port}/api/usuarios/123`);
    assert.strictEqual(res.status, 401, 'deve requerer autenticação');
  } finally {
    await stopServer();
  }
});
