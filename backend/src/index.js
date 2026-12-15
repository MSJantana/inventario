import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Configuração do caminho para ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuração - deve ser a primeira coisa
const defaultEnvPath = path.resolve(__dirname, '../.env');
const devEnvPath = path.resolve(__dirname, '../.env-dev');
const isDevelopmentMode =
  process.env.NODE_ENV === 'development' ||
  process.env.npm_lifecycle_event === 'dev';

dotenv.config({ path: defaultEnvPath });

if (isDevelopmentMode) {
  dotenv.config({ path: devEnvPath, override: true });
}

// Validação de Variáveis de Ambiente Obrigatórias (Item 4.4)
// Falha rapidamente na inicialização se alguma variável crítica estiver faltando,
// evitando que o serviço suba com configuração incompleta.
const requiredEnvVars = [
  'DATABASE_URL',
  'JWT_SECRET',
  'CSRF_SECRET',
  'APP_PUBLIC_URL',
  'EMAIL_HOST',
  'EMAIL_PORT',
  'EMAIL_USER',
  'EMAIL_PASSWORD',
  'EMAIL_FROM',
];

const missingEnvVars = requiredEnvVars.filter((v) => !process.env[v]);

if (missingEnvVars.length > 0) {
  throw new Error(
    `Variáveis de ambiente obrigatórias não configuradas: ${missingEnvVars.join(
      ', ',
    )}. Consulte a seção "Variáveis de ambiente obrigatórias" no AGENTS.md.`
  );
}

import express from 'express';
import cors from 'cors';
import { PrismaClient } from '@prisma/client';
import pinoHttp from 'pino-http';
import { logger } from './utils/logger.js';
import crypto from 'node:crypto';
import auth from './middlewares/auth.js';
import { issueCsrfToken } from './middlewares/csrf.js';
import { appVersionGuard } from './middlewares/appVersion.js';
import { getVersionInfo } from './utils/appVersion.js';

// Importando rotas
import equipamentosRoutes from './routes/equipamentos.js';
import usuariosRoutes from './routes/usuarios.js';
import movimentacoesRoutes from './routes/movimentacoes.js';
import escolasRoutes from './routes/escolas.js';
import relatoriosRoutes from './routes/relatorios.js';
import centroMidiaRoutes from './routes/centroMidia.js';
import configuracoesRoutes from './routes/configuracoes.js';
import errorHandler from './middlewares/errorHandler.js';
import { setupSwagger } from './openapi/swagger-ui.js';
const app = express();
app.disable('x-powered-by');
// Em produção, confia somente no proxy reverso imediato (nginx).
// Em desenvolvimento, não confia em X-Forwarded-For enviado pelo cliente.
app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false);
const prisma = new PrismaClient({
  log: process.env.NODE_ENV !== 'production'
    ? ['query', 'warn']
    : ['warn']
});

const isDevRuntime = () =>
  process.env.NODE_ENV !== 'production' ||
  process.env.npm_lifecycle_event === 'dev';

const isLocalOrPrivateOrigin = (origin) => {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local')
    );
  } catch {
    return false;
  }
};

const getAllowedCorsOrigins = () => {
  const configuredOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const extraOrigins = (process.env.CORS_EXTRA_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const fromEnv = Array.from(new Set([...configuredOrigins, ...extraOrigins]));
  if (fromEnv.length > 0 && !isDevRuntime()) {
    return fromEnv;
  }

  const devDefaults = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
    'http://localhost:4173',
    'http://127.0.0.1:4173',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'http://localhost:8081',
    'http://127.0.0.1:8081',
  ];

  return Array.from(new Set([...fromEnv, ...devDefaults]));
};

const allowedCorsOrigins = new Set(getAllowedCorsOrigins());
const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedCorsOrigins.has(origin)) {
      callback(null, true);
      return;
    }

    if (isLocalOrPrivateOrigin(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error('CORS origin not allowed: ' + origin));
  },
};

const generateRequestId = () => {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return (
    hex.slice(0, 8) + '-' +
    hex.slice(8, 12) + '-' +
    hex.slice(12, 16) + '-' +
    hex.slice(16, 20) + '-' +
    hex.slice(20, 32)
  );
};

const REQUEST_LIMIT_BYTES = 50 * 1024 * 1024;

const jsonBodyParser = express.json({ limit: REQUEST_LIMIT_BYTES });
const urlencodedBodyParser = express.urlencoded({ extended: true, limit: REQUEST_LIMIT_BYTES });

const conditionalBodyParser = (req, res, next) => {
  const ct = typeof req.headers['content-type'] === 'string' ? req.headers['content-type'].toLowerCase() : '';
  if (ct.includes('multipart/form-data')) {
    return next();
  }
  if (ct.includes('application/json') || !ct) {
    return jsonBodyParser(req, res, next);
  }
  if (ct.includes('application/x-www-form-urlencoded')) {
    return urlencodedBodyParser(req, res, next);
  }
  return next();
};

