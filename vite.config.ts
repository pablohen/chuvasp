import { fileURLToPath } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  plugins: [
    tanstackStart(),
    // São Paulo: next to the users, the database and the data sources.
    nitro({
      preset: process.env.VERCEL ? "vercel" : "bun",
      vercel: { functions: { regions: ["gru1"], maxDuration: 60 } },
    }),
    viteReact(),
  ],
});
