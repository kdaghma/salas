// Contrôleur de l'appli : tout ce qui CHANGE l'état passe par ici (les composants ne font qu'afficher).
// Voix -> texte (Voxtral) -> actions (Mistral Small) -> droits du poste (comptes.js)
// -> règles du service (logique.js) -> écran + oreillette (filtrée selon le poste)
// -> carnet commun (/api/carnet), partagé en temps réel par tous les téléphones.
import { carteCompacte, appliquerOperation, parserCSV, etatInitial, tableExiste } from "../logique.js";
import { DROITS, roleDe, peut, entend, filtrerActions, vuesAutorisees, noterSecurite } from "../comptes.js";
import { fusionnerLecture, etatDepuisCarnet, messagesAEntendre, corrections, nouvelIdentifiant } from "../synchro.js";
import { changer, lireMagasin, lireLocal, ecrireLocal } from "./magasin.js";
import { ecouter } from "./tempsReel.js";

const aleatoire = (n) => crypto.getRandomValues(new Uint8Array(n));

// ---------- Lecture ----------
export const roleActuel = (m = lireMagasin()) => roleDe(m.equipe, m.moi);
export const autorise = (droit, m = lireMagasin()) => peut(roleActuel(m), droit);
export const tableActuelle = (m = lireMagasin()) => (tableExiste(m.etat, m.tableCourante) ? m.etat.tables[m.tableCourante] : null);

// ---------- Journal de sécurité ----------
export function noter(type, detail, par = lireMagasin().moi?.nom) {
  changer((m) => ({ securite: noterSecurite(m.securite, { type, detail, par }) }));
}

// ---------- Appels serveur ----------
export async function appeler(chemin, options) {
  const rep = await fetch(chemin, { ...options, headers: { ...(options.headers || {}), "X-Code-Acces": lireMagasin().equipe.reglages.codeServeur } });
  let data = {};
  try { data = await rep.json(); } catch { /* réponse vide */ }
  if (!rep.ok) {
    const erreur = new Error(data.erreur || "erreur " + rep.status);
    erreur.statut = rep.status;
    throw erreur;
  }
  return data;
}

// ---------- Oreillette et journal affiché ----------
export function parler(texte) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(texte);
  u.lang = "fr-FR";
  u.rate = 1.1;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

export const statut = (texte) => changer({ statut: texte });

function ajouterAuFil(entrees) {
  const maintenant = new Date().toISOString();
  changer((m) => ({ fil: [...entrees.map((e) => ({ ...e, heure: maintenant })).reverse(), ...m.fil].slice(0, 200) }));
}

// L'oreillette ne dit que ce que ce poste doit entendre (réglé par le directeur).
// Priorité 4 : écran seulement, jamais dit. manuel = action faite au doigt : seulement l'important (1 et 2).
export function annoncer(messages, { manuel = false } = {}) {
  if (!messages.length) return;
  ajouterAuFil(messages.map((m) => ({ type: "message", priorite: m.priorite, texte: m.texte, categorie: m.categorie })));
  const m = lireMagasin();
  const aDire = messages.filter((x) => x.priorite <= 3 && entend(roleActuel(m), x.categorie) && (!manuel || x.priorite <= 2));
  if (m.voix && aDire.length) parler(aDire.slice(0, 3).map((x) => x.texte).join(" "));
}

export function refuser(droit) {
  const nom = DROITS.find((d) => d.id === droit)?.nom || droit;
  annoncer([{ priorite: 2, texte: `${nom} : non autorisé pour ${roleActuel()?.nom || "ce poste"}.`, categorie: "systeme" }], { manuel: true });
}

// ---------- Une opération du service ----------
// Appliquée tout de suite sur ce téléphone (réponse immédiate, même sans réseau), puis envoyée
// au carnet commun qui réapplique les vraies règles et fait foi.
export function executer(op, { manuel = false, refus = [] } = {}) {
  const m = lireMagasin();
  const r = appliquerOperation(m.etat, op, undefined, m.moi?.nom || null);
  changer({ etat: r.etat });
  annoncer([...refus, ...r.messages], { manuel });
  if (m.carnetConnu) mettreEnFile(op, r.messages);
  return r;
}

function mettreEnFile(op, messages = []) {
  const item = { id: nouvelIdentifiant(aleatoire), op, auteur: lireMagasin().moi?.nom || null, textes: messages.map((x) => x.texte) };
  changer((m) => ({ attente: [...m.attente, item] }));
  vider();
}

// Toute action faite à la main passe aussi par le contrôle des droits
export function appliquerEtAnnoncer(actions, options = { manuel: true }) {
  const { autorisees, messages: refus } = filtrerActions(actions, roleActuel());
  if (!autorisees.length) { annoncer(refus, options); return null; }
  return executer({ type: "actions", actions: autorisees }, { ...options, refus });
}

