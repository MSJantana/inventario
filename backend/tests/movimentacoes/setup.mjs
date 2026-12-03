import 'dotenv/config';
import PrismaClientModule from '@prisma/client';

const { PrismaClient } = PrismaClientModule;

export const TAG_TESTE = '[TESTE_AUT_MOV]';
let prismaShared;

export function getPrismaTeste() {
  if (prismaShared) return prismaShared;
  prismaShared = new PrismaClient({
    log: ['warn','error'],
  });
  return prismaShared;
}

export async function disconnectPrisma() {
  if (prismaShared) {
    try { await prismaShared.$disconnect(); } catch (_) { /* noop */ }
    prismaShared = undefined;
  }
}

const randomPart = () => Math.random().toString(36).slice(2, 9);
const rp = randomPart();

export function mkNome(prefixo) {
  return `${prefixo} ${TAG_TESTE} ${rp} ${Date.now()}`;
}
export function mkSerial(prefixo = 'SN') {
  return `${prefixo}-${rp}-${Date.now()}`;
}
export function mkEmail(prefixo = 'teste') {
  return `${prefixo}.${rp}.${Date.now()}@teste-aut.invalid`;
}

export const idRun = rp;

export function marcar(str) {
  return `${String(str || '')} ${TAG_TESTE} run=${rp}`;
}

export async function criarEscolaBasica(overrides = {}) {
  const prisma = getPrismaTeste();
  const nome = overrides.nome || marcar('Escola Teste');
  const sigla = overrides.sigla || `ESCT${rp.slice(0, 3).toUpperCase()}`;
  return prisma.escola.create({
    data: {
      nome,
      sigla,
      endereco: overrides.endereco || marcar('Rua Teste, 123'),
      cidade: overrides.cidade || 'Cidade Teste',
      estado: overrides.estado || 'SP',
      cep: overrides.cep || '00000-000',
      telefone: overrides.telefone || '1100000000',
      diretor: overrides.diretor || marcar('Diretor Teste'),
    },
  });
}

export async function criarUsuarioBasico(overrides = {}) {
  const prisma = getPrismaTeste();
  const escolaId = overrides.escolaId || null;
  const data = {
    nome: overrides.nome || marcar('Usuário Teste'),
    email: overrides.email || mkEmail('user'),
    senha: overrides.senha || '$2a$10$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36QD7g4N61f7cbfbC6.5aGu',
    role: overrides.role || 'USUARIO',
    cargo: overrides.cargo || null,
    escolaId: escolaId || undefined,
  };
  return prisma.usuario.create({ data });
}

export async function criarEquipamentoBasico(overrides = {}) {
  const prisma = getPrismaTeste();
  const escolaId = overrides.escolaId || null;
  const data = {
    nome: overrides.nome || marcar('Equipamento Teste'),
    patrimonio: overrides.patrimonio || `PAT-${rp}-${Date.now()}`.slice(0, 18),
    tipo: overrides.tipo || 'COMPUTADOR',
    modelo: overrides.modelo || 'Modelo Teste',
    serial: overrides.serial || mkSerial('EQP'),
    status: overrides.status || 'DISPONIVEL',
    localizacao: overrides.localizacao || marcar('Sala 1'),
    fabricante: overrides.fabricante || 'Fabricante Teste',
    dataAquisicao: overrides.dataAquisicao || new Date('2024-01-01T00:00:00Z'),
    observacoes: overrides.observacoes || marcar('criado por teste automatizado'),
    setor: overrides.setor || null,
    responsavel: overrides.responsavel || null,
    escolaId: escolaId || undefined,
  };
  if (overrides.processador !== undefined) data.processador = overrides.processador;
  if (overrides.memoria !== undefined) data.memoria = overrides.memoria;
  if (overrides.macaddress !== undefined) data.macaddress = overrides.macaddress;
  if (overrides.usuarioNome !== undefined) data.usuarioNome = overrides.usuarioNome;
  return prisma.equipamento.create({ data });
}

export async function limparDadosDeTeste() {
  const prisma = getPrismaTeste();
  const busca = { contains: TAG_TESTE };
  try {
    await prisma.movimentacaoManutencao.deleteMany({
      where: {
        OR: [
          { laudoTecnico: busca },
          { fornecedorNome: busca },
          { tecnicoResponsavel: busca },
          { movimentacao: { observacoes: busca } },
        ],
      },
    });
  } catch (_) { /* noop */ }
  try {
    await prisma.movimentacaoDoacao.deleteMany({
      where: {
        OR: [
          { beneficiarioNome: busca },
          { observacoesInternas: busca },
          { movimentacao: { observacoes: busca } },
        ],
      },
    });
  } catch (_) { /* noop */ }

  try {
    await prisma.movimentacao.deleteMany({
      where: {
        OR: [
          { observacoes: busca },
          { motivoEstorno: busca },
          { responsavel: busca },
          { destino: busca },
          { origem: busca },
        ],
      },
    });
  } catch (_) { /* noop */ }

  try {
    await prisma.equipamento.deleteMany({
      where: {
        OR: [
          { observacoes: busca },
          { nome: busca },
          { localizacao: busca },
        ],
      },
    });
  } catch (_) { /* noop */ }

  try {
    await prisma.usuario.deleteMany({
      where: {
        OR: [
          { nome: busca },
          { cargo: busca },
          { email: { contains: '@teste-aut.invalid' } },
        ],
      },
    });
  } catch (_) { /* noop */ }

  try {
    await prisma.escola.deleteMany({
      where: {
        OR: [
          { nome: busca },
          { endereco: busca },
          { diretor: busca },
        ],
      },
    });
  } catch (_) { /* noop */ }
}

export async function criarFakeUsuarios(escolaAId, escolaBId) {
  const admin = await criarUsuarioBasico({
    role: 'ADMIN',
    escolaId: null,
    nome: marcar('Admin Fake'),
    email: mkEmail('admin.fake'),
  });
  const gestorA = escolaAId ? await criarUsuarioBasico({
    role: 'GESTOR',
    escolaId: escolaAId,
    nome: marcar('Gestor A Fake'),
    email: mkEmail('gestor.a.fake'),
  }) : null;
  const gestorB = escolaBId ? await criarUsuarioBasico({
    role: 'GESTOR',
    escolaId: escolaBId,
    nome: marcar('Gestor B Fake'),
    email: mkEmail('gestor.b.fake'),
  }) : null;
  const tecnicoA = escolaAId ? await criarUsuarioBasico({
    role: 'TECNICO',
    escolaId: escolaAId,
    nome: marcar('Técnico A Fake'),
    email: mkEmail('tecnico.a.fake'),
  }) : null;
  return { admin, gestorA, gestorB, tecnicoA };
}

export const fakeUsuarios = {
  admin() {
    return {
      id: 'usr-admin-fake-' + rp,
      nome: marcar('Admin Fake'),
      email: mkEmail('admin.fake'),
      role: 'ADMIN',
      escolaId: null,
    };
  },
  gestor(escolaId) {
    return {
      id: 'usr-gestor-fake-' + rp,
      nome: marcar('Gestor Fake'),
      email: mkEmail('gestor.fake'),
      role: 'GESTOR',
      escolaId,
    };
  },
  tecnico(escolaId) {
    return {
      id: 'usr-tecnico-fake-' + rp,
      nome: marcar('Técnico Fake'),
      email: mkEmail('tecnico.fake'),
      role: 'TECNICO',
      escolaId,
    };
  },
};
