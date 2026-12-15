import test from 'node:test';
import { strict as assert } from 'node:assert';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { app } from '../../src/index.js';
import { setUser, invalidateUser } from '../../src/utils/authCache.js';

/**
 * Testes de integração das correções de segurança do hotfix 1.4.0.1.
 * Não dependem de banco: usam usuários no cache de autenticação e tokens sem jti
 * (o que pula a consulta à blocklist).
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

const criarSessao = (id, role) => {
  setUser(id, {
    id,
    nome: `Teste ${role}`,
    email: `${id}@example.com`,
    role,
    escolaId: 'escola-1',
    escolasAcesso: [],
  });
  const token = jwt.sign({ id, email: `${id}@example.com`, role }, process.env.JWT_SECRET, {
    expiresIn: '1h',
  });
  return { token, authHeaders: { Authorization: `Bearer ${token}` } };
};

async function obterCsrf(base, authHeaders) {
  const res = await fetch(`${base}/api/csrf-token`, { headers: authHeaders });
  assert.equal(res.status, 200);
  const body = await res.json();
  return body.csrfToken;
}

test('Segurança 1.4.0.1: PUT /api/configuracoes/chromebook-import exige CSRF', async () => {
  const port = await startServer();
  const base = `http://localhost:${port}`;
  const { authHeaders } = criarSessao('admin-config-test', 'ADMIN');
  try {
    const res = await fetch(`${base}/api/configuracoes/chromebook-import`, {
      method: 'PUT',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.code, 'EBADCSRFTOKEN');
  } finally {
    await stopServer();
    invalidateUser('admin-config-test');
  }
});

test('Segurança 1.4.0.1: Centro de Mídia bloqueia USUARIO e exclusão por TECNICO', async () => {
  const port = await startServer();
  const base = `http://localhost:${port}`;
  const usuario = criarSessao('usuario-midia-test', 'USUARIO');
  const tecnico = criarSessao('tecnico-midia-test', 'TECNICO');
  try {
    const csrfUsuario = await obterCsrf(base, usuario.authHeaders);
    const postUsuario = await fetch(`${base}/api/centro-midia`, {
      method: 'POST',
      headers: {
        ...usuario.authHeaders,
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfUsuario,
      },
      body: JSON.stringify({ nome: 'Item', tipo: 'AUDIO', modelo: 'M1', serial: 'S1' }),
    });
    assert.equal(postUsuario.status, 403);

    const csrfTecnico = await obterCsrf(base, tecnico.authHeaders);
    const deleteTecnico = await fetch(`${base}/api/centro-midia/item-1`, {
      method: 'DELETE',
      headers: {
        ...tecnico.authHeaders,
        'X-CSRF-Token': csrfTecnico,
      },
    });
    assert.equal(deleteTecnico.status, 403);
  } finally {
    await stopServer();
    invalidateUser('usuario-midia-test');
    invalidateUser('tecnico-midia-test');
  }
});

test('Segurança 1.4.0.1: Movimentações bloqueiam USUARIO e aplicam matriz por tipo', async () => {
  const port = await startServer();
  const base = `http://localhost:${port}`;
  const usuario = criarSessao('usuario-mov-test', 'USUARIO');
  const tecnico = criarSessao('tecnico-mov-test', 'TECNICO');
  try {
    const csrfUsuario = await obterCsrf(base, usuario.authHeaders);
    const postUsuario = await fetch(`${base}/api/movimentacoes`, {
      method: 'POST',
      headers: {
        ...usuario.authHeaders,
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfUsuario,
      },
      body: JSON.stringify({
        equipamentoId: 'eq-1',
        tipoMovimento: 'ENTRADA',
        dataMovimento: new Date().toISOString(),
      }),
    });
    assert.equal(postUsuario.status, 403);

    const csrfTecnico = await obterCsrf(base, tecnico.authHeaders);
    const postDoacaoTecnico = await fetch(`${base}/api/movimentacoes`, {
      method: 'POST',
      headers: {
        ...tecnico.authHeaders,
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfTecnico,
      },
      body: JSON.stringify({
        equipamentoId: 'eq-1',
        tipoMovimento: 'DOACAO',
        dataMovimento: new Date().toISOString(),
      }),
    });
    assert.equal(postDoacaoTecnico.status, 403);
    const bodyDoacao = await postDoacaoTecnico.json();
    assert.match(bodyDoacao.error, /não autorizado/i);

    const postEmprestimoTecnico = await fetch(`${base}/api/movimentacoes`, {
      method: 'POST',
      headers: {
        ...tecnico.authHeaders,
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfTecnico,
      },
      body: JSON.stringify({
        equipamentoId: 'eq-1',
        tipoMovimento: 'EMPRESTIMO',
        dataMovimento: new Date().toISOString(),
      }),
    });
    assert.equal(postEmprestimoTecnico.status, 403);
  } finally {
    await stopServer();
    invalidateUser('usuario-mov-test');
    invalidateUser('tecnico-mov-test');
  }
});
