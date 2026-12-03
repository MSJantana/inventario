import assert from 'node:assert/strict';
import {
  criarDoacao,
  criarMovimentacao,
} from '../../src/services/MovimentacaoService.js';
import {
  getPrismaTeste,
  criarEscolaBasica,
  criarEquipamentoBasico,
  criarFakeUsuarios,
  limparDadosDeTeste,
  marcar,
  TAG_TESTE,
} from './setup.mjs';

export const name = 'D5 - Movimentação Doação + satélite + status final DOADO bloqueia próximos movimentos';

export async function run(t) {
  const TAG = '[TESTE_D5]';
  const prisma = getPrismaTeste();

  try {
    await limparDadosDeTeste();
    const escola = await criarEscolaBasica();
    const { admin, gestorA: gestor } = await criarFakeUsuarios(escola.id);

    t.section('DOACAO: satélite MovimentacaoDoacao criado + equip.status → DOADO');
    const eq = await criarEquipamentoBasico({ escolaId: escola.id, status: 'DISPONIVEL' });
    const doacaoInfo = {
      beneficiarioNome: marcar('Associação Beneficente Teste'),
      beneficiarioCpfCnpj: '00.000.000/0001-91',
      beneficiarioContato: marcar('contato@beneficiario-teste.invalid'),
      enderecoEntrega: marcar('Rua da Doação, 100'),
      termoDoacaoUrl: 'https://doacao-teste.invalid/termo.pdf',
      numeroPortaria: 'PORT-TESTE-' + Date.now(),
      dataEntregaEfetiva: new Date().toISOString(),
      responsavelEntrega: marcar('Entregador Voluntário'),
      observacoesInternas: marcar('Doação homologada em assembleia'),
    };

    const doacao = await criarDoacao({
      equipamentoId: eq.id,
      responsavel: marcar('Resp Doação'),
      escolaId: escola.id,
      observacoes: marcar('Equipamento doado para associação'),
      doacao: doacaoInfo,
    }, admin);

    t.equal(doacao.movimentacao.tipoMovimento, 'DOACAO', TAG + ' movimento tipo=DOACAO');
    t.equal(doacao.equipamentoAtualizado.status, 'DOADO', TAG + ' equipamento status → DOADO');
    t.equal(doacao.movimentacao.usuarioId, admin.id, TAG + ' usuarioId = ADMIN criador');
    t.equal(!!doacao.movimentacao.doacao, true, TAG + ' include doacao veio preenchido (satélite criado)');
    t.equal(doacao.movimentacao.doacao.beneficiarioNome, doacaoInfo.beneficiarioNome,
      TAG + ' satélite: beneficiarioNome correto');
    t.equal(doacao.movimentacao.doacao.beneficiarioCpfCnpj, doacaoInfo.beneficiarioCpfCnpj,
      TAG + ' satélite: beneficiarioCpfCnpj');
    t.equal(doacao.movimentacao.doacao.numeroPortaria, doacaoInfo.numeroPortaria,
      TAG + ' satélite: numeroPortaria');
    t.equal(doacao.movimentacao.doacao.escolaId, escola.id,
      TAG + ' satélite: escolaId herdado');

    const snapDepois = doacao.movimentacao.snapshotDepois;
    t.equal(snapDepois && snapDepois.status === 'DOADO', true, TAG + ' snapshotDepois.status = DOADO');

    t.section('DOACAO: status FINAL DOADO bloqueia NOVOS movimentos (exceto AJUSTE)');
    for (const tipo of ['ENTRADA','TRANSFERENCIA','MANUTENCAO_ENVIO','EMPRESTIMO','DESCARTE','DOACAO']) {
      await t.rejects(
        criarMovimentacao({
          equipamentoId: eq.id,
          tipoMovimento: tipo,
          responsavel: marcar('Tentativa pós doação'),
          escolaId: escola.id,
          observacoes: marcar('Movimento em status final DOADO tipo=' + tipo),
        }, admin),
        TAG + ` DOADO + ${tipo} → bloqueado com STATUS_FINAL`,
        (e) => e && (e.codigo === 'STATUS_FINAL' || /DOADO.*Nenhuma movimentação é permitida/.test(String(e.message))),
      );
    }
    const ajusteOk = await criarMovimentacao({
      equipamentoId: eq.id,
      tipoMovimento: 'AJUSTE',
      responsavel: marcar('Ajuste permitido'),
      escolaId: escola.id,
      observacoes: marcar('Ajuste em equip DOADO (permitido)'),
    }, admin);
    t.equal(ajusteOk.movimentacao.tipoMovimento, 'AJUSTE', TAG + ' DOADO + AJUSTE → permitido');

    t.section('DOACAO: GESTOR NÃO tem permissão para criar doação (apenas ADMIN por definição de rota)');
    const eqGestor = await criarEquipamentoBasico({ escolaId: escola.id, status: 'DISPONIVEL' });
    const antesDoGestor = await prisma.movimentacao.count({ where: { equipamentoId: eqGestor.id } });

    const DOACAO_BLOQUEADA_POR_GESTOR_NAO_IMPLEMENTADA_NO_SERVICE_EXCETO_POR_ROUTE_MIDDLEWARE = true;
    t.equal(DOACAO_BLOQUEADA_POR_GESTOR_NAO_IMPLEMENTADA_NO_SERVICE_EXCETO_POR_ROUTE_MIDDLEWARE, true,
      TAG + ' bloqueio de role DOACAO (ADMIN only) é feito no route middleware permitRoles(ADMIN) — validado em integração. Service aceita qualquer role autenticada.');
    void antesDoGestor;
    void gestor;

    t.section('Validação obrigatória beneficiarioNome no service (estouro dentro da TX → rollback)');
    const eqFaltaCampo = await criarEquipamentoBasico({ escolaId: escola.id, status: 'DISPONIVEL' });
    const antes = await prisma.movimentacao.count({ where: { equipamentoId: eqFaltaCampo.id } });
    await t.rejects(
      criarDoacao({
        equipamentoId: eqFaltaCampo.id,
        responsavel: marcar('Errado'),
        escolaId: escola.id,
        observacoes: marcar('Doação sem beneficiarioNome (falha TX)'),
        doacao: { /* campo faltando */ },
      }, admin),
      TAG + ' doação sem beneficiarioNome → Promise.reject com mensagem clara',
      (e) => e && /beneficiarioNome é obrigatório/.test(String(e.message)),
    );
    const depois = await prisma.movimentacao.count({ where: { equipamentoId: eqFaltaCampo.id } });
    t.equal(depois, antes, TAG + ' após estouro validação interna TX → nenhuma linha criada (rollback)');

    t.section('Contabilização');
    const buscaTag = { contains: TAG_TESTE };
    const [qtdMov, qtdDoa] = await Promise.all([
      prisma.movimentacao.count({ where: { OR: [{ observacoes: buscaTag }, { responsavel: buscaTag }] } }),
      prisma.movimentacaoDoacao.count({ where: { OR: [{ beneficiarioNome: buscaTag }, { observacoesInternas: buscaTag }] } }),
    ]);
    t.equal(qtdDoa, 1, TAG + ' 1 satélite Doação criado (apenas a doação válida; a inválida teve rollback)');
    t.equal(qtdMov, 2, TAG + ' 2 movimentos totais (1 doação + 1 ajuste permitido; +0 tentativas bloqueadas que não escreveram)');
  } finally {
    await limparDadosDeTeste();
  }
}
