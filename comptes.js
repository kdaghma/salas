// Comptes, types de poste, droits et écoute (ce que chaque poste entend dans l'oreillette).
// Comme logique.js, ce fichier ne dépend ni du navigateur ni de l'IA : il est testable seul.
// Seul un compte de type « directeur » peut modifier l'équipe et les réglages.

// ---------- Ce qu'un poste a le droit de faire ----------
export const DROITS = [
  { id: "commander", nom: "Ouvrir une table et prendre une commande", detail: "y compris noter une allergie" },
  { id: "envoyer", nom: "Envoyer au bar et en cuisine" },
  { id: "confirmer_allergie", nom: "Confirmer un plat malgré une allergie", detail: "« envoie quand même »" },
  { id: "annuler", nom: "Annuler une ligne" },
  { id: "annuler_tout", nom: "Tout annuler sur une table" },
  { id: "fermer_table", nom: "Fermer une table" },
  { id: "encaisser", nom: "Éditer l'addition et encaisser", detail: "ferme la table une fois payée" },
  { id: "ruptures", nom: "Déclarer une rupture, remettre en vente" },
  { id: "bons_bar", nom: "Écran bar : marquer les bons prêts" },
  { id: "bons_cuisine", nom: "Écran cuisine : marquer les bons prêts" },
  { id: "carte", nom: "Importer la carte, lancer un nouveau service" },
];

// ---------- Ce qu'un poste entend dans l'oreillette ----------
// Chaque message de logique.js porte une de ces catégories. « systeme » (refus de droit,
// phrase non comprise…) est toujours entendu : on ne peut pas le désactiver.
export const ECOUTES = [
  { id: "commande", nom: "Réponses aux commandes", detail: "table ouverte, commande notée, bouteille ou verre ?, envoyé" },
  { id: "allergie", nom: "Alertes allergie" },
  { id: "rupture", nom: "Ruptures et alternatives à proposer" },
  { id: "annulation", nom: "Annulations" },
  { id: "bon_bar", nom: "Nouveaux bons pour le bar" },
  { id: "bon_cuisine", nom: "Nouveaux bons pour la cuisine" },
  { id: "pret_bar", nom: "Commandes prêtes au bar" },
  { id: "pret_cuisine", nom: "Plats prêts en cuisine" },
];

const TOUS_DROITS = DROITS.map((d) => d.id);
const TOUTES_ECOUTES = ECOUTES.map((e) => e.id);

// Droit(s) nécessaire(s) pour chaque action de logique.js (inconnu : aucun droit)
const DROIT_ACTION = {
  ouvrir_table: ["commander"], commande: ["commander"], allergie: ["commander"],
  envoyer: ["envoyer"], annuler: ["annuler"], annuler_tout: ["annuler_tout"],
  remplacer: ["commander", "annuler"],
  rupture: ["ruptures"], reappro: ["ruptures"],
};

// Délais de verrouillage automatique proposés au directeur (minutes ; 0 = jamais)
export const DELAIS_VERROUILLAGE = [0, 2, 5, 10, 15, 30, 60];
export const VERSION_EQUIPE = 2;

export const DIRECTEUR = "directeur";

export function equipeInitiale() {
  return {
    roles: [
      { id: DIRECTEUR, nom: "Directeur", systeme: true, droits: TOUS_DROITS, ecoute: TOUTES_ECOUTES },
      { id: "responsable", nom: "Responsable de salle", droits: TOUS_DROITS, ecoute: TOUTES_ECOUTES },
      {
        id: "serveur", nom: "Serveur",
        droits: ["commander", "envoyer", "confirmer_allergie", "annuler", "fermer_table", "encaisser"],
        ecoute: ["commande", "allergie", "rupture", "annulation", "pret_bar", "pret_cuisine"],
      },
      { id: "barman", nom: "Barman", droits: ["bons_bar", "ruptures"], ecoute: ["bon_bar", "allergie", "rupture", "annulation"] },
      { id: "cuisinier", nom: "Cuisinier", droits: ["bons_cuisine", "ruptures"], ecoute: ["bon_cuisine", "allergie", "rupture", "annulation"] },
    ],
    comptes: [],
    reglages: reglagesInitiaux(),
    compteur: 0,
    version: VERSION_EQUIPE,
  };
}

function reglagesInitiaux() {
  return { codeServeur: "", verrouillageMinutes: 15, vocabulaire: "", secoursHash: "" };
}

