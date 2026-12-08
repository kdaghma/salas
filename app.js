// Assistant de salle – jours 1 et 2
// Voix -> texte (Voxtral) -> actions (Mistral Small) -> règles du service (logique.js) -> écran + oreillette
import {
  parserCSV, etatInitial, carteCompacte, appliquerActions, marquerPret, fermerTable,
} from "./logique.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const montant = (n) => (n == null ? "" : n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

const ICONE_X = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2L2 8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;
// Teintes sourdes, une par catégorie, dans l'ordre de la carte
const TEINTES = ["#3a3346", "#2b3c43", "#45392b", "#353f2e", "#46303a", "#2c3446", "#3e3a35", "#32373c", "#2f3b38", "#40353f"];

// ---------- Stockage local (sur ce téléphone uniquement ; partage entre téléphones = jour 3) ----------
const lire = (cle, defaut) => { try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; } catch { return defaut; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

let etat = lire("etat", null) || etatInitial();
let fil = lire("fil", []);                       // journal du service
let code = lire("code", "");
let tableCourante = lire("tableCourante", null);  // table affichée dans le ticket
let categorieActive = lire("categorie", null);
let produitEnSuspens = null;                      // produit touché avant d'avoir choisi une table
let fermetureDemandee = null;                     // second appui pour fermer une table
let annulationDemandee = null;                    // second appui pour tout annuler

function sauver() {
  ecrire("etat", etat);
  ecrire("fil", fil.slice(0, 80));
  ecrire("tableCourante", tableCourante);
  ecrire("categorie", categorieActive);
}

const produit = (id) => etat.produits.find((p) => p.id === id);
const categories = () => [...new Set(etat.produits.map((p) => p.categorie))];
const teinte = (categorie) => TEINTES[Math.max(0, categories().indexOf(categorie)) % TEINTES.length];
const table = () => (tableCourante && etat.tables[tableCourante]) || null;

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
    // Le ticket affiché suit la dernière table dont on a parlé
    const avecTable = [...(actions || [])].reverse().find((a) => a.table != null && etat.tables[String(a.table).trim()]);
    if (avecTable) tableCourante = String(avecTable.table).trim();
    annoncer(resultat.messages);
    statut(`Compris en ${Math.round(performance.now() - t0)} ms`);
  } catch (e) {
    statut("Erreur : " + e.message);
  }
  sauver();
  rendre();
}

// manuel = action faite au doigt : l'oreillette ne dit que l'important
function annoncer(messages, { manuel = false } = {}) {
  for (const m of messages) ajouterAuFil({ type: "message", priorite: m.priorite, texte: m.texte });
  const aDire = manuel ? messages.filter((m) => m.priorite <= 2) : messages;
  if ($("voix").checked && aDire.length) parler(aDire.slice(0, 3).map((m) => m.texte).join(" "));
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

function appliquerEtAnnoncer(actions, options = { manuel: true }) {
  const resultat = appliquerActions(etat, actions);
  etat = resultat.etat;
  annoncer(resultat.messages, options);
  rendre();
}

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
  $("libelle-parler").textContent = "J'écoute — relâchez pour envoyer";
  statut("");
}

