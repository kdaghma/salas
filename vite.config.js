// Vite : compile l'interface React (src/) vers dist/, publié par Vercel.
// Les fonctions serveur (api/) ne passent pas par Vite : Vercel les déploie telles quelles.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const page = (nom) => fileURLToPath(new URL(nom, import.meta.url));
const version = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

// Remplace {{VERSION}} par la version de package.json dans les pages HTML (badge de login.html)
const versionDansLesPages = { name: "version-dans-les-pages", transformIndexHtml: (html) => html.replaceAll("{{VERSION}}", version) };

export default defineConfig({
  plugins: [react(), versionDansLesPages],
  build: {
    outDir: "dist",
    sourcemap: false,            // pas de code source lisible publié
    assetsInlineLimit: 0,        // aucun fichier transformé en data: (CSP plus simple à vérifier)
    // Three.js (la maquette 3D de l'accueil) pèse ~580 kB : il est chargé à la demande (import() dans
    // login.js), jamais avec la caisse ni avec l'espace admin. Le seuil évite un avertissement inutile.
    chunkSizeWarningLimit: 650,
    // Trois pages : la caisse (React), la connexion et l’espace admin (JavaScript simple, sans React)
    rollupOptions: {
      input: { index: page("index.html"), login: page("login.html"), admin: page("admin.html") },
    },
  },
});
