import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: "./",
  publicDir: "public",
  build: { chunkSizeWarningLimit: 900 },
  test: { include: ["src/**/*.test.ts", "scripts/**/*.test.ts"] },
});
