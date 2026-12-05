/// <reference types="vitest/config" />
import path from "path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    // Component tests run in jsdom; no network (AGENTS rule 6).
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // The contrast test reads the theme tokens from index.css (ADR 0042 §6); other CSS stays empty.
    css: { include: [/index\.css/] },
  },
  server: {
    host: "0.0.0.0",   // required for Docker port binding
    port: 5176,
    proxy: {
      // Proxy /api and /actuator to the Spring API.
      // VITE_API_PROXY_TARGET is set in Docker Compose (uses "api" service name).
      // Falls back to localhost:8084 for running Vite directly on the host.
      "/api": {
        target: process.env.VITE_API_PROXY_TARGET ?? "http://localhost:8084",
        changeOrigin: true,
      },
      "/actuator": {
        target: process.env.VITE_API_PROXY_TARGET ?? "http://localhost:8084",
        changeOrigin: true,
      },
    },
  },
});
