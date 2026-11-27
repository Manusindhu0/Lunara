import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Integration suites share the PostgreSQL test database and singleton sequence rows
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
