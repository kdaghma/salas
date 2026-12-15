// Carnet commun, côté téléphone : copie locale, file d'attente hors ligne, messages de l'équipe.
// Aucune dépendance au navigateur : testable seul (tests/test.mjs).
//
// Fonctionnement :
//   1. Une action est appliquée tout de suite sur le téléphone (réponse immédiate, même sans réseau),
//      puis rangée dans la file d'attente avec un identifiant unique.
//   2. La file est envoyée dans l'ordre à /api/carnet, qui réapplique les VRAIES règles et écrit
//      dans le carnet. Une action déjà reçue (renvoi après coupure) est ignorée par le serveur.
//   3. Le téléphone relit le carnet : c'est le serveur qui gagne. Les actions encore en attente
//      sont rejouées par-dessus, pour ne rien perdre de ce qui n'est pas encore parti.
import { migrerEtat, appliquerOperation } from "./logique.js";

// Messages utiles aux AUTRES téléphones. Les confirmations (« Table 12 : 2 cafés ») restent
// sur le téléphone qui a fait l'action.
export const CATEGORIES_EQUIPE = ["bon_bar", "bon_cuisine", "pret_bar", "pret_cuisine", "rupture"];

export function carnetVide() {
  return { service: null, version: 0, carteVersion: -1, carte: [], vivant: null, journal: [], encaissements: [], dernier: { evenement: 0, encaissement: 0, message: 0 } };
}

// Copie locale illisible (ancienne version, stockage abîmé) : on repart d'un carnet vide
export function carnetValide(c) {
  return c && typeof c === "object" && Array.isArray(c.carte) && Array.isArray(c.journal) && Array.isArray(c.encaissements) && c.dernier && typeof c.dernier === "object"
    ? c : carnetVide();
}

const entier = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);

// Intègre une lecture du serveur. Renvoie le nouveau carnet et les messages arrivés depuis la dernière fois.
export function fusionnerLecture(ancien, rep) {
  const c = structuredClone(carnetValide(ancien));
  const premiere = c.service === null;
  const nouveauService = !premiere && rep.service !== c.service;
  if (nouveauService || premiere) {
    c.journal = [];
    c.encaissements = [];
    c.dernier = { evenement: 0, encaissement: 0, message: 0 };
  }
  c.service = rep.service;
  c.version = entier(rep.version);
  if (Array.isArray(rep.carte)) { c.carte = rep.carte; c.carteVersion = entier(rep.carte_version); }
  c.vivant = rep.etat && typeof rep.etat === "object" ? rep.etat : null;
  for (const j of Array.isArray(rep.journal) ? rep.journal : []) {
    c.journal.push(j.entree);
    c.dernier.evenement = Math.max(c.dernier.evenement, entier(j.id));
  }
  for (const e of Array.isArray(rep.encaissements) ? rep.encaissements : []) {
    c.encaissements.push(e.entree);
    c.dernier.encaissement = Math.max(c.dernier.encaissement, entier(e.id));
  }
  const messages = Array.isArray(rep.messages) ? rep.messages : [];
  for (const m of messages) c.dernier.message = Math.max(c.dernier.message, entier(m.id));
  // À la première lecture (ou au changement de service), les anciens messages ne sont pas redits
  return { carnet: c, messages: premiere || nouveauService ? [] : messages, nouveauService };
}

// État du service tel que le voit le téléphone : le carnet, puis les actions pas encore parties
export function etatDepuisCarnet(c, attente = [], maintenant = new Date().toISOString()) {
  let etat = migrerEtat({
    ...(c.vivant || {}),
    produits: c.carte,
    journal: c.journal,
    encaissements: c.encaissements,
  });
  for (const item of attente) etat = appliquerOperation(etat, item.op, maintenant, item.auteur).etat;
  return etat;
}

// Ce que CE téléphone doit entendre parmi les messages des autres :
// pas les siens, seulement les catégories d'équipe que son poste écoute,
// et un message adressé à une personne (« pour ») ne va qu'à elle.
export function messagesAEntendre(messages, { appareil, nom, ecoute }) {
  return messages.filter((m) =>
    m && m.appareil !== appareil
    && CATEGORIES_EQUIPE.includes(m.categorie)
    && (!m.pour || m.pour === nom)
    && ecoute(m.categorie));
}

// Le serveur a-t-il dit autre chose d'important que le téléphone ? (ex. produit épuisé entre-temps)
export function corrections(messagesServeur, textesLocaux) {
  const locaux = new Set(textesLocaux || []);
  return (messagesServeur || []).filter((m) => m.priorite <= 2 && !locaux.has(m.texte));
}

// Identifiant d'action : 32 caractères aléatoires (anti-doublon côté serveur)
export function nouvelIdentifiant(aleatoire) {
  return [...aleatoire(16)].map((o) => o.toString(16).padStart(2, "0")).join("");
}
