import { prisma } from '../index.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { enviarEmailRecuperacaoSenha } from '../utils/emailService.js';
import { normalizeAdditionalSchoolIds } from '../utils/schoolAccess.js';
import { revokeToken, setUser, invalidateUser, sanitizeUserForCache } from '../utils/authCache.js';
import { isStrongPassword } from '../utils/password.js';

const usuarioInclude = {
  escola: true,
  escolasAcesso: {
    include: {
      escola: true,
    },
  },
};

const syncAdditionalSchoolAccess = async (tx, usuarioId, primarySchoolId, escolaIds) => {
  const normalizedIds = normalizeAdditionalSchoolIds(primarySchoolId, escolaIds);

  const escolas = normalizedIds.length > 0
    ? await tx.escola.findMany({
        where: { id: { in: normalizedIds } },
        select: { id: true },
      })
    : [];

  if (escolas.length !== normalizedIds.length) {
    throw new Error('Uma ou mais escolas informadas nao existem.');
  }

  await tx.usuarioEscola.deleteMany({ where: { usuarioId } });

  if (normalizedIds.length === 0) {
    return;
  }

  await tx.usuarioEscola.createMany({
    data: normalizedIds.map((escolaId) => ({ usuarioId, escolaId })),
  });
};

// Listar todos os usuários
export const listarUsuarios = async (req, res, next) => {
  try {
    if (req.usuario?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso restrito ao ADMIN' });
    }
    const usuarios = await prisma.usuario.findMany({ include: usuarioInclude });
    res.json(usuarios);
  } catch (error) {
    next(error);
  }
};

// Recuperação de senha por email
export const recuperarSenha = async (req, res, next) => {
  try {
    const { email } = req.body;

    // Verificar se o usuário existe (sem vazar se existe ou não)
    const usuario = await prisma.usuario.findUnique({
      where: { email },
    });

    let resetToken = null;

    if (usuario) {
      // Gerar token de recuperação (válido por 1 hora)
      resetToken = crypto.randomBytes(20).toString('hex');
      const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 hora

      // Salvar o token no banco de dados
      await prisma.usuario.update({
        where: { id: usuario.id },
        data: {
          resetToken,
          resetTokenExpiry,
        },
      });

      // Obter a URL base do frontend para gerar o link de recuperacao.
      // Prioridade:
      // 1. Variavel APP_PUBLIC_URL (producao / configuracao explicita)
      // 2. Header X-Frontend-Origin (quando o frontend quiser sobrescrever)
      // 3. Header Origin da requisicao (endereco do navegador em dev)
      // 4. Header Referer da requisicao
      // 5. Fallback para o host da requisicao (backend)
      const frontendOrigin =
        process.env.APP_PUBLIC_URL ||
        req.get('X-Frontend-Origin') ||
        req.get('Origin') ||
        (() => {
          const ref = req.get('Referer');
          if (!ref) return undefined;
          try {
            const u = new URL(ref);
            return `${u.protocol}//${u.host}`;
          } catch {
            return undefined;
          }
        })() ||
        `${req.protocol}://${req.get('host')}`;
      const baseUrl = frontendOrigin.replace(/\/$/, '');

      // Enviar email com o link de recuperação
      const emailEnviado = await enviarEmailRecuperacaoSenha(
        email,
        resetToken,
        baseUrl
      );

      if (!emailEnviado) {
        return res.status(500).json({ error: 'Erro ao enviar email de recuperação' });
      }
    }

    // SEMPRE retornar mensagem genérica, independentemente de o email existir ou não,
    // para evitar enumeração de usuários.
    res.json({
      message: 'Instruções de recuperação de senha foram enviadas para seu email',
      // Em ambiente de desenvolvimento, retornamos o token apenas se o email existir
      ...(process.env.NODE_ENV !== 'production' && resetToken && { token: resetToken }),
    });
  } catch (error) {
    next(error);
  }
};

