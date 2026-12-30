import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/**/*.test.ts', 'packages/**/*.test.ts'],
    // Password hashing is slow on purpose, and slower still on a busy computer.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