// ---------- Traitement d'une phrase ----------
export async function traiterPhrase(brut, origine = "voix") {
  const texte = String(brut || "").trim().slice(0, 500);
  if (!texte) return;
  ajouterAuFil([{ type: "entendu", texte: `${origine === "voix" ? "Entendu" : "Tapé"} : « ${texte} »` }]);
  changer({ dernierePhrase: `« ${texte} »` });
  const m = lireMagasin();
  if (!m.etat.produits.length) {
    annoncer([{ priorite: 2, texte: "Aucune carte chargée. Importez la carte dans l'onglet Carte.", categorie: "systeme" }]);
    return;
  }
  statut("Compréhension…");
  const t0 = performance.now();
  try {
    const { actions } = await appeler("/api/comprendre", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        texte, carte: carteCompacte(m.etat), tables: Object.keys(m.etat.tables),
        vocabulaire: m.equipe.reglages.vocabulaire ? m.equipe.reglages.vocabulaire.split("\n") : [],
      }),
    });
    const courante = lireMagasin().tableCourante;
    // Une correction sans numéro (« non, pas un mojito, un spritz ») porte sur la table affichée
    const completees = (actions || []).map((a) => (a.type === "remplacer" && !a.table && courante ? { ...a, table: courante } : a));
    const { autorisees, messages: refus } = filtrerActions(completees, roleActuel());
    if (autorisees.length) executer({ type: "actions", actions: autorisees }, { refus });
    else annoncer(refus);
    // Le ticket affiché suit la dernière table dont on a parlé
    const etat = lireMagasin().etat;
    const avecTable = [...autorisees].reverse().find((a) => tableExiste(etat, String(a.table ?? "").trim()));
    if (avecTable) changer({ tableCourante: String(avecTable.table).trim() });
    statut(`Compris en ${Math.round(performance.now() - t0)} ms`);
  } catch (e) {
    statut("Erreur : " + e.message);
  }
}

// ---------- Carte et nouveau service ----------
export function chargerCarte(texte) {
  if (!autorise("carte")) { refuser("carte"); return []; }
  const { produits, erreurs } = parserCSV(texte);
  if (produits.length) executer({ type: "carte", produits });
  return erreurs;
}

