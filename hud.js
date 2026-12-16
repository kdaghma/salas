// Le moniteur « Sala Voice & Flux » de la page d'accueil : onde vocale, transcription et journal
// du service. TOUT EST SIMULÉ : aucun micro, aucun appel réseau, aucune donnée de restaurant.
// Le scénario suit la progression p du récit (histoire.js) : les mêmes jalons font changer les
// étiquettes de la scène 3D et écrire les lignes du journal.
//
// Sécurité : les textes viennent uniquement de ce fichier et sont affichés avec textContent ;
// aucun HTML n'est construit, aucun style n'est posé (la CSP les interdit, login.css s'en charge).
import { JALONS } from "./histoire.js";

const MAX_LIGNES = 6;       // lignes du journal affichées
const PAUSE_AMBIANCE = 2600; // ms de silence avant une ligne « d'ambiance »

// Genres de statut → classe CSS (liste fermée : un genre inconnu devient « cours »)
const GENRES = Object.freeze({ ok: "ok", pret: "pret", cours: "cours", alerte: "alerte" });

// Ce qui se passe à chaque jalon : une phrase dite ou entendue, et des lignes de journal
export const EVENEMENTS = Object.freeze([
  { p: JALONS.arrive, lignes: [{ id: "Serveur A", message: "arrive à la table 12", statut: "Sur place", genre: "ok" }] },
  { p: JALONS.voix, voix: { sens: ">", texte: "Table 12 : deux entrecôtes saignantes, deux cafés. Allergie arachide.", vitesse: 38 },
    lignes: [{ id: "Salas", message: "écoute le casque du serveur A", statut: "En ligne", genre: "cours" }] },
  { p: JALONS.ordre, lignes: [
    { id: "Table 12", message: "commande vocale", statut: "Reçue", genre: "ok" },
    { id: "Table 12", message: "allergie arachide", statut: "À confirmer", genre: "alerte" },
  ] },
  { p: JALONS.envoye, lignes: [
    { id: "Table 12", message: "allergie arachide", statut: "Confirmée", genre: "ok" },
    { id: "Table 12", message: "bar et cuisine", statut: "Envoyé", genre: "ok" },
  ] },
  { p: JALONS.enCours, lignes: [
    { id: "Bar", message: "2 cafés", statut: "En cours", genre: "cours" },
    { id: "Cuisine", message: "2 entrecôtes", statut: "En cours", genre: "cours" },
  ] },
  { p: JALONS.barPret, lignes: [{ id: "Bar", message: "2 cafés", statut: "Prêt", genre: "pret" }] },
  { p: JALONS.cuisinePret, lignes: [{ id: "Cuisine", message: "2 entrecôtes", statut: "Prêt", genre: "pret" }] },
  { p: JALONS.alerte, voix: { sens: "<", texte: "12, prête en cuisine.", vitesse: 46 },
    lignes: [{ id: "Serveur A", message: "alerte table 12", statut: "Émise", genre: "pret" }] },
  { p: JALONS.plateau, lignes: [{ id: "Serveur A", message: "plateau bar + passe", statut: "Pris", genre: "ok" }] },
  { p: JALONS.servi, lignes: [{ id: "Table 12", message: "plateau servi", statut: "Terminé", genre: "ok" }] },
]);

// Au chargement (et chaque fois qu'on remonte tout en haut), le moniteur « démarre » : la page a
// l'air vivante avant le premier défilement
export const DEMARRAGE = Object.freeze([
  { id: "Salas", message: "micro prêt", statut: "En ligne", genre: "ok" },
  { id: "Synchro", message: "salle, bar et cuisine", statut: "OK", genre: "ok" },
  { id: "Carnet", message: "service du soir", statut: "Ouvert", genre: "ok" },
]);

