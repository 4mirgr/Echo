import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: "./",
  publicDir: "public",
  build: {
    // Syntax floor, not a claim that every engine/version has been tested.
    // Runtime capabilities are checked before importing the workstation.
    target: ["chrome90", "edge90", "firefox90", "safari14.1"],
    chunkSizeWarningLimit: 900,
  },
  test: { include: ["src/**/*.test.ts", "scripts/**/*.test.ts"] },
});
