import { defineConfig } from "vitest/config";

// Integration tests hit a real Postgres instance (the local Supabase stack,
// `npx supabase start`) -- see tests/integration/README.md. Kept in a
// separate config/dir from unit tests so `npm run test:unit` never needs a
// database and stays fast enough to run on every save.
export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    // Vitest's 5 s default is meant for unit tests. These go through real
    // Postgres + GoTrue, and a freshly (re)started local stack answers its first
    // logins slowly -- 5 s used to time out the first tests of a run, which then
    // passed on a rerun. A real hang still fails, just later.
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