function arreter(ev) {
  ev.preventDefault();
  if (enregistreur?.state === "recording") {
    enregistreur.stop();
    $("btn-parler").classList.remove("actif");
    $("libelle-parler").textContent = "Maintenir pour parler";
  }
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
function rendre() {
  if (tableCourante && !etat.tables[tableCourante]) tableCourante = null;
  rendreFil(); rendreCaisse(); rendreTicket(); rendreSalle(); rendreBons("bar"); rendreBons("cuisine"); rendreCarte(); rendreCompteurs();
}

function rendreFil() {
  const dernier = fil[0];
  const classe = dernier?.type === "message" ? "p" + dernier.priorite : "";
  $("bandeau").className = "bandeau " + classe;
  $("bandeau").innerHTML = dernier
    ? `<span class="point"></span><span class="texte">${esc(dernier.texte)}</span><span class="num">${heure(dernier.heure)}</span><span class="lien">Journal</span>`
    : `<span class="point"></span><span class="texte">Prêt pour le service</span>`;
  $("fil").innerHTML = fil.length
    ? fil.slice(0, 60).map((f) => {
        const c = f.type === "entendu" ? "entendu" : "p" + f.priorite;
        return `<li><span class="heure num">${heure(f.heure)}</span><span class="point ${c}"></span><span class="${c}">${esc(f.texte)}</span></li>`;
      }).join("")
    : `<li class="vide" style="display:block">Rien pour le moment.</li>`;
}

function rendreCaisse() {
  const cats = categories();
  if (!cats.includes(categorieActive)) categorieActive = cats[0] || null;
  $("rail").innerHTML = cats.map((c) =>
    `<button data-categorie="${esc(c)}" class="${c === categorieActive ? "actif" : ""}" style="--teinte:${teinte(c)}"><span class="pastille"></span>${esc(c)}</button>`
  ).join("");

  if (!etat.produits.length) {
    $("titre-categorie").textContent = "Carte";
    $("nb-categorie").textContent = "";
    $("tuiles").innerHTML = `<div class="vide" style="grid-column:1/-1">Aucune carte chargée.<br><br><button class="btn" data-aller="carte">Importer la carte</button></div>`;
    return;
  }

  const allergies = table()?.allergies || [];
  const produits = etat.produits.filter((p) => p.categorie === categorieActive);
  $("titre-categorie").textContent = categorieActive;
  $("nb-categorie").textContent = pluriel(produits.length, "produit");
  $("tuiles").innerHTML = produits.map((p) => {
    const epuise = etat.epuises.includes(p.id);
    const conflit = p.allergenes.filter((a) => allergies.includes(a));
    const etiquette = epuise
      ? `<span class="etiquette">Épuisé</span>`
      : conflit.length ? `<span class="etiquette alerte">${esc(conflit.join(", "))}</span>` : "";
    return `<button class="tuile ${epuise ? "epuise" : ""}" data-produit="${esc(p.id)}" style="--teinte:${teinte(p.categorie)}">
      ${etiquette}
      <span class="nom">${esc(p.nom)}${p.formats.length > 1 ? `<span class="formats">${esc(p.formats.join(" · "))}</span>` : ""}</span>
      <span class="pied num"><span>${esc(p.id)}</span><b>${montant(p.prix)}</b></span>
    </button>`;
  }).join("");
}

// Regroupe les lignes identiques : « Café » + « Café » = « 2 Café »
function grouper(lignes) {
  const groupes = [];
  for (const l of lignes) {
    const cle = [l.produitId, l.format, (l.modificateurs || []).join(","), (l.alerte || []).join(","), l.aPreciser, l.confirme].join("|");
    const g = groupes.find((x) => x.cle === cle);
    if (g) g.quantite += l.quantite;
    else groupes.push({ cle, ligne: l, quantite: l.quantite });
  }
  return groupes;
}

function ligneHTML({ ligne: l, quantite }, envoye) {
  const p = produit(l.produitId);
  const details = [l.format, ...(l.modificateurs || [])].filter(Boolean).join(" · ");
  return `<div class="tl ${envoye ? "envoye" : ""} ${l.alerte ? "alerte" : ""}">
    <span class="q num">${quantite}</span>
    <div>
      <div class="nom">${esc(l.nom)}</div>
      ${details ? `<div class="detail">${esc(details)}</div>` : ""}
      ${l.aPreciser ? `<button class="preciser" data-preciser="${esc(l.produitId)}">Préciser : ${esc(p?.formats.join(" ou ") || "format")}</button>` : ""}
      ${l.alerte ? `<div class="detail alerte">Allergène : ${esc(l.alerte.join(", "))}${l.confirme ? " · vérifié" : ""}</div>` : ""}
    </div>
    <span class="prix num">${p?.prix != null ? montant(p.prix * quantite) : ""}</span>
    <button class="suppr" data-annuler="${esc(l.produitId)}" aria-label="Annuler ${esc(l.nom)}">${ICONE_X}</button>
  </div>`;
}

function rendreTicket() {
  const t = table();
  $("nom-table").textContent = t ? `Table ${t.numero}` : "Choisir une table";
  $("meta-table").textContent = t ? [t.couverts ? pluriel(t.couverts, "couvert") : "", heure(t.ouverteA)].filter(Boolean).join(" · ") : "";

  const zoneAllergies = $("allergies-table");
  zoneAllergies.hidden = !t?.allergies.length;
  if (t?.allergies.length) zoneAllergies.innerHTML = `Allergies ${t.allergies.map((a) => `<span class="tag">${esc(a)}</span>`).join("")}`;

  if (!t) {
    $("lignes-table").innerHTML = `<div class="pt-vide">Aucune table sélectionnée.<br>Touchez « Choisir une table » ou dites « table 52, 4 personnes ».</div>`;
    $("detail-total").textContent = "";
    $("total-table").textContent = montant(0) + " €";
    $("actions-table").innerHTML = `<button class="principal" data-ouvrir>Ouvrir une table</button>`;
    return;
  }

  const toutes = [...t.enAttente, ...t.envoyees];
  $("lignes-table").innerHTML = toutes.length
    ? (t.enAttente.length ? `<div class="groupe">À envoyer</div>${grouper(t.enAttente).map((g) => ligneHTML(g, false)).join("")}` : "") +
      (t.envoyees.length ? `<div class="groupe">Envoyé</div>${grouper(t.envoyees).map((g) => ligneHTML(g, true)).join("")}` : "")
    : `<div class="pt-vide">Pas encore de commande.<br>Touchez un produit ou parlez.</div>`;

  const articles = toutes.reduce((s, l) => s + l.quantite, 0);
  const total = toutes.reduce((s, l) => s + (produit(l.produitId)?.prix || 0) * l.quantite, 0);
  const annuler = annulationDemandee === t.numero;
  $("detail-total").innerHTML = articles
    ? `${pluriel(articles, "article")} · <button class="tout-annuler ${annuler ? "confirmer" : ""}" data-tout-annuler>${annuler ? "Confirmer : tout annuler" : "Tout annuler"}</button>`
    : "";
  $("total-table").textContent = montant(total) + " €";

  const nbAEnvoyer = t.enAttente.reduce((s, l) => s + l.quantite, 0);
  const aConfirmer = t.enAttente.some((l) => l.alerte && !l.confirme);
  const fermer = fermetureDemandee === t.numero;
  $("actions-table").innerHTML = `
    <button class="${fermer ? "danger" : ""}" data-fermer-table>${fermer ? "Confirmer la fermeture" : "Fermer la table"}</button>
    ${aConfirmer ? `<button class="danger" data-confirmer>Allergie vérifiée</button>` : ""}
    <button class="principal" data-envoyer ${nbAEnvoyer ? "" : "disabled"}>Envoyer${nbAEnvoyer ? ` (${nbAEnvoyer})` : ""}</button>`;
}

function rendreSalle() {
  const tables = Object.values(etat.tables).sort((a, b) => a.numero.localeCompare(b.numero, "fr", { numeric: true }));
  const couverts = tables.reduce((s, t) => s + (t.couverts || 0), 0);
  $("resume-salle").textContent = tables.length ? `${pluriel(tables.length, "table")} · ${pluriel(couverts, "couvert")}` : "";
  $("grille-tables").innerHTML = tables.length
    ? tables.map((t) => {
        const toutes = [...t.enAttente, ...t.envoyees];
        const total = toutes.reduce((s, l) => s + (produit(l.produitId)?.prix || 0) * l.quantite, 0);
        const enCours = etat.tickets.filter((b) => b.table === t.numero && b.statut !== "pret").length;
        const etats = [];
        if (t.allergies.length) etats.push(`<span class="etat alerte"><span class="point"></span>${esc(t.allergies.join(", "))}</span>`);
        if (t.enAttente.length) etats.push(`<span class="etat attente"><span class="point"></span>${pluriel(t.enAttente.length, "ligne")} à envoyer</span>`);
        if (enCours) etats.push(`<span class="etat"><span class="point"></span>${pluriel(enCours, "bon")} en préparation</span>`);
        else if (t.envoyees.length) etats.push(`<span class="etat ok"><span class="point"></span>Servie</span>`);
        if (!etats.length) etats.push(`<span class="etat"><span class="point"></span>Pas de commande</span>`);
        return `<button class="carte-table" data-table="${esc(t.numero)}">
          <div class="haut"><span class="numero">${esc(t.numero)}</span><span class="info num">${total ? montant(total) + " €" : ""}</span></div>
          <div class="info num">${t.couverts ? pluriel(t.couverts, "couvert") + " · " : ""}depuis ${heure(t.ouverteA)}</div>
          <div class="bas">${etats.join("")}</div>
        </button>`;
      }).join("")
    : `<p class="vide" style="grid-column:1/-1">Aucune table ouverte. Dites « table 52, 4 personnes ».</p>`;
}

function rendreBons(destination) {
  const bons = etat.tickets
    .filter((t) => t.destination === destination)
    .sort((a, b) => (a.statut === b.statut ? a.heure.localeCompare(b.heure) : a.statut === "pret" ? 1 : -1));
  const aFaire = bons.filter((b) => b.statut !== "pret").length;
  $("resume-" + destination).textContent = bons.length ? `${aFaire} à préparer` : "";
  $("tickets-" + destination).innerHTML = bons.length
    ? bons.map((t) => {
        const minutes = Math.floor((Date.now() - new Date(t.heure)) / 60000);
        const pret = t.statut === "pret";
        return `<article class="bon ${pret ? "pret" : ""}">
          <header><strong>Table ${esc(t.table)}</strong><span class="num ${!pret && minutes >= 15 ? "tard" : ""}">${heure(t.heure)}${pret ? "" : ` · ${minutes} min`}</span></header>
          <ul>${t.lignes.map((l) => {
            const details = [l.format, ...(l.modificateurs || [])].filter(Boolean).join(" · ");
            return `<li><span class="q num">${l.quantite}</span><span>${esc(l.nom)}
              ${details ? `<span class="detail">${esc(details)}</span>` : ""}
              ${l.alerte ? `<span class="detail alerte">Allergène : ${esc(l.alerte.join(", "))}</span>` : ""}</span></li>`;
          }).join("")}</ul>
          ${pret ? `<div class="pret-le num">Prêt à ${heure(t.pretA)}</div>` : `<button class="pret-btn" data-pret="${esc(t.id)}">Prêt</button>`}
        </article>`;
      }).join("")
    : `<p class="vide" style="grid-column:1/-1">Aucun bon pour le moment.</p>`;
}

function rendreCarte() {
  $("nb-produits").textContent = etat.produits.length ? pluriel(etat.produits.length, "produit") : "";
  $("table-produits").innerHTML = etat.produits.length
    ? `<tr><th>Produit</th><th class="masquable">Catégorie</th><th class="masquable">Allergènes</th><th class="droite">Prix</th><th></th></tr>` +
      etat.produits.map((p) => {
        const epuise = etat.epuises.includes(p.id);
        return `<tr class="${epuise ? "epuise" : ""}">
          <td><div class="nom">${esc(p.nom)}</div><div class="ref">${esc([p.id, ...p.formats].join(" · "))}</div></td>
          <td class="masquable doux">${esc(p.categorie)}</td>
          <td class="masquable doux">${esc(p.allergenes.join(", ")) || "—"}</td>
          <td class="droite num">${p.prix != null ? montant(p.prix) + " €" : ""}</td>
          <td class="droite"><button class="btn petit ${epuise ? "principal" : ""}" data-epuise="${esc(p.id)}">${epuise ? "Remettre en vente" : "Épuisé"}</button></td>
        </tr>`;
      }).join("")
    : `<tr><td class="vide">Aucune carte chargée.</td></tr>`;
}

function rendreCompteurs() {
  for (const destination of ["bar", "cuisine"]) {
    const n = etat.tickets.filter((t) => t.destination === destination && t.statut !== "pret").length;
    const bouton = document.querySelector(`#onglets button[data-vue="${destination}"]`);
    bouton.innerHTML = (destination === "bar" ? "Bar" : "Cuisine") + (n ? `<span class="compteur num">${n}</span>` : "");
  }
}

// ---------- Navigation ----------
function allerA(vue) {
  document.querySelectorAll("#onglets button").forEach((x) => x.classList.toggle("actif", x.dataset.vue === vue));
  document.querySelectorAll("main > section").forEach((s) => { s.hidden = s.id !== "vue-" + vue; });
}

$("onglets").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-vue]");
  if (b) allerA(b.dataset.vue);
});

