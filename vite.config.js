// Vite : compile l'interface React (src/) vers dist/, publié par Vercel.
// Les fonctions serveur (api/) ne passent pas par Vite : Vercel les déploie telles quelles.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const page = (nom) => fileURLToPath(new URL(nom, import.meta.url));

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    sourcemap: false,            // pas de code source lisible publié
    assetsInlineLimit: 0,        // aucun fichier transformé en data: (CSP plus simple à vérifier)
    // Trois pages : la caisse (React), la connexion et l’espace admin (JavaScript simple, sans React)
    rollupOptions: {
      input: { index: page("index.html"), login: page("login.html"), admin: page("admin.html") },
    },
  },
});
