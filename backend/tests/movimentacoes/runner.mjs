import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const cor = (codigo, texto) => '\x1b[' + String(codigo) + 'm' + String(texto) + '\x1b[0m';
const verde = (t) => cor(32, t);
const vermelho = (t) => cor(31, t);
const amarelo = (t) => cor(33, t);
const azul = (t) => cor(36, t);
const cinza = (t) => cor(90, t);
const negrito = (t) => cor(1, t);

function mkT() {
  const stats = { total: 0, passou: 0, falhou: 0, secoes: [] };
  const secaoAtual = { nome: null, testes: [] };
  function assegurarNome(nome) {
    return (nome && String(nome).trim()) ? String(nome).trim() : '<sem nome>';
  }
  const ctx = {
    section(nome) {
      secaoAtual.nome = assegurarNome(nome);
      stats.secoes.push({ nome: secaoAtual.nome, testes: [] });
      process.stdout.write('\n  ' + negrito(azul('▸ ' + secaoAtual.nome)) + '\n');
    },
    assert: globalThis.assert,
    equal(actual, expected, msg) {
      const m = assegurarNome(msg);
      stats.total++;
      const atualSecao = stats.secoes[stats.secoes.length - 1] || secaoAtual;
      try {
        if (actual !== expected) {
          throw new Error(`esperado ${JSON.stringify(expected)} mas recebido ${JSON.stringify(actual)}`);
        }
        stats.passou++;
        atualSecao.testes.push({ ok: true, msg: m });
        process.stdout.write('    ' + verde('✓ ' + m) + '\n');
      } catch (err) {
        stats.falhou++;
        atualSecao.testes.push({ ok: false, msg: m, err });
        process.stdout.write('    ' + vermelho('✗ ' + m) + '\n');
        process.stdout.write('      ' + cinza(String(err && err.message ? err.message : err)) + '\n');
      }
    },
    deepEqual(actual, expected, msg) {
      const m = assegurarNome(msg);
      stats.total++;
      const atualSecao = stats.secoes[stats.secoes.length - 1] || secaoAtual;
      try {
        const a = JSON.stringify(actual);
        const b = JSON.stringify(expected);
        if (a !== b) throw new Error(`deepEqual falhou.\n  esperado: ${b}\n  recebido:  ${a}`);
        stats.passou++;
        atualSecao.testes.push({ ok: true, msg: m });
        process.stdout.write('    ' + verde('✓ ' + m) + '\n');
      } catch (err) {
        stats.falhou++;
        atualSecao.testes.push({ ok: false, msg: m, err });
        process.stdout.write('    ' + vermelho('✗ ' + m) + '\n');
        process.stdout.write('      ' + cinza(String(err && err.message ? err.message : err)) + '\n');
      }
    },
    throws(fn, msg, matcher) {
      const m = assegurarNome(msg);
      stats.total++;
      const atualSecao = stats.secoes[stats.secoes.length - 1] || secaoAtual;
      let disparou = false;
      let erroCapturado;
      try {
        const result = typeof fn === 'function' ? fn() : fn;
        if (result && typeof result.then === 'function') {
          throw new Error('throws() não suporta promises. Use rejects().');
        }
      } catch (e) {
        disparou = true;
        erroCapturado = e;
      }
      const matchOk = disparou && (!matcher || (typeof matcher === 'function' ? matcher(erroCapturado) : (String(erroCapturado && erroCapturado.message || '').includes(String(matcher)))));
      if (disparou && matchOk) {
        stats.passou++;
        atualSecao.testes.push({ ok: true, msg: m });
        process.stdout.write('    ' + verde('✓ ' + m) + '\n');
      } else {
        stats.falhou++;
        atualSecao.testes.push({ ok: false, msg: m, err: new Error(disparou ? 'Exceção não corresponde ao matcher: ' + String(erroCapturado && erroCapturado.message || erroCapturado) : 'Esperava exceção, mas nenhuma foi disparada.') });
        process.stdout.write('    ' + vermelho('✗ ' + m) + '\n');
        process.stdout.write('      ' + cinza(disparou ? 'exceção não corresponde: ' + String(erroCapturado && erroCapturado.message || erroCapturado) : 'nenhuma exceção disparada') + '\n');
      }
    },
    async rejects(fnPromise, msg, matcher) {
      const m = assegurarNome(msg);
      stats.total++;
      const atualSecao = stats.secoes[stats.secoes.length - 1] || secaoAtual;
      let disparou = false;
      let erroCapturado;
      try {
        const p = typeof fnPromise === 'function' ? fnPromise() : fnPromise;
        await p;
      } catch (e) {
        disparou = true;
        erroCapturado = e;
      }
      const matchOk = disparou && (!matcher || (typeof matcher === 'function' ? matcher(erroCapturado) : (String(erroCapturado && erroCapturado.message || '').includes(String(matcher)))));
      if (disparou && matchOk) {
        stats.passou++;
        atualSecao.testes.push({ ok: true, msg: m });
        process.stdout.write('    ' + verde('✓ ' + m) + '\n');
      } else {
        stats.falhou++;
        atualSecao.testes.push({ ok: false, msg: m, err: new Error(disparou ? 'Exceção não corresponde ao matcher: ' + String(erroCapturado && erroCapturado.message || erroCapturado) : 'Esperava rejeição, mas promise resolveu.') });
        process.stdout.write('    ' + vermelho('✗ ' + m) + '\n');
        process.stdout.write('      ' + cinza(disparou ? 'exceção não corresponde: ' + String(erroCapturado && erroCapturado.message || erroCapturado) : 'promise não rejeitou') + '\n');
      }
    },
  };
  ctx.stats = stats;
  return ctx;
}

