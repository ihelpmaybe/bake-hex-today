import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { port: 5177, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true },
  resolve: {
    alias: {
      "bake-family-kit": path.resolve(__dirname, "../bake-family-kit/src/index.ts"),
    },
  },
});
