import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GITHUB_PAGES is set by the Pages workflow so assets load from /atlasgraph/.
export default defineConfig({
  base: process.env.GITHUB_PAGES ? "/atlasgraph/" : "/",
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{js,jsx}"],
  },
});