document.addEventListener("click", (e) => {
  const aller = e.target.closest("[data-aller]");
  if (aller) allerA(aller.dataset.aller);
  if (e.target.closest("[data-fermer-dlg]")) e.target.closest("dialog").close();
});

// Un clic sur le fond sombre ferme la fenêtre
document.querySelectorAll("dialog").forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close(); }));

$("bandeau").addEventListener("click", () => { rendreFil(); $("dlg-journal").showModal(); });

// ---------- Caisse : catégories, produits, ticket ----------
$("rail").addEventListener("click", (e) => {
  const b = e.target.closest("[data-categorie]");
  if (!b) return;
  categorieActive = b.dataset.categorie;
  sauver();
  rendreCaisse();
});

$("tuiles").addEventListener("click", (e) => {
  const b = e.target.closest("[data-produit]");
  if (b) ajouterProduit(produit(b.dataset.produit));
});

function ajouterProduit(p, format) {
  if (!p) return;
  if (!table()) { produitEnSuspens = p; ouvrirChoixTable(); return; }
  if (!format && p.formats.length > 1 && !etat.epuises.includes(p.id)) { ouvrirChoixFormat(p); return; }
  appliquerEtAnnoncer([{ type: "commande", table: tableCourante, lignes: [{ produit_id: p.id, quantite: 1, format }] }]);
}

