// Middleware para validação de dados
import { normalizeMacAddress, isValidMacAddress, sanitizeMac } from '../utils/mac.js';
import { isStrongPassword } from '../utils/password.js';

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const SENHA_FORTE_ERROR = 'Senha deve ter no mínimo 8 caracteres, incluindo letras maiúsculas, minúsculas, números e caracteres especiais.';
const emailValido = (email) => typeof email === 'string' && EMAIL_REGEX.test(email);
const senhaInformada = (senha) => senha !== undefined && senha !== null && senha !== '';

// Validação para equipamentos
export const validarEquipamento = (req, res, next) => {
  const method = req.method;
  const { nome, tipo, modelo, serial, dataAquisicao } = req.body;

  // Normalização/validação de MAC (se enviado)
  if (req.body.macaddress !== undefined) {
    const sanitized = sanitizeMac(req.body.macaddress);
    if (sanitized.length === 0) {
      return res.status(400).json({ error: 'MAC Address inválido ou vazio.' });
    }
    if (sanitized.length !== 12) {
      return res.status(400).json({ error: 'MAC Address deve conter 12 dígitos hexadecimais.' });
    }
    const normalized = normalizeMacAddress(sanitized);
    if (!normalized || !isValidMacAddress(normalized)) {
      return res.status(400).json({ error: 'MAC Address inválido. Use 12 dígitos hex (ex: AA:BB:CC:DD:EE:FF).' });
    }
    // Substitui pelo formato normalizado
    req.body.macaddress = normalized;
  }

  if (method === 'POST') {
    if (!nome || !tipo || !modelo || !serial || !dataAquisicao || !req.body.usuarioNome) {
      return res.status(400).json({
        error: 'Dados incompletos. Nome, tipo, modelo, serial, data de aquisição e nome do usuário são obrigatórios.'
      });
    }
  }

  if (method === 'PUT') {
    // USUARIO só pode atualizar parcialmente: status, localizacao, observacoes
    if (req.usuario?.role === 'USUARIO') {
      const camposPermitidos = new Set(['status', 'localizacao', 'observacoes']);
      const chaves = Object.keys(req.body);
      if (chaves.length === 0) {
        return res.status(400).json({ error: 'Nenhum campo para atualizar foi enviado' });
      }
      const invalidos = chaves.filter((k) => !camposPermitidos.has(k));
      if (invalidos.length > 0) {
        return res.status(400).json({ error: 'USUARIO só pode atualizar status, localizacao e observacoes' });
      }
    }
  }

  next();
};

// Validação para usuários (criação)
export const validarUsuario = (req, res, next) => {
  const { nome, email, senha } = req.body;

  if (!nome || !email || !senha) {
    return res.status(400).json({
      error: 'Dados incompletos. Nome, email e senha são obrigatórios.'
    });
  }

  // Validar formato de email — sem backtracking superlinear (S8786)
  // Baseada na HTML5 spec (WHATWG) — cobre 99% dos casos reais, segura contra ReDoS.
  // Permite: local-part com a-z A-Z 0-9 . ! # $ % & ' * + / = ? ^ _ ` { | } ~ -
  // Domínio: labels alfanuméricos com hyphen interno (não no início/fim), max 63 chars, TLD >= 2.
  // NÃO suporta quoted strings ("user name"@domain.com) — caso raro em ambiente corporativo.
  if (!emailValido(email)) {
    return res.status(400).json({ error: 'Formato de email inválido.' });
  }

  if (!isStrongPassword(senha)) {
    return res.status(400).json({ error: SENHA_FORTE_ERROR });
  }

  next();
};

// Validação para atualização de usuário (senha opcional; se enviada, deve ser forte)
export const validarUsuarioAtualizacao = (req, res, next) => {
  const { nome, email, senha } = req.body;

  if (!nome || !email) {
    return res.status(400).json({
      error: 'Dados incompletos. Nome e email são obrigatórios.'
    });
  }

  if (!emailValido(email)) {
    return res.status(400).json({ error: 'Formato de email inválido.' });
  }

  if (senhaInformada(senha) && !isStrongPassword(senha)) {
    return res.status(400).json({ error: SENHA_FORTE_ERROR });
  }

  next();
};