async function carregarTestes() {
  const files = fs.readdirSync(__dirname)
    .filter((f) => f.endsWith('.test.mjs'))
    .sort();
  const modulos = [];
  for (const f of files) {
    const caminhoAbs = path.join(__dirname, f);
    const urlAbs = 'file:///' + caminhoAbs.split(path.sep).join('/');
    try {
      const m = await import(urlAbs);
      modulos.push({ arquivo: f, modulo: m });
    } catch (e) {
      process.stderr.write(vermelho(`Falha ao carregar ${f}: ` + String(e && e.stack || e)) + '\n');
      process.exit(2);
    }
  }
  return modulos;
}

async function main() {
  const apenas = (process.argv[2] || '').trim();
  process.stdout.write(negrito(azul('\n═══ Suite de Testes: Módulo de Movimentações ═══\n')));
  const modulos = await carregarTestes();
  if (modulos.length === 0) {
    process.stdout.write(amarelo('Nenhum arquivo *.test.mjs encontrado em ' + __dirname) + '\n');
    process.exit(0);
  }
  let totalGeral = 0, passouGeral = 0, falhouGeral = 0;
  const arquivosComFalha = [];

  for (const { arquivo, modulo } of modulos) {
    if (apenas && !arquivo.includes(apenas)) continue;
    if (!modulo || typeof modulo.run !== 'function') {
      process.stdout.write(amarelo(`  ↳ ${arquivo} ignorado (sem export async function run(t))\n`));
      continue;
    }
    const t = mkT();
    const nomeSuite = (modulo.name && String(modulo.name).trim()) || arquivo;
    process.stdout.write('\n' + negrito('┌─ ') + negrito(verde(nomeSuite)) + ' ' + cinza('(' + arquivo + ')') + negrito(' ──') + '\n');
    try {
      await modulo.run(t);
    } catch (err) {
      t.stats.falhou++;
      t.stats.total++;
      process.stdout.write('    ' + vermelho('✗ Exceção não tratada no suite: ' + String(err && err.message || err)) + '\n');
      if (err && err.stack) process.stdout.write(cinza(err.stack.split('\n').slice(1,4).map(l => '      ' + l).join('\n')) + '\n');
    }
    totalGeral += t.stats.total;
    passouGeral += t.stats.passou;
    falhouGeral += t.stats.falhou;
    if (t.stats.falhou > 0) arquivosComFalha.push(arquivo);
    const resumo = `   ${t.stats.total} testes · ${verde(t.stats.passou + ' OK')} · ${t.stats.falhou > 0 ? vermelho(t.stats.falhou + ' FALHAS') : verde('0 falhas')}`;
    process.stdout.write(resumo + '\n');
  }
  process.stdout.write('\n' + negrito(azul('═══ Resultado Geral ═══')) + '\n');
  process.stdout.write(`  Total: ${totalGeral}  ${verde('Passou: ' + passouGeral)}  ${falhouGeral > 0 ? vermelho('Falhou: ' + falhouGeral) : verde('Falhou: 0')}\n`);
  if (arquivosComFalha.length > 0) {
    process.stdout.write(vermelho('  Arquivos com falha: ' + arquivosComFalha.join(', ')) + '\n');
    process.exit(1);
  } else {
    process.stdout.write(verde('  ✓ Todos os testes passaram.\n'));
    process.exit(0);
  }
}

main().catch((e) => {
  process.stderr.write(vermelho('Erro fatal no runner: ' + String(e && e.stack || e)) + '\n');
  process.exit(3);
});
