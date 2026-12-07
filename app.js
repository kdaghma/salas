// Assistant de salle – jours 1 et 2
// Voix -> texte (Voxtral) -> actions (Mistral Small) -> règles du service (logique.js) -> écran + oreillette
import {
  parserCSV, etatInitial, carteCompacte, appliquerActions, marquerPret, fermerTable, decrireLigne,
} from "./logique.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

// ---------- Stockage local (sur ce téléphone uniquement ; partage entre téléphones = jour 3) ----------
const lire = (cle, defaut) => { try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; } catch { return defaut; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

let etat = lire("etat", null) || etatInitial();
let fil = lire("fil", []);           // fil du service affiché à l'écran
let tableOuverte = null;             // table affichée dans le détail
let code = lire("code", "");

function sauver() { ecrire("etat", etat); ecrire("fil", fil.slice(0, 80)); }

// ---------- Appels serveur ----------
async function appeler(chemin, options) {
  const rep = await fetch(chemin, { ...options, headers: { ...(options.headers || {}), "X-Code-Acces": code } });
  let data = {};
  try { data = await rep.json(); } catch { /* réponse vide */ }
  if (!rep.ok) throw new Error(data.erreur || "erreur " + rep.status);
  return data;
}

// ---------- Traitement d'une phrase ----------
async function traiterPhrase(texte, origine = "voix") {
  texte = texte.trim();
  if (!texte) return;
  ajouterAuFil({ type: "entendu", texte: `${origine === "voix" ? "Entendu" : "Tapé"} : « ${texte} »` });
  if (!etat.produits.length) {
    annoncer([{ priorite: 2, texte: "Aucune carte chargée. Importez la carte dans l'onglet Carte." }]);
    return;
  }
  statut("Compréhension…");
  const t0 = performance.now();
  try {
    const { actions } = await appeler("/api/comprendre", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texte, carte: carteCompacte(etat), tables: Object.keys(etat.tables) }),
    });
    const resultat = appliquerActions(etat, actions);
    etat = resultat.etat;
    annoncer(resultat.messages);
    statut(`Prêt (compris en ${Math.round(performance.now() - t0)} ms)`);
  } catch (e) {
    statut("Erreur : " + e.message);
  }
  sauver();
  rendre();
}

function annoncer(messages) {
  for (const m of messages) ajouterAuFil({ type: "message", priorite: m.priorite, texte: m.texte });
  // Dans l'oreillette : seulement les 3 messages les plus importants, courts
  if ($("voix").checked && messages.length) parler(messages.slice(0, 3).map((m) => m.texte).join(" "));
  sauver();
  rendreFil();
}

function ajouterAuFil(entree) { fil.unshift({ ...entree, heure: new Date().toISOString() }); }

function parler(texte) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(texte);
  u.lang = "fr-FR";
  u.rate = 1.1;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function statut(texte) { $("statut").textContent = texte; }

// ---------- Micro : maintenir pour parler ----------
let flux = null, enregistreur = null, morceaux = [], debut = 0;

