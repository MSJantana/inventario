import jwt from 'jsonwebtoken';
import { prisma } from '../index.js';
import { getAccessibleSchoolIds } from '../utils/schoolAccess.js';
import { getUser, isRevoked } from '../utils/authCache.js';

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

    // Verificar se o token foi revogado (logout) usando cache
    if (decoded?.jti && isRevoked(decoded.jti)) {
      return res.status(401).json({ error: 'Token revogado. Faça login novamente.' });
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

      // Adicionar ao cache
      // NOTA: Na implementação completa, também usaríamos setUser(decoded.id, usuario);
      // Mas por enquanto, apenas buscamos no DB e usamos, priorizando a leitura.
      // A lógica de cache SET deve ser feita no sucesso do login/revalidação.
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
