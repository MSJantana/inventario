# AGENTS.md — Sistema de Inventário de Equipamentos

Este arquivo fornece contexto, instruções e diretrizes para agentes de IA que trabalhem neste repositório. Leia antes de fazer alterações.

---

## 1. Visão geral do sistema

**Sistema de Inventário de Equipamentos** — controle de patrimônio de equipamentos (computadores, notebooks, impressoras, projetores, tablets, monitores, roteadores, switches, etc.) distribuídos por escolas.

- **Backend:** Node.js + Express (ES modules), Prisma ORM, MySQL 8. Porta `3002`. Versão `1.3.7` (unificada com o produto).
- **Frontend:** React + Vite, servido por nginx. Porta `80` (container) / `8080` (host). Versão `1.3.7` (exibição `1.3.7.1`).
- **Banco:** MySQL 8 via Docker (`docker-compose.yml`).
- **Orquestração:** `docker-compose.yml`, `docker-compose.portainer.yml`, `Jenkinsfile`.

---

## 2. Estrutura de diretórios

```
backend/
  src/
    controllers/   — lógica de requisição/resposta
    middlewares/   — auth, authorize, csrf, validacao, errorHandler, upload
    routes/        — rotas da API (/api/equipamentos, /api/usuarios, etc.)
    services/      — serviços de negócio e importação (WinAudit, ChromeOS)
    utils/         — utilitários (mac, schoolAccess, logger, emailService, compat)
    index.js       — entrada da aplicação Express
  prisma/
    schema.prisma  — modelo de dados do Prisma
    migrations/    — (ignorado no .gitignore)
  .env             — (ignorado, não commitar)
  .env-dev         — (ignorado, não commitar — foi removido do histórico)

frontend/
  src/
    components/, hooks/, lib/, pages/, services/, store/, types/, utils/
  nginx.conf       — reverse proxy e cabeçalhos estáticos
  vite.config.ts
```

---

## 3. Regras de segurança críticas (NÃO alterar sem revisão)

1. **Nunca commitar arquivos `.env`.** Segredos (`JWT_SECRET`, `CSRF_SECRET`, `DATABASE_URL`, senhas SMTP, etc.) devem ser injetados via variáveis de ambiente ou Docker secrets. O `.env-dev` já foi removido do histórico do Git.
2. **Rate limiting em rotas de autenticação.** `/api/usuarios/login` (máx. 10 tentativas/IP/min) e `/api/usuarios/recuperar-senha` (máx. 5 tentativas/IP/min) possuem proteção contra brute force via `express-rate-limit` (`backend/src/middlewares/rateLimiter.js`).
3. **CSRF token obrigatório** em métodos não-idempotentes (POST/PUT/PATCH/DELETE) em rotas autenticadas. Middleware: `backend/src/middlewares/csrf.js`.
4. **CORS restrito** a origens permitidas (`CORS_ALLOWED_ORIGINS`). Localhost/redes privadas são permitidas apenas em desenvolvimento.
5. **Senhas sempre hasheadas** com `bcryptjs` (fator 10). Nunca armazenar senha em texto claro.
6. **JWT expira em 1h** (`JWT_EXPIRES_IN`). Atualmente armazenado em `localStorage` no frontend (risco conhecido — migração para cookie `HttpOnly/Secure/SameSite` pendente).
7. **Logout com invalidação de JWT (operante).** O logout grava o `jti` na tabela `RevokedToken` (com `upsert`, idempotente) e popula o cache em memória. O middleware `auth.js` rejeita tokens revogados e, no cache miss, confirma na blocklist do banco; o resultado negativo fica em cache por `REVOKED_CHECK_TTL_MS` (padrão 30s), cobrindo múltiplas instâncias e reinícios. O frontend chama `services/auth.ts → logout()` ao sair.
8. **Recuperação de senha sem enumeração de e-mail.** A rota `/api/usuarios/recuperar-senha` retorna sempre a mesma mensagem genérica, independentemente de o e-mail existir ou não.
9. **Controle de acesso por RBAC** (`ADMIN`, `GESTOR`, `TECNICO`, `USUARIO`) + escopo multi-escola via `backend/src/utils/schoolAccess.js`.
10. **Erros não devem vazar stack traces em produção.** O `errorHandler.js` controla isso via variável `isDev` / `LOG_STACK`.

---

## 4. Comandos úteis

| Ação | Comando |
|------|---------|
| Instalar dependências (backend) | `cd backend && npm install` |
| Instalar dependências (frontend) | `cd frontend && npm install` |
| Rodar backend (dev) | `cd backend && npm run dev` |
| Rodar frontend (dev) | `cd frontend && npm run dev` |
| Build Docker | `docker-compose up --build` |
| Executar testes automatizados | `cd backend && npm test` |
| Verificar consistência de versão | `node scripts/release.mjs check` |
| Incrementar build/versão | `node scripts/release.mjs build` (ou `patch`, `minor`, `major`) |
| Criar tag de release | `node scripts/release.mjs tag` |
| Simular retenção de tags no Docker Hub | `node scripts/dockerhub-retention.mjs` |
| Aplicar retenção de tags no Docker Hub | `node scripts/dockerhub-retention.mjs --apply` |
| Verificar arquivos `.env` rastreados | `git ls-files | findstr /i ".env"` (Windows) ou `git ls-files \| grep -i .env` (Linux/Mac) |
| Ver status do git | `git status --short` |

