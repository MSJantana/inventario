#!/usr/bin/env node
/**
 * Retenção de tags versionadas no Docker Hub.
 *
 * Política do projeto: manter as 3 últimas versões publicadas para rollback.
 * Tags móveis (latest, stable, branch, commit, cache) NUNCA são removidas.
 *
 * Uso (dry-run é o padrão — nada é apagado):
 *   node scripts/dockerhub-retention.mjs
 *   node scripts/dockerhub-retention.mjs --keep 3
 *   node scripts/dockerhub-retention.mjs --apply
 *
 * Variáveis de ambiente para --apply:
 *   DOCKERHUB_USERNAME  usuário do Docker Hub
 *   DOCKERHUB_TOKEN     access token com permissão de leitura/escrita
 *
 * Opções:
 *   --namespace <ns>       namespace das imagens (default: msoftsantana)
 *   --repositories <lista> repositórios separados por vírgula
 *                          (default: inventario-frontend,inventario-backend)
 *   --keep <n>             quantas tags versionadas manter (default: 3)
 *   --protect <lista>      tags extras que nunca devem ser removidas
 *   --apply                executa a exclusão (sem isso, apenas simula)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_FILE = path.join(ROOT, 'version.json');
const VERSION_RE = /^\d+\.\d+\.\d+(?:\.\d+)?$/;
const HUB_API = 'https://hub.docker.com/v2';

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

const compareVersions = (a, b) => {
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

const readMinSupported = () => {
  try {
    return String(JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')).minSupported || '').trim();
  } catch {
    return '';
  }
};

const request = async (url, options = {}) => {
  const resp = await fetch(url, options);
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`HTTP ${resp.status} em ${url}${body ? `: ${body.slice(0, 300)}` : ''}`);
  }
  return resp;
};

const login = async () => {
  const username = process.env.DOCKERHUB_USERNAME;
  const password = process.env.DOCKERHUB_TOKEN || process.env.DOCKERHUB_PASSWORD;
  if (!username || !password) {
    throw new Error('Defina DOCKERHUB_USERNAME e DOCKERHUB_TOKEN para usar --apply.');
  }
  const resp = await request(`${HUB_API}/users/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await resp.json();
  if (!data?.token) throw new Error('Login no Docker Hub não retornou token.');
  return data.token;
};

const listTags = async (namespace, repository) => {
  const tags = [];
  let page = 1;
  let next = true;
  while (next) {
    const url = `${HUB_API}/repositories/${namespace}/${repository}/tags?page_size=100&page=${page}`;
    const resp = await request(url);
    const data = await resp.json();
    tags.push(...(data.results || []));
    next = Boolean(data.next);
    page += 1;
  }
  return tags;
};

const deleteTag = async (token, namespace, repository, tag) => {
  await request(
    `${HUB_API}/repositories/${namespace}/${repository}/tags/${encodeURIComponent(tag)}/`,
    { method: 'DELETE', headers: { Authorization: `JWT ${token}` } }
  );
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const namespace = String(args.namespace || 'msoftsantana');
  const repositories = String(
    args.repositories || 'inventario-frontend,inventario-backend'
  )
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);
  const keep = Number.parseInt(args.keep ?? '3', 10);
  if (!Number.isInteger(keep) || keep < 1) {
    throw new Error('--keep deve ser um inteiro >= 1.');
  }

  const minSupported = readMinSupported();
  const protect = new Set(
    String(args.protect || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
  );
  if (minSupported) protect.add(minSupported);

  const apply = Boolean(args.apply);
  const token = apply ? await login() : null;
  let removed = 0;
  let failed = 0;

  for (const repository of repositories) {
    console.log(`\n[${namespace}/${repository}]`);
    const tags = await listTags(namespace, repository);
    const versioned = tags
      .filter((t) => VERSION_RE.test(t.name))
      .sort((a, b) => compareVersions(b.name, a.name));

    const keepTags = versioned.slice(0, keep);
    const candidates = versioned
      .slice(keep)
      .filter((t) => !protect.has(t.name))
      .sort((a, b) => compareVersions(a.name, b.name));

    console.log(`  versões encontradas: ${versioned.map((t) => t.name).join(', ') || '(nenhuma)'}`);
    console.log(`  manter (${keepTags.length}): ${keepTags.map((t) => t.name).join(', ') || '(nenhuma)'}`);
    if (protect.size > 0) {
      console.log(`  protegidas: ${Array.from(protect).join(', ')}`);
    }
    console.log(`  remover (${candidates.length}): ${candidates.map((t) => t.name).join(', ') || '(nenhuma)'}`);

    for (const tag of candidates) {
      if (!apply) {
        console.log(`  [dry-run] removeria ${tag.name}`);
        continue;
      }
      try {
        await deleteTag(token, namespace, repository, tag.name);
        removed += 1;
        console.log(`  removida: ${tag.name}`);
      } catch (error) {
        failed += 1;
        console.error(`  falha ao remover ${tag.name}: ${error.message}`);
      }
    }
  }

  console.log(
    apply
      ? `\nConcluído: ${removed} tag(s) removida(s), ${failed} falha(s).`
      : '\nDry-run concluído. Use --apply para remover de verdade.'
  );
  if (failed > 0) process.exitCode = 1;
};

try {
  await main();
} catch (error) {
  console.error(`Erro: ${error.message}`);
  process.exitCode = 1;
}
