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
  { p: JALONS.voix, voix: { sens: ">", texte: "Table 12 : deux entrecôtes saignantes, deux cafés. Allergie arachide.", vitesse: 38 },
    lignes: [{ id: "SALA", message: "ÉCOUTE · SERVEUR A", statut: "EN LIGNE", genre: "cours" }] },
  { p: JALONS.ordre, lignes: [
    { id: "TBL-12", message: "COMMANDE VOCALE", statut: "REÇUE", genre: "ok" },
    { id: "TBL-12", message: "ALLERGIE ARACHIDE", statut: "À CONFIRMER", genre: "alerte" },
  ] },
  { p: JALONS.envoye, lignes: [
    { id: "TBL-12", message: "ALLERGIE ARACHIDE", statut: "CONFIRMÉE", genre: "ok" },
    { id: "TBL-12", message: "→ CUISINE · BAR", statut: "ENVOYÉ", genre: "ok" },
  ] },
  { p: JALONS.enCours, lignes: [
    { id: "BAR-02", message: "2× CAFÉ", statut: "EN COURS", genre: "cours" },
    { id: "CUI-01", message: "2× ENTRECÔTE", statut: "EN COURS", genre: "cours" },
  ] },
  { p: JALONS.barPret, lignes: [{ id: "BAR-02", message: "2× CAFÉ", statut: "PRÊT", genre: "pret" }] },
  { p: JALONS.cuisinePret, lignes: [{ id: "CUI-01", message: "2× ENTRECÔTE", statut: "PRÊT", genre: "pret" }] },
  { p: JALONS.alerte, voix: { sens: "<", texte: "12, prête en cuisine.", vitesse: 46 },
    lignes: [{ id: "SRV-A", message: "ALERTE TBL-12", statut: "ÉMISE", genre: "pret" }] },
  { p: JALONS.plateau, lignes: [{ id: "SRV-A", message: "PLATEAU · BAR + PASSE", statut: "PRIS", genre: "ok" }] },
  { p: JALONS.servi, lignes: [{ id: "SRV-A", message: "→ TBL-12", statut: "SERVI", genre: "ok" }] },
]);

// Au chargement (et chaque fois qu'on remonte tout en haut), le moniteur « démarre » : la page a
// l'air vivante avant le premier défilement
export const DEMARRAGE = Object.freeze([
  { id: "SALA", message: "MICRO PRÊT", statut: "EN LIGNE", genre: "ok" },
  { id: "SYNC", message: "SALLE · BAR · CUISINE", statut: "OK", genre: "ok" },
  { id: "CARNET", message: "SERVICE DU SOIR", statut: "OUVERT", genre: "ok" },
]);

// Lignes « d'ambiance » entre deux événements : la salle continue de vivre
export const AMBIANCE = Object.freeze([
  { id: "TBL-07", message: "ADDITION PAR PART", statut: "OK", genre: "ok" },
  { id: "TBL-14", message: "1× CAFÉ → BAR", statut: "ENVOYÉ", genre: "ok" },
  { id: "BAR-02", message: "1× MOJITO", statut: "PRÊT", genre: "pret" },
  { id: "TBL-03", message: "DESSERT → CUISINE", statut: "ENVOYÉ", genre: "ok" },
  { id: "SRV-B", message: "TBL-09 · ADDITION", statut: "RÉGLÉE", genre: "ok" },
  { id: "CUI-01", message: "RUPTURE · SAUMON", statut: "SIGNALÉE", genre: "alerte" },
]);

// 12:41:08Z : l'heure UTC, comme dans un journal de bord
export const formaterHeure = (date) => date.toISOString().slice(11, 19) + "Z";

// Les n premiers caractères d'un texte (par caractère entier : jamais une lettre coupée en deux)
export const debut = (texte, n) => Array.from(String(texte)).slice(0, Math.max(0, n)).join("");

function creerSpan(classe, texte) {
  const s = document.createElement("span");
  s.className = classe;
  s.textContent = texte;
  return s;
}

// racine : l'élément .hud de login.html. Renvoie { definirProgression(p), arreter() }.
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

  // ---- Journal ----
  function ajouterLigne({ id, message, statut, genre }) {
    const li = document.createElement("li");
    const s = creerSpan("s", statut);
    s.classList.add(Object.hasOwn(GENRES, genre) ? GENRES[genre] : "cours");
    li.append(creerSpan("t", formaterHeure(maintenant())), creerSpan("m", `${id} ${message}`), s);
    journal.append(li);
    while (journal.children.length > MAX_LIGNES) journal.firstElementChild.remove();
    derniereLigne = Date.now();
  }

  // ---- Transcription : la phrase se tape au rythme d'une voix ----
  function dire({ sens, texte: phrase, vitesse }) {
    const moi = ++parole;
    invite.textContent = sens === "<" ? "<" : ">";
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

  // Joue un événement : la phrase, puis les lignes l'une après l'autre
  function jouer(ev) {
    if (ev.voix) dire(ev.voix);
    const moi = sequence;
    ev.lignes.forEach((ligne, i) => {
      if (!animer || i === 0) { ajouterLigne(ligne); return; }
      setTimeout(() => { if (moi === sequence && !arrete) ajouterLigne(ligne); }, i * 520);
    });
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
    parole += 1;
    voixActive = false;
    vus.clear();
    journal.replaceChildren();
    texte.textContent = "";
    invite.textContent = ">";
    demarrer();
  }

  function definirProgression(p) {
    if (p < JALONS.voix * 0.5 && vus.size) remettreAZero();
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
      ctx.strokeStyle = c === 0 ? "#ff4522" : `rgba(248,250,252,${0.3 - c * 0.1})`;
      ctx.stroke();
    }
  }

  function boucle(ms) {
    if (arrete) return;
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
      if (document.hidden || Date.now() - derniereLigne < PAUSE_AMBIANCE) return;
      ajouterLigne(AMBIANCE[k++ % AMBIANCE.length]);
    }, 1200);
  } else {
    amplitude = 0.35; // animations réduites : une onde figée
    dessiner(1200);
  }

  return {
    definirProgression,
    arreter() {
      arrete = true;
      cancelAnimationFrame(image);
      clearInterval(ambiance);
      observateur.disconnect();
    },
  };
}
