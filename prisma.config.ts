import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

// .env is the production fallback; .env.development (gitignored, not
// committed) overrides it for local CLI usage (migrate dev, generate, etc.)
// so schema changes land on the dev database by default, not production.
// On Vercel neither file exists — the project's environment variables are
// used instead.
loadEnv({ quiet: true });
loadEnv({ path: ".env.development", override: true, quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Migrations need a direct (non-pooled) connection. Locally that's
    // DIRECT_URL; on Vercel the Neon integration provides it as
    // DATABASE_URL_UNPOOLED. Falls back to "" (not a thrown error) so
    // `prisma generate` still works in a build with neither set.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL_UNPOOLED ?? "",
  },
});