// Redefinir senha com token
export const redefinirSenha = async (req, res, next) => {
  try {
    const { token, novaSenha } = req.body;

    if (!token || !novaSenha) {
      return res.status(400).json({ error: 'Token e nova senha são obrigatórios.' });
    }

    // Validação de senha forte
    if (!isStrongPassword(novaSenha)) {
      return res.status(400).json({
        error: 'Senha deve ter no mínimo 8 caracteres, incluindo letras maiúsculas, minúsculas, números e caracteres especiais.',
      });
    }

    // Buscar usuário com o token válido
    const usuario = await prisma.usuario.findFirst({
      where: {
        resetToken: token,
        resetTokenExpiry: {
          gt: new Date(),
        },
      },
    });

    if (!usuario) {
      return res.status(400).json({ error: 'Token inválido ou expirado' });
    }

    // Hash da nova senha
    const salt = await bcrypt.genSalt(10);
    const senhaHash = await bcrypt.hash(novaSenha, salt);

    // Atualizar a senha e limpar o token
    await prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        senha: senhaHash,
        resetToken: null,
        resetTokenExpiry: null,
      },
    });

    invalidateUser(usuario.id);

    res.json({ message: 'Senha redefinida com sucesso' });
  } catch (error) {
    next(error);
  }
};

// Obter um usuário específico
export const obterUsuario = async (req, res, next) => {
  try {
    if (req.usuario?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso restrito ao ADMIN' });
    }
    const { id } = req.params;
    const usuario = await prisma.usuario.findUnique({
      where: { id },
      include: usuarioInclude,
    });

    if (!usuario) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    res.json(usuario);
  } catch (error) {
    next(error);
  }
};

// Criar um novo usuário
export const criarUsuario = async (req, res, next) => {
  try {
    if (req.usuario?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso restrito ao ADMIN' });
    }
    const { nome, email, senha, role, cargo, escolaId, escolaIds } = req.body;

    // Verificar se o usuário já existe
    const usuarioExistente = await prisma.usuario.findUnique({
      where: { email },
    });

    if (usuarioExistente) {
      return res.status(400).json({ error: 'Email já cadastrado' });
    }

    // Validação de senha forte
    if (!senha || !isStrongPassword(senha)) {
      return res.status(400).json({
        error: 'Senha deve ter no mínimo 8 caracteres, incluindo letras maiúsculas, minúsculas, números e caracteres especiais.',
      });
    }

    // Hash da senha
    const salt = await bcrypt.genSalt(10);
    const senhaHash = await bcrypt.hash(senha, salt);

    // Criar o usuário
    const usuario = await prisma.$transaction(async (tx) => {
      const created = await tx.usuario.create({
        data: {
          nome,
          email,
          senha: senhaHash,
          role: role || 'USUARIO',
          cargo,
          escolaId,
        },
      });

      await syncAdditionalSchoolAccess(tx, created.id, escolaId, escolaIds);

      return tx.usuario.findUnique({
        where: { id: created.id },
        include: usuarioInclude,
      });
    });

    res.status(201).json(usuario);
  } catch (error) {
    next(error);
  }
};

// Atualizar um usuário
export const atualizarUsuario = async (req, res, next) => {
  try {
    if (req.usuario?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso restrito ao ADMIN' });
    }
    const { id } = req.params;
    const { nome, email, senha, role, cargo, escolaId, escolaIds } = req.body;

    // Verificar se o usuário existe
    const usuarioExistente = await prisma.usuario.findUnique({
      where: { id },
      include: usuarioInclude,
    });

    if (!usuarioExistente) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    // Preparar dados para atualização
    const dadosAtualizacao = {
      nome,
      email,
      role,
      cargo,
      escolaId,
    };

    // Se a senha foi fornecida, validar a política e fazer o hash
    if (senha) {
      if (!isStrongPassword(senha)) {
        return res.status(400).json({
          error: 'Senha deve ter no mínimo 8 caracteres, incluindo letras maiúsculas, minúsculas, números e caracteres especiais.',
        });
      }
      const salt = await bcrypt.genSalt(10);
      dadosAtualizacao.senha = await bcrypt.hash(senha, salt);
    }

    // Atualizar o usuário
    const usuario = await prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id },
        data: dadosAtualizacao,
      });

      if (escolaIds !== undefined) {
        await syncAdditionalSchoolAccess(tx, id, escolaId, escolaIds);
      }

      return tx.usuario.findUnique({
        where: { id },
        include: usuarioInclude,
      });
    });

    invalidateUser(id);

    res.json(usuario);
  } catch (error) {
    next(error);
  }
};