// Met à niveau une équipe enregistrée par une ancienne version de l'appli
export function migrerEquipe(source) {
  const equipe = structuredClone(source);
  equipe.reglages = { ...reglagesInitiaux(), ...(equipe.reglages || {}) };
  if ((equipe.version || 1) < 2) {
    // 0.6.0 : nouveau droit « encaisser », donné à ceux qui pouvaient fermer une table
    for (const r of equipe.roles) if (r.droits.includes("fermer_table") && !r.droits.includes("encaisser")) r.droits.push("encaisser");
  }
  const directeur = equipe.roles.find((r) => r.id === DIRECTEUR);
  if (directeur) directeur.droits = TOUS_DROITS;
  equipe.version = VERSION_EQUIPE;
  return equipe;
}

// ---------- Lecture ----------
export const roleDe = (equipe, compte) => equipe.roles.find((r) => r.id === compte?.roleId) || null;
export const estDirecteur = (equipe, compte) => compte?.roleId === DIRECTEUR && equipe.comptes.some((c) => c.id === compte.id);

export function peut(role, droit) {
  if (!role) return false;
  return role.id === DIRECTEUR || role.droits.includes(droit);
}

export function entend(role, categorie) {
  if (categorie === "systeme" || !categorie) return true;
  return !!role && role.ecoute.includes(categorie);
}

// Onglets visibles selon les droits
export function vuesAutorisees(role) {
  const p = (d) => peut(role, d);
  const vues = [];
  if (p("commander") || p("envoyer") || p("annuler") || p("annuler_tout")) vues.push("service");
  if (p("commander") || p("envoyer") || p("fermer_table")) vues.push("salle");
  if (p("bons_bar")) vues.push("bar");
  if (p("bons_cuisine")) vues.push("cuisine");
  if (p("carte") || p("ruptures")) vues.push("carte");
  if (role?.id === DIRECTEUR) vues.push("equipe");
  return vues;
}

// Retire les actions que ce poste n'a pas le droit de faire, et explique pourquoi
export function filtrerActions(actions, role) {
  const autorisees = [];
  const messages = [];
  const refus = (texte) => messages.push({ priorite: 2, texte, categorie: "systeme" });
  for (const a of Array.isArray(actions) ? actions : []) {
    if (!a || typeof a !== "object") continue;
    // Object.hasOwn : un type « constructor » ou « __proto__ » ne doit rien trouver
    const droits = typeof a?.type === "string" && Object.hasOwn(DROIT_ACTION, a.type) ? DROIT_ACTION[a.type] : [];
    const manquant = droits.find((d) => !peut(role, d));
    if (manquant) {
      refus(`${DROITS.find((d) => d.id === manquant).nom} : non autorisé pour ${role?.nom || "ce poste"}.`);
      continue;
    }
    if (a.type === "envoyer" && a.confirmer && !peut(role, "confirmer_allergie")) {
      refus(`Confirmer une allergie : non autorisé pour ${role?.nom || "ce poste"}. Demandez à un responsable.`);
      autorisees.push({ ...a, confirmer: false });
      continue;
    }
    autorisees.push(a);
  }
  return { autorisees, messages };
}

// ---------- Modifications (réservées au directeur) ----------
// Chaque fonction renvoie { equipe, erreur } et ne modifie jamais l'équipe reçue.
function modifier(equipeSource, auteur, fn) {
  if (!estDirecteur(equipeSource, auteur)) return { equipe: equipeSource, erreur: "Seul le directeur peut modifier l'équipe et les réglages." };
  const equipe = structuredClone(equipeSource);
  const erreur = fn(equipe);
  return erreur ? { equipe: equipeSource, erreur } : { equipe, erreur: null };
}

// Noms : normalisés (NFKC) pour que deux écritures « identiques » ne fassent pas deux comptes
const nomPropre = (nom) => String(nom ?? "").normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
const memeNom = (a, b) => a.normalize("NFKC").toLocaleLowerCase("fr") === b.normalize("NFKC").toLocaleLowerCase("fr");