// Lignes « d'ambiance » entre deux événements : la salle continue de vivre
export const AMBIANCE = Object.freeze([
  { id: "Table 7", message: "addition en parts égales", statut: "Prête", genre: "ok" },
  { id: "Table 14", message: "1 café pour le bar", statut: "Envoyé", genre: "ok" },
  { id: "Bar", message: "1 mojito", statut: "Prêt", genre: "pret" },
  { id: "Table 3", message: "dessert pour la cuisine", statut: "Envoyé", genre: "ok" },
  { id: "Serveur B", message: "addition table 9", statut: "Réglée", genre: "ok" },
  { id: "Cuisine", message: "saumon épuisé", statut: "Signalé", genre: "alerte" },
]);

// 12:41:08 : l'heure de l'appareil, avec les secondes pour que le journal paraisse vivant
export const formaterHeure = (date) => [date.getHours(), date.getMinutes(), date.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");

// Les n premiers caractères d'un texte (par caractère entier : jamais une lettre coupée en deux)
export const debut = (texte, n) => Array.from(String(texte)).slice(0, Math.max(0, n)).join("");

function creerSpan(classe, texte) {
  const s = document.createElement("span");
  s.className = classe;
  s.textContent = texte;
  return s;
}

// racine : l'élément .hud de login.html. Renvoie { definirProgression(p), suspendre(oui), arreter() }.
export function creerHud(racine, { animer = true, maintenant = () => new Date() } = {}) {
  const canvas = racine.querySelector(".onde");
  const ctx = canvas.getContext("2d");
  const texte = racine.querySelector(".transcription .texte");
  const invite = racine.querySelector(".transcription .invite");
  const journal = racine.querySelector(".journal");

  const vus = new Set();      // événements déjà joués (ils se rejouent si on remonte avant eux)
  let sequence = 0;           // change à chaque remise à zéro : les anciennes lignes en attente s'arrêtent
  let parole = 0;             // dernière transcription : une seule à la fois
  let voixActive = false;
  let amplitude = 0.05;
  let derniereLigne = 0;
  let k = 0;                  // prochaine ligne d'ambiance
  let image = 0;              // requestAnimationFrame en cours
  let largeur = 0;
  let hauteur = 0;
  let dpr = 1;
  let arrete = false;
  let auRepos = false;        // moniteur caché par la suite de la page : l'onde ne se dessine plus
  let finFile = 0;            // moment (ms) où la dernière ligne prévue du journal s'affiche

  // ---- Journal ----
  function ajouterLigne({ id, message, statut, genre }) {
    const li = document.createElement("li");
    const s = creerSpan("s", statut);
    s.classList.add(Object.hasOwn(GENRES, genre) ? GENRES[genre] : "cours");
    li.append(creerSpan("t", formaterHeure(maintenant())), creerSpan("m", `${id} · ${message}`), s);
    journal.append(li);
    while (journal.children.length > MAX_LIGNES) journal.firstElementChild.remove();
    derniereLigne = Date.now();
  }

  // ---- Transcription : la phrase se tape au rythme d'une voix ----
  function dire({ sens, texte: phrase, vitesse }) {
    const moi = ++parole;
    invite.textContent = sens === "<" ? "Salas" : "Serveur";
    invite.className = sens === "<" ? "invite salas" : "invite";
    texte.textContent = "";
    if (!animer) { texte.textContent = phrase; return; }
    voixActive = true;
    const total = Array.from(phrase).length;
    let n = 0;
    const pas = () => {
      if (moi !== parole || arrete) return;
      n += 1;
      texte.textContent = debut(phrase, n);
      if (n < total) setTimeout(pas, vitesse * (0.7 + Math.random() * 0.6));
      else voixActive = false;
    };
    pas();
  }

  // Joue un événement : la phrase, puis les lignes l'une après l'autre. Les lignes passent par une
  // file commune : si un défilement rapide joue plusieurs événements d'un coup, elles gardent
  // l'ordre du récit au lieu de se mélanger.
  function jouer(ev) {
    if (ev.voix) dire(ev.voix);
    const moi = sequence;
    for (const ligne of ev.lignes) {
      if (!animer) { ajouterLigne(ligne); continue; }
      const quand = Math.max(Date.now(), finFile + 420);
      finFile = quand;
      if (quand <= Date.now()) { ajouterLigne(ligne); continue; }
      setTimeout(() => { if (moi === sequence && !arrete) ajouterLigne(ligne); }, quand - Date.now());
    }
  }

  // Lignes de démarrage, l'une après l'autre ; elles s'arrêtent si un vrai événement arrive avant
  function demarrer() {
    const moi = sequence;
    DEMARRAGE.forEach((ligne, i) => {
      if (!animer) { ajouterLigne(ligne); return; }
      setTimeout(() => { if (moi === sequence && !arrete && !vus.size) ajouterLigne(ligne); }, 300 + i * 480);
    });
  }

  function remettreAZero() {
    sequence += 1;
    finFile = 0;
    parole += 1;
    voixActive = false;
    vus.clear();
    journal.replaceChildren();
    texte.textContent = "";
    invite.textContent = "";
    invite.className = "invite";
    demarrer();
  }

  function definirProgression(p) {
    if (p < JALONS.arrive * 0.5 && vus.size) remettreAZero();
    EVENEMENTS.forEach((ev, i) => {
      if (p >= ev.p && !vus.has(i)) { vus.add(i); jouer(ev); }
      else if (p < ev.p - 0.015 && vus.has(i)) vus.delete(i); // un peu de marge : pas de rebond au bord
    });
  }

  // ---- Onde vocale : trois courbes dont l'amplitude suit la voix ----
  function mesurer() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    largeur = Math.max(1, Math.round(r.width * dpr));
    hauteur = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== largeur) canvas.width = largeur;
    if (canvas.height !== hauteur) canvas.height = hauteur;
  }

  function dessiner(ms) {
    const t = ms / 1000;
    // Une voix parle par syllabes : l'amplitude monte et descend vite pendant qu'on dicte
    // Au repos, l'onde respire doucement : « Salas écoute »
    const cible = voixActive ? 0.3 + 0.7 * Math.abs(Math.sin(t * 7.1) * Math.sin(t * 2.3 + 1)) : 0.14 + 0.05 * Math.sin(t * 1.7);
    amplitude += (cible - amplitude) * 0.22;
    const milieu = hauteur / 2;
    ctx.clearRect(0, 0, largeur, hauteur);
    ctx.lineWidth = dpr;
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.moveTo(0, milieu);
    ctx.lineTo(largeur, milieu);
    ctx.stroke();
    for (let c = 0; c < 3; c++) {
      ctx.beginPath();
      for (let x = 0; x <= largeur; x += 2 * dpr) {
        const u = x / largeur;
        const bord = Math.sin(Math.PI * u); // l'onde s'éteint sur les bords
        const y = milieu + Math.sin(u * 15 + t * (5 + c * 2.2)) * Math.sin(u * 5 - t * (1.6 + c * 0.5) + c) * bord * amplitude * milieu * (0.95 - c * 0.28);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineWidth = (c === 0 ? 1.6 : 1) * dpr;
      ctx.strokeStyle = c === 0 ? "#2997ff" : `rgba(245,245,247,${0.3 - c * 0.1})`;
      ctx.stroke();
    }
  }

  function boucle(ms) {
    if (arrete || auRepos) return;
    dessiner(ms);
    image = requestAnimationFrame(boucle);
  }

  const observateur = new ResizeObserver(() => { mesurer(); if (!animer) dessiner(1200); });
  observateur.observe(canvas);
  mesurer();

  let ambiance = 0;
  demarrer();
  if (animer) {
    image = requestAnimationFrame(boucle);
    ambiance = setInterval(() => {
      if (document.hidden || auRepos || Date.now() - derniereLigne < PAUSE_AMBIANCE) return;
      ajouterLigne(AMBIANCE[k++ % AMBIANCE.length]);
    }, 1200);
  } else {
    amplitude = 0.35; // animations réduites : une onde figée
    dessiner(1200);
  }

  return {
    definirProgression,
    suspendre(oui) {
      oui = Boolean(oui);
      if (arrete || oui === auRepos) return;
      auRepos = oui;
      cancelAnimationFrame(image);
      if (!oui && animer) image = requestAnimationFrame(boucle);
    },
    arreter() {
      arrete = true;
      cancelAnimationFrame(image);
      clearInterval(ambiance);
      observateur.disconnect();
    },
  };
}