export const atualizarEscolasUsuario = async (req, res, next) => {
  try {
    if (req.usuario?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso restrito ao ADMIN' });
    }

    const { id } = req.params;
    const { escolaIds } = req.body;

    const usuarioExistente = await prisma.usuario.findUnique({
      where: { id },
      include: usuarioInclude,
    });

    if (!usuarioExistente) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    const usuario = await prisma.$transaction(async (tx) => {
      await syncAdditionalSchoolAccess(tx, id, usuarioExistente.escolaId, escolaIds);

      return tx.usuario.findUnique({
        where: { id },
        include: usuarioInclude,
      });
    });

    invalidateUser(id);

    res.json(usuario);
  } catch (error) {
    next(error);
  }
};

// Excluir um usuário
export const excluirUsuario = async (req, res, next) => {
  try {
    if (req.usuario?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso restrito ao ADMIN' });
    }
    const { id } = req.params;

    // Verificar se o usuário existe
    const usuario = await prisma.usuario.findUnique({
      where: { id },
      include: usuarioInclude,
    });

    if (!usuario) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    const movCount = await prisma.movimentacao.count({
      where: { responsavel: usuario.nome },
    });
    if (movCount > 0) {
      return res.status(400).json({ error: 'Não é possível excluir o usuário pois existem movimentações associadas' });
    }

    // Excluir o usuário
    await prisma.usuario.delete({
      where: { id },
    });

    invalidateUser(id);

    res.json({ message: 'Usuário excluído com sucesso' });
  } catch (error) {
    next(error);
  }
};

// Login de usuário
export const login = async (req, res, next) => {
  try {
    const { email, senha } = req.body;

    // Verificar se o usuário existe
    const usuario = await prisma.usuario.findUnique({
      where: { email },
      include: usuarioInclude,
    });

    if (!usuario) {
      return res.status(400).json({ error: 'Credenciais inválidas' });
    }

    // Verificar senha
    const senhaCorreta = await bcrypt.compare(senha, usuario.senha);
    if (!senhaCorreta) {
      return res.status(400).json({ error: 'Credenciais inválidas' });
    }

    // Gerar identificador único do JWT (jti) para permitir revogação (logout)
    const jti = crypto.randomUUID();

    // Gerar token JWT
    const payload = { id: usuario.id, email: usuario.email, role: usuario.role, jti };
    const secret = process.env.JWT_SECRET;

    // Aceita string tipo "1h", "15m", "7d" ou número (segundos)
    const expiresIn = process.env.JWT_EXPIRES_IN || '1h';

    const token = jwt.sign(payload, secret, { expiresIn });

    // Cache o usuário autenticado para evitar consultas repetidas ao DB.
    // Nunca cacheia hash de senha nem tokens de recuperação.
    setUser(usuario.id, sanitizeUserForCache(usuario));

    res.json({
      token,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        role: usuario.role,
        escolaNome: usuario.escola?.nome,
        escolaId: usuario.escolaId,
        escolasAcesso: usuario.escolasAcesso,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Logout: revoga o JWT atual adicionando seu jti à blocklist
export const logout = async (req, res, next) => {
  try {
    const token = req.token;
    if (!token) {
      return res.status(400).json({ error: 'Token não fornecido' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      // Token já expirado ou inválido: considera logout bem-sucedido
      return res.status(200).json({ message: 'Logout realizado com sucesso' });
    }

    if (!decoded?.jti) {
      return res.status(200).json({ message: 'Logout realizado com sucesso' });
    }

    // Mantém o token revogado até sua expiração natural
    const expiresAt = decoded.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 3600000);

    // Revoga primeiro na memória local: o token deixa de ser aceito imediatamente,
    // mesmo que a persistência no banco falhe nesta instância.
    revokeToken(decoded.jti, expiresAt.getTime());

    // upsert garante idempotência em logouts repetidos (jti é único).
    await prisma.revokedToken.upsert({
      where: { jti: decoded.jti },
      update: {},
      create: {
        jti: decoded.jti,
        userId: decoded.id,
        expiresAt,
      },
    });

    res.json({ message: 'Logout realizado com sucesso' });
  } catch (error) {
    next(error);
  }
};