function ouvrirChoixFormat(p) {
  $("dlg-format-titre").textContent = p.nom;
  $("dlg-formats").innerHTML = p.formats.map((f) => `<button data-format="${esc(f)}">${esc(f)}</button>`).join("");
  $("dlg-formats").dataset.produit = p.id;
  $("dlg-format").showModal();
}

$("dlg-formats").addEventListener("click", (e) => {
  const b = e.target.closest("[data-format]");
  if (!b) return;
  $("dlg-format").close();
  ajouterProduit(produit($("dlg-formats").dataset.produit), b.dataset.format);
});

function ouvrirChoixTable() {
  const tables = Object.keys(etat.tables).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  $("dlg-tables-bloc").hidden = !tables.length;
  $("dlg-tables").innerHTML = tables.map((n) => `<button data-choisir="${esc(n)}" class="${n === tableCourante ? "actif" : ""}">${esc(n)}</button>`).join("");
  $("form-ouvrir").reset();
  $("dlg-table").showModal();
}

function tableChoisie(numero) {
  tableCourante = numero;
  fermetureDemandee = null;
  const enSuspens = produitEnSuspens;
  produitEnSuspens = null;
  $("dlg-table").close();
  sauver();
  rendre();
  if (enSuspens) ajouterProduit(enSuspens);
}

