import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

// The one database client the whole server uses.
// Prisma 7 talks to Postgres through the standard `pg` driver. The connection is encrypted,
// but Supabase signs its certificate with its own authority, so the certificate isn't verified.
const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

export const prisma = new PrismaClient({ adapter });
