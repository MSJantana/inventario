import test from 'node:test';
import { strict as assert } from 'node:assert';
import { parseWinAuditHtml } from '../../src/utils/winaudit/parserHtml.js';

/**
 * Testes de regressão XSS para parser WinAudit
 *
 * Verifica que payloads maliciosos em HTML não vazam
 * nos dados extraídos (textContent apenas, sem innerHTML).
 */

const criarHtmlWinAudit = (conteudo) => `
<!DOCTYPE html>
<html>
<head><title>WinAudit Report</title></head>
<body>
  <h1>WinAudit Report</h1>
  <table>
    <tr><th>Computer Name</th><td>TEST-PC</td></tr>
    <tr><th>Serial Number</th><td>SN123456</td></tr>
    ${conteudo}
  </table>
</body>
</html>
`;

const xssPayloads = [
  // Script tags
  { nome: 'script tag simples', html: '<script>alert("xss")</script>' },
  { nome: 'script tag com src', html: '<script src="http://evil.com/steal.js"></script>' },
  { nome: 'script em atributo onload', html: '<img src="x" onload="alert(1)">' },
  { nome: 'script em atributo onerror', html: '<img src="inexistente" onerror="alert(1)">' },
  { nome: 'javascript: href', html: '<a href="javascript:alert(1)">clique</a>' },
  { nome: 'event handler onclick', html: '<button onclick="alert(1)">botao</button>' },
  { nome: 'iframe', html: '<iframe src="http://evil.com"></iframe>' },
  { nome: 'object embed', html: '<object data="http://evil.com/malware.swf"></object>' },
  { nome: 'style com expression', html: '<div style="width: expression(alert(1))"></div>' },
  { nome: 'meta refresh', html: '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">' },
  { nome: 'svg onload', html: '<svg onload="alert(1)"></svg>' },
  { nome: 'input autofocus', html: '<input autofocus onfocus="alert(1)">' },
  { nome: 'form action javascript', html: '<form action="javascript:alert(1)"><input type="submit"></form>' },
  { nome: 'details open ontoggle', html: '<details open ontoggle="alert(1)"></details>' },
  { nome: 'marquee onstart', html: '<marquee onstart="alert(1)"></marquee>' },
];

test('Parser WinAudit: XSS payloads não devem aparecer nos dados extraídos', async () => {
  for (const { nome, html } of xssPayloads) {
    const htmlCompleto = criarHtmlWinAudit(html);
    const buffer = Buffer.from(htmlCompleto, 'utf8');

    const resultado = parseWinAuditHtml(buffer, 'test.html');

    // Deve ser válido (tem assinatura WinAudit)
    assert.ok(resultado.valido, `Parser deve aceitar HTML válido com payload: ${nome}`);

    // Verificar que nenhum payload aparece nos textos extraídos
    const todosTextos = [
      ...resultado.textos.map((t) => t.text),
      ...resultado.tabelas.flatMap((t) => t.flatMap((linha) => linha.celulas)),
    ].join(' ').toLowerCase();

    // Payloads perigosos não devem estar no texto extraído
    assert.ok(
      !todosTextos.includes('<script'),
      `Payload <script> vazou no texto para: ${nome}`
    );
    assert.ok(
      !todosTextos.includes('javascript:'),
      `Payload javascript: vazou no texto para: ${nome}`
    );
    assert.ok(
      !todosTextos.includes('onload=') && !todosTextos.includes('onerror=') &&
      !todosTextos.includes('onclick=') && !todosTextos.includes('onfocus=') &&
      !todosTextos.includes('ontoggle=') && !todosTextos.includes('onstart='),
      `Event handler vazou no texto para: ${nome}`
    );
    assert.ok(
      !todosTextos.includes('<iframe') && !todosTextos.includes('<object') &&
      !todosTextos.includes('<embed') && !todosTextos.includes('<svg') &&
      !todosTextos.includes('<marquee'),
      `Tag perigosa vazou no texto para: ${nome}`
    );
    assert.ok(
      !todosTextos.includes('expression('),
      `CSS expression vazou no texto para: ${nome}`
    );
  }
});

test('Parser WinAudit: dados legítimos devem ser extraídos corretamente', async () => {
  const htmlLegitimo = criarHtmlWinAudit(`
    <tr><th>Processor</th><td>Intel Core i5-8250U</td></tr>
    <tr><th>Memory</th><td>8 GB</td></tr>
    <tr><th>MAC Address</th><td>00:1A:2B:3C:4D:5E</td></tr>
  `);
  const buffer = Buffer.from(htmlLegitimo, 'utf8');
  const resultado = parseWinAuditHtml(buffer, 'test.html');

  assert.ok(resultado.valido);
  const textos = resultado.textos.map((t) => t.text).join(' ');
  assert.ok(textos.includes('Intel Core i5-8250U'), 'Processador deve ser extraído');
  assert.ok(textos.includes('8 GB') || textos.includes('8GB'), 'Memória deve ser extraída');
  assert.ok(textos.includes('00:1A:2B:3C:4D:5E'), 'MAC deve ser extraído');
});

test('Parser WinAudit: HTML sem assinatura WinAudit deve ser rejeitado', async () => {
  const htmlInvalido = '<html><body><script>alert(1)</script></body></html>';
  const buffer = Buffer.from(htmlInvalido, 'utf8');
  const resultado = parseWinAuditHtml(buffer, 'malicioso.html');

  assert.ok(!resultado.valido);
  assert.ok(resultado.erro.includes('relatório válido'));
});