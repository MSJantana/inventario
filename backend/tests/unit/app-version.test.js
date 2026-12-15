import test from 'node:test';
import { strict as assert } from 'node:assert';
import {
  compareVersions,
  getVersionInfo,
  isValidVersion,
  isVersionSupported,
} from '../../src/utils/appVersion.js';

test('appVersion: isValidVersion aceita 3 ou 4 segmentos e rejeita lixo', () => {
  assert.equal(isValidVersion('1.3.7'), true);
  assert.equal(isValidVersion('1.3.7.2'), true);
  assert.equal(isValidVersion('v1.3.7'), false);
  assert.equal(isValidVersion('1.3'), false);
  assert.equal(isValidVersion('1.3.7-beta'), false);
  assert.equal(isValidVersion(''), false);
  assert.equal(isValidVersion(null), false);
});

test('appVersion: compareVersions compara numericamente e trata segmento ausente como 0', () => {
  assert.equal(compareVersions('1.3.7', '1.3.7'), 0);
  assert.equal(compareVersions('1.3.7', '1.3.7.0'), 0);
  assert.equal(compareVersions('1.3.7.1', '1.3.7'), 1);
  assert.equal(compareVersions('1.3.7.1', '1.3.7.2'), -1);
  assert.equal(compareVersions('1.4.0', '1.3.7.9'), 1);
  assert.equal(compareVersions('1.3.10', '1.3.9'), 1);
  assert.equal(compareVersions('2.0.0', '1.99.99'), 1);
});

test('appVersion: isVersionSupported respeita o mínimo', () => {
  assert.equal(isVersionSupported('1.4.0', '1.3.7'), true);
  assert.equal(isVersionSupported('1.3.7.1', '1.3.7'), true);
  assert.equal(isVersionSupported('1.3.6.9', '1.3.7'), false);
  assert.equal(isVersionSupported('1.3.7', '1.4.0'), false);
  assert.equal(isVersionSupported('invalida', '1.3.7'), false);
});

test('appVersion: getVersionInfo lê variáveis e não deixa o mínimo passar da versão atual', () => {
  const info = getVersionInfo({
    APP_PRODUCT_VERSION: '1.4.0',
    APP_DISPLAY_VERSION: '1.4.0',
    APP_MIN_SUPPORTED: '9.9.9',
    APP_VERSION_ENFORCE: 'true',
    APP_VERSION_REQUIRE_HEADER: 'on',
  });

  assert.deepEqual(info, {
    productVersion: '1.4.0',
    latest: '1.4.0',
    minSupported: '1.4.0',
    mode: 'block',
    enforce: true,
    requireHeader: true,
  });
});

test('appVersion: getVersionInfo usa APP_VERSION como fallback e desliga enforcement por padrão', () => {
  const info = getVersionInfo({ APP_VERSION: '1.3.7', APP_BUILD_VERSION: '1.3.7.1' });

  assert.equal(info.productVersion, '1.3.7');
  assert.equal(info.latest, '1.3.7.1');
  assert.equal(info.minSupported, '1.3.7');
  assert.equal(info.mode, 'off');
  assert.equal(info.enforce, false);
  assert.equal(info.requireHeader, true);
});

test('appVersion: APP_VERSION_MODE controla off/log/block e APP_VERSION_ENFORCE=true força block', () => {
  const base = { APP_PRODUCT_VERSION: '1.4.1', APP_MIN_SUPPORTED: '1.4.0' };

  const log = getVersionInfo({ ...base, APP_VERSION_MODE: 'LOG' });
  assert.equal(log.mode, 'log');
  assert.equal(log.enforce, false);

  const block = getVersionInfo({ ...base, APP_VERSION_MODE: 'block' });
  assert.equal(block.mode, 'block');
  assert.equal(block.enforce, true);

  const off = getVersionInfo({ ...base, APP_VERSION_MODE: 'off' });
  assert.equal(off.mode, 'off');
  assert.equal(off.enforce, false);

  const invalido = getVersionInfo({ ...base, APP_VERSION_MODE: 'shadow' });
  assert.equal(invalido.mode, 'off');

  const legado = getVersionInfo({ ...base, APP_VERSION_MODE: 'log', APP_VERSION_ENFORCE: 'true' });
  assert.equal(legado.mode, 'block');
  assert.equal(legado.enforce, true);
});

test('appVersion: getVersionInfo aceita prefixo v e ignora valores inválidos', () => {
  const info = getVersionInfo({
    APP_PRODUCT_VERSION: 'v1.4.0',
    APP_DISPLAY_VERSION: 'invalida',
    APP_MIN_SUPPORTED: 'v1.3.7',
  });

  assert.equal(info.productVersion, '1.4.0');
  assert.equal(info.latest, '1.4.0');
  assert.equal(info.minSupported, '1.3.7');
});
