# Changelog — Sistema de Inventário de Equipamentos

Todas as mudanças notáveis serão documentadas neste arquivo.

O formato segue o padrão [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adota o [Versionamento Semântico](https://semver.org/lang/pt-BR/) (SemVer).

## [1.4.1.1] — 2026-12-15

### Corrigido
- Tela "Veja o que foi atualizado" (`WhatsNewModal`) agora limita a altura à viewport (`max-h-[85dvh]`), mantém cabeçalho e rodapé fixos e usa rolagem vertical interna com barra lateral visível, evitando que o conteúdo estoure a tela
- Conteúdo das novidades agrupado por categoria, com botão X, fechamento por Esc/backdrop, bloqueio da rolagem de fundo e foco inicial/restaurado acessível
- Versão exibida e controle de novidades (`lastSeenVersion`) passam a usar a versão de build exibida (`APP_BUILD_VERSION`)

## [1.4.1] — 2026-12-15

### Adicionado
- Modo shadow de compatibilidade (`APP_VERSION_MODE=off|log|block`): em `log`, clientes antigos não são bloqueados, mas a incompatibilidade é registrada no evento estruturado `app_version_shadow` (`reason`, `path` sem query string, `current`, `minSupported`, `ip`), com deduplicação por `(ip, current, path)` a cada 10 minutos
- `APP_VERSION_MODE` no `docker-compose.portainer.yml` (default `off`)
- `minSupported` atualizado para `1.4.0` no `version.json` (enforcement permanece desligado por padrão)

### Alterado
- `APP_VERSION_ENFORCE=true` continua tendo precedência e equivalendo ao modo `block`; `GET /api/version` retorna `enforce=true` somente em `block`
- Formulário de usuários (`Usuarios.tsx`) alinhado à política de senha forte do backend (mínimo 8 caracteres, maiúscula, minúscula, número e caractere especial), mantendo a senha opcional na edição
- Documentação de compatibilidade de versão e status do backlog atualizados

### Corrigido
- `criarTransferencia` busca o equipamento uma única vez com `include: { escola: { select: { nome: true } } }`, reutilizando-o para a escola atual/origem e removendo a segunda consulta

## [1.4.0.1] — 2026-12-15

### Segurança
- `PUT /api/usuarios/:id` passou a usar validação própria (`validarUsuarioAtualizacao`): senha opcional na edição e obrigatoriamente forte (`isStrongPassword`) quando informada
- `PUT /api/configuracoes/chromebook-import` agora exige CSRF (`csrfProtect`)
- `POST /api/movimentacoes` e `PUT /api/movimentacoes/:id` restritos a `ADMIN`/`GESTOR`/`TECNICO`, com matriz por tipo de movimentação: `DOACAO` apenas `ADMIN`; `EMPRESTIMO`/`TRANSFERENCIA` apenas `ADMIN`/`GESTOR`; `USUARIO` não cria nem edita movimentações
- Centro de Mídia com RBAC: criar/editar para `ADMIN`/`GESTOR`/`TECNICO`; excluir apenas para `ADMIN`/`GESTOR`
- Cache de autenticação invalidado em atualização, exclusão, alteração de escolas e redefinição de senha; cache populado no cache miss do `auth.js` e sem hash de senha/tokens de recuperação
- Rotas liberadas do bloqueio de versão incluem `/api/usuarios/redefinir-senha`

### Corrigido
- `classErrorApp` agora define `statusCode` além de `status`, e o `errorHandler` aceita ambos (erros de negócio 4xx deixam de virar 500)

## [1.4.0] — 2026-12-14

### Adicionado
- Compatibilidade de versão: `GET /api/version` público retorna `productVersion`, `latest`, `minSupported` e `enforce`
- Header `X-App-Version` em todas as respostas da API e envio do header pelo frontend em cada requisição
- Bloqueio opcional de clientes antigos com `426 Upgrade Required` (`APP_VERSION_ENFORCE=true`), mantendo login, recuperação de senha, healthcheck e logout acessíveis
- Tela bloqueante de atualização no frontend, com versão atual, versão mínima e botão de recarregar
- Política de tags imutáveis: `IMAGE_TAG` obrigatório no Portainer e `latest` proibido em produção
- Script `scripts/dockerhub-retention.mjs` para manter as 3 últimas tags versionadas (dry-run por padrão)

### Alterado
- Imagens do backend passam a embutir `APP_PRODUCT_VERSION`, `APP_DISPLAY_VERSION` e `APP_MIN_SUPPORTED` via build args no Docker/CI/Jenkins
- `docker-compose.portainer.yml` falha na subida se `IMAGE_TAG` não for definido explicitamente

## [1.3.7.1] — 2026-12-09

### Adicionado
- Versionamento SemVer + build (`1.3.7.1`) com fonte única em `version.json`
- Script `scripts/release.mjs` para incrementar, validar e taguear versões (`build`, `patch`, `minor`, `major`, `tag`)
- Exibição da versão de build no cabeçalho e no manual do sistema
- CI/CD: imagens publicadas com tags imutáveis (`1.3.7.1`, `1.3.7`) e labels OCI de versão/revisão

### Segurança
- Logout agora revoga o JWT de fato: `auth.js` consulta a blocklist `RevokedToken` no cache miss (cache negativo de 30s), o cache em memória é populado e o frontend chama o endpoint ao sair
- Logout idempotente (`upsert` por `jti`), sem erro em chamadas repetidas

### Corrigido
- `apiBaseUrl` preservado ao limpar a sessão (configuração não é dado de sessão)

## [1.3.7] — 2026-12-09

### Adicionado
- Tela de perfil do usuário (Item 8.2 do roadmap)
- JWT em `localStorage` (migração para cookie `HttpOnly/Secure/SameSite` pendente — Item 1.3 do roadmap)
- Política de senha forte completa (Item 3.3 do roadmap)
- Testes automatizados expandidos (Item 6.1 do roadmap)
- Backup semanal (domingo às 02:00)

### Corrigido
- Envio de e-mail de backup agendado
- Destino da transferência entre escolas não era salvo
- Erro de build CI/CD no frontend (TypeScript)
- Validação de variáveis de ambiente obrigatórias na inicialização

## [1.3.6] — 2026-11-27

### Corrigido
- Rotacionar segredos expostos (JWT_SECRET, CSRF_SECRET, senhas)
- Rate limiting em `/login` e `/recuperar-senha`
- Logout com invalidação de JWT (blocklist RevokedToken)
- Correção de enumeração de e-mail em recuperação de senha
- Cabeçalhos de segurança HTTP (HSTS, CSP, X-Frame-Options, nosniff)
- Mitigação XSS em uploads WinAudit
- Validação de email com regex HTML5 WHATWG
- Cache em memória para reduzir consultas MySQL
- Correção do envio de e-mail agendado (cron)