export async function nouveauService() {
  if (!autorise("carte")) { refuser("carte"); return false; }
  const m = lireMagasin();
  if (!m.carnetConnu) {
    changer({ etat: etatInitial(m.etat.produits), fil: [], tableCourante: null });
    return true;
  }
  if (m.attente.length) {
    annoncer([{ priorite: 2, texte: "Des actions attendent encore le réseau : nouveau service impossible pour le moment.", categorie: "systeme" }], { manuel: true });
    return false;
  }
  try {
    await appeler("/api/carnet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "nouveau_service" }) });
    changer({ fil: [], tableCourante: null });
    await synchroniser();
    return true;
  } catch (e) {
    annoncer([{ priorite: 2, texte: `Nouveau service impossible : ${e.message}.`, categorie: "systeme" }], { manuel: true });
    return false;
  }
}

// ---------- Carnet commun ----------
// appareil : identifiant de ce téléphone (pour ne pas se redire ses propres messages)
const appareil = (() => {
  let id = lireLocal("appareil", null);
  if (typeof id !== "string" || !/^[A-Za-z0-9-]{1,40}$/.test(id)) { id = nouvelIdentifiant(aleatoire).slice(0, 24); ecrireLocal("appareil", id); }
  return id;
})();

const corpsCarnet = (corps) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
let enVidage = false;
let enLecture = false;
let aRelire = false;
let tempsReel = { canal: null, arreter: null, actif: false };

// Envoie, dans l'ordre, les actions en attente. Une action refusée par le serveur (400) est
// abandonnée ; une panne (réseau, 5xx, conflit, trop de demandes) arrête l'envoi : on réessaiera.
export async function vider() {
  if (enVidage || !lireMagasin().carnetConnu) return;
  enVidage = true;
  let panne = false;
  try {
    while (lireMagasin().attente.length) {
      const item = lireMagasin().attente[0];
      let rep;
      try {
        rep = await appeler("/api/carnet", corpsCarnet({ op: "agir", action_id: item.id, appareil, auteur: item.auteur, operation: item.op }));
      } catch (e) {
        if (e.statut === 400) {
          retirer(item.id);
          ajouterAuFil([{ type: "message", priorite: 2, texte: "Une action a été refusée par le serveur.", categorie: "systeme" }]);
          continue;
        }
        panne = true;
        break;
      }
      if (rep.actif === false) { changer({ carnetConnu: false, attente: [], connexion: "local" }); return; }
      retirer(item.id);
      // Le serveur fait foi : s'il a dit autre chose d'important (ex. épuisé entre-temps), on le signale
      const differences = corrections(rep.messages, item.textes);
      if (differences.length) annoncer(differences.map((x) => ({ ...x, texte: `Correction : ${x.texte}` })));
    }
  } finally {
    enVidage = false;
  }
  if (panne) { changer({ connexion: "hors-ligne" }); return; }
  await synchroniser();
}

const retirer = (id) => changer((m) => ({ attente: m.attente.filter((x) => x.id !== id) }));

// Relit ce qui est nouveau dans le carnet (appelé au démarrage, au signal temps réel, et régulièrement)
export async function synchroniser() {
  const m = lireMagasin();
  if (!m.equipe.reglages.codeServeur) return;
  if (enLecture || enVidage) { aRelire = true; return; }
  enLecture = true;
  try {
    const rep = await appeler("/api/carnet", corpsCarnet({ op: "lire", service: m.carnet.service, depuis: m.carnet.dernier, carte_version: m.carnet.carteVersion }));
    if (!rep.actif) {
      // Carnet pas branché dans Vercel : tout reste sur ce téléphone, comme avant
      arreterTempsReel();
      changer({ carnetConnu: false, connexion: "local" });
      return;
    }
    const avant = lireMagasin();
    const decouverte = !avant.carnetConnu;
    const f = fusionnerLecture(avant.carnet, rep);
    changer({ carnet: f.carnet, carnetConnu: true, connexion: "en-ligne", etat: etatDepuisCarnet(f.carnet, avant.attente) });
    // Premier branchement : la carte de ce téléphone part dans un carnet encore vide
    if (decouverte && !f.carnet.carte.length && avant.etat.produits.length) {
      mettreEnFile({ type: "carte", produits: avant.etat.produits });
      changer((x) => ({ etat: etatDepuisCarnet(x.carnet, x.attente) }));
    }
    if (f.nouveauService && !decouverte) {
      changer({ fil: [], tableCourante: null });
      annoncer([{ priorite: 3, texte: "Nouveau service commencé.", categorie: "systeme" }], { manuel: true });
    }
    entendreEquipe(f.messages);
    ecouterTempsReel(rep.canal, rep.temps_reel);
  } catch (e) {
    // Code d'accès refusé alors que le carnet n'a jamais été vu : on reste en local
    if (lireMagasin().carnetConnu) changer({ connexion: "hors-ligne" });
    if (e.statut === 401) statut("Code d'accès refusé par le serveur.");
  } finally {
    enLecture = false;
  }
  if (aRelire) { aRelire = false; synchroniser(); }
}

// Messages des autres téléphones : seulement ce que ce poste doit entendre
function entendreEquipe(messages) {
  const m = lireMagasin();
  if (!m.moi || !messages.length) return;
  const pourMoi = messagesAEntendre(messages, { appareil, nom: m.moi.nom, ecoute: (c) => entend(roleActuel(m), c) });
  annoncer(pourMoi.map((x) => ({ priorite: x.priorite, texte: x.texte, categorie: x.categorie })));
}

function ecouterTempsReel(canal, conf) {
  if (!canal || !conf?.url || !conf?.cle) { arreterTempsReel(); return; }
  if (tempsReel.canal === canal && tempsReel.arreter) return;
  arreterTempsReel();
  tempsReel.canal = canal;
  tempsReel.arreter = ecouter({
    url: conf.url, cle: conf.cle, canal,
    surMaj: () => synchroniser(),
    surEtat: (ok) => { tempsReel.actif = ok; },
  });
}

function arreterTempsReel() {
  tempsReel.arreter?.();
  tempsReel = { canal: null, arreter: null, actif: false };
}

// Filet de sécurité : sans temps réel, on relit toutes les 15 s ; avec, toutes les 60 s
let tours = 0;
let demarre = false;
export function demarrerCarnet() {
  if (!demarre) {
    demarre = true;
    setInterval(() => {
      const m = lireMagasin();
      if (!m.carnetConnu) return;
      tours++;
      if (m.attente.length) vider();
      else if (!tempsReel.actif || tours % 4 === 0) synchroniser();
    }, 15000);
    addEventListener("online", () => { vider(); synchroniser(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") synchroniser(); });
  }
  if (lireMagasin().attente.length) vider();
  else synchroniser();
}

// ---------- Session ----------
let flux = null;
export const fluxMicro = () => flux;

export async function ouvrirSession(compte) {
  changer({ moi: compte });
  appliquerVues();
  synchroniser();
  try {
    // L'iPhone exige un appui pour autoriser le micro et le son : la connexion en est un
    flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    flux = null;
    statut("Micro indisponible : utilisez le clavier.");
  }
  parler(`Bonjour ${compte.nom}.`);
}

export function verrouiller() {
  flux?.getTracks().forEach((t) => t.stop());
  flux = null;
  changer({ moi: null });
}

// L'onglet affiché doit rester un onglet autorisé pour ce poste
export function appliquerVues() {
  const vues = vuesAutorisees(roleActuel());
  const vue = lireMagasin().vue;
  changer({ vue: vues.includes(vue) ? vue : vues[0] || "aucune" });
}

export function allerA(vue) {
  if (vue === "aucune" || vuesAutorisees(roleActuel()).includes(vue)) changer({ vue });
}

