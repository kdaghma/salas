// Espace responsable (admin.html), réservé au rôle « admin » de la table profils.
// Sans session : retour à la page de connexion. Autre rôle : renvoyé vers sa propre page.
// Le contenu reste caché tant que le rôle n'est pas vérifié auprès de Supabase.
// Attention : cette vérification protège l'AFFICHAGE. Les données réservées aux responsables
// devront être protégées par des règles RLS côté Supabase (docs/CONNEXION.md, « Limites »).
import { chargerConfig, creerAuth, pageDuRole, ErreurConnexion, PAGE_CONNEXION } from "./auth.js";

const $ = (id) => document.getElementById(id);

function dire(texte) {
  $("roue").hidden = true;
  $("attente-texte").hidden = true;
  $("message").className = "message erreur";
  $("message").textContent = texte; // textContent : aucun HTML interprété
  $("reessayer").hidden = false;
}

async function demarrer() {
  try {
    const config = await chargerConfig();
    if (!config) { location.replace(PAGE_CONNEXION); return; }
    const auth = creerAuth(config);
    const session = await auth.sessionValide().catch((e) => { if (e.code === "reseau") throw e; return null; });
    if (!session) { location.replace(PAGE_CONNEXION); return; }

    const profil = await auth.profil(session);
    if (profil?.role !== "admin") { location.replace(pageDuRole(profil?.role) || PAGE_CONNEXION); return; }

    $("prenom").textContent = profil.prenom || "responsable";
    $("attente").hidden = true;
    $("contenu").hidden = false;
    $("deconnexion").addEventListener("click", async () => {
      $("deconnexion").disabled = true;
      await auth.seDeconnecter(); // la session est annulée chez Supabase, puis oubliée ici
      location.replace(PAGE_CONNEXION);
    });
  } catch (e) {
    dire(e instanceof ErreurConnexion ? e.message : "Impossible de vérifier votre compte. Réessayez.");
  }
}

$("reessayer").addEventListener("click", () => location.reload());
demarrer();
