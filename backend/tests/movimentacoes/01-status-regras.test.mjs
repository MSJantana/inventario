import assert from 'node:assert/strict';
import {
  validarTransicaoStatus,
  STATUS_FINAIS,
  STATUS_QUE_BLOQUEIAM_MOVIMENTO,
  REGRA_ESPECIAL,
  TIPO_PARA_STATUS_ALVO,
  TIPOS_MOVIMENTO,
  STATUS_EQUIPAMENTO,
} from '../../src/utils/movimentacaoStatus.js';

export const name = 'D1 - Validador Central de Transições de Status (FSM)';

export async function run(t) {
  const TAG = '[TESTE_D1]';

  t.section('Constantes do contrato');
  t.equal(Array.isArray(STATUS_EQUIPAMENTO), true, TAG + ' STATUS_EQUIPAMENTO é array');
  t.equal(STATUS_EQUIPAMENTO.includes('DOADO'), true, TAG + ' DOADO em STATUS_EQUIPAMENTO');
  t.equal(STATUS_EQUIPAMENTO.includes('EMPRESTADO'), true, TAG + ' EMPRESTADO em STATUS_EQUIPAMENTO');
  t.equal(STATUS_EQUIPAMENTO.includes('EM_MANUTENCAO'), true, TAG + ' EM_MANUTENCAO em STATUS_EQUIPAMENTO');
  t.equal(Set.prototype.isSubsetOf.call
    ? new Set(['DESCARTADO', 'DOADO']).isSubsetOf(new Set(STATUS_FINAIS))
    : ['DESCARTADO', 'DOADO'].every((s) => STATUS_FINAIS.has(s)),
    true, TAG + ' STATUS_FINAIS contém DESCARTADO e DOADO');
  t.equal(Set.prototype.isSubsetOf.call
    ? new Set(['DESCARTADO', 'DOADO']).isSubsetOf(new Set(STATUS_QUE_BLOQUEIAM_MOVIMENTO))
    : ['DESCARTADO', 'DOADO'].every((s) => STATUS_QUE_BLOQUEIAM_MOVIMENTO.has(s)),
    true, TAG + ' STATUS_QUE_BLOQUEIAM_MOVIMENTO contém DESCARTADO/DOADO');
  t.equal(TIPOS_MOVIMENTO.length, 11, TAG + ' TIPOS_MOVIMENTO tem 11 tipos (5 antigos + 6 novos)');
  const tiposEsperados = ['ENTRADA','SAIDA','TRANSFERENCIA','MANUTENCAO','DESCARTE',
    'MANUTENCAO_ENVIO','MANUTENCAO_RETORNO','EMPRESTIMO','DEVOLUCAO','DOACAO','AJUSTE'];
  t.deepEqual([...TIPOS_MOVIMENTO].sort(), [...tiposEsperados].sort(),
    TAG + ' TIPOS_MOVIMENTO lista exatamente os 11 tipos');

  t.section('Mapeamento TIPO → STATUS alvo');
  const mapa = {
    ENTRADA: 'DISPONIVEL',
    MANUTENCAO: 'EM_MANUTENCAO',
    MANUTENCAO_ENVIO: 'EM_MANUTENCAO',
    MANUTENCAO_RETORNO: 'DISPONIVEL',
    EMPRESTIMO: 'EMPRESTADO',
    DEVOLUCAO: 'DISPONIVEL',
    DOACAO: 'DOADO',
    DESCARTE: 'DESCARTADO',
    SAIDA: null,
    TRANSFERENCIA: null,
    AJUSTE: null,
  };
  for (const [tipo, status] of Object.entries(mapa)) {
    t.equal(TIPO_PARA_STATUS_ALVO[tipo], status,
      TAG + ` TIPO_PARA_STATUS_ALVO[${tipo}] = ${String(status)}`);
  }

  t.section('Transições inválidas (tipo desconhecido)');
  const rInv = validarTransicaoStatus('DISPONIVEL', 'TIPO_QUE_NAO_EXISTE_123');
  t.equal(rInv.valido, false, TAG + ' tipo inválido → valido=false');
  t.equal(rInv.codigo, 'TRANSICAO_INVALIDA', TAG + ' tipo inválido → codigo=TRANSICAO_INVALIDA');
  t.equal(rInv.proximoStatus, null, TAG + ' tipo inválido → proximoStatus=null');

  t.section('Status finais bloqueiam qualquer movimento exceto AJUSTE');
  for (const statusFinal of ['DESCARTADO', 'DOADO']) {
    for (const tipo of ['ENTRADA','TRANSFERENCIA','EMPRESTIMO','MANUTENCAO_ENVIO','DOACAO','DESCARTE']) {
      const r = validarTransicaoStatus(statusFinal, tipo);
      t.equal(r.valido, false,
        TAG + ` ${statusFinal} + ${tipo} → rejeitado`);
      t.equal(r.codigo, 'STATUS_FINAL',
        TAG + ` ${statusFinal} + ${tipo} → codigo=STATUS_FINAL`);
    }
    const ajusteOk = validarTransicaoStatus(statusFinal, 'AJUSTE');
    t.equal(ajusteOk.valido, true,
      TAG + ` ${statusFinal} + AJUSTE → permitido`);
    t.equal(ajusteOk.proximoStatus, null,
      TAG + ` ${statusFinal} + AJUSTE → não altera status`);
  }

  t.section('Regras especiais MANUTENCAO_RETORNO (só aceita EM_MANUTENCAO)');
  const regra = REGRA_ESPECIAL.MANUTENCAO_RETORNO;
  t.equal(typeof regra, 'function', TAG + ' MANUTENCAO_RETORNO tem função REGRA_ESPECIAL');
  t.equal(regra('EM_MANUTENCAO'), true, TAG + ' MANUTENCAO_RETORNO aceita EM_MANUTENCAO');
  for (const st of ['DISPONIVEL','EM_USO','RESERVADO','EMPRESTADO','DOADO','DESCARTADO']) {
    t.equal(regra(st), false, TAG + ` MANUTENCAO_RETORNO rejeita ${st}`);
  }
  const retornoForaMaint = validarTransicaoStatus('DISPONIVEL', 'MANUTENCAO_RETORNO');
  t.equal(retornoForaMaint.valido, false, TAG + ' MANUTENCAO_RETORNO em DISPONIVEL → inválido');
  t.equal(retornoForaMaint.codigo, 'TRANSICAO_INVALIDA', TAG + ' MANUTENCAO_RETORNO em DISPONIVEL → TRANSICAO_INVALIDA');
  const retornoDentroMaint = validarTransicaoStatus('EM_MANUTENCAO', 'MANUTENCAO_RETORNO');
  t.equal(retornoDentroMaint.valido, true, TAG + ' MANUTENCAO_RETORNO em EM_MANUTENCAO → válido');
  t.equal(retornoDentroMaint.proximoStatus, 'DISPONIVEL', TAG + ' MANUTENCAO_RETORNO → DISPONIVEL');

  t.section('Regras especiais DEVOLUCAO (só aceita EMPRESTADO)');
  const dev = REGRA_ESPECIAL.DEVOLUCAO;
  t.equal(dev('EMPRESTADO'), true, TAG + ' DEVOLUCAO aceita EMPRESTADO');
  t.equal(dev('DISPONIVEL'), false, TAG + ' DEVOLUCAO rejeita DISPONIVEL');
  t.equal(validarTransicaoStatus('DISPONIVEL', 'DEVOLUCAO').valido, false,
    TAG + ' DEVOLUCAO em DISPONIVEL → inválido');
  t.equal(validarTransicaoStatus('EMPRESTADO', 'DEVOLUCAO').proximoStatus, 'DISPONIVEL',
    TAG + ' DEVOLUCAO em EMPRESTADO → DISPONIVEL');

  t.section('Regras especiais MANUTENCAO_ENVIO (não aceita EM_MANUTENCAO/EMPRESTADO)');
  const envioM = REGRA_ESPECIAL.MANUTENCAO_ENVIO;
  t.equal(envioM('EM_MANUTENCAO'), false, TAG + ' MANUTENCAO_ENVIO rejeita EM_MANUTENCAO');
  t.equal(envioM('EMPRESTADO'), false, TAG + ' MANUTENCAO_ENVIO rejeita EMPRESTADO');
  t.equal(envioM('DISPONIVEL'), true, TAG + ' MANUTENCAO_ENVIO aceita DISPONIVEL');
  t.equal(envioM('EM_USO'), true, TAG + ' MANUTENCAO_ENVIO aceita EM_USO');
  t.equal(validarTransicaoStatus('EM_MANUTENCAO', 'MANUTENCAO_ENVIO').valido, false,
    TAG + ' MANUTENCAO_ENVIO em EM_MANUTENCAO → inválido');
  t.equal(validarTransicaoStatus('DISPONIVEL', 'MANUTENCAO_ENVIO').proximoStatus, 'EM_MANUTENCAO',
    TAG + ' MANUTENCAO_ENVIO em DISPONIVEL → EM_MANUTENCAO');

  t.section('Regras especiais EMPRESTIMO (não aceita EMPRESTADO/EM_MANUTENCAO)');
  const emp = REGRA_ESPECIAL.EMPRESTIMO;
  t.equal(emp('EM_MANUTENCAO'), false, TAG + ' EMPRESTIMO rejeita EM_MANUTENCAO');
  t.equal(emp('EMPRESTADO'), false, TAG + ' EMPRESTIMO rejeita EMPRESTADO');
  t.equal(emp('DISPONIVEL'), true, TAG + ' EMPRESTIMO aceita DISPONIVEL');
  t.equal(validarTransicaoStatus('EMPRESTADO', 'EMPRESTIMO').valido, false,
    TAG + ' EMPRESTIMO em EMPRESTADO → inválido');
  t.equal(validarTransicaoStatus('DISPONIVEL', 'EMPRESTIMO').proximoStatus, 'EMPRESTADO',
    TAG + ' EMPRESTIMO em DISPONIVEL → EMPRESTADO');

  t.section('Transições básicas antigas (garantir retrocompatibilidade)');
  t.equal(validarTransicaoStatus('EM_USO', 'ENTRADA').proximoStatus, 'DISPONIVEL',
    TAG + ' ENTRADA em EM_USO → DISPONIVEL');
  t.equal(validarTransicaoStatus('DISPONIVEL', 'DESCARTE').proximoStatus, 'DESCARTADO',
    TAG + ' DESCARTE → DESCARTADO');
  t.equal(validarTransicaoStatus('DISPONIVEL', 'TRANSFERENCIA').proximoStatus, null,
    TAG + ' TRANSFERENCIA não muda status');
  t.equal(validarTransicaoStatus('DISPONIVEL', 'SAIDA').proximoStatus, null,
    TAG + ' SAIDA não muda status');
  t.equal(validarTransicaoStatus('DISPONIVEL', 'AJUSTE').valido, true,
    TAG + ' AJUSTE permitido em qualquer não-final');
  t.equal(validarTransicaoStatus('DISPONIVEL', 'AJUSTE').proximoStatus, null,
    TAG + ' AJUSTE não altera status');

  t.section('Flag forcar=true ignora regras especiais e status final (exceto tipo inválido)');
  const forcDoadoEmprestimo = validarTransicaoStatus('DOADO', 'EMPRESTIMO', { forcar: true });
  t.equal(forcDoadoEmprestimo.valido, true,
    TAG + ' forcar: true permite movimento em status final DOADO');
  t.equal(forcDoadoEmprestimo.proximoStatus, 'EMPRESTADO',
    TAG + ' forcar: true calcula proximoStatus corretamente');
  const forcRetornoDisp = validarTransicaoStatus('DISPONIVEL', 'MANUTENCAO_RETORNO', { forcar: true });
  t.equal(forcRetornoDisp.valido, true, TAG + ' forcar: true pula REGRA_ESPECIAL');
  const forcTipoInvalido = validarTransicaoStatus('DISPONIVEL', 'XXX', { forcar: true });
  t.equal(forcTipoInvalido.valido, false, TAG + ' forcar: true NÃO ignora tipo inválido');
}
