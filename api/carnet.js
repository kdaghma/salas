// Fonction serveur : le carnet commun (Supabase), partagé par tous les téléphones du restaurant.
// Opérations : « lire » (ce qui est nouveau), « agir » (appliquer une opération avec les règles),
// « nouveau_service ». Voir api/_carnet.js et docs/CARNET.md.
import { json, verifierAcces, limiterDebit } from "./_commun.js";
import { configCarnet, creerBase, traiterCarnet } from "./_carnet.js";

const TAILLE_MAX = 300 * 1024; // une carte de 1000 produits tient largement

export async function POST(request) {
  const refus = verifierAcces(request)
    || limiterDebit(request, { espace: "carnet:", max: Number(process.env.LIMITE_CARNET_PAR_MINUTE) || 600 });
  if (refus) return refus;

  // Carnet pas encore branché : le téléphone garde tout chez lui, comme avant
  const config = configCarnet();
  if (!config) return json({ actif: false });

  // Taille vérifiée sur le corps réellement reçu (l'en-tête Content-Length peut mentir ou manquer)
  const texte = await request.text().catch(() => "");
  if (texte.length > TAILLE_MAX) return json({ erreur: "Requête trop volumineuse" }, 413);
  let corps;
  try { corps = JSON.parse(texte); } catch { return json({ erreur: "Corps JSON invalide" }, 400); }

  try {
    const [statut, reponse] = await traiterCarnet(corps, { base: creerBase(config), config });
    return json(reponse, statut);
  } catch (e) {
    console.error("Carnet :", e.message);
    return json({ erreur: "Carnet commun indisponible" }, 502);
  }
}
