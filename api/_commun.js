// Outils partagés par les fonctions serveur.
// Vercel ignore les fichiers qui commencent par « _ » : celui-ci n'est pas une adresse publique.

export function json(objet, status = 200) {
  return new Response(JSON.stringify(objet), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

// Renvoie une réponse d'erreur si le code d'accès est faux, sinon null
export function verifierCode(request) {
  const code = request.headers.get("x-code-acces") || "";
  if (!process.env.APP_CODE || code !== process.env.APP_CODE) {
    return json({ erreur: "Code d'accès invalide" }, 401);
  }
  if (!process.env.MISTRAL_API_KEY) {
    return json({ erreur: "Clé MISTRAL_API_KEY absente dans Vercel" }, 500);
  }
  return null;
}