function typeAudio() {
  if (!window.MediaRecorder) return "";
  return ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

function demarrer(ev) {
  ev.preventDefault();
  if (!flux) { statut("Micro indisponible : utilisez le clavier."); return; }
  if (enregistreur?.state === "recording") return;
  morceaux = [];
  const type = typeAudio();
  enregistreur = new MediaRecorder(flux, type ? { mimeType: type } : undefined);
  enregistreur.ondataavailable = (e) => { if (e.data.size) morceaux.push(e.data); };
  enregistreur.onstop = envoyerAudio;
  enregistreur.start();
  debut = performance.now();
  $("btn-parler").classList.add("actif");
  statut("J'écoute…");
}

function arreter(ev) {
  ev.preventDefault();
  if (enregistreur?.state === "recording") { enregistreur.stop(); $("btn-parler").classList.remove("actif"); }
}

async function envoyerAudio() {
  if (performance.now() - debut < 300) { statut("Trop court : maintenez le bouton pendant que vous parlez."); return; }
  const blob = new Blob(morceaux, { type: enregistreur.mimeType || "audio/mp4" });
  statut("Transcription…");
  try {
    const { texte } = await appeler("/api/transcribe", { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
    if (!texte) { statut("Rien compris, réessayez."); return; }
    await traiterPhrase(texte, "voix");
  } catch (e) {
    statut("Erreur : " + e.message);
  }
}

// ---------- Affichage ----------
function rendre() { rendreFil(); rendreSalle(); rendreTickets("bar"); rendreTickets("cuisine"); rendreCarte(); rendreCompteurs(); }

function rendreFil() {
  $("fil").innerHTML = fil.length
    ? fil.slice(0, 40).map((f) => `<li><span class="heure">${heure(f.heure)}</span><span class="${f.type === "entendu" ? "entendu" : "p" + f.priorite}">${esc(f.texte)}</span></li>`).join("")
    : `<li class="vide">Parlez ou tapez une phrase pour commencer.</li>`;
}

function rendreSalle() {
  const tables = Object.values(etat.tables).sort((a, b) => a.numero.localeCompare(b.numero, "fr", { numeric: true }));
  $("grille-tables").innerHTML = tables.length
    ? tables.map((t) => {
        const alerte = [...t.enAttente, ...t.envoyees].some((l) => l.alerte);
        const classe = alerte ? "alerte" : t.enAttente.length ? "attente" : "";
        return `<button class="table ${classe}" data-table="${esc(t.numero)}">
          <div class="num">${esc(t.numero)}</div>
          <div class="info">${t.couverts ? esc(t.couverts) + " couv. · " : ""}depuis ${heure(t.ouverteA)}</div>
          <div class="badges">
            ${t.enAttente.length ? `<span class="badge attente">${t.enAttente.length} en attente</span>` : ""}
            ${t.envoyees.length ? `<span class="badge">${t.envoyees.length} envoyé(s)</span>` : ""}
            ${t.allergies.map((a) => `<span class="badge alerte">${esc(a)}</span>`).join("")}
          </div>
        </button>`;
      }).join("")
    : `<p class="vide">Aucune table ouverte. Dites « table 52, 4 personnes ».</p>`;
  rendreDetail();
}

function rendreDetail() {
  const zone = $("detail-table");
  const t = tableOuverte && etat.tables[tableOuverte];
  if (!t) { zone.hidden = true; return; }
  zone.hidden = false;
  const lignes = (liste, enAttente) => liste.map((l) => `
    <div class="ligne ${l.alerte ? "alerte" : ""}">
      <div><div class="nom">${esc(decrireLigne(l))}${l.aPreciser ? " ⚠ à préciser" : ""}</div>
      <div class="mod">${enAttente ? "En attente" : "Envoyé"} · ${l.destination}${l.alerte ? " · allergène : " + esc(l.alerte.join(", ")) : ""}</div></div>
      <button class="btn petit danger" data-annuler="${esc(l.produitId)}">Annuler</button>
    </div>`).join("");
  zone.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <strong style="font-size:18px">Table ${esc(t.numero)}</strong>
      <span class="info" style="color:var(--doux)">${t.couverts ? esc(t.couverts) + " couverts" : ""}</span>
    </div>
    ${t.allergies.length ? `<p style="color:var(--alerte);margin:8px 0">Allergies : ${esc(t.allergies.join(", "))}</p>` : ""}
    ${lignes(t.enAttente, true)}${lignes(t.envoyees, false) || ""}
    ${!t.enAttente.length && !t.envoyees.length ? `<p class="vide">Pas encore de commande.</p>` : ""}
    <div class="actions">
      ${t.enAttente.length ? `<button class="btn principal" data-envoyer>Envoyer</button>` : ""}
      ${t.enAttente.some((l) => l.alerte && !l.confirme) ? `<button class="btn danger" data-confirmer>Allergie vérifiée : envoyer quand même</button>` : ""}
      <button class="btn danger" data-fermer>Fermer la table</button>
    </div>`;
}

function rendreTickets(destination) {
  const tickets = etat.tickets.filter((t) => t.destination === destination).sort((a, b) => (a.statut === b.statut ? a.heure.localeCompare(b.heure) : a.statut === "pret" ? 1 : -1));
  $("tickets-" + destination).innerHTML = tickets.length
    ? tickets.map((t) => `
      <div class="ticket ${t.statut === "pret" ? "pret" : ""}">
        <div class="entete">Table ${esc(t.table)} <span>${heure(t.heure)}</span></div>
        <ul>${t.lignes.map((l) => `<li>${esc(decrireLigne(l))}${l.alerte ? ` <strong style="color:var(--alerte)">(${esc(l.alerte.join(", "))})</strong>` : ""}</li>`).join("")}</ul>
        ${t.statut === "pret" ? `<span class="badge">Prêt à ${heure(t.pretA)}</span>` : `<button class="btn principal" data-pret="${esc(t.id)}">Prêt</button>`}
      </div>`).join("")
    : `<p class="vide">Aucun bon pour le moment.</p>`;
}

function rendreCarte() {
  $("nb-produits").textContent = etat.produits.length ? `(${etat.produits.length})` : "";
  $("table-produits").innerHTML = etat.produits.length
    ? `<tr><th>Produit</th><th>Catégorie</th><th>Prix</th><th>Allergènes</th><th></th></tr>` +
      etat.produits.map((p) => {
        const epuise = etat.epuises.includes(p.id);
        return `<tr class="${epuise ? "epuise" : ""}">
          <td>${esc(p.nom)}${p.formats.length ? `<div class="mod" style="color:var(--doux);font-size:12px">${esc(p.formats.join(" / "))}</div>` : ""}</td>
          <td>${esc(p.categorie)}</td><td>${p.prix != null ? esc(p.prix.toFixed(2)) + " €" : ""}</td>
          <td>${esc(p.allergenes.join(", "))}</td>
          <td><button class="btn petit ${epuise ? "" : "danger"}" data-epuise="${esc(p.id)}">${epuise ? "Remettre" : "Épuisé"}</button></td></tr>`;
      }).join("")
    : `<tr><td class="vide">Aucune carte chargée.</td></tr>`;
}

function rendreCompteurs() {
  for (const destination of ["bar", "cuisine"]) {
    const n = etat.tickets.filter((t) => t.destination === destination && t.statut !== "pret").length;
    const bouton = document.querySelector(`nav button[data-vue="${destination}"]`);
    bouton.innerHTML = (destination === "bar" ? "Bar" : "Cuisine") + (n ? `<span class="compteur">${n}</span>` : "");
  }
}

// ---------- Interactions ----------
$("onglets").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-vue]");
  if (!b) return;
  document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("actif", x === b));
  document.querySelectorAll("main > section").forEach((s) => { s.hidden = s.id !== "vue-" + b.dataset.vue; });
});

$("form-clavier").addEventListener("submit", (e) => {
  e.preventDefault();
  const texte = $("saisie").value;
  $("saisie").value = "";
  traiterPhrase(texte, "clavier");
});

$("grille-tables").addEventListener("click", (e) => {
  const b = e.target.closest("[data-table]");
  if (!b) return;
  tableOuverte = tableOuverte === b.dataset.table ? null : b.dataset.table;
  rendreDetail();
});

// Mode classique : tout ce que fait la voix peut aussi se faire à la main
$("detail-table").addEventListener("click", (e) => {
  const t = tableOuverte;
  if (e.target.closest("[data-envoyer]")) appliquerEtAnnoncer([{ type: "envoyer", table: t }]);
  if (e.target.closest("[data-confirmer]")) appliquerEtAnnoncer([{ type: "envoyer", table: t, confirmer: true }]);
  const annuler = e.target.closest("[data-annuler]");
  if (annuler) appliquerEtAnnoncer([{ type: "annuler", table: t, produit_id: annuler.dataset.annuler }]);
  if (e.target.closest("[data-fermer]") && confirmerFermeture(t)) {
    etat = fermerTable(etat, t);
    tableOuverte = null;
    sauver();
    rendre();
  }
});

function confirmerFermeture(t) {
  // Pas de fenêtre « confirm » (bloquante sur iPhone) : on demande un second appui
  const b = document.querySelector("[data-fermer]");
  if (b.dataset.confirme) return true;
  b.dataset.confirme = "1";
  b.textContent = `Confirmer : fermer la table ${t}`;
  return false;
}

function appliquerEtAnnoncer(actions) {
  const resultat = appliquerActions(etat, actions);
  etat = resultat.etat;
  annoncer(resultat.messages);
  rendre();
}

for (const destination of ["bar", "cuisine"]) {
  $("tickets-" + destination).addEventListener("click", (e) => {
    const b = e.target.closest("[data-pret]");
    if (!b) return;
    const resultat = marquerPret(etat, b.dataset.pret);
    etat = resultat.etat;
    annoncer(resultat.messages);
    rendre();
  });
}

$("table-produits").addEventListener("click", (e) => {
  const b = e.target.closest("[data-epuise]");
  if (!b) return;
  const type = etat.epuises.includes(b.dataset.epuise) ? "reappro" : "rupture";
  appliquerEtAnnoncer([{ type, produit_id: b.dataset.epuise }]);
});

function chargerCarte(texte) {
  const { produits, erreurs } = parserCSV(texte);
  $("erreurs-csv").textContent = erreurs.join(" · ");
  if (!produits.length) return;
  etat = { ...etat, produits, epuises: etat.epuises.filter((id) => produits.some((p) => p.id === id)) };
  annoncer([{ priorite: 3, texte: `Carte chargée : ${produits.length} produits.` }]);
  rendre();
}

$("fichier-csv").addEventListener("change", async (e) => {
  const fichier = e.target.files[0];
  if (fichier) chargerCarte(await fichier.text());
  e.target.value = "";
});

$("btn-exemple").addEventListener("click", async () => {
  const rep = await fetch("carte-exemple.csv");
  chargerCarte(await rep.text());
});

$("btn-reinit").addEventListener("click", (e) => {
  const b = e.currentTarget;
  if (!b.dataset.confirme) { b.dataset.confirme = "1"; b.textContent = "Confirmer : tout effacer (la carte est gardée)"; return; }
  etat = etatInitial(etat.produits);
  fil = [];
  tableOuverte = null;
  delete b.dataset.confirme;
  b.textContent = "Nouveau service (tout effacer)";
  sauver();
  rendre();
});

// ---------- Démarrage ----------
$("code").value = code;
$("btn-start").addEventListener("click", async () => {
  code = $("code").value.trim();
  ecrire("code", code);
  try {
    // L'iPhone exige un appui pour autoriser le micro et le son
    flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    flux = null;
    statut("Micro indisponible : utilisez le clavier.");
  }
  parler("Service démarré.");
  $("depart").hidden = true;
});

const bouton = $("btn-parler");
bouton.addEventListener("pointerdown", demarrer);
bouton.addEventListener("pointerup", arreter);
bouton.addEventListener("pointerleave", arreter);
bouton.addEventListener("pointercancel", arreter);
bouton.addEventListener("contextmenu", (e) => e.preventDefault());

setInterval(() => { $("horloge").textContent = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); }, 1000);
$("horloge").textContent = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
rendre();