// Validação para movimentações
const TIPOS_MOVIMENTACAO_VALIDOS = Object.freeze([
  'ENTRADA',
  'SAIDA',
  'TRANSFERENCIA',
  'MANUTENCAO',
  'MANUTENCAO_ENVIO',
  'MANUTENCAO_RETORNO',
  'EMPRESTIMO',
  'DEVOLUCAO',
  'DOACAO',
  'AJUSTE',
  'DESCARTE',
]);

export const validarMovimentacao = (req, res, next) => {
  // Aceitar aliases e normalizar campos para o controller
  const tipoAliased = req.body.tipo ?? req.body.tipoMovimento;
  const dataAliased = req.body.data ?? req.body.dataMovimento;
  const descricaoAliased = req.body.descricao ?? req.body.observacoes;

  // Aviso de depreciação quando campos antigos forem usados
  const deprecatedFields = [];
  if (req.body.tipo !== undefined && req.body.tipoMovimento === undefined) {
    deprecatedFields.push('tipo->tipoMovimento');
  }
  if (req.body.data !== undefined && req.body.dataMovimento === undefined) {
    deprecatedFields.push('data->dataMovimento');
  }
  if (req.body.descricao !== undefined && req.body.observacoes === undefined) {
    deprecatedFields.push('descricao->observacoes');
  }
  if (deprecatedFields.length > 0) {
    const msg = `Campos antigos usados (${deprecatedFields.join(', ')}). Utilize tipoMovimento, dataMovimento e observacoes. Aliases serão removidos futuramente.`;
    try {
      res.setHeader('Deprecation', 'true');
      res.setHeader('X-Deprecation-Warning', msg);
    } catch (_) {}
    if (req.log && typeof req.log.warn === 'function') {
      req.log.warn({ requestId: req.id, deprecatedFields }, 'Deprecated alias fields used in request');
    }
  }

  if (tipoAliased !== undefined) req.body.tipo = tipoAliased;
  if (dataAliased !== undefined) req.body.data = dataAliased;
  if (descricaoAliased !== undefined) req.body.descricao = descricaoAliased;

  const { equipamentoId, tipo, data } = req.body;

  if (!equipamentoId || !tipo || !data) {
    return res.status(400).json({ 
      error: 'Dados incompletos. ID do equipamento, tipo e data são obrigatórios.' 
    });
  }
  
  // Validar tipo de movimentação
  if (!TIPOS_MOVIMENTACAO_VALIDOS.includes(tipo)) {
    return res.status(400).json({ 
      error: `Tipo de movimentação inválido. Valores aceitos: ${TIPOS_MOVIMENTACAO_VALIDOS.join(', ')}` 
    });
  }

  // Validar data ISO
  const d = new Date(data);
  if (Number.isNaN(d.getTime())) {
    return res.status(400).json({
      error: 'Data inválida. Use ISO 8601, ex: 2025-11-05T10:00:00Z'
    });
  }
  
  next();
};

// Validação para escolas
export const validarEscola = (req, res, next) => {
  const { nome, endereco, cidade, estado, cep } = req.body;
  
  if (!nome || !endereco || !cidade || !estado || !cep) {
    return res.status(400).json({ 
      error: 'Dados incompletos. Nome, endereço, cidade, estado e CEP são obrigatórios.' 
    });
  }
  
  // Validar formato de CEP (00000-000)
  const cepRegex = /^\d{5}-\d{3}$/;
  if (!cepRegex.test(cep)) {
    return res.status(400).json({ error: 'Formato de CEP inválido. Use o formato 00000-000.' });
  }
  
  next();
};

// Validação para Centro de Midia
export const validarCentroMidia = (req, res, next) => {
  const method = req.method;
  const { nome, tipo, modelo, serial } = req.body;

  if (method === 'POST') {
    if (!nome || !tipo || !modelo || !serial) {
      return res.status(400).json({
        error: 'Dados incompletos. Nome, tipo, modelo e serial são obrigatórios.'
      });
    }
  }

  next();
};
