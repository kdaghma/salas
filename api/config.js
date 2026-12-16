// Fonction serveur : donne à la page de connexion (login.html) l'adresse Supabase et la clé PUBLIQUE
// (anon / publishable). Ces deux valeurs sont faites pour le navigateur : ce sont les règles RLS de
// supabase/migrations/ qui protègent les données. Pas de code d'accès ici : la page de connexion
// doit pouvoir s'ouvrir avant tout. La clé secrète n'est jamais renvoyée (configPublique la refuse,
// même collée par erreur dans SUPABASE_ANON_KEY). Voir docs/CONNEXION.md.
import { json, limiterDebit } from "./_commun.js";
import { configPublique } from "./_carnet.js";

export function GET(request) {
  const refus = limiterDebit(request, { espace: "config:", max: Number(process.env.LIMITE_CONFIG_PAR_MINUTE) || 120 });
  if (refus) return refus;
  const config = configPublique();
  return json(config ? { actif: true, ...config } : { actif: false });
}
