import assert from 'node:assert/strict';
import {
  criarManutencaoEnvio,
  criarManutencaoRetorno,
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

export const name = 'D4 - Movimentação Manutenção Envio/Retorno + tabela satélite MovimentacaoManutencao';

export async function run(t) {
  const TAG = '[TESTE_D4]';
  const prisma = getPrismaTeste();

  try {
    await limparDadosDeTeste();

    const escola = await criarEscolaBasica();
    const { admin, tecnicoA: tecnico } = await criarFakeUsuarios(escola.id);
    if (!tecnico) throw new Error('Falha ao criar usuário técnico teste.');

    t.section('MANUTENCAO_ENVIO: cria Movimentacao + satélite Manutencao + status → EM_MANUTENCAO');
    const eq1 = await criarEquipamentoBasico({ escolaId: escola.id, status: 'DISPONIVEL' });
    const dadosManut = {
      tipoServico: 'Corretiva',
      tecnicoResponsavel: marcar('Tec Manutencao'),
      fornecedorNome: marcar('Fornecedor XYZ'),
      fornecedorContato: marcar('contato@fornecedor-teste.invalid'),
      numeroOS: 'OS-' + Date.now(),
      prazoRetorno: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
      pecasTrocadas: ['Fonte ATX', 'Memória DDR4 8GB'],
      valorServico: '427.90',
      laudoTecnico: marcar('Equipamento apresentou falha na fonte. Troca efetuada.'),
    };
    const envio = await criarManutencaoEnvio({
      equipamentoId: eq1.id,
      responsavel: marcar('Resp Envio'),
      escolaId: escola.id,
      observacoes: marcar('Envio para manutenção corretiva'),
      manutencao: dadosManut,
    }, tecnico);

    t.equal(envio.movimentacao.tipoMovimento, 'MANUTENCAO_ENVIO', TAG + ' movimento tipo=MANUTENCAO_ENVIO');
    t.equal(envio.equipamentoAtualizado.status, 'EM_MANUTENCAO', TAG + ' equip.status → EM_MANUTENCAO');
    t.equal(envio.equipamentoAtualizado.id, eq1.id, TAG + ' equipamento correto atualizado');
    t.equal(envio.movimentacao.usuarioId, tecnico.id, TAG + ' usuarioId = tecnico');
    t.equal(!!envio.movimentacao.manutencao, true, TAG + ' include manutencao veio preenchido');
    t.equal(envio.movimentacao.manutencao.numeroOS, dadosManut.numeroOS, TAG + ' satélite: numeroOS correto');
    t.equal(envio.movimentacao.manutencao.fornecedorNome, dadosManut.fornecedorNome, TAG + ' satélite: fornecedorNome');
    t.equal(envio.movimentacao.manutencao.tipoServico, 'Corretiva', TAG + ' satélite: tipoServico');
    t.equal(envio.movimentacao.manutencao.escolaId, escola.id, TAG + ' satélite: escolaId herdada equipamento');
    const pecasDb = envio.movimentacao.manutencao.pecasTrocadas;
    t.equal(Array.isArray(pecasDb) && pecasDb.length === 2 && pecasDb[0] === 'Fonte ATX', true,
      TAG + ' satélite: pecasTrocadas JSON gravado/recuperado corretamente');

    const snapAntes = envio.movimentacao.snapshotAntes;
    const snapDepois = envio.movimentacao.snapshotDepois;
    t.equal(!!(snapAntes && snapDepois), true, TAG + ' ambos snapshots (antes/depois) foram gravados');
    t.equal(snapAntes.status, 'DISPONIVEL', TAG + ' snapshotAntes.status = DISPONIVEL');
    t.equal(snapDepois.status, 'EM_MANUTENCAO', TAG + ' snapshotDepois.status = EM_MANUTENCAO');

    t.section('MANUTENCAO_RETORNO: aceita EM_MANUTENCAO e atualiza satélite + status');
    const retorno = await criarManutencaoRetorno({
      equipamentoId: eq1.id,
      responsavel: marcar('Resp Retorno'),
      escolaId: escola.id,
      observacoes: marcar('Retorno da manutenção'),
      manutencao: {
        movimentacaoIdIgnorado: true,
        dataRetornoEfetiva: new Date().toISOString(),
        laudoTecnico: marcar('Retorno verificado. Testes de burn-in OK.'),
      },
    }, tecnico);

    t.equal(retorno.movimentacao.tipoMovimento, 'MANUTENCAO_RETORNO', TAG + ' retorno tipo=MANUTENCAO_RETORNO');
    t.equal(retorno.equipamentoAtualizado.status, 'DISPONIVEL', TAG + ' equipamento retornou → DISPONIVEL');

    t.section('Bloqueios REGRA_ESPECIAL manutencao');
    const eq2 = await criarEquipamentoBasico({ escolaId: escola.id, status: 'DISPONIVEL' });
    await t.rejects(
      criarManutencaoRetorno({
        equipamentoId: eq2.id,
        responsavel: marcar('Tentativa inválida'),
        escolaId: escola.id,
        observacoes: marcar('Retorno em equip que NUNCA foi enviado'),
      }, admin),
      TAG + ' MANUTENCAO_RETORNO em DISPONIVEL → rejeitado TRANSICAO_INVALIDA',
      (e) => e && (e.codigo === 'TRANSICAO_INVALIDA' || /MANUTENCAO_RETORNO não permitido/.test(String(e.message))),
    );
    const eq3 = await criarEquipamentoBasico({ escolaId: escola.id, status: 'EM_MANUTENCAO' });
    await t.rejects(
      criarManutencaoEnvio({
        equipamentoId: eq3.id,
        responsavel: marcar('Duplo envio'),
        escolaId: escola.id,
        observacoes: marcar('Segundo envio sem retorno'),
      }, admin),
      TAG + ' MANUTENCAO_ENVIO em EM_MANUTENCAO → rejeitado',
      (e) => e && (e.codigo === 'TRANSICAO_INVALIDA' || /MANUTENCAO_ENVIO não permitido/.test(String(e.message))),
    );

    t.section('Contabilização final no DB');
    const busca = { contains: TAG_TESTE };
    const qtdMov = await prisma.movimentacao.count({ where: { OR: [{ observacoes: busca }, { responsavel: busca }] } });
    const qtdSat = await prisma.movimentacaoManutencao.count({ where: { OR: [{ fornecedorNome: busca }, { laudoTecnico: busca }, { tecnicoResponsavel: busca }] } });
    t.equal(qtdMov, 2, TAG + ' 2 movimentações totais criadas (envio + retorno; as tentativas REGRA_ESPECIAL bloqueadas não escrevem)');
    t.equal(qtdSat, 2, TAG + ' 2 satélites MovimentacaoManutencao criados (1 envio + 1 retorno cada um com seu create)');
  } finally {
    await limparDadosDeTeste();
  }
}
