import path from "node:path";
import { defineConfig } from "vitest/config";

const local = (file: string) => path.resolve(import.meta.dirname, file);

export default defineConfig({
  resolve: {
    alias: {
      "@": local("src"),
      // Next.js handles this import itself. Outside Next.js it would throw.
      "server-only": local("tests/empty.ts"),
    },
  },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        extends: true,
        test: {
          name: "db",
          include: ["tests/db/**/*.test.ts"],
          globalSetup: "tests/db/setup.ts",
          testTimeout: 15_000,
        },
      },
    ],
  },
});
