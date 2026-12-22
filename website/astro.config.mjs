// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import press from "@fumapress/astro";

export default defineConfig({
  site: "https://chandra447.github.io",
  base: "/pi-shake",
  integrations: [
    press({
      collections: { docs: { dir: "content" } },
      components: "./src/mdx-components.tsx",
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    // The artwork is shared with the README.
    server: { fs: { allow: [".."] } },
  },
});