---

## 4.1. Executar Testes Automatizados

O sistema utiliza o **Node.js test runner** nativo (`node --test`) para executar testes automatizados. Não há dependências adicionais de frameworks de teste (como Jest ou Vitest) instaladas.

### Como executar todos os testes

```bash
cd backend && npm test
```

O comando roda todos os arquivos que correspondem ao padrão `tests/**/*.test.js`.

### Estrutura de testes

```
backend/tests/
  contract/          — Testes de contrato da API (OpenAPI/Swagger)
  security/          — Testes de regressão XSS (WinAudit)
  unit/              — Testes unitários (validação de senha forte, email)
  integration/       — Testes de integração (rotas de usuários)
```

### Suítes de teste disponíveis

| Suíte | Arquivo | Descrição |
|-------|---------|-----------|
| Contrato da API | `tests/contract/api-contract.test.js` | Valida endpoints da API (health, login, csrf-token, usuários) |
| Regressão XSS WinAudit | `tests/security/winaudit-xss.test.js` | Valida que payloads XSS não vazam no parser de HTML WinAudit |
| Validação de Email | `tests/unit/email-validation.test.js` | 7 casos de teste para regex HTML5 WHATWG (sem ReDoS) |
| Validação de Senha | `tests/unit/password-validation.test.js` | Validação de senha forte (complexidade mínima) |
| Compatibilidade de versão (unitário) | `tests/unit/app-version.test.js` | Comparação de versões, `minSupported` e leitura de variáveis |
| Integração Usuários | `tests/integration/usuarios.test.js` | Testes de integração nas rotas de autenticação e usuários |
| Bloqueio por versão (integração) | `tests/integration/app-version.test.js` | `GET /api/version`, header `X-App-Version` e resposta `426` |

### Interpretando o resultado

- ✅ Todos os testes passaram: saída mostra `pass N` e `fail 0`
- ❌ Falha: saída mostra `fail N` com detalhes da asserção que falhou
- O comando retorna código de saída 0 em sucesso, 1 em falha

---

## 5. Variáveis de ambiente obrigatórias

Definir antes de rodar a aplicação:

- `DATABASE_URL` — conexão MySQL
- `JWT_SECRET` — segredo para assinar tokens JWT
- `CSRF_SECRET` — segredo para tokens CSRF
- `CORS_ALLOWED_ORIGINS` — origens permitidas (vírgula separada)
- `APP_PUBLIC_URL` — URL pública da aplicação (usada em e-mails de recuperação)
- `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` — SMTP
- `WINAUDIT_MAX_MB` — tamanho máximo de upload WinAudit (default 5)
- `PORT` — porta do backend (default 3002)
- `NODE_ENV` — `production` ou `development`

### 5.1. Compatibilidade de versão (opcional)

Estas variáveis controlam o bloqueio de clientes antigos (seção 11.3). Os valores de
produto/exibição são embutidos na imagem do backend via build args; o enforcement é
definido em tempo de execução:

- `APP_PRODUCT_VERSION` — versão SemVer do produto (ex.: `1.4.0`), embutida no build
- `APP_DISPLAY_VERSION` — versão exibida/tagueada (ex.: `1.4.0` ou `1.4.0.1`), embutida no build
- `APP_MIN_SUPPORTED` — versão mínima aceita (o build/compose propaga o valor de `version.json`; atualmente `1.4.0`)

> `APP_VERSION` (já usado pelo backend local) continua aceito como fallback de
> `APP_PRODUCT_VERSION`.

- `APP_VERSION_MODE` — `off` (default), `log` (shadow mode: não bloqueia, apenas registra `app_version_shadow`) ou `block` (retorna `426 Upgrade Required`)
- `APP_VERSION_ENFORCE` — `true` equivale a `block` (precedência sobre `APP_VERSION_MODE`, default `false`)
- `APP_VERSION_REQUIRE_HEADER` — `true` (default) para rejeitar requisições sem `X-App-Version` quando o enforcement está ligado; `false` permite clientes que não enviam o header

---

## 6. Pendências conhecidas (roadmap de segurança)

- [x] Remover `.env-dev` do histórico — **feito** (arquivo removido do índice e histórico reescrito)
- [x] Rotacionar segredos expostos anteriormente (JWT_SECRET, CSRF_SECRET, senhas de banco e SMTP)
- [x] Adicionar rate limiting em `/login` e `/recuperar-senha`
- [ ] Migrar JWT de `localStorage` para cookie `HttpOnly/Secure/SameSite` — **pendente** (frontend ainda usa `localStorage`; ver seção 10)
- [x] Adicionar cabeçalhos de segurança HTTP (HSTS, CSP, X-Frame-Options, nosniff)
- [x] Implementar logout / invalidação de JWT (blocklist RevokedToken) — **feito** (`auth.js` consulta a blocklist no cache miss; frontend chama o endpoint no `onLogout`)
- [x] Corrigir enumeração de e-mail em recuperação de senha (retornar mensagem genérica)
- [x] Implementar suíte de testes automatizados (unitários, integração e E2E)
- [x] Validar variáveis de ambiente obrigatórias na inicialização

