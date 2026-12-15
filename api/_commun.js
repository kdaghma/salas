// Outils partagés par les fonctions serveur.
// Vercel ignore les fichiers qui commencent par « _ » : celui-ci n'est pas une adresse publique.
import { createHash, timingSafeEqual } from "node:crypto";

export function json(objet, status = 200) {
  return new Response(JSON.stringify(objet), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// Comparaison en temps constant : la durée de réponse ne révèle rien du bon code
function egal(a, b) {
  const ha = createHash("sha256").update(String(a)).digest();
  const hb = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

// Renvoie une réponse d'erreur si le code d'accès est faux, sinon null
export function verifierAcces(request) {
  const code = request.headers.get("x-code-acces") || "";
  if (!process.env.APP_CODE || !egal(code, process.env.APP_CODE)) {
    return json({ erreur: "Code d'accès invalide" }, 401);
  }
  return null;
}

// Pareil, et la clé Mistral doit exister (transcription, compréhension)
export function verifierCode(request) {
  const refus = verifierAcces(request);
  if (refus) return refus;
  if (!process.env.MISTRAL_API_KEY) {
    return json({ erreur: "Clé MISTRAL_API_KEY absente dans Vercel" }, 500);
  }
  return null;
}

// ---------- Limite de débit (faille 106 : abus de l'API, facture Mistral) ----------
// Compteur en mémoire, par adresse IP, sur une fenêtre glissante d'une minute.
// Vercel peut lancer plusieurs instances : chacune a son compteur. C'est un premier rempart ;
// la règle « Rate limit » du pare-feu Vercel (docs/MAINTENANCE.md) protège toutes les instances.
const appels = new Map();
const FENETRE = 60_000;

export function adresseIP(request) {
  return (request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "inconnue").trim().slice(0, 64);
}

// espace : chaque adresse a son propre compteur (le carnet, très appelé, ne consomme pas
// le crédit de l'IA ; tous les téléphones d'un restaurant partagent souvent la même adresse IP)
export function limiterDebit(request, { max = Number(process.env.LIMITE_PAR_MINUTE) || 30, maintenant = Date.now(), espace = "" } = {}) {
  const cle = espace + adresseIP(request);
  const recents = (appels.get(cle) || []).filter((t) => maintenant - t < FENETRE);
  if (recents.length >= max) {
    appels.set(cle, recents);
    const attente = Math.ceil((FENETRE - (maintenant - recents[0])) / 1000);
    const rep = json({ erreur: "Trop de demandes, réessayez dans un instant" }, 429);
    rep.headers.set("Retry-After", String(Math.max(1, attente)));
    return rep;
  }
  recents.push(maintenant);
  appels.set(cle, recents);
  // Mémoire bornée : on oublie les adresses inactives
  if (appels.size > 5000) for (const [k, v] of appels) if (!v.length || maintenant - v.at(-1) >= FENETRE) appels.delete(k);
  return null;
}
export const viderCompteurs = () => appels.clear(); // pour les tests

// Refuse un corps trop gros avant même de le lire (déni de service)
export function tropGros(request, max) {
  const taille = Number(request.headers.get("content-length") || 0);
  return taille > max ? json({ erreur: "Requête trop volumineuse" }, 413) : null;
}

// Erreur côté Mistral : le détail reste dans les journaux Vercel, jamais envoyé au téléphone
export async function erreurMistral(rep) {
  const detail = await rep.text().catch(() => "");
  console.error(`Mistral ${rep.status} : ${detail.slice(0, 500)}`);
  const message = rep.status === 429 ? "Trop de demandes, réessayez dans un instant" : `Le service de reconnaissance a répondu ${rep.status}`;
  return json({ erreur: message }, 502);
}
