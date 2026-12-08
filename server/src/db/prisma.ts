import { PrismaPg } from '@prisma/adapter-pg';
import { loadConfig } from '../config.js';
import { PrismaClient } from '../generated/prisma/client.js';

const { DATABASE_URL } = loadConfig();

// Prisma 7 connects to Postgres through an "adapter" (here: the standard `pg` driver).
// The connection is encrypted (SSL). Supabase signs its certificate with its own
// authority, so the certificate itself is not verified yet.
const adapter = new PrismaPg({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

/** The one database client the whole server uses. */
export const prisma = new PrismaClient({ adapter });
