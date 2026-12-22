/// <reference types="vitest" />
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

import { dayPlanRuntimeCaching } from "./src/shared/config/pwaCache";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "src"),
    },
  },
  server: {
    proxy: {
      "/api": "http://localhost:3001",
    },
  },
  preview: {
    proxy: {
      "/api": "http://localhost:3001",
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      devOptions: {
        enabled: true,
        navigateFallbackAllowlist: [/^\//],
      },
      workbox: {
        runtimeCaching: [dayPlanRuntimeCaching],
      },
      includeAssets: ["pwa-192x192.png", "pwa-512x512.png"],
      manifest: {
        name: "План на сегодня",
        short_name: "План",
        lang: "ru",
        start_url: "/",
        scope: "/",
        theme_color: "#ffffff",
        background_color: "#ffffff",
        display: "standalone",
        icons: [
          {
            src: "pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/shared/config/tests/setup.ts",
    css: false,
    include: [
      "src/**/*.{test,spec}.{ts,tsx}",
      "server/**/*.test.ts",
      "scripts/**/*.test.ts",
      "agent-evals/**/*.test.ts",
    ],
  },
});
