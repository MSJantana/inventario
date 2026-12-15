import { Prisma } from '@prisma/client';

const mapPrismaError = (err) => {
  const code = err.code;
  let status;
  let message;

  const target = err.meta?.target;

  switch (code) {
    case 'P2002': {
      // Unique constraint failed
      status = 409;
      if (typeof target === 'string') {
        if (target.includes('Equipamento_serial_key')) {
          message = 'Já existe um equipamento com este serial.';
        } else if (target.includes('Usuario_email_key')) {
          message = 'Já existe um usuário com este email.';
        } else {
          message = 'Registro duplicado para campo(s) únicos.';
        }
      } else {
        message = 'Registro duplicado para campo(s) únicos.';
      }
      break;
    }
    case 'P2025': {
      // Record not found
      status = 404;
      message = 'Registro não encontrado.';
      break;
    }
    case 'P2003': {
      // Foreign key constraint failed
      status = 400;
      message = 'Operação inválida devido a referência (chave estrangeira).';
      break;
    }
    case 'P2000': {
      status = 400;
      message = 'Valor excede o tamanho permitido para o campo.';
      break;
    }
    default: {
      status = 500;
      message = 'Erro de banco de dados.';
    }
  }

  return { status, message };
};

const toHttpStatus = (value, fallback = 500) => {
  const status = Number(value);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
};

export const resolveHttpError = (err) => {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = mapPrismaError(err);
    return { statusCode: mapped.status, message: mapped.message };
  }
  if (err instanceof Prisma.PrismaClientInitializationError) {
    return { statusCode: 500, message: 'Falha ao inicializar conexão com o banco de dados.' };
  }
  if (err instanceof Prisma.PrismaClientValidationError) {
    return { statusCode: 400, message: 'Dados inválidos para a operação solicitada.' };
  }
  const statusCode = toHttpStatus(err?.statusCode ?? err?.status, 500);
  if (typeof err?.message === 'string' && err.message) {
    return { statusCode, message: err.message };
  }
  return { statusCode, message: 'Ocorreu um erro interno no servidor.' };
};

const CAMPOS_PUBLICOS = new Set([
  'code',
  'duplicidades',
  'previewId',
  'meta',
  'detalhes',
  'camposInvalidos',
  'statusCampos',
]);

const buildErrorResponse = (req, statusCode, message, err, isDev) => {
  const response = {
    status: 'error',
    statusCode,
    message,
    error: message,
    requestId: req.id,
  };
  if (err?.code) response.code = err.code;
  if (err?.duplicidades) response.duplicidades = err.duplicidades;
  if (err?.previewId) response.previewId = err.previewId;
  if (err?.meta) response.meta = err.meta;
  if (err?.detalhes) response.detalhes = err.detalhes;
  if (err?.camposInvalidos) response.camposInvalidos = err.camposInvalidos;
  if (err?.statusCampos) response.statusCampos = err.statusCampos;
  if (isDev) {
    for (const [chave, valor] of Object.entries(err || {})) {
      if (!CAMPOS_PUBLICOS.has(chave) && response[chave] === undefined) {
        response[chave] = valor;
      }
    }
    if (err?.stack) response.stack = err.stack;
  }
  return response;
};

const logHttpError = (req, statusCode, message, err, showStack) => {
  const shortMsg = err?.message?.split('\n')[0] || message;
  const logPayload = {
    requestId: req.id,
    method: req.method,
    url: req.originalUrl,
    status: statusCode,
    code: err?.code,
    target: err?.meta?.target,
    previewId: err?.previewId,
    duplicidadesCount: Array.isArray(err?.duplicidades) ? err.duplicidades.length : undefined,
    contentType: typeof req.headers?.['content-type'] === 'string' ? req.headers['content-type'] : null,
    contentLength: typeof req.headers?.['content-length'] === 'string' ? Number(req.headers['content-length']) || 0 : null,
  };
  if (err?.code === 'EBADCSRFTOKEN' && err.details) {
    logPayload.csrf = err.details;
  }
  const isWinaudit = typeof req.originalUrl === 'string' && req.originalUrl.includes('/importar/winaudit/');
  const forceStack = isWinaudit || statusCode >= 500 || showStack;
  if (req?.log) {
    if (forceStack) {
      req.log.error(
        {
          ...logPayload,
          err:
            err instanceof Error
              ? { name: err.name, message: err.message, stack: err.stack, code: err.code, statusCode: err.statusCode }
              : err,
          causaRaiz: err?.causaRaiz || undefined,
        },
        'HTTP error (detalhado)',
      );
    } else {
      req.log.error({ ...logPayload, message: shortMsg }, 'HTTP error');
    }
    return;
  }
  let baseMsg = `[HTTP ERROR] ${req.method} ${req.originalUrl}`;
  if (err?.code) baseMsg += ` code=${err.code}`;
  if (err?.meta?.target) baseMsg += ` target=${err.meta.target}`;
  console.error(`${baseMsg} - ${shortMsg}`);
  if (forceStack && err?.stack) {
    console.error(err.stack);
  }
  if (err?.causaRaiz) {
    console.error('[causaRaiz]', JSON.stringify(err.causaRaiz, (k, v) => typeof v === 'bigint' ? Number(v) : v, 2));
  }
};

const errorHandler = (err, req, res, _next) => {
  const isDev = process.env.NODE_ENV !== 'production';
  const showStack = process.env.LOG_STACK === 'true';

  const resolved = resolveHttpError(err);
  const response = buildErrorResponse(req, resolved.statusCode, resolved.message, err, isDev);
  logHttpError(req, resolved.statusCode, resolved.message, err, showStack);

  res.status(resolved.statusCode).json(response);
};

export default errorHandler;