---

## 7. Convenções de código

- **Backend:** ES modules (`import/export`), Express, Prisma. Middlewares em `backend/src/middlewares/`. Rotas em `backend/src/routes/`. Controllers em `backend/src/controllers/`.
- **Frontend:** TypeScript, React, Vite, Tailwind CSS.
- **Mensagens de commit:** em português (conforme histórico do repo), ex.: `feat: ...`, `fix: ...`, `refactor: ...`.

---

## 8. Como adicionar uma nova rota segura

1. Crie o controller em `backend/src/controllers/`.
2. Crie/adicione a rota em `backend/src/routes/<recurso>.js`.
3. Aplique middlewares na ordem: `auth` → `csrfProtect` (se não-idempotente) → `permitRoles(...)` → validação → controller.
4. Valide entrada com middlewares em `backend/src/middlewares/validacao.js` ou crie um novo.
5. Não exporte segredos nem logs de dados sensíveis (senhas, tokens, CPF/CNPJ).

---

Última atualização: 15 de dezembro de 2026.

---

## 9. Roadmap de melhorias futuras (para estudo)

Este roadmap reúne melhorias identificadas para o sistema, organizadas por fase e prioridade. Serve como base para planejamento de futuras atualizações.

### Fase 1 — Segurança Crítica

| # | Item | Problema | Impacto | Esforço |
|---|------|----------|---------|---------|
| 1.1 | Rotacionar segredos expostos | **Implementado** — JWT_SECRET, CSRF_SECRET, senhas de banco e SMTP rotacionados | Alto | Médio |
| 1.2 | Prevenir commit de `.env` | **Implementado** — `.gitignore` bloqueia arquivos `.env`, `.gitignore` no backend também | Alto | Baixo |
| 1.3 | Migrar JWT de `localStorage` para cookie `HttpOnly/Secure/SameSite` | **Pendente** — frontend ainda usa `localStorage` | Alto | Alto |
| 1.4 | Rate limiting em `/login` e `/recuperar-senha` | **Implementado** (express-rate-limit) | Médio | Baixo |

### Fase 2 — Segurança Alta

| # | Item | Problema | Impacto | Esforço |
|---|------|----------|---------|---------|
| 2.1 | Cabeçalhos de segurança HTTP | **Implementado** (HSTS, X-Frame-Options, CSP, nosniff, Referrer-Policy no nginx.conf) | Médio | Baixo |
| 2.2 | Logout invalida sessão em todos os dispositivos | **Parcial** — o token atual é revogado de fato (blocklist consultada no cache miss + cache negativo de 30s) e o frontend chama o endpoint ao sair. Outras sessões/dispositivos do mesmo usuário continuam válidos até expirar. | Médio | Médio |
| 2.3 | Enumeração de usuários em outros endpoints | Rotas de consulta confirmam existência sem rate limiting | Médio | Médio |
| 2.4 | Upload de arquivos HTML (WinAudit) | **Mitigado** — parser usa textContent (não innerHTML), remove tags perigosas, memoryStorage (não disco), React auto-escaping, CSP no nginx. Testes de regressão XSS em `backend/tests/security/winaudit-xss.test.js`. | Médio | Médio |

### Fase 3 — Segurança Média

| # | Item | Problema | Impacto | Esforço |
|---|------|----------|---------|---------|
| 3.1 | Logs de consultas Prisma em desenvolvimento | **Implementado** — logging de queries removido | Médio | Baixo |
| 3.2 | Healthcheck expõe informações internas | **Implementado** — resposta simplificada sem dbHost/dbIsDev | Baixo/Médio | Baixo |
| 3.3 | Política de senha forte | Sem exigência de complexidade | Médio | Médio |
| 3.4 | Upload de arquivos HTML (WinAudit) | **Mitigado** — mesmas proteções do item 2.4. Parser valida assinatura WinAudit, remove script/style/iframe/object/embed, extrai só textContent. | Médio | Médio |

### Fase 4 — DevOps e Infraestrutura

| # | Item | Problema | Impacto | Esforço |
|---|------|----------|---------|---------|
| 4.1 | Build do Docker quebrado no CI | **Implementado** — CI/CD com GitHub Actions para backup (docker-compose.backup.yml) | Alto | Baixo |
| 4.2 | Banco de dados exposto na rede | **Implementado** — porta 3306 não publicada no docker-compose.yml | Alto | Médio |
| 4.3 | Backup automático do banco | **Implementado** — container Debian no Portainer, mysqldump remoto, retenção 3 meses, **email via Gmail (msmtp) funcionando** | Alto | Médio |
| 4.4 | Validação de variáveis de ambiente | **Implementado** — validação obrigatória na inicialização em `src/index.js`. Falha rapidamente se alguma variável crítica (DATABASE_URL, JWT_SECRET, CSRF_SECRET, CORS_ALLOWED_ORIGINS, APP_PUBLIC_URL, EMAIL_*, WINAUDIT_MAX_MB, PORT, NODE_ENV) estiver faltando. | Médio | Baixo |

### Fase 5 — Qualidade de Código

