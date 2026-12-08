import { defineConfig } from 'prisma/config';

// Settings for the Prisma command-line tool (`prisma migrate`, `prisma generate`, ...).
// The CLI doesn't read .env by itself, so load it here (if the file exists).
try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: use the variables already in the environment.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  // Migrations use DIRECT_URL (Supabase session pooler, port 5432).
  // The app itself uses DATABASE_URL, see src/db/prisma.ts.
  datasource: { url: process.env.DIRECT_URL ?? '' },
});
