import assert from 'node:assert/strict';
import {
  usuarioPodeAtuarNoEquipamento,
  montarWhereFiltros,
  criarMovimentacao,
} from '../../src/services/MovimentacaoService.js';
import {
  getPrismaTeste,
  criarEscolaBasica,
  criarEquipamentoBasico,
  criarFakeUsuarios,
  limparDadosDeTeste,
  marcar,
} from './setup.mjs';

export const name = 'D3 - Escopo de Escola (GESTOR não atua em escola de outro)';

export async function run(t) {
  const TAG = '[TESTE_D3]';
  const prisma = getPrismaTeste();

  try {
    await limparDadosDeTeste();

    t.section('usuarioPodeAtuarNoEquipamento: regras puras (sem DB)');
    const eEscolaA = { id: 'eq-a', escolaId: 'escola-A' };
    const eSemEscola = { id: 'eq-x', escolaId: null };
    const adminPuro = { id: 'usr-adm', role: 'ADMIN', escolaId: null };
    const gestorAPuro = { id: 'usr-ga', role: 'GESTOR', escolaId: 'escola-A' };
    const gestorBPuro = { id: 'usr-gb', role: 'GESTOR', escolaId: 'escola-B' };
    const tecnicoAPuro = { id: 'usr-ta', role: 'TECNICO', escolaId: 'escola-A' };

    t.equal(usuarioPodeAtuarNoEquipamento(null, eEscolaA).ok, false,
      TAG + ' sem usuário → rejeitado (401)');
    t.equal(usuarioPodeAtuarNoEquipamento(null, eEscolaA).status, 401,
      TAG + ' sem usuário → status 401');
    t.equal(usuarioPodeAtuarNoEquipamento(adminPuro, eSemEscola).ok, true,
      TAG + ' ADMIN → equipamento sem escola: permitido');
    t.equal(usuarioPodeAtuarNoEquipamento(gestorAPuro, eSemEscola).ok, false,
      TAG + ' GESTOR → equipamento sem escola: proibido (403)');
    t.equal(usuarioPodeAtuarNoEquipamento(gestorAPuro, eSemEscola).status, 403,
      TAG + ' GESTOR → equip sem escola status=403');
    t.equal(usuarioPodeAtuarNoEquipamento(gestorAPuro, eEscolaA).ok, true,
      TAG + ' GESTOR A + equip escola A → permitido');
    t.equal(usuarioPodeAtuarNoEquipamento(gestorBPuro, eEscolaA).ok, false,
      TAG + ' GESTOR B + equip escola A → PROIBIDO');
    t.equal(usuarioPodeAtuarNoEquipamento(gestorBPuro, eEscolaA).status, 403,
      TAG + ' GESTOR B + equip escola A → status=403');
    t.equal(usuarioPodeAtuarNoEquipamento(adminPuro, eEscolaA).ok, true,
      TAG + ' ADMIN → qualquer escola: permitido');
    t.equal(usuarioPodeAtuarNoEquipamento(adminPuro, eEscolaA).admin, true,
      TAG + ' ADMIN → admin:true');
    t.equal(usuarioPodeAtuarNoEquipamento(tecnicoAPuro, eEscolaA).ok, true,
      TAG + ' TECNICO A + equip escola A → permitido');

    t.section('montarWhereFiltros: escopo escola injetado para role não-ADMIN');
    const wVazio = montarWhereFiltros({}, adminPuro);
    t.equal(Object.keys(wVazio).length === 0, true,
      TAG + ' ADMIN sem filtros → where vazio {}');
    const wGestorA = montarWhereFiltros({}, gestorAPuro);
    t.equal(!!(wGestorA && wGestorA.AND && wGestorA.AND.length >= 1), true,
      TAG + ' GESTOR A where tem AND com escopo escola');
    t.equal(
      JSON.stringify(wGestorA).includes('escola-A'),
      true,
      TAG + ' GESTOR A where contém sua escolaId',
    );
    const wGestorBComFiltro = montarWhereFiltros({ tipoMovimento: 'DOACAO' }, gestorBPuro);
    t.equal(wGestorBComFiltro.AND.length >= 2, true,
      TAG + ' GESTOR B + filtro tipoMov → AND[escopo escola, tipoMovimento]');
    t.equal(
      wGestorBComFiltro.AND.some((clause) => clause && clause.tipoMovimento === 'DOACAO'),
      true,
      TAG + ' filtro tipoMovimento=DOACAO presente no AND',
    );
    t.equal(
      JSON.stringify(wGestorBComFiltro).includes('escola-B'),
      true,
      TAG + ' GESTOR B + filtro → where contém escola-B',
    );

    t.section('montarWhereFiltros: filtros compostos (patrimonio, serial, estornado, periodo)');
    const filtrosComplexos = {
      patrimonio: 'PAT-123',
      serial: 'SN-456',
      estornado: 'true',
      periodoInicio: '2025-01-01',
      periodoFim: '2025-12-31',
      usuarioId: 'u-999',
      escolaId: 'escola-X',
    };
    const wComplexo = montarWhereFiltros(filtrosComplexos, adminPuro);
    const s = JSON.stringify(wComplexo);
    t.equal(s.includes('PAT-123'), true, TAG + ' filtro patrimonio contains adicionado via join equipamento');
    t.equal(s.includes('SN-456'), true, TAG + ' filtro serial contains adicionado via join equipamento');
    t.equal(s.includes('"estornado":true'), true, TAG + ' estornado=true convertido corretamente');
    t.equal(s.includes('2025-01-01'), true, TAG + ' periodoInicio gte convertido');
    t.equal(s.includes('2025-12-31'), true, TAG + ' periodoFim lte convertido');
    t.equal(s.includes('u-999'), true, TAG + ' usuarioId filtrado');
    t.equal(s.includes('escola-X'), true, TAG + ' escolaId filtrado (OR duplo: mov.escolaId OU equip.escolaId)');

    t.section('Bloqueio real em DB: GESTOR B tenta mover equipamento de escola A → 403 sem escrita');
    const escolaA = await criarEscolaBasica();
    const escolaB = await criarEscolaBasica();
    const { gestorA, gestorB } = await criarFakeUsuarios(escolaA.id, escolaB.id);
    const equipA = await criarEquipamentoBasico({ escolaId: escolaA.id, status: 'DISPONIVEL' });

    const antes = await prisma.movimentacao.count({ where: { equipamentoId: equipA.id } });

    await t.rejects(
      criarMovimentacao({
        equipamentoId: equipA.id,
        tipoMovimento: 'ENTRADA',
        responsavel: marcar('Gestor B invasor'),
        observacoes: marcar('Gestor B tentando atuar em escola A'),
      }, gestorB),
      TAG + ' GESTOR escola B + equip escola A → Promise rejeitada com 403',
      (e) => e && (e.status === 403 || /Escopo de escola violado/.test(String(e.message))),
    );

    const depois = await prisma.movimentacao.count({ where: { equipamentoId: equipA.id } });
    t.equal(depois, antes, TAG + ' Nenhuma movimentação criada após bloqueio de escopo');

    const movPorGA = await criarMovimentacao({
      equipamentoId: equipA.id,
      tipoMovimento: 'ENTRADA',
      responsavel: marcar('Gestor A legitimo'),
      escolaId: escolaA.id,
      observacoes: marcar('Gestor A move equipamento da sua própria escola'),
    }, gestorA);
    t.equal(!!movPorGA.movimentacao, true, TAG + ' GESTOR A move próprio equipamento → SUCESSO');
    t.equal(movPorGA.movimentacao.tipoMovimento, 'ENTRADA', TAG + ' movimento criado com tipo correto');
    t.equal(movPorGA.movimentacao.usuarioId, gestorA.id, TAG + ' usuarioId gravado = GESTOR A');
    t.equal(movPorGA.movimentacao.escolaId, escolaA.id, TAG + ' escolaId gravado = escola A');
  } finally {
    await limparDadosDeTeste();
  }
}
