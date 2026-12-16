// Fonction serveur : reçoit une demande d'essai gratuit (formulaire de l'accueil, login.html) et la
// range dans la table « demandes_essai » de Supabase. Formulaire public : pas de code d'accès.
// La clé secrète reste ici (Vercel) et, pour cette table, ne permet que d'AJOUTER une demande
// (ni lire, ni modifier, ni effacer : voir supabase/migrations/…_demandes_essai.sql).
// Protections : limite par adresse, même origine, JSON seulement, taille bornée, règles de
// contact.js réappliquées, piège à robots, aucun détail interne renvoyé. Voir docs/SECURITE.md.
import { json, limiterDebit } from "./_commun.js";
import { configCarnet } from "./_carnet.js";
import { estUnRobot, verifierDemande, TAILLE_MAX } from "../contact.js";

const INDISPONIBLE = "Envoi impossible pour le moment. Réessayez dans quelques minutes.";

// Un autre site ne peut pas faire envoyer ce formulaire par le navigateur de ses visiteurs
function memeOrigine(request) {
  const origine = request.headers.get("origin");
  if (!origine) return true; // pas un navigateur (ou ancien) : les autres contrôles s'appliquent
  try {
    const hote = new URL(origine).host;
    return [request.headers.get("x-forwarded-host"), request.headers.get("host")].includes(hote);
  } catch {
    return false;
  }
}

export async function POST(request) {
  const refus = limiterDebit(request, { espace: "contact:", max: Number(process.env.LIMITE_CONTACT_PAR_MINUTE) || 5 });
  if (refus) return refus;
  if (!memeOrigine(request)) return json({ erreur: "Origine refusée" }, 403);
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
    return json({ erreur: "Format refusé" }, 415);
  }

  // Table pas encore branchée (variables Supabase absentes dans Vercel)
  const config = configCarnet();
  if (!config) return json({ erreur: INDISPONIBLE }, 503);

  // Taille vérifiée sur le corps réellement reçu (l'en-tête Content-Length peut mentir ou manquer)
  const texte = await request.text().catch(() => "");
  if (texte.length > TAILLE_MAX) return json({ erreur: "Demande trop longue" }, 413);
  let corps;
  try { corps = JSON.parse(texte); } catch { return json({ erreur: "Demande invalide" }, 400); }

  if (estUnRobot(corps)) return json({ ok: true }); // « merci », mais rien n'est enregistré
  const { demande, erreur, champ } = verifierDemande(corps);
  if (erreur) return json({ erreur, champ }, 400);

  try {
    const rep = await fetch(`${config.url}/rest/v1/demandes_essai`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=minimal", // la clé ne peut pas relire la table : on ne demande rien en retour
        apikey: config.cle,
        // Les nouvelles clés (sb_secret_…) ne vont que dans « apikey » ; les anciennes (JWT) aussi en Bearer
        ...(config.cle.startsWith("sb_") ? {} : { Authorization: `Bearer ${config.cle}` }),
      },
      body: JSON.stringify(demande),
      signal: AbortSignal.timeout(10_000),
    });
    if (!rep.ok) {
      // Le code reste dans les journaux Vercel (sans le contenu de la demande), jamais envoyé au navigateur
      const detail = await rep.text().catch(() => "");
      throw new Error(`Supabase demandes_essai ${rep.status} : ${detail.replace(/\(.*\)/s, "(…)").slice(0, 200)}`);
    }
  } catch (e) {
    console.error("Contact :", e.message);
    return json({ erreur: INDISPONIBLE }, 502);
  }
  return json({ ok: true }, 201);
}