$("choix-table").addEventListener("click", ouvrirChoixTable);

$("dlg-tables").addEventListener("click", (e) => {
  const b = e.target.closest("[data-choisir]");
  if (b) tableChoisie(b.dataset.choisir);
});

$("form-ouvrir").addEventListener("submit", (e) => {
  e.preventDefault();
  const numero = $("nv-numero").value.trim();
  if (!numero) return;
  const couverts = parseInt($("nv-couverts").value, 10);
  const resultat = appliquerActions(etat, [{ type: "ouvrir_table", table: numero, couverts: couverts > 0 ? couverts : undefined }]);
  etat = resultat.etat;
  annoncer(resultat.messages, { manuel: true });
  tableChoisie(numero);
});

$("dlg-table").addEventListener("close", () => { produitEnSuspens = null; });

// Mode classique : tout ce que fait la voix peut aussi se faire à la main
$("lignes-table").addEventListener("click", (e) => {
  const annuler = e.target.closest("[data-annuler]");
  if (annuler) appliquerEtAnnoncer([{ type: "annuler", table: tableCourante, produit_id: annuler.dataset.annuler }]);
  const preciser = e.target.closest("[data-preciser]");
  if (preciser) ouvrirChoixFormat(produit(preciser.dataset.preciser));
});

$("detail-total").addEventListener("click", (e) => {
  if (!e.target.closest("[data-tout-annuler]")) return;
  const t = tableCourante;
  if (annulationDemandee !== t) {
    annulationDemandee = t;
    rendreTicket();
    setTimeout(() => { if (annulationDemandee === t) { annulationDemandee = null; rendreTicket(); } }, 4000);
    return;
  }
  annulationDemandee = null;
  appliquerEtAnnoncer([{ type: "annuler_tout", table: t }]);
});

$("actions-table").addEventListener("click", (e) => {
  const t = tableCourante;
  if (e.target.closest("[data-ouvrir]")) ouvrirChoixTable();
  if (e.target.closest("[data-envoyer]")) appliquerEtAnnoncer([{ type: "envoyer", table: t }]);
  if (e.target.closest("[data-confirmer]")) appliquerEtAnnoncer([{ type: "envoyer", table: t, confirmer: true }]);
  if (e.target.closest("[data-fermer-table]")) {
    // Pas de fenêtre « confirm » (bloquante sur iPhone) : on demande un second appui
    if (fermetureDemandee !== t) {
      fermetureDemandee = t;
      rendreTicket();
      setTimeout(() => { if (fermetureDemandee === t) { fermetureDemandee = null; rendreTicket(); } }, 4000);
      return;
    }
    fermetureDemandee = null;
    etat = fermerTable(etat, t);
    tableCourante = null;
    sauver();
    rendre();
  }
});

$("form-clavier").addEventListener("submit", (e) => {
  e.preventDefault();
  const texte = $("saisie").value;
  $("saisie").value = "";
  traiterPhrase(texte, "clavier");
});

// ---------- Salle, bar, cuisine, carte ----------
$("grille-tables").addEventListener("click", (e) => {
  const b = e.target.closest("[data-table]");
  if (!b) return;
  tableCourante = b.dataset.table;
  fermetureDemandee = null;
  sauver();
  rendre();
  allerA("service");
});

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
  tableCourante = null;
  delete b.dataset.confirme;
  b.textContent = "Nouveau service";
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

const majHorloge = () => { $("horloge").textContent = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); };
setInterval(majHorloge, 1000);
// Les minutes d'attente des bons avancent toutes seules
setInterval(() => { rendreBons("bar"); rendreBons("cuisine"); }, 30000);
majHorloge();
rendre();
