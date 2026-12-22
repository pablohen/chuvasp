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
      vercel: {
        functions: {
          // Nitro reads "1.5.x" in vercel.json as "bun1.x", which Vercel runs as 1.3.
          runtime: "bun1.5.x",
          regions: ["gru1"],
          maxDuration: 60,
        },
      },
    }),
    viteReact(),
  ],
});
