import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

const backendDir = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const forceDevelopment =
  (args[0] === 'migrate' && args[1] === 'dev') ||
  process.env.PRISMA_ENV?.toLowerCase() === 'dev';
const isProductionDeploy =
  args[0] === 'migrate' && args[1] === 'deploy' && !forceDevelopment;
const envFile = isProductionDeploy ? '.env' : '.env-dev';
const envPath = path.join(backendDir, envFile);

dotenv.config({ path: envPath, override: true, quiet: true });

// .env-dev stores DATABASE_URL as a template for Docker Compose. Prisma CLI
// does not expand ${...} expressions, so build the URL from its DB_* values.
if (process.env.DATABASE_URL?.includes('${')) {
  const required = ['DB_USER', 'DB_PASSWORD', 'DB_HOST', 'DB_NAME'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error(`Variáveis ausentes em ${envFile}: ${missing.join(', ')}`);
  }

  const user = encodeURIComponent(process.env.DB_USER);
  const password = encodeURIComponent(process.env.DB_PASSWORD);
  const host = process.env.DB_HOST;
  const port = process.env.DB_PORT || '3306';
  const database = encodeURIComponent(process.env.DB_NAME);
  process.env.DATABASE_URL = `mysql://${user}:${password}@${host}:${port}/${database}`;
}

if (!process.env.DATABASE_URL) {
  throw new Error(`DATABASE_URL não foi configurada em ${envFile}.`);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL },
});
