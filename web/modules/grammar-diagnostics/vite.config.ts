import { defineConfig } from "vite";
export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 5172,
    strictPort: true,
    fs: {
      allow: [".", "../../../src", "../../../rules", "../../../shared"],
    },
  },
  build: { target: "es2022" },
});
