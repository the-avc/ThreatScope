import { z } from 'zod';

/**
 * Environment variables, validated once at startup.
 * Values are loaded from server/.env by Node's built-in `--env-file` flag.
 */
const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  CLOUDFLARE_API_TOKEN: z.string().trim().min(1, 'is required'),
  DATABASE_URL: z.string().trim().startsWith('postgresql://', 'must start with postgresql://'),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    // Only print variable names and reasons, never the values (they are secret).
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    console.error(`Invalid environment configuration (check server/.env):\n${problems}`);
    process.exit(1);
  }
  if (result.data.CLOUDFLARE_API_TOKEN === 'replace_me') {
    console.error('CLOUDFLARE_API_TOKEN in server/.env is still the placeholder value.');
    process.exit(1);
  }
  return result.data;
}
