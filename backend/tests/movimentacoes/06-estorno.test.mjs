import assert from 'node:assert/strict';
import {
  criarTransferencia,
  estornarMovimentacao,
  criarEmprestimo,
  criarDevolucao,
  listarMovimentacoesRelatorio,
  montarWhereFiltros,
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

export const name = 'D6 - Estorno Auditável (soft delete + contra-movimento AJUSTE + retorno exato ao snapshotAntes) + validação AJUSTE bidirecional + Relatório';

export async function run(t) {
  const TAG = '[TESTE_D6]';
  const prisma = getPrismaTeste();

  try {
    await limparDadosDeTeste();
    const escolaOrigem = await criarEscolaBasica();
    const escolaDestino = await criarEscolaBasica();
    const { admin, gestorA: gestor, tecnicoA: tecnico } = await criarFakeUsuarios(escolaOrigem.id, escolaDestino.id);
    if (!gestor || !tecnico) throw new Error('Falha ao criar papéis de teste.');

    t.section('Cenário TRANSFERÊNCIA + ESTORNO (volta escolaId, localizacao, setor, status do snapAntes)');
    const eq = await criarEquipamentoBasico({
      escolaId: escolaOrigem.id,
      status: 'DISPONIVEL',
      localizacao: marcar('Sala A (origem)'),
      setor: marcar('Setor Origem'),
      responsavel: marcar('Responsável Original'),
    });
    const transf = await criarTransferencia({
      equipamentoId: eq.id,
      responsavel: marcar('Resp Transf'),
      escolaId: escolaDestino.id,
      observacoes: marcar('Transferência Escola A → B'),
      transferencia: {
        escolaIdDestino: escolaDestino.id,
        localizacaoDestino: marcar('Sala B (destino)'),
        setorDestino: marcar('Setor Destino'),
        responsavelDestino: marcar('Responsável Destino'),
      },
    }, admin);

    t.equal(transf.movimentacao.tipoMovimento, 'TRANSFERENCIA', TAG + ' movimento tipo=TRANSFERENCIA');
    t.equal(transf.equipamentoAtualizado.escolaId, escolaDestino.id, TAG + ' escolaId → escola destino (escola B)');
    t.equal(transf.equipamentoAtualizado.localizacao, marcar('Sala B (destino)'), TAG + ' localizacao → destino');
    t.equal(transf.equipamentoAtualizado.setor, marcar('Setor Destino'), TAG + ' setor → destino');
    t.equal(transf.equipamentoAtualizado.responsavel, marcar('Responsável Destino'), TAG + ' responsavel → destino');

    const snapAntesTransf = transf.movimentacao.snapshotAntes;
    t.equal(snapAntesTransf && snapAntesTransf.escolaId === escolaOrigem.id, true, TAG + ' snapshotAntes tem escola origem');

    const estorno = await estornarMovimentacao(
      transf.movimentacao.id,
      marcar('Estorno de teste após validação'),
      admin,
    );

    t.equal(estorno.estornado, true, TAG + ' estorno retorna estornado:true');
    t.equal(estorno.movimentacaoOriginal, transf.movimentacao.id, TAG + ' movimentacaoOriginal aponta para o movimento TRANSFERENCIA');
    t.equal(!!estorno.movimentacaoAjuste, true, TAG + ' movimentacaoAjuste (contra-mov AJUSTE) foi criada');
    t.equal(estorno.equipamentoAtualizado.escolaId, escolaOrigem.id, TAG + ' ESTORNO volta escolaId → escola origem');
    t.equal(estorno.equipamentoAtualizado.localizacao, marcar('Sala A (origem)'), TAG + ' ESTORNO volta localização');
    t.equal(estorno.equipamentoAtualizado.setor, marcar('Setor Origem'), TAG + ' ESTORNO volta setor');
    t.equal(estorno.equipamentoAtualizado.responsavel, marcar('Responsável Original'), TAG + ' ESTORNO volta responsavel');
    t.equal(estorno.equipamentoAtualizado.status, 'DISPONIVEL', TAG + ' ESTORNO volta status → DISPONIVEL');

    const movOriginalDb = await prisma.movimentacao.findUnique({
      where: { id: transf.movimentacao.id },
      select: {
        estornado: true, estornadoEm: true, estornadoPorUsuarioId: true,
        motivoEstorno: true, movimentacaoEstornoId: true,
      },
    });
    t.equal(movOriginalDb.estornado, true, TAG + ' Mov original DB: estornado=true (soft delete)');
    t.equal(!!movOriginalDb.estornadoEm, true, TAG + ' Mov original DB: estornadoEm preenchido');
    t.equal(movOriginalDb.estornadoPorUsuarioId, admin.id, TAG + ' Mov original DB: estornadoPorUsuarioId = ADMIN');
    t.equal(movOriginalDb.movimentacaoEstornoId, estorno.movimentacaoAjuste, TAG + ' FK bidirecional: original → ajuste (movimentacaoEstornoId)');

    const movAjusteDb = await prisma.movimentacao.findUnique({
      where: { id: estorno.movimentacaoAjuste },
      select: {
        tipoMovimento: true, movimentacaoEstornoId: true, estornado: true,
        observacoes: true, snapshotAntes: true, snapshotDepois: true,
      },
    });
    t.equal(movAjusteDb.tipoMovimento, 'AJUSTE', TAG + ' contra movimento tipo=AJUSTE');
    t.equal(movAjusteDb.movimentacaoEstornoId, transf.movimentacao.id, TAG + ' FK bidirecional: ajuste → original (movimentacaoEstornoId)');
    t.equal(movAjusteDb.estornado, false, TAG + ' movimento AJUSTE NÃO está estornado (estorna só original)');
    t.equal(String(movAjusteDb.observacoes).includes('ESTORNO de Mov. #'), true, TAG + ' ajuste observacoes informa o estorno');

    t.section('Regras de estorno: TÉCNICO não pode estornar (apenas ADMIN/GESTOR)');
    const eqTec = await criarEquipamentoBasico({ escolaId: escolaOrigem.id, status: 'DISPONIVEL' });
    const movEntrada = await criarTransferencia({
      equipamentoId: eqTec.id,
      escolaId: escolaOrigem.id,
      responsavel: marcar('Resp entrada'),
      observacoes: marcar('Transferência dentro mesma escola p/ teste bloqueio TECNICO'),
      tipoMovimentoIgnorado: true,
    }, admin);
    const movEntradaDirect = await import('../../src/services/MovimentacaoService.js').then(
      (m) => m.criarMovimentacao({
        equipamentoId: eqTec.id,
        tipoMovimento: 'ENTRADA',
        escolaId: escolaOrigem.id,
        responsavel: marcar('Resp entrada 2'),
        observacoes: marcar('Movimento ENTRADA criado especificamente p/ tentativa estorno por TECNICO'),
      }, admin),
    );
    await t.rejects(
      estornarMovimentacao(movEntradaDirect.movimentacao.id, marcar('tentativa tecnico'), tecnico),
      TAG + ' TÉCNICO tentando estornar movimento da sua própria escola → 403 bloqueado por role',
      (e) => e && (e.status === 403 || /Apenas ADMIN ou GESTOR podem estornar/.test(String(e.message))),
    );

    t.section('Regras de estorno: motivo é obrigatório (mínimo 3 letras)');
    await t.rejects(
      estornarMovimentacao(movEntradaDirect.movimentacao.id, 'x', admin),
      TAG + ' estorno motivo="x" (1 char) → 400',
      (e) => e && /Motivo de estorno é obrigatório/.test(String(e.message)),
    );
    await t.rejects(
      estornarMovimentacao(movEntradaDirect.movimentacao.id, '  ', admin),
      TAG + ' estorno motivo só espaços → 400',
      (e) => e && /Motivo de estorno é obrigatório/.test(String(e.message)),
    );

    t.section('Regras de estorno: movimento AJUSTE não pode ser estornado (é estorno)');
    await t.rejects(
      estornarMovimentacao(estorno.movimentacaoAjuste, marcar('tentando estornar ajuste'), admin),
      TAG + ' estornar movimento AJUSTE → 400',
      (e) => e && /Não estornar movimento de ajuste/.test(String(e.message)),
    );

    t.section('Regras de estorno: movimento já estornado → erro 400 idempotente');
    await t.rejects(
      estornarMovimentacao(transf.movimentacao.id, marcar('segundo estorno'), admin),
      TAG + ' estornar movimento já estornado → 400',
      (e) => e && /já estava estornada/.test(String(e.message)),
    );

    t.section('Relatório listarMovimentacoesRelatorio + filtro estornado');
    const filtroEstornados = montarWhereFiltros({ estornado: 'true' }, admin);
    const relEst = await listarMovimentacoesRelatorio(filtroEstornados, 1, 100);
    const originaisNoRel = relEst.items.filter((m) => m.id === transf.movimentacao.id);
    t.equal(originaisNoRel.length, 1, TAG + ' /relatorio?estornado=true → retorna movimentacao ORIGINAL (estornada)');
    t.equal(originaisNoRel[0].estornado, true, TAG + ' item marcado estornado:true no relatório');
    t.equal(!!(originaisNoRel[0].movimentacaoEstorno && originaisNoRel[0].movimentacaoEstorno.id === estorno.movimentacaoAjuste),
      true, TAG + ' relatório inclui include movimentacaoEstorno (AJUSTE) apontando de volta');

    const filtroApenasAtivas = montarWhereFiltros({ estornado: 'false' }, admin);
    const relAtivas = await listarMovimentacoesRelatorio(filtroApenasAtivas, 1, 100);
    const achouOriginalNasAtivas = relAtivas.items.some((m) => m.id === transf.movimentacao.id);
    t.equal(achouOriginalNasAtivas, false, TAG + ' /relatorio?estornado=false → NÃO retorna movimentos estornados');

    const relTodas = await listarMovimentacoesRelatorio(
      montarWhereFiltros({ patrimonio: eq.patrimonio }, admin), 1, 100,
    );
    t.equal(relTodas.total >= 2, true, TAG + ' relatório sem filtro estornado traz ambas (original + ajuste): total=' + relTodas.total);
    t.equal(typeof relTodas.totalPages === 'number' && relTodas.totalPages >= 1, true, TAG + ' relatório.totalPages calculado');
    t.equal(relTodas.page, 1, TAG + ' relatório.page = 1');
    t.equal(relTodas.perPage, 100, TAG + ' relatório.perPage = 100');

    t.section('Empréstimo + Devolução + Estorno (testa snapAntes status EMPRESTADO → volta DISPONIVEL)');
    const eqEmp = await criarEquipamentoBasico({ escolaId: escolaOrigem.id, status: 'DISPONIVEL', localizacao: marcar('Estoque Central') });
    const emp = await criarEmprestimo({
      equipamentoId: eqEmp.id,
      escolaId: escolaOrigem.id,
      responsavel: marcar('Resp Emp'),
      emprestimo: {
        beneficiarioNome: marcar('Funcionario X'),
        responsavelContato: 'ramal 1234',
        dataPrevistaDevolucao: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
      },
    }, admin);
    t.equal(emp.equipamentoAtualizado.status, 'EMPRESTADO', TAG + ' EMPRESTIMO status → EMPRESTADO');

    const estornoEmp = await estornarMovimentacao(emp.movimentacao.id, marcar('cancelar empréstimo por engano'), admin);
    t.equal(estornoEmp.equipamentoAtualizado.status, 'DISPONIVEL', TAG + ' ESTORNO EMPRESTIMO volta status → DISPONIVEL');
    t.equal(estornoEmp.equipamentoAtualizado.localizacao, marcar('Estoque Central'), TAG + ' ESTORNO EMPRESTIMO volta localização original (sem prefixo [EMPRÉSTIMO])');

    t.section('Contabilização DB final');
    const tagC = { contains: TAG_TESTE };
    const [totalMov, totalAjuste, totalEstornados] = await Promise.all([
      prisma.movimentacao.count({ where: { OR: [{ observacoes: tagC }, { motivoEstorno: tagC }, { responsavel: tagC }] } }),
      prisma.movimentacao.count({ where: { tipoMovimento: 'AJUSTE', OR: [{ observacoes: tagC }, { motivoEstorno: tagC }] } }),
      prisma.movimentacao.count({ where: { estornado: true, OR: [{ observacoes: tagC }, { motivoEstorno: tagC }] } }),
    ]);
    t.equal(totalAjuste, 2, TAG + ' 2 movimentos AJUSTE criados (estorno transf + estorno emp)');
    t.equal(totalEstornados, 2, TAG + ' 2 movimentos marcados estornado:true (transf original + emp original)');
    t.equal(totalMov >= 6, true, TAG + ' total de movimentos criados ≥ 6 (transf+movEntrada+movEntradaDirect+emp+2 ajustes ≥6) - contagem=' + totalMov);
  } finally {
    await limparDadosDeTeste();
  }
}