// Code PIN : 4 à 6 chiffres (6 pour un directeur), ni répété (1111) ni suite (1234, 9876).
// Renvoie le problème, ou null.
export const LONGUEUR_PIN_DIRECTEUR = 6;
export const longueurPin = (roleId) => (roleId === DIRECTEUR ? LONGUEUR_PIN_DIRECTEUR : 4);
export function pinValide(pin, longueurMin = 4) {
  const p = String(pin ?? "");
  if (!/^\d{4,6}$/.test(p)) return "Le code PIN doit faire 4 à 6 chiffres.";
  if (p.length < longueurMin) return `Le code PIN d'un directeur doit faire ${longueurMin} chiffres.`;
  if (/^(\d)\1+$/.test(p)) return "Code PIN trop simple : évitez les chiffres répétés.";
  const pas = [...p].map((c, i, t) => (i ? Number(c) - Number(t[i - 1]) : 0)).slice(1);
  if (pas.every((d) => d === 1) || pas.every((d) => d === -1)) return "Code PIN trop simple : évitez les suites (1234).";
  return null;
}
const filtrer = (liste, permis) => [...new Set((liste || []).filter((x) => permis.includes(x)))];

// Premier lancement : crée le compte directeur. Impossible s'il existe déjà des comptes.
export function installer(equipeSource, { nom, pinHash, codeServeur, secoursHash }) {
  if (equipeSource.comptes.length) return { equipe: equipeSource, erreur: "L'équipe est déjà installée." };
  if (!nomPropre(nom)) return { equipe: equipeSource, erreur: "Indiquez votre nom." };
  if (!pinHash) return { equipe: equipeSource, erreur: "Code PIN manquant." };
  const equipe = structuredClone(equipeSource);
  equipe.comptes.push({ id: "C" + ++equipe.compteur, nom: nomPropre(nom), roleId: DIRECTEUR, pinHash });
  equipe.reglages.codeServeur = String(codeServeur ?? "").trim().slice(0, 200);
  equipe.reglages.secoursHash = String(secoursHash ?? "");
  return { equipe, erreur: null };
}

export function enregistrerRole(equipeSource, auteur, { id, nom, droits, ecoute }) {
  return modifier(equipeSource, auteur, (equipe) => {
    const n = nomPropre(nom);
    if (!n) return "Le type de poste doit avoir un nom.";
    if (equipe.roles.some((r) => r.id !== id && memeNom(r.nom, n))) return `Le type « ${n} » existe déjà.`;
    let role = id && equipe.roles.find((r) => r.id === id);
    if (id && !role) return "Type de poste introuvable.";
    if (!role) { role = { id: "R" + ++equipe.compteur }; equipe.roles.push(role); }
    role.nom = n;
    // Le directeur garde toujours tous les droits ; seule son écoute est réglable
    role.droits = role.id === DIRECTEUR ? TOUS_DROITS : filtrer(droits, TOUS_DROITS);
    role.ecoute = filtrer(ecoute, TOUTES_ECOUTES);
  });
}

export function supprimerRole(equipeSource, auteur, id) {
  return modifier(equipeSource, auteur, (equipe) => {
    const role = equipe.roles.find((r) => r.id === id);
    if (!role) return "Type de poste introuvable.";
    if (role.id === DIRECTEUR) return "Le type Directeur ne peut pas être supprimé.";
    const n = equipe.comptes.filter((c) => c.roleId === id).length;
    if (n) return `${n} compte(s) utilisent encore ce type de poste.`;
    equipe.roles = equipe.roles.filter((r) => r.id !== id);
  });
}

export function enregistrerCompte(equipeSource, auteur, { id, nom, roleId, pinHash }) {
  return modifier(equipeSource, auteur, (equipe) => {
    const n = nomPropre(nom);
    if (!n) return "Le compte doit avoir un nom.";
    if (equipe.comptes.some((c) => c.id !== id && memeNom(c.nom, n))) return `Un compte « ${n} » existe déjà.`;
    if (!equipe.roles.some((r) => r.id === roleId)) return "Choisissez un type de poste.";
    let compte = id && equipe.comptes.find((c) => c.id === id);
    if (id && !compte) return "Compte introuvable.";
    if (!compte) {
      if (!pinHash) return "Choisissez un code PIN pour ce compte.";
      compte = { id: "C" + ++equipe.compteur };
      equipe.comptes.push(compte);
    }
    if (compte.roleId === DIRECTEUR && roleId !== DIRECTEUR && equipe.comptes.filter((c) => c.roleId === DIRECTEUR).length === 1) {
      return "Il doit rester au moins un directeur.";
    }
    compte.nom = n;
    compte.roleId = roleId;
    if (pinHash) compte.pinHash = pinHash;
  });
}

