// Demande d'essai gratuit (formulaire de l'accueil) : les règles, communes à la page (login.js), qui
// aide la personne à corriger, et à la fonction serveur (api/contact.js), qui les réapplique toujours
// (le navigateur ne fait jamais foi). La base les vérifie une troisième fois
// (supabase/migrations/…_demandes_essai.sql). Sans DOM ni réseau : testé par tests/test.mjs.
// Voir docs/SECURITE.md, « Formulaire d'essai ».

// Taille du restaurant (liste fermée : la base refuse toute autre valeur)
export const COUVERTS = Object.freeze({
  "moins-50": "Moins de 50",
  "50-100": "50 à 100",
  "100-200": "100 à 200",
  "plus-200": "Plus de 200",
});
export const DELAI_MIN = 2500;      // ms entre l'ouverture de la page et l'envoi : un robot va plus vite
export const TAILLE_MAX = 8 * 1024; // caractères : une demande tient largement dans 8 Ko

// Même format d'e-mail que la page de connexion (auth.js)
const FORMAT_EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
const FORMAT_TELEPHONE = /^\+?[0-9 ().-]{6,20}$/;
// Caractères invisibles ou dangereux à l'affichage : contrôles, largeur nulle, inversion du sens
// d'écriture (un nom pourrait s'afficher autrement qu'il n'est écrit)
const INVISIBLES = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;
// Début de formule de tableur (=, +, -, @) : refusé dans les champs courts (injection à l'export)
const FORMULE = /^[=+\-@]/;

const longueur = (texte) => [...texte].length; // en caractères, comme char_length dans la base

// Texte d'une ligne : caractères invisibles retirés, espaces resserrés
function ligne(valeur) {
  if (typeof valeur !== "string") return "";
  return valeur.normalize("NFC").replace(INVISIBLES, "").replace(/\s+/g, " ").trim();
}

// Paragraphe : les retours à la ligne restent (deux lignes vides au plus)
function paragraphe(valeur) {
  if (typeof valeur !== "string") return "";
  return valeur.normalize("NFC").replace(/\r\n?/g, "\n").replace(INVISIBLES, "").replace(/\t/g, " ")
    .replace(/\n{3,}/g, "\n\n").trim();
}

// Robot ? Champ caché rempli, ou envoi trop rapide. Le serveur répond alors « merci » sans rien
// enregistrer : le robot n'apprend pas qu'il a été repéré.
export function estUnRobot(corps) {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return false; // refusé plus loin
  const piege = Object.hasOwn(corps, "site") ? corps.site : "";
  const delai = Object.hasOwn(corps, "delai") ? corps.delai : NaN;
  return piege !== "" || !Number.isFinite(delai) || delai < DELAI_MIN;
}

// Vérifie et nettoie une demande. Renvoie { demande } (seulement les colonnes de la table), ou
// { erreur, champ } avec un message en français et le champ à corriger.
export function verifierDemande(corps) {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { erreur: "Demande invalide.", champ: "" };
  const lire = (nom) => (Object.hasOwn(corps, nom) ? corps[nom] : undefined); // jamais le prototype
  const refus = (erreur, champ) => ({ erreur, champ });

  const restaurant = ligne(lire("restaurant"));
  if (longueur(restaurant) < 2) return refus("Indiquez le nom du restaurant.", "restaurant");
  if (longueur(restaurant) > 80) return refus("Nom du restaurant trop long (80 caractères au plus).", "restaurant");
  if (FORMULE.test(restaurant)) return refus("Le nom du restaurant ne peut pas commencer par =, +, - ou @.", "restaurant");

  const nom = ligne(lire("nom"));
  if (longueur(nom) < 2) return refus("Indiquez votre nom.", "nom");
  if (longueur(nom) > 80) return refus("Nom trop long (80 caractères au plus).", "nom");
  if (FORMULE.test(nom)) return refus("Le nom ne peut pas commencer par =, +, - ou @.", "nom");

  const email = ligne(lire("email")).toLowerCase();
  if (email.length > 254 || !FORMAT_EMAIL.test(email)) return refus("Adresse e-mail invalide.", "email");

  const telephone = ligne(lire("telephone"));
  if (telephone && (!FORMAT_TELEPHONE.test(telephone) || telephone.replace(/\D/g, "").length < 6)) {
    return refus("Numéro de téléphone invalide.", "telephone");
  }

  const ville = ligne(lire("ville"));
  if (longueur(ville) > 80) return refus("Nom de ville trop long (80 caractères au plus).", "ville");
  if (FORMULE.test(ville)) return refus("La ville ne peut pas commencer par =, +, - ou @.", "ville");

  const couverts = lire("couverts") ?? "";
  if (couverts !== "" && !(typeof couverts === "string" && Object.hasOwn(COUVERTS, couverts))) {
    return refus("Choisissez le nombre de couverts dans la liste.", "couverts");
  }

  const message = paragraphe(lire("message"));
  if (longueur(message) > 1000) return refus("Message trop long (1000 caractères au plus).", "message");

  if (lire("accord") !== true) return refus("Cochez la case d'accord pour que nous puissions vous recontacter.", "accord");

  return {
    demande: {
      restaurant, nom, email,
      telephone: telephone || null,
      ville: ville || null,
      couverts: couverts || null,
      message: message || null,
      accord: true,
    },
  };
}