| # | Item | Problema | Impacto | Esforço |
|---|------|----------|---------|---------|
| 5.1 | Duplicação de upload (WinAudit e ChromeOS) | Código repetido no `upload.js` | Médio | Médio |
| 5.2 | `auth.js` consulta banco em toda requisição | **Mitigado** — Implementado cache em memória (TTL 60s) para dados de usuário e tokens revogados, reduzindo drasticamente as consultas ao MySQL em rotas autenticadas. | Médio | Médio |
| 5.3 | Validação de e-mail regex simples | **Implementado** — regex HTML5 WHATWG substitui a antiga (`/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/`). Permite `+tag`, caracteres especiais, domínios com hífen interno, rejeita label vazia, TLD ausente, espaço sem aspas. Testes em `backend/tests/unit/email-validation.test.js` (7 casos). Sem ReDoS. | Baixo | Baixo |

### Fase 6 — Testes e Qualidade de Software

| # | Item | Problema | Impacto | Esforço |
|---|------|----------|---------|---------|
| 6.1 | Não há testes automatizados | **Implementado** — suíte de testes automatizados com Node.js test runner: testes unitários (validação de senha forte), testes de integração (rotas de usuários), testes de contrato (OpenAPI/Swagger) e testes de regressão XSS (WinAudit) em `backend/tests/` | Alto | Alto |
| 6.2 | Não há contrato de API | **Implementado** (OpenAPI/Swagger em `/api-docs` + testes de contrato em `backend/tests/contract/`) | Médio | Médio |
| 6.3 | Testes de regressão de segurança (XSS WinAudit) | **Implementado** — `backend/tests/security/winaudit-xss.test.js` valida que payloads XSS não vazam no parser | Médio | Baixo |

### Fase 7 — Monitoramento e Observabilidade

| # | Item | Problema | Impacto | Esforço |
|---|------|----------|---------|---------|
| 7.1 | Não há alertas de erro | Sem integração com Sentry ou similar | Médio | Médio |
| 7.2 | Não há métricas de uso | Sem rastreamento de endpoints ou tempo de resposta | Baixo | Médio |
| 7.3 | Logs não centralizados | Logs locais, sem correlação distribuída | Médio | Médio |

### Fase 8 — Experiência do Usuário (UX/UI)

| # | Item | Problema | Impacto | Esforço |
|---|------|----------|---------|---------|
| 8.1 | Não há "lembrar de mim" | JWT expira em 1h para todos | Baixo | Médio |
| 8.2 | Não há tela de perfil do usuário | Usuário não pode editar próprios dados | Médio | Médio |
| 8.3 | Confirmação de exclusão crítica | **Implementado** — exclusão exige digitar "CONFIRMAR" para prosseguir | Baixo | Baixo |

---

## 9. Backup do Banco de Dados — Configuração no Portainer

O backup do banco de dados roda em um container Docker dedicado (`backend/docker-compose.backup.yml`) que executa `mysqldump` remoto no banco `10.12.0.9`.

### Como Configurar no Portainer

As variáveis de ambiente devem ser injetadas diretamente na interface do Portainer, não via arquivo `.env`.

#### Variáveis de Ambiente Necessárias

| Variável | Exemplo | Descrição |
|----------|---------|-----------|
| `MYSQL_HOST` | `10.12.0.9` | Host do banco MySQL |
| `MYSQL_PORT` | `3306` | Porta do MySQL |
| `MYSQL_USER` | `inventario_app` | Usuário do banco |
| `MYSQL_PASSWORD` | `sua_senha` | Senha do banco |
| `MYSQL_DATABASE` | `inventario` | Nome do banco |
| `BACKUP_DIR` | `/backup/inventario` | Diretório dos backups locais |
| `BACKUP_RETENTION_MONTHS` | `3` | Meses de retenção dos backups |
| `SMTP_HOST` | `smtp.gmail.com` | Servidor SMTP |
| `SMTP_PORT` | `587` | Porta SMTP |
| `SMTP_USER` | `api.plenario@gmail.com` | Email remetente |
| `SMTP_PASSWORD` | `sua-senha-de-app-do-google` | Senha de app do Gmail (16 chars, entre aspas) — **nunca commitar o valor real** |
| `SMTP_FROM` | `api.plenario@gmail.com` | Email de origem |
| `SMTP_TO` | `api.plenario@gmail.com` | Email de destino dos alertas |
| `SMTP_TLS` | `true` | Usar TLS/STARTTLS (padrão: true) |

> **Importante:** O `docker-compose.backup.yml` usa interpolação `${VAR}` para as variáveis SMTP obrigatórias (`SMTP_USER`, `SMTP_PASSWORD`, `SMTP_TO` com `:?`). O deploy falha se faltar alguma. Defina todas na seção **Environment variables** da stack no Portainer.