// Middlewares
app.use(cors(corsOptions));

// Log ultracedo (antes de body parsers e pino) para confirmar que o POST chegou na app
app.use((req, res, next) => {
  const ct = req.headers['content-type'] || '';
  const cl = req.headers['content-length'] || '0';
  if (req.url && req.url.includes('/importar/winaudit/')) {
    try {
      const payload = {
        xRequestId: req.headers['x-request-id'] || null,
        method: req.method,
        url: req.originalUrl || req.url,
        contentType: ct,
        contentLength: Number(cl) || 0,
        authorization: typeof req.headers.authorization === 'string' && req.headers.authorization.length > 0 ? 'present' : 'missing',
        csrf: typeof req.headers['x-csrf-token'] === 'string' && req.headers['x-csrf-token'].length > 0 ? 'present' : 'missing',
        xRealIp: req.headers['x-real-ip'] || null,
        xForwardedFor: req.headers['x-forwarded-for'] || null,
      };
      if (req.log) {
        req.log.info(payload, '[early] chegou winaudit');
      } else {
        logger.info(payload, '[early] chegou winaudit');
      }
    } catch {
      logger.info(
        { method: req.method, url: req.originalUrl || req.url, contentType: ct, contentLength: Number(cl) || 0 },
        '[early] chegou winaudit',
      );
    }
  }
  next();
});

app.use(conditionalBodyParser);

app.use(pinoHttp({
  logger,
  genReqId: (req, res) => {
    const incomingId = req.headers['x-request-id'];
    const id = typeof incomingId === 'string' && incomingId.trim().length > 0
      ? incomingId
      : generateRequestId();
    res.setHeader('X-Request-Id', id);
    return id;
  },
  customLogLevel: (res, err) => {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
}));

// Expõe a versão do backend em todas as respostas da API.
// O header é informativo; a versão do produto vem de APP_PRODUCT_VERSION/APP_DISPLAY_VERSION.
app.use((req, res, next) => {
  res.setHeader('X-App-Version', getVersionInfo().latest);
  next();
});

// Endpoint público de compatibilidade: o frontend consulta antes de logar e
// usa minSupported para exibir a tela de atualização.
app.get('/api/version', (req, res) => {
  const info = getVersionInfo();
  res.set('Cache-Control', 'no-store');
  res.json({
    productVersion: info.productVersion,
    latest: info.latest,
    minSupported: info.minSupported,
    enforce: info.enforce,
  });
});

// Bloqueio/sombra de clientes antigos (APP_VERSION_MODE=off|log|block; APP_VERSION_ENFORCE=true = block).
// Rotas públicas de login/recuperação e o próprio /api/version ficam liberadas.
app.use('/api', appVersionGuard);

// Rotas
app.use('/api/equipamentos', equipamentosRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/movimentacoes', movimentacoesRoutes);
app.use('/api/escolas', escolasRoutes);
app.use('/api/relatorios', relatoriosRoutes);
app.use('/api/centro-midia', centroMidiaRoutes);
app.use('/api/configuracoes', configuracoesRoutes);

// Endpoint para emissão de CSRF token (requer autenticação)
app.get('/api/csrf-token', auth, issueCsrfToken);

// Documentação OpenAPI/Swagger (apenas em desenvolvimento)
if (process.env.NODE_ENV !== 'production') {
  setupSwagger(app);
}

// Healthcheck (inclui verificação de banco com Prisma)
app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', db: 'ok' });
  } catch (err) {
    res.status(500).json({ status: 'error', db: 'error', error: err.message });
  }
});

// Middleware de tratamento de erros
app.use(errorHandler);

// Rota raiz
app.get('/', (req, res) => {
  res.json({ message: 'API do Sistema de Inventário de Equipamentos' });
});

// Iniciar servidor apenas se executado diretamente (não em testes)
const isMainModule = process.argv[1] && process.argv[1].endsWith('index.js');
if (isMainModule) {
  const parsedPort = Number.parseInt(process.env.PORT || '3002', 10);
  const PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3002;
  app.listen(PORT, '0.0.0.0', () => {
    logger.info({ port: PORT, host: '0.0.0.0' }, '[server] listening');
  });
}

// Tratamento de erros do Prisma
const SLOW_MS = Number.parseInt(process.env.LOG_QUERY_SLOW_MS || '0', 10);

if (SLOW_MS > 0) {
  // Em produção, logar apenas consultas lentas se habilitado via LOG_QUERY_SLOW_MS
  prisma.$on('query', (e) => {
    if (e.duration >= SLOW_MS) {
      logger.warn({ duration: e.duration, query: e.query }, 'Prisma slow query');
    }
  });
}

// Exportar o cliente Prisma e o app Express
export { prisma, app };
