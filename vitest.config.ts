import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // index.ts is re-exports only; interfaces/** and MaybePromise.ts are
      // type-only files with no runtime code to measure.
      exclude: ["src/index.ts", "src/interfaces/**", "src/MaybePromise.ts"],
      reporter: ["text", "lcov"],
      // Floors just under current coverage (codecov.yml carries the same level).
      thresholds: { statements: 99, branches: 98, functions: 98, lines: 99 },
    },
  },
});
