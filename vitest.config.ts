import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
})