export function supprimerCompte(equipeSource, auteur, id) {
  return modifier(equipeSource, auteur, (equipe) => {
    const compte = equipe.comptes.find((c) => c.id === id);
    if (!compte) return "Compte introuvable.";
    if (compte.id === auteur.id) return "Vous ne pouvez pas supprimer votre propre compte.";
    if (compte.roleId === DIRECTEUR && equipe.comptes.filter((c) => c.roleId === DIRECTEUR).length === 1) return "Il doit rester au moins un directeur.";
    equipe.comptes = equipe.comptes.filter((c) => c.id !== id);
  });
}

// Seuls les réglages fournis sont modifiés
export function enregistrerReglages(equipeSource, auteur, { codeServeur, verrouillageMinutes, vocabulaire, secoursHash } = {}) {
  return modifier(equipeSource, auteur, (equipe) => {
    if (codeServeur !== undefined) equipe.reglages.codeServeur = String(codeServeur ?? "").trim().slice(0, 200);
    if (verrouillageMinutes !== undefined) {
      const m = Number(verrouillageMinutes);
      if (!DELAIS_VERROUILLAGE.includes(m)) return "Délai de verrouillage non proposé.";
      equipe.reglages.verrouillageMinutes = m;
    }
    if (vocabulaire !== undefined) equipe.reglages.vocabulaire = vocabulairePropre(vocabulaire);
    if (secoursHash !== undefined) equipe.reglages.secoursHash = String(secoursHash ?? "");
  });
}

// Vocabulaire du restaurant : 30 lignes de 100 caractères au plus, sans caractère de contrôle
export function vocabulairePropre(texte) {
  return String(texte ?? "").normalize("NFKC").split(/\r?\n/)
    .map((l) => l.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 100))
    .filter(Boolean).slice(0, 30).join("\n");
}

// Chacun peut changer son propre code PIN (le code est vérifié avant, par l'appli)
export function changerMonPin(equipeSource, compte, pinHash) {
  if (!pinHash || !equipeSource.comptes.some((c) => c.id === compte?.id)) return { equipe: equipeSource, erreur: "Compte introuvable." };
  const equipe = structuredClone(equipeSource);
  equipe.comptes.find((c) => c.id === compte.id).pinHash = pinHash;
  return { equipe, erreur: null };
}

// Code PIN du directeur oublié : appelé seulement après vérification du code de secours.
// Le code de secours ne sert qu'une fois : il est remplacé par un nouveau.
export function reinitialiserPin(equipeSource, compteId, pinHash, nouveauSecoursHash) {
  const compte = equipeSource.comptes.find((c) => c.id === compteId);
  if (!compte || compte.roleId !== DIRECTEUR) return { equipe: equipeSource, erreur: "Seul un compte directeur peut utiliser le code de secours." };
  if (!pinHash || !nouveauSecoursHash) return { equipe: equipeSource, erreur: "Code PIN manquant." };
  const equipe = structuredClone(equipeSource);
  equipe.comptes.find((c) => c.id === compteId).pinHash = pinHash;
  equipe.reglages.secoursHash = nouveauSecoursHash;
  return { equipe, erreur: null };
}

// ---------- Journal de sécurité (connexions, échecs, changements d'équipe) ----------
export const TAILLE_JOURNAL_SECURITE = 200;
export function noterSecurite(journal, { type, detail = "", par = null }, heure = new Date().toISOString()) {
  const entree = { heure, type: String(type).slice(0, 40), detail: String(detail).slice(0, 160), ...(par ? { par: String(par).slice(0, 40) } : {}) };
  return [entree, ...(Array.isArray(journal) ? journal : [])].slice(0, TAILLE_JOURNAL_SECURITE);
}

// ---------- Code de secours : 12 caractères sans ambiguïté (pas de 0/O, 1/I) ----------
const ALPHABET_SECOURS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 signes : 60 bits au total
export function genererCodeSecours(aleatoire) {
  const octets = aleatoire(12);
  const brut = [...octets].map((o) => ALPHABET_SECOURS[o & 31]).join("");
  return brut.match(/.{4}/g).join("-");
}
// « abcd efgh-jkmn » -> « ABCDEFGHJKMN » : la saisie tolère espaces, tirets et minuscules
export const codeSecoursNormalise = (texte) => String(texte ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24);
