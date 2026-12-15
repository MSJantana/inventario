import test from 'node:test';
import { strict as assert } from 'node:assert';
import { criarTransferencia } from '../../src/services/MovimentacaoService.js';

const admin = { id: 'user-admin', nome: 'Admin', role: 'ADMIN' };

const equipamentoBase = {
  id: 'eq-1',
  status: 'DISPONIVEL',
  tipo: 'COMPUTADOR',
  modeloOriginal: 'Modelo X',
  marca: 'Marca Y',
  serial: 'SERIAL-1',
  patrimonio: 'PAT-1',
  escolaId: 'escola-origem',
  localizacao: 'Sala 1',
  setor: 'TI',
  responsavel: 'Fulano',
  dataAquisicao: null,
  updatedAt: null,
  escola: { nome: 'Escola Origem' },
};

const createFakePrisma = ({ equipamento = equipamentoBase, escolaDestino = null } = {}) => {
  const calls = {
    equipamentoFindUnique: [],
    escolaFindUnique: [],
    movimentacaoCreate: [],
    equipamentoUpdate: [],
  };
  const prisma = {
    equipamento: {
      findUnique: async (args) => {
        calls.equipamentoFindUnique.push(args);
        return equipamento;
      },
    },
    escola: {
      findUnique: async (args) => {
        calls.escolaFindUnique.push(args);
        return escolaDestino;
      },
    },
    $transaction: async (fn) => fn({
      movimentacao: {
        create: async ({ data }) => {
          calls.movimentacaoCreate.push(data);
          return { id: 'mov-1', ...data };
        },
        update: async ({ data }) => ({ id: 'mov-1', ...data }),
      },
      equipamento: {
        update: async ({ data }) => {
          calls.equipamentoUpdate.push(data);
          return { ...equipamento, ...data };
        },
      },
    }),
  };
  return { prisma, calls };
};

test('criarTransferencia: busca equipamento uma vez com a escola e preenche origem/destino', async () => {
  const { prisma, calls } = createFakePrisma({
    escolaDestino: { id: 'escola-destino', nome: 'Escola Destino' },
  });

  const result = await criarTransferencia(
    { equipamentoId: 'eq-1', escolaId: 'escola-destino' },
    admin,
    { prisma }
  );

  // Uma busca em criarTransferencia (com include da escola) + uma em criarMovimentacao.
  assert.equal(calls.equipamentoFindUnique.length, 2);
  assert.deepEqual(calls.equipamentoFindUnique[0], {
    where: { id: 'eq-1' },
    include: { escola: { select: { nome: true } } },
  });
  assert.equal(calls.escolaFindUnique.length, 1);
  assert.deepEqual(calls.escolaFindUnique[0], { where: { id: 'escola-destino' } });

  assert.equal(calls.movimentacaoCreate.length, 1);
  const criada = calls.movimentacaoCreate[0];
  assert.equal(criada.tipoMovimento, 'TRANSFERENCIA');
  assert.equal(criada.escolaId, 'escola-destino');
  assert.equal(criada.origem, 'Escola Origem');
  assert.equal(criada.destino, 'Escola Destino');
  assert.equal(result.transicao.valido, true);
});

test('criarTransferencia: interna reutiliza a escola atual do equipamento sem consultar escola', async () => {
  const { prisma, calls } = createFakePrisma();

  await criarTransferencia({ equipamentoId: 'eq-1' }, admin, { prisma });

  assert.equal(calls.escolaFindUnique.length, 0);
  assert.equal(calls.movimentacaoCreate.length, 1);
  assert.equal(calls.movimentacaoCreate[0].escolaId, 'escola-origem');
  assert.equal(calls.movimentacaoCreate[0].tipoMovimento, 'TRANSFERENCIA');
});

test('criarTransferencia: equipamento inexistente retorna 404 sem consultar escola', async () => {
  const { prisma, calls } = createFakePrisma({ equipamento: null });

  await assert.rejects(
    () => criarTransferencia({ equipamentoId: 'eq-x', escolaId: 'escola-destino' }, admin, { prisma }),
    (err) => err.statusCode === 404 && /Equipamento não encontrado/.test(err.message)
  );
  assert.equal(calls.equipamentoFindUnique.length, 1);
  assert.equal(calls.escolaFindUnique.length, 0);
});