> **Segurança:** nunca grave senhas, tokens ou chaves reais neste repositório — este arquivo é versionado. Use apenas placeholders (`sua-senha-de-app-do-google`) e mantenha o valor verdadeiro exclusivamente nas variáveis de ambiente do Portainer. Se um segredo for exposto em commit, **revogue-o imediatamente** (Gmail: https://myaccount.google.com/apppasswords), gere outro e atualize o ambiente; remover o texto do arquivo não invalida a credencial vazada.

### Passos para Deploy

1. No Portainer, vá em **Stacks** → **Add Stack** (ou selecione a stack existente `inventario-backup`)
2. Nomeie a stack como `inventario-backup`
3. Escolha o arquivo `docker-compose.backup.yml`
4. Adicione as variáveis de ambiente listadas acima na seção **Environment variables**
5. **Ao atualizar:** marque **Pull image** antes de deploy e **Recreate** para aplicar a nova imagem (`docker pull` sozinho não recria o container)

### Comandos Úteis

```bash
# Executar backup manualmente
docker exec inventario-backup /app/backup.sh

# Ver logs do backup
docker logs -f inventario-backup

# Ver log detalhado do msmtp
docker exec inventario-backup tail -f /var/log/backup/msmtp.log

# Ver configuração do msmtp (senha mascarada)
docker exec inventario-backup cat /etc/msmtprc

# Ver variáveis SMTP injetadas
docker exec inventario-backup env | grep SMTP

# Validar que o dump contém SQL real
docker exec inventario-backup sh -c 'zcat /backup/inventario/inventario-$(date +%F).sql.gz | head -40'

# Recriar container com imagem nova
docker-compose -f docker-compose.backup.yml pull
docker-compose -f docker-compose.backup.yml up -d --force-recreate

# Restaurar um backup (exemplo)
docker exec inventario-backup /app/restore.sh /backup/inventario/inventario-2026-11-25.sql.gz
```

### Troubleshooting

**Erro `535-5.7.8 Username and Password not accepted`:** O Gmail não aceita senha normal da conta. Gere uma **senha de app** (App Password) de 16 caracteres em https://myaccount.google.com/apppasswords (requer autenticação de dois fatores). Coloque a senha entre aspas.

**Erro `msmtp: /etc/msmtprc: line N: invalid argument ...` ou `unknown command ...` (código 78):** Erro de configuração do msmtp (o cliente nem conectou no SMTP). O `/etc/msmtprc` é gerado pelo `entrypoint.sh`; se persistir, o container está com imagem antiga — recrie com `pull` + `--force-recreate`. No msmtp, `tls` aceita apenas `on`/`off` (não existe `force`) e **não existe comando `debug`** no arquivo de configuração (use `logfile`; o `-d/--debug` da CLI imprime a senha em claro e não deve ser usado).

**O container continua com a imagem antiga:** `docker pull` sozinho não recria o container. No Portainer, use **Pull image + Recreate** ou rode `docker-compose pull && docker-compose up -d --force-recreate`.

### Exemplo de log de sucesso (email enviado)

**Console / `docker exec inventario-backup /app/backup.sh`:**
```text
[2026-11-30 19:24:28] [INFO] === INÍCIO DO ENVIO DE EMAIL ===
[2026-11-30 19:24:28] [INFO] Destinatário: api.plenario@gmail.com
[2026-11-30 19:24:28] [INFO] Remetente: api.plenario@gmail.com
[2026-11-30 19:24:28] [INFO] Servidor SMTP: smtp.gmail.com:587
[2026-11-30 19:24:28] [INFO] Usuário SMTP: api.plenario@gmail.com
[2026-11-30 19:24:28] [INFO] Email enviado com sucesso para api.plenario@gmail.com
```

**`/var/log/backup/msmtp.log`:**
```text
Nov 30 19:24:28 host=smtp.gmail.com tls=on auth=on user=api.plenario@gmail.com from=api.plenario@gmail.com recipients=api.plenario@gmail.com mailsize=1234 smtpstatus=250 smtpmsg='250 2.0.0 OK  1701385468 ...' exitcode=EX_OK
```

---

## 10. Correções propostas e status (análise de 09/12/2026)

> Esta seção registra o resultado da análise técnica do repositório e o andamento das correções. Atualize a coluna **Status** conforme cada item for concluído.

### 10.1. Incidente de segurança — senha SMTP exposta

- **O que ocorreu:** a senha de app do Gmail usada pelo backup foi commitada no `AGENTS.md` (commit `178ad08`).
- **Contenção aplicada em 09/12/2026:**
  - Valor real removido do `AGENTS.md` e substituído por `sua-senha-de-app-do-google`.
  - Histórico reescrito com `git filter-branch` (205 commits) e force-push para `main`; novo commit final `1fe307f`.
  - Refs locais de backup e checkpoints removidos; reflog expirado e `git gc --prune=now` executado.
  - Bundle temporário de backup excluído.
- **Pendências:**
  - [ ] Revogar a senha antiga em https://myaccount.google.com/apppasswords.
  - [ ] Gerar nova senha e atualizar `SMTP_PASSWORD` no Portainer e em `backend/.env` / `backend/.env-dev`.
  - [ ] Solicitar ao GitHub Support a purga do commit antigo `178ad08594a64cea8f6f12995841629a08774d83`, ainda acessível via API mesmo após o force-push (repositório público).
  - [ ] Re-clonar ou executar `git fetch origin && git reset --hard origin/main` em todos os clones.
- **Regra:** nunca commitar segredos reais; usar apenas placeholders e variáveis de ambiente no Portainer.

### 10.2. Backlog de correções confirmadas

| # | Severidade | Problema | Correção proposta | Status |
|---|------------|----------|-------------------|--------|
| 1 | Crítica | Senha SMTP real commitada no `AGENTS.md` | Remover do arquivo, reescrever histórico, revogar credencial e purgar no GitHub | Parcial — rotação e purga pendentes |
| 2 | Crítica | Logout não invalida JWT: `auth.js` só consulta `authCache.isRevoked()` (Set nunca populado) e o frontend não chama `services/auth.ts → logout()` | Popular o cache/consultar `RevokedToken` no `auth.js` e chamar o endpoint no `onLogout` do `App.tsx` | Implementado — token revogado no cache e no banco; frontend revoga ao sair. Demais sessões do usuário seguem válidas até expirar. |
| 3 | Crítica | `atualizarUsuario` aceita qualquer senha sem `isStrongPassword` | Aplicar a mesma política de senha forte da criação no update | Implementado (1.4.0.1) — `validarUsuarioAtualizacao` e controller exigem `isStrongPassword` quando a senha é informada |
| 4 | Alta | `classErrorApp` define `err.status`, mas `errorHandler` lê `err.statusCode`; erros 4xx viram 500 | Padronizar `err.statusCode` (ou ler ambos) no `errorHandler` | Implementado (1.4.0.1) — `classErrorApp` define `statusCode`/`status`; `resolveHttpError` aceita ambos |
| 5 | Alta | Edição de usuário sem senha falha: `PUT /api/usuarios/:id` usa `validarUsuario`, que exige `senha` | Criar validação específica de update com senha opcional | Implementado (1.4.0.1) — `PUT /:id` usa `validarUsuarioAtualizacao` |
| 6 | Alta | `PUT /api/configuracoes/chromebook-import` sem `csrfProtect` | Adicionar o middleware CSRF na rota | Implementado (1.4.0.1) |
| 7 | Alta | `POST /` e `PUT /:id` de movimentações sem `permitRoles` | Restringir criação/edição aos perfis operacionais e revisar escopo | Implementado (1.4.0.1) — `permitRoles` + matriz por tipo (`DOACAO` ADMIN; `EMPRESTIMO`/`TRANSFERENCIA` ADMIN/GESTOR; demais ADMIN/GESTOR/TECNICO; `USUARIO` bloqueado) |
| 8 | Alta | `authCache` não é invalidado em update/delete de usuário (dados obsoletos por até 60s) | Invalidar a entrada do usuário nas mutações ou remover o cache | Implementado (1.4.0.1) — invalidação em update/delete/escolas/redefinir senha, cache miss populado e dados sensíveis removidos do cache |
| 9 | Média | Qualquer usuário autenticado cria/edita/exclui no Centro de Mídia | Definir perfis mínimos (ex.: ADMIN/GESTOR para exclusão) | Implementado (1.4.0.1) — criar/editar ADMIN/GESTOR/TECNICO; excluir ADMIN/GESTOR; UI alinhada |
| 10 | Média | Código morto de edição por `USUARIO` em equipamentos; README diverge da rota | Decidir regra de negócio e alinhar rota + documentação | Pendente |
| 11 | Média | Documentação afirma JWT em cookie `HttpOnly`, mas o frontend usa `localStorage` | Migrar para cookie ou corrigir AGENTS.md/CHANGELOG | Pendente |
| 12 | Média | Dependências vulneráveis: `mysql2`, `nodemailer` (high); `jspdf`/`html2pdf.js` (critical) | Atualizar dependências e testar relatórios PDF | Pendente |
| 13 | Média | Política de senha e regex de e-mail divergem entre frontend e backend | Centralizar regras e alinhar validações | Parcial (1.4.1) — senha forte alinhada em `Usuarios.tsx`; regex de e-mail ainda diverge entre frontend e backend |
| 14 | Baixa | `criarTransferencia` lê `equipamentoAtual.escola?.nome` sem `include` | Incluir `escola` na consulta | Implementado (1.4.1) — equipamento buscado uma única vez com `include: { escola: { select: { nome: true } } }` e reutilizado para escola atual/origem |
| 15 | Baixa | Logout duplicado pode violar unique constraint do `RevokedToken` | Tratar `P2002` como sucesso idempotente | Implementado — `upsert` por `jti` torna o logout idempotente |
| 16 | Baixa | Artefatos de debug e scripts de migração inseguros versionados | Revisar, remover ou isolar do fluxo de build | Pendente |

### 10.3. Divergências de documentação a corrigir

- `AGENTS.md` e `CHANGELOG.md` afirmam JWT em cookie `HttpOnly/Secure/SameSite`, mas o frontend continua usando `localStorage` (`frontend/src/services/auth.ts`).
- O README afirma que usuários não-admin podem editar equipamentos, enquanto `routes/equipamentos.js` restringe o `PUT` a `ADMIN/GESTOR/TECNICO`.

---

## 11. Versionamento e releases

O projeto usa **SemVer + build**:

- `version.json` na raiz é a fonte única: `version` (SemVer), `build` (0–9) e `minSupported`.
- A versão exibida/tagueada é `version` + `.build` quando `build > 0` (ex.: `1.4.0.1`).
- `package.json` usa apenas SemVer (`1.4.0`); **nunca** `1.4.0.1`, que não é aceito pelo npm.
- Regras:
  - `.N` (build) = somente correções/segurança na mesma linha;
  - `patch` (`1.4.1`) = fechamento da linha com correções;
  - `minor` (`1.5.0`) = funcionalidades compatíveis;
  - `major` (`2.0.0`) = mudanças incompatíveis.
- O frontend recebe `VITE_APP_VERSION` (produto) e `VITE_APP_BUILD_VERSION` (exibida) no build.
- O backend recebe `APP_PRODUCT_VERSION`, `APP_DISPLAY_VERSION` e `APP_MIN_SUPPORTED` como build args (Docker/CI/Jenkins).
- O CI deriva a versão do `version.json`, valida a tag `vX.Y.Z[.N]` e publica cada imagem (frontend/backend) com as tags: versão exibida (`X.Y.Z.N` ou `X.Y.Z`), versão do produto (`X.Y.Z`, quando diferente da exibida), nome da branch, commit curto, `stable` (tags/release) e `latest` (somente na `main`).
- O Portainer deve fixar `IMAGE_TAG=1.4.1.1`; não usar `latest` em produção (seção 11.2).

### 11.1. Estado de produção (15/12/2026)

- Produção permanece em `1.3.7.1` até o deploy no Portainer. As versões `1.4.0`, `1.4.0.1`, `1.4.1` e `1.4.1.1` foram tagueadas e **publicadas no Docker Hub** em 15/12/2026 (runs 130–135 do workflow `Docker Publish`, todas com conclusão `success`; a `v1.4.1.1` foi republicada no run 139):
  - frontend em produção: bundle com `APP_VERSION=1.3.7` e `APP_BUILD_VERSION=1.3.7.1`;
  - `/api/health` respondendo `{"status":"ok","db":"ok"}`;
  - deploy previsto com `IMAGE_TAG=1.4.1.1`, `APP_MIN_SUPPORTED=1.4.0`, `APP_VERSION_MODE=log` e `APP_VERSION_ENFORCE=false`.
- Digests das imagens publicadas (rollback):
  - `v1.4.1.1` (alvo do deploy): frontend `sha256:7c10718e5b330c266632c154dc44ec751215d82274126a2cf720d5c344d29b83`, backend `sha256:7909a8277c54fbd767b28c93f0bb6323301412b6ca717be13336e211432fc30c`;
  - `v1.4.1`: frontend `sha256:82cee61005544c86a272ad62544c9dc940a60ecd260b4502a49861a3c614718a`, backend `sha256:96369297f8487d344ce0117ac51507ebe840b8228340811cd237566c99933707`;
  - `v1.4.0.1`: frontend `sha256:27416afe46af44f05ca105fcee2818aedfee4af9cc8eee3687bd0cbab71f32f0`, backend `sha256:9d791f56afc0c204b80e809f6cb0f4b97d48cdaa86637c8d00801c222fc0b21d`;
  - `v1.4.0`: frontend `sha256:0912c85044fabf62cb2cb874b2ae2d205fb573448d68dd25744cc2153e123549`, backend `sha256:5aa489845064a5adc3cc3d0428d87edc0e978c6252d8440bf996451d01b05244`.
- Aliases móveis: `1.4.0` aponta para o build `1.4.0.1`; `1.4.1` e `stable` apontam para o build `1.4.1.1`; `latest`/`main` acompanham o último push da `main` e têm digests próprios, diferentes dos builds das tags — nunca use esses aliases como baseline de rollback.
- Digests de rollback da produção atual (1.3.7.1):
  - frontend `1.3.7.1`: `sha256:0c10abfb3a84a81857930b2cce429c3ef83e0bc91c15d7dfa5df8f4e8c72501c`;
  - backend `1.3.7.1`: `sha256:49c73c0d9e77511f79292100bfbb7b4c7f4adaaf6fd3fb28e3f936119a043b24`;
  - baseline `1.3.7` (`ae573c1`/`1fe307f`): frontend `sha256:21a14e0963f6b02e58f5616fa834fd4793836cccceb8e88d2cf9d2021436b285`, backend `sha256:caa2a64f93e89737e48e80cb39e26c3caec5129a6ef552b5c39660b6ce366ae1`.
- `latest` NÃO é baseline: o build da `main` e o build da tag geram digests diferentes para o mesmo commit.

### 11.2. Política de tags e rollback

- Produção usa **somente tags imutáveis de versão** (`X.Y.Z` ou `X.Y.Z.N`).
- `docker-compose.portainer.yml` exige `IMAGE_TAG` (`${IMAGE_TAG:?erro}`) e falha a subida se a variável não for definida.
- `latest`, `stable`, branch e commit são tags de conveniência para desenvolvimento/CI; **nunca** use `latest` em produção.
- O push das tags `v1.4.0`, `v1.4.0.1`, `v1.4.1` e `v1.4.1.1` não disparou o workflow neste repositório; os builds foram executados via `workflow_dispatch` apontando para cada tag. Dispare as tags **em sequência**, nunca em paralelo: `stable` é sobrescrita pelo build de tag que terminar por último.
- Desde `a1d87cc`, somente builds de tag publicam as tags de versão (`X.Y.Z` e `X.Y.Z.N`); builds de branch/`main` publicam apenas branch, commit, `latest`/`main` (e `stable` em `release/*`), sem sobrescrever o alvo de produção.
- Retenção: manter as **3 últimas tags versionadas** de cada imagem (frontend e backend) para rollback.
- Limpeza (dry-run por padrão; nada é apagado sem `--apply`):

```bash
# Simula a limpeza, mantendo as 3 últimas versões
node scripts/dockerhub-retention.mjs

# Aplica (requer DOCKERHUB_USERNAME e DOCKERHUB_TOKEN)
node scripts/dockerhub-retention.mjs --apply
```

O script nunca remove `latest`, `stable`, tags de branch/commit, `cache` nem o valor atual de `minSupported`; só remove tags que casam com `X.Y.Z[.N]` e estão fora das N mais recentes.

> **Atenção antes do deploy:** com a produção ainda em `1.3.7.1`, o dry-run propõe remover `1.3.7` e `1.3.7.1` (produção/rollback). **Não use `--apply` antes de concluir o deploy da `1.4.1.1`**. Depois do deploy, preserve a tag de rollback imediata com `--protect 1.3.7.1` até existir uma versão de produção mais nova.

- Rollback:
  1. No Portainer, altere `IMAGE_TAG` para a tag anterior (ex.: `1.3.7.1`).
  2. Marque **Pull image + Recreate** (ou `docker-compose pull && up -d --force-recreate`).
  3. Valide `GET /api/health`, `GET /api/version` e o header `X-App-Version`.
  4. Registre o motivo e a tag usada no changelog/issue.

### 11.3. Compatibilidade de versão (`minSupported`)

Implementado na `1.4.0`; a partir da `1.4.1` (hotfix UI `1.4.1.1`) com shadow mode e `minSupported=1.4.0` no `version.json`, **desligado por padrão** (`APP_VERSION_MODE=off`):

- `GET /api/version` (público) retorna:

```json
{ "productVersion": "1.4.1", "latest": "1.4.1.1", "minSupported": "1.4.0", "enforce": false }
```

- O backend envia `X-App-Version` em todas as respostas da API.
- O frontend envia `X-App-Version` em todas as requisições, consulta `/api/version` ao carregar e exibe uma tela bloqueante de atualização quando `enforce=true` e a versão local é menor que `minSupported`.
- Modos (`APP_VERSION_MODE`):
  - `off` (default): não avalia nem bloqueia clientes;
  - `log` (shadow mode): não bloqueia; quando o cliente está abaixo do mínimo, falta o header ou o header é inválido, registra `app_version_shadow` via `req.log.warn` com `reason`, `path` (sem query string), `current`, `minSupported` e `ip`, sem tokens/dados pessoais, deduplicado por `(ip, current, path)` a cada 10 minutos;
  - `block`: requisições abaixo do mínimo recebem `426 Upgrade Required` com `code=APP_VERSION_UNSUPPORTED`, `current`, `minSupported` e `latest`; `GET /api/version` retorna `enforce=true`.
- `APP_VERSION_ENFORCE=true` tem precedência e equivale a `block` (compatibilidade com a `1.4.0`).
- `APP_VERSION_REQUIRE_HEADER=true` (default) também rejeita requisições sem o header quando o enforcement está ligado; `false` libera clientes não identificados (no modo `log`, clientes sem header não geram evento).
- Rotas liberadas do bloqueio: `/api/version`, `/api/health`, `/api/csrf-token`, `/api/usuarios/login`, `/api/usuarios/recuperar-senha`, `/api/usuarios/redefinir-senha` (alias legado `/api/usuarios/reset-password` também liberado) e `/api/usuarios/logout`.
- O header é controlado pelo cliente: isso é compatibilidade/UX, **não** é controle de segurança.

Ativação segura:

1. Publique a `1.4.1.1` com `APP_VERSION_MODE=off` (default) e `APP_VERSION_ENFORCE=false`, mantendo `APP_MIN_SUPPORTED=1.4.0`.
2. Ative o shadow mode no Portainer: `APP_VERSION_MODE=log` (com `APP_VERSION_ENFORCE=false`) e recrie o backend.
3. Observe os logs `app_version_shadow` por 7–14 dias para confirmar a ausência de clientes antigos.
4. Troque para `APP_VERSION_MODE=block` e recrie o backend (ou use `APP_VERSION_ENFORCE=true`, equivalente).
5. Para desligar emergencialmente, volte `APP_VERSION_MODE=off` e `APP_VERSION_ENFORCE=false` e recrie o backend.

### Fluxo de release

```bash
node scripts/release.mjs build        # 1.4.0 -> 1.4.0.1
# editar CHANGELOG.md
node scripts/release.mjs check        # valida package.json, locks, settings, README, changelog
git add -A && git commit -m "chore(release): 1.4.0.1"
node scripts/release.mjs tag          # cria v1.4.0.1
git push origin main --tags           # publica commit e tag
```

Para uma nova linha: `patch`, `minor` ou `major` (zera o build). O comando `set` permite definir versão/build explicitamente:

```bash
node scripts/release.mjs set --version 1.4.0 --build 1 --min-supported 1.3.7
```

---

Última atualização: 15 de dezembro de 2026.