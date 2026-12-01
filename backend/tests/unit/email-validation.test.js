import test from 'node:test';
import { strict as assert } from 'node:assert';

/**
 * Testes unitários para validação de email (regex HTML5 WHATWG)
 * 
 * A regex usada: /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/
 * 
 * Cobertura:
 * - Local-part: a-z A-Z 0-9 . ! # $ % & ' * + / = ? ^ _ ` { | } ~ -
 * - Domínio: labels alfanuméricos, hyphen interno (não início/fim), max 63 chars
 * - TLD: pelo menos 2 labels (ex: domain.com), cada label <= 63 chars
 * - NÃO suporta: quoted strings ("user name"@domain.com) — caso raro
 */

const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const validos = [
  // Básicos
  'user@domain.com',
  'user.name@domain.com',
  'user_name@domain.com',
  'user-name@domain.com',
  
  // Tags (comum em sistemas)
  'user+tag@domain.com',
  'user+newsletter@domain.com',
  'user+123@domain.com',
  
  // Subdomínios
  'user@sub.domain.com',
  'user@a.b.c.domain.com',
  'user@mail.domain.co.uk',
  
  // Caracteres especiais permitidos no local-part
  'user!name@domain.com',
  'user#name@domain.com',
  'user$name@domain.com',
  'user%name@domain.com',
  'user&name@domain.com',
  "user'name@domain.com",
  'user*name@domain.com',
  'user/name@domain.com',
  'user=name@domain.com',
  'user?name@domain.com',
  'user^name@domain.com',
  'user`name@domain.com',
  'user{name@domain.com',
  'user|name@domain.com',
  'user}name@domain.com',
  'user~name@domain.com',
  
  // Domínios internacionais (IDN via punycode)
  'user@xn--domain.com',
  'user@xn--bcher-kva.ch',
  
  // TLDs variados
  'user@domain.org',
  'user@domain.net',
  'user@domain.io',
  'user@domain.dev',
  'user@domain.app',
  'user@domain.cloud',
  
  // Mínimo válido (a@b.co = 6 chars)
  'a@b.co',
  'a@bc.de',
  
  // Números
  'user123@domain123.com',
  '123@123.com',
  
  // Múltiplos pontos no local-part
  'user.name.tag@domain.com',
  'u.s.e.r@domain.com',
];

const invalidos = [
  // Sem TLD
  'user@domain',
  'user@localhost',
  
  // Label começa com hyphen
  'user@-domain.com',
  'user@-d.com',
  
  // Label termina com hyphen
  'user@domain-.com',
  'user@d-.com',
  
  // Label vazio (dois pontos)
  'user@domain..com',
  'user@.com',
  'user@domain.',
  
  // Espaços (sem aspas)
  'user name@domain.com',
  'user@dom ain.com',
  ' user@domain.com',
  'user@domain.com ',
  
  // Duplo @
  'user@@domain.com',
  'user@domain@com',
  
  // Sem local-part
  '@domain.com',
  '@d.com',
  
  // Sem domínio
  'user@',
  'user@.',
  
  // Vazio
  '',
  '   ',
  
  // Caracteres não permitidos no local-part
  'user<name@domain.com',
  'user>name@domain.com',
  'user(name@domain.com',
  'user)name@domain.com',
  'user[name@domain.com',
  'user]name@domain.com',
  'user,name@domain.com',
  'user;name@domain.com',
  'user:name@domain.com',
  'user"name@domain.com',
  'user\\name@domain.com',
  
  // Domínio inválido (caracteres especiais)
  'user@domain!.com',
  'user@domain#.com',
  'user@domain$.com',
  'user@domain%.com',
  'user@domain&.com',
  
  // Label muito longo (>63 chars)
  'user@' + 'a'.repeat(64) + '.com',
  
  // TLD numérico apenas (não recomendado, mas alguns aceitam - nosso regex aceita)
  // 'user@domain.123', // nosso regex ACEITA - isso é OK
  
  // IP literal (não suportado pela regex HTML5)
  'user@[192.168.1.1]',
  'user@[IPv6:2001:db8::1]',
];

// Helper para testar
function testarEmail(email, deveSerValido, descricao) {
  const resultado = emailRegex.test(email);
  if (deveSerValido) {
    assert.ok(resultado, `ESPERAVA VÁLIDO: ${descricao} -> "${email}"`);
  } else {
    assert.ok(!resultado, `ESPERAVA INVÁLIDO: ${descricao} -> "${email}"`);
  }
}

test('Email: casos válidos devem ser aceitos', () => {
  for (const email of validos) {
    testarEmail(email, true, `válido: ${email}`);
  }
});

test('Email: casos inválidos devem ser rejeitados', () => {
  for (const email of invalidos) {
    testarEmail(email, false, `inválido: ${email}`);
  }
});

test('Email: caso borderline - quoted string (não suportado, esperado rejeitar)', () => {
  // RFC 5322 permite "user name"@domain.com mas nossa regex não suporta
  // Isso é um trade-off aceitável (caso raro em ambiente corporativo)
  assert.ok(!emailRegex.test('"user name"@domain.com'), 'Quoted string deve ser rejeitada (limitação conhecida)');
});

test('Email: caso borderline - TLD de 1 caractere (aceito pela HTML5 spec)', () => {
  // A regex HTML5 WHATWG aceita TLD de 1 caractere (ex: user@domain.c)
  // Nenhum TLD real de 1 caractere existe, mas é uma limitação aceitável da spec
  assert.ok(emailRegex.test('user@domain.c'), 'TLD de 1 caractere é aceito pela regex HTML5 (limitação conhecida)');
});

test('Email: caso borderline - IP literal (não suportado)', () => {
  assert.ok(!emailRegex.test('user@[192.168.1.1]'), 'IP literal deve ser rejeitado (não suportado)');
  assert.ok(!emailRegex.test('user@[IPv6:2001:db8::1]'), 'IPv6 literal deve ser rejeitado (não suportado)');
});

test('Email: comprimento máximo (RFC 5321 = 254 chars total)', () => {
  // local-part max 64, domínio max 255, total 254
  const localPart = 'a'.repeat(64);
  const dominio = 'b'.repeat(189) + '.com'; // 64 + 1 + 189 + 4 = 258 > 254
  const emailLongo = `${localPart}@${dominio}`;
  // Nossa regex pode aceitar mais que 254, mas validação de tamanho é feita em outro layer
  // Apenas verificamos que a regex não explode (ReDoS)
  const start = Date.now();
  emailRegex.test(emailLongo);
  const duration = Date.now() - start;
  assert.ok(duration < 100, `Regex não deve sofrer ReDoS (levou ${duration}ms)`);
});

test('Email: teste de performance (ReDoS) - string maliciosa', () => {
  // Tentativa clássica de ReDoS: muitos pontos e labels
  const malicious = 'a@' + 'a.'.repeat(1000) + 'com';
  const start = Date.now();
  emailRegex.test(malicious);
  const duration = Date.now() - start;
  assert.ok(duration < 50, `Regex resistente a ReDoS (levou ${duration}ms)`);
});