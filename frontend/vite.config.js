import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { fileURLToPath } from "node:url";

const path = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [tanstackRouter({ target: "react", disableTypes: true, generatedRouteTree: "./src/routeTree.gen.js" }), react(), tailwindcss()],
  resolve: { alias: { "@": path("./src"), "@tanstack/react-start": path("./src/shims/react-start.js") } },
  server: { proxy: { "/api": "http://localhost:8080" } },
});
