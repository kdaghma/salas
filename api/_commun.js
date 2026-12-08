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
export function verifierCode(request) {
  const code = request.headers.get("x-code-acces") || "";
  if (!process.env.APP_CODE || !egal(code, process.env.APP_CODE)) {
    return json({ erreur: "Code d'accès invalide" }, 401);
  }
  if (!process.env.MISTRAL_API_KEY) {
    return json({ erreur: "Clé MISTRAL_API_KEY absente dans Vercel" }, 500);
  }
  return null;
}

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
