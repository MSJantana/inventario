import jwt from 'jsonwebtoken';
import { prisma } from '../index.js';
import { getAccessibleSchoolIds } from '../utils/schoolAccess.js';
import {
  getUser,
  setUser,
  sanitizeUserForCache,
  isRevoked,
  revokeToken,
  wasRecentlyChecked,
  markChecked,
} from '../utils/authCache.js';
import { logger } from '../utils/logger.js';

const auth = async (req, res, next) => {
  try {
    // Verificar se o token está presente no header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token de autenticação não fornecido' });
    }

    // Extrair o token
    const token = authHeader.split(' ')[1];

    // Verificar e decodificar o token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Verificar se o token foi revogado (logout).
    if (decoded?.jti) {
      if (isRevoked(decoded.jti)) {
        return res.status(401).json({ error: 'Token revogado. Faça login novamente.' });
      }

      // Cache miss: confirma no banco (fonte de verdade). O resultado negativo
      // fica em cache por REVOKED_CHECK_TTL_MS para não consultar a cada request.
      if (!wasRecentlyChecked(decoded.jti)) {
        try {
          const revoked = await prisma.revokedToken.findUnique({
            where: { jti: decoded.jti },
            select: { expiresAt: true },
          });

          if (revoked) {
            revokeToken(decoded.jti, revoked.expiresAt.getTime());
            return res.status(401).json({ error: 'Token revogado. Faça login novamente.' });
          }

          markChecked(decoded.jti);
        } catch (err) {
          logger.error({ err }, '[auth] falha ao consultar blocklist de tokens');
          return res.status(503).json({ error: 'Serviço temporariamente indisponível' });
        }
      }
    }

    // Buscar usuário do cache
    let usuario = getUser(decoded.id);

    // Se não estiver no cache, buscar no DB e popular o cache
    if (!usuario) {
      usuario = await prisma.usuario.findUnique({
        where: { id: decoded.id },
        include: {
          escola: true,
          escolasAcesso: {
            include: {
              escola: true,
            },
          },
        },
      });

      if (!usuario) {
        return res.status(401).json({ error: 'Usuário não encontrado' });
      }

      // Adicionar ao cache sem dados sensíveis (cobre cache miss/restart).
      usuario = sanitizeUserForCache(usuario);
      setUser(decoded.id, usuario);
    }

    // Adicionar o usuário ao objeto de requisição
    req.usuario = {
      ...usuario,
      escolasPermitidas: getAccessibleSchoolIds(usuario),
    };
    req.token = token;

    next();
  } catch (error) {
    res.status(401).json({ error: 'Token inválido ou expirado' });
  }
};

export default auth;
