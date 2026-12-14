#!/usr/bin/env node
/**
 * Gerenciador de versão do produto (SemVer + build).
 *
 * Conceito:
 * - `version` segue SemVer (MAJOR.MINOR.PATCH) e é o valor aceito pelo npm.
 * - `build` é o número de atualização da linha (0 = versão base).
 * - A versão exibida/tagueada é `version` + `.build` quando build > 0.
 *
 * Exemplos:
 *   node scripts/release.mjs current
 *   node scripts/release.mjs check --tag v1.3.7.1
 *   node scripts/release.mjs set --version 1.3.7 --build 1 --min-supported 1.3.7
 *   node scripts/release.mjs build        # 1.3.7.1 -> 1.3.7.2
 *   node scripts/release.mjs patch        # 1.3.7.2 -> 1.3.8
 *   node scripts/release.mjs minor        # 1.3.8   -> 1.4.0
 *   node scripts/release.mjs major        # 1.4.0   -> 2.0.0
 *   node scripts/release.mjs tag          # cria a tag v<versão exibida>
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_FILE = path.join(ROOT, 'version.json');
const FRONTEND_PACKAGE = path.join(ROOT, 'frontend', 'package.json');
const FRONTEND_LOCK = path.join(ROOT, 'frontend', 'package-lock.json');
const BACKEND_PACKAGE = path.join(ROOT, 'backend', 'package.json');
const BACKEND_LOCK = path.join(ROOT, 'backend', 'package-lock.json');
const SETTINGS_FILE = path.join(ROOT, 'frontend', 'src', 'services', 'settings.ts');
const README_FILE = path.join(ROOT, 'README.md');
const CHANGELOG_FILE = path.join(ROOT, 'CHANGELOG.md');
const COMPOSE_FILE = path.join(ROOT, 'docker-compose.yml');
const COMPOSE_PORTAINER_FILE = path.join(ROOT, 'docker-compose.portainer.yml');

const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const DISPLAY_RE = /^\d+\.\d+\.\d+(?:\.\d+)?$/;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, data) => fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);

export const displayVersion = ({ version, build }) =>
  Number(build) > 0 ? `${version}.${build}` : version;

export const compareVersions = (a, b) => {
  const pa = String(a).split('.').map((n) => Number.parseInt(n, 10));
  const pb = String(b).split('.').map((n) => Number.parseInt(n, 10));
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = Number.isFinite(pa[i]) ? pa[i] : 0;
    const vb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
};

export const readVersion = () => {
  const data = readJson(VERSION_FILE);
  return {
    version: String(data.version || '').trim(),
    build: Number.parseInt(data.build, 10),
    minSupported: String(data.minSupported || '').trim(),
  };
};

const validateVersion = ({ version, build, minSupported }) => {
  const errors = [];
  if (!SEMVER_RE.test(version)) errors.push(`version inválida: "${version}" (esperado MAJOR.MINOR.PATCH)`);
  if (!Number.isInteger(build) || build < 0) errors.push(`build inválido: "${build}" (esperado inteiro >= 0)`);
  if (Number.isInteger(build) && build > 9) {
    errors.push(`build ${build} excede o limite de 9; feche a linha com "patch" e reinicie em 0`);
  }
  if (!DISPLAY_RE.test(minSupported)) {
    errors.push(`minSupported inválido: "${minSupported}" (esperado X.Y.Z ou X.Y.Z.N)`);
  } else if (compareVersions(minSupported, displayVersion({ version, build })) > 0) {
    errors.push(`minSupported (${minSupported}) não pode ser maior que a versão atual (${displayVersion({ version, build })})`);
  }
  if (errors.length > 0) {
    throw new Error(`version.json inválido:\n- ${errors.join('\n- ')}`);
  }
};

const updatePackage = (file, version) => {
  if (!fs.existsSync(file)) return false;
  const data = readJson(file);
  data.version = version;
  writeJson(file, data);
  return true;
};

const updateLockfile = (file, version) => {
  if (!fs.existsSync(file)) return false;
  const data = readJson(file);
  data.version = version;
  if (data.packages?.['']) data.packages[''].version = version;
  writeJson(file, data);
  return true;
};

const updateSettings = (version, display) => {
  let source = fs.readFileSync(SETTINGS_FILE, 'utf8');
  source = source.replace(
    /(export const APP_VERSION = \(import\.meta\.env\.VITE_APP_VERSION as string\) \|\| ')[^']*(';)/,
    `$1${version}$2`
  );
  source = source.replace(
    /(export const APP_BUILD_VERSION = \(import\.meta\.env\.VITE_APP_BUILD_VERSION as string\) \|\| ')[^']*(';)/,
    `$1${display}$2`
  );
  if (!source.includes('APP_BUILD_VERSION')) {
    source = source.replace(
      /(export const APP_VERSION = .*;)/,
      `$1\nexport const APP_BUILD_VERSION = (import.meta.env.VITE_APP_BUILD_VERSION as string) || '${display}';`
    );
  }
  fs.writeFileSync(SETTINGS_FILE, source);
};

const updateReadmeVersion = (display) => {
  if (!fs.existsSync(README_FILE)) return false;
  const source = fs.readFileSync(README_FILE, 'utf8');
  if (!/^# Versão .+$/m.test(source)) return false;
  fs.writeFileSync(README_FILE, source.replace(/^# Versão .+$/m, `# Versão ${display}`));
  return true;
};

const updateComposeDefaults = (version, display, minSupported) => {
  const updateFile = (file, update) => {
    if (!fs.existsSync(file)) return false;
    const source = fs.readFileSync(file, 'utf8');
    const next = update(source);
    fs.writeFileSync(file, next);
    return true;
  };

  updateFile(COMPOSE_FILE, (source) => {
    let next = source;
    next = next.replace(
      /APP_PRODUCT_VERSION: \$\{APP_PRODUCT_VERSION:-[^}]*\}/,
      `APP_PRODUCT_VERSION: \${APP_PRODUCT_VERSION:-${version}}`
    );
    next = next.replace(
      /APP_DISPLAY_VERSION: \$\{APP_DISPLAY_VERSION:-[^}]*\}/,
      `APP_DISPLAY_VERSION: \${APP_DISPLAY_VERSION:-${display}}`
    );
    next = next.replace(
      /APP_MIN_SUPPORTED: \$\{APP_MIN_SUPPORTED:-[^}]*\}/,
      `APP_MIN_SUPPORTED: \${APP_MIN_SUPPORTED:-${minSupported}}`
    );
    next = next.replace(
      /VITE_APP_VERSION: \$\{APP_VERSION:-[^}]*\}/,
      `VITE_APP_VERSION: \${APP_VERSION:-${version}}`
    );
    next = next.replace(
      /VITE_APP_BUILD_VERSION: \$\{APP_BUILD_VERSION:-[^}]*\}/,
      `VITE_APP_BUILD_VERSION: \${APP_BUILD_VERSION:-${display}}`
    );
    return next;
  });

  updateFile(COMPOSE_PORTAINER_FILE, (source) =>
    source.replace(
      /APP_MIN_SUPPORTED: \$\{APP_MIN_SUPPORTED:-[^}]*\}/,
      `APP_MIN_SUPPORTED: \${APP_MIN_SUPPORTED:-${minSupported}}`
    )
  );

  return true;
};

export const applyVersion = ({ version, build, minSupported }) => {
  validateVersion({ version, build, minSupported });
  const display = displayVersion({ version, build });

  writeJson(VERSION_FILE, { version, build, minSupported });
  updatePackage(FRONTEND_PACKAGE, version);
  updatePackage(BACKEND_PACKAGE, version);
  updateLockfile(FRONTEND_LOCK, version);
  updateLockfile(BACKEND_LOCK, version);
  updateSettings(version, display);
  updateReadmeVersion(display);
  updateComposeDefaults(version, display, minSupported);

  return { version, build, minSupported, display };
};

export const checkConsistency = ({ tag } = {}) => {
  const data = readVersion();
  validateVersion(data);
  const display = displayVersion(data);
  const errors = [];

  const checkPackage = (file, label) => {
    if (!fs.existsSync(file)) return;
    const pkg = readJson(file);
    if (pkg.version !== data.version) {
      errors.push(`${label}: version "${pkg.version}" != "${data.version}"`);
    }
  };
  const checkLock = (file, label) => {
    if (!fs.existsSync(file)) return;
    const lock = readJson(file);
    if (lock.version !== data.version) {
      errors.push(`${label}: version "${lock.version}" != "${data.version}"`);
    }
    if (lock.packages?.[''] && lock.packages[''].version !== data.version) {
      errors.push(`${label}: packages[""].version "${lock.packages[''].version}" != "${data.version}"`);
    }
  };

  checkPackage(FRONTEND_PACKAGE, 'frontend/package.json');
  checkPackage(BACKEND_PACKAGE, 'backend/package.json');
  checkLock(FRONTEND_LOCK, 'frontend/package-lock.json');
  checkLock(BACKEND_LOCK, 'backend/package-lock.json');

  const settings = fs.readFileSync(SETTINGS_FILE, 'utf8');
  if (!settings.includes(`|| '${data.version}'`)) {
    errors.push(`settings.ts: fallback de APP_VERSION diferente de "${data.version}"`);
  }
  if (!settings.includes(`|| '${display}'`)) {
    errors.push(`settings.ts: fallback de APP_BUILD_VERSION diferente de "${display}"`);
  }

  const readme = fs.readFileSync(README_FILE, 'utf8');
  if (!new RegExp(`^# Versão ${display.replaceAll('.', '\\.')}$`, 'm').test(readme)) {
    errors.push(`README.md: seção "# Versão ${display}" não encontrada no topo`);
  }

  const changelog = fs.readFileSync(CHANGELOG_FILE, 'utf8');
  if (!changelog.includes(`## [${display}]`)) {
    errors.push(`CHANGELOG.md: entrada "## [${display}]" não encontrada`);
  }

  if (fs.existsSync(COMPOSE_FILE)) {
    const compose = fs.readFileSync(COMPOSE_FILE, 'utf8');
    if (!compose.includes(`APP_PRODUCT_VERSION: \${APP_PRODUCT_VERSION:-${data.version}}`)) {
      errors.push(`docker-compose.yml: default de APP_PRODUCT_VERSION diferente de "${data.version}"`);
    }
    if (!compose.includes(`APP_DISPLAY_VERSION: \${APP_DISPLAY_VERSION:-${display}}`)) {
      errors.push(`docker-compose.yml: default de APP_DISPLAY_VERSION diferente de "${display}"`);
    }
    if (!compose.includes(`VITE_APP_VERSION: \${APP_VERSION:-${data.version}}`)) {
      errors.push(`docker-compose.yml: default de VITE_APP_VERSION diferente de "${data.version}"`);
    }
    if (!compose.includes(`VITE_APP_BUILD_VERSION: \${APP_BUILD_VERSION:-${display}}`)) {
      errors.push(`docker-compose.yml: default de VITE_APP_BUILD_VERSION diferente de "${display}"`);
    }
    if (!compose.includes(`APP_MIN_SUPPORTED: \${APP_MIN_SUPPORTED:-${data.minSupported}}`)) {
      errors.push(`docker-compose.yml: default de APP_MIN_SUPPORTED diferente de "${data.minSupported}"`);
    }
  }

  if (fs.existsSync(COMPOSE_PORTAINER_FILE)) {
    const compose = fs.readFileSync(COMPOSE_PORTAINER_FILE, 'utf8');
    if (!compose.includes(`APP_MIN_SUPPORTED: \${APP_MIN_SUPPORTED:-${data.minSupported}}`)) {
      errors.push(`docker-compose.portainer.yml: default de APP_MIN_SUPPORTED diferente de "${data.minSupported}"`);
    }
  }

  if (tag) {
    const normalized = String(tag).replace(/^v/, '');
    if (normalized !== display) {
      errors.push(`tag "${tag}" não corresponde à versão exibida "${display}"`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Inconsistências de versão:\n- ${errors.join('\n- ')}`);
  }
  return { ...data, display };
};

const bump = (part) => {
  const current = readVersion();
  const nums = current.version.split('.').map((n) => Number.parseInt(n, 10));
  if (part === 'major') {
    nums[0] += 1;
    nums[1] = 0;
    nums[2] = 0;
  } else if (part === 'minor') {
    nums[1] += 1;
    nums[2] = 0;
  } else if (part === 'patch') {
    nums[2] += 1;
  }
  return { ...current, version: nums.join('.'), build: 0 };
};

const parseArgs = (argv) => {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = true;
      }
    } else {
      args._.push(arg);
    }
  }
  return args;
};

const printCurrent = () => {
  const data = checkConsistency();
  console.log(JSON.stringify(data, null, 2));
};

const main = () => {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0] || 'current';
  const tag = typeof args.tag === 'string' ? args.tag : undefined;

  if (command === 'current') {
    printCurrent();
    return;
  }

  if (command === 'check') {
    const data = checkConsistency({ tag });
    console.log(`Versão OK: ${data.display} (minSupported: ${data.minSupported})`);
    return;
  }

  if (command === 'set') {
    const current = readVersion();
    const next = {
      version: args.version ? String(args.version) : current.version,
      build: args.build !== undefined ? Number.parseInt(args.build, 10) : current.build,
      minSupported: args['min-supported'] ? String(args['min-supported']) : current.minSupported,
    };
    const applied = applyVersion(next);
    console.log(`version.json atualizado para ${applied.display}.`);
    console.log('Atualize o CHANGELOG.md e rode: node scripts/release.mjs check');
    return;
  }

  if (command === 'build') {
    const current = readVersion();
    const applied = applyVersion({ ...current, build: current.build + 1 });
    console.log(`Build incrementado para ${applied.display}.`);
    console.log('Atualize o CHANGELOG.md e rode: node scripts/release.mjs check');
    return;
  }

  if (command === 'patch' || command === 'minor' || command === 'major') {
    const applied = applyVersion(bump(command));
    console.log(`Versão atualizada para ${applied.display}.`);
    console.log('Atualize o CHANGELOG.md e rode: node scripts/release.mjs check');
    return;
  }

  if (command === 'tag') {
    const data = checkConsistency();
    const tagName = `v${data.display}`;
    const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim();
    if (dirty) {
      throw new Error('Árvore de trabalho suja. Faça commit antes de criar a tag.');
    }
    execFileSync('git', ['tag', '-a', tagName, '-m', `Release ${data.display}`], { cwd: ROOT, stdio: 'inherit' });
    console.log(`Tag ${tagName} criada. Para publicar: git push origin ${tagName}`);
    return;
  }

  throw new Error(`Comando desconhecido: ${command}`);
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    main();
  } catch (error) {
    console.error(`Erro: ${error.message}`);
    process.exitCode = 1;
  }
}
